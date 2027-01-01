#!/usr/bin/env node
/**
 * Live NPMScan MCP Supply-Chain Security Checker (GMAO/EAM Nexus)
 *
 * Connects directly to the read-only Streamable HTTP MCP endpoint
 * (`https://npmscan.com/api/mcp`) with zero external dependencies.
 *
 * Usage:
 *   npm run security:supply-chain
 *     -> Audits all public npm packages locked in package-lock.json via
 *        `batch_query_vulnerabilities` (fails on malware, pulled releases,
 *        or HIGH/CRITICAL advisories).
 *
 *   npm run security:supply-chain -- ws@8.23.4 glob@15.0.21
 *     -> Pre-install deep check (`get_package_version`,
 *        `check_package_provenance`, `analyze_install_script`) for specific
 *        exact package versions before running `npm install`.
 *
 * Security invariants:
 * - Public npm registry only: never sends private/non-npmjs package names.
 * - Package metadata/READMEs/scripts are treated strictly as untrusted data.
 * - Fail-closed exit code (1) on malware, removed versions, or HIGH/CRITICAL vulns.
 */

import fs from 'node:fs';
import path from 'node:path';

const NPMSCAN_MCP_URL = 'https://npmscan.com/api/mcp';
const PUBLIC_NPM_PREFIX = 'https://registry.npmjs.org/';
const REQUEST_TIMEOUT_MS = 20_000;
const BATCH_LIMIT = 900;

const SEVERITY_RANK = {
  UNKNOWN: 0,
  LOW: 1,
  MODERATE: 2,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function parseMcpSseOrJson(rawText) {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Empty response from npmscan MCP endpoint.');
  }
  if (trimmed.startsWith('{')) {
    return JSON.parse(trimmed);
  }
  const lines = trimmed.split(/\r?\n/);
  const dataLines = lines.filter((line) => line.startsWith('data: '));
  if (dataLines.length === 0) {
    throw new Error('Unexpected non-JSON/non-SSE response from npmscan MCP endpoint.');
  }
  // Use the last complete JSON-RPC message in the SSE payload.
  for (let i = dataLines.length - 1; i >= 0; i -= 1) {
    const candidate = dataLines[i].slice(6).trim();
    if (candidate.startsWith('{')) {
      return JSON.parse(candidate);
    }
  }
  throw new Error('Could not extract JSON-RPC payload from SSE stream.');
}

async function mcpRequest(method, params, id) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(NPMSCAN_MCP_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method,
        params,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from npmscan MCP endpoint.`);
    }
    const text = await res.text();
    const parsed = parseMcpSseOrJson(text);
    if (parsed.error) {
      throw new Error(`MCP error ${parsed.error.code}: ${parsed.error.message}`);
    }
    return parsed.result;
  } finally {
    clearTimeout(timer);
  }
}

function extractToolPayload(result) {
  if (!result) return null;
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const textPart = Array.isArray(result.content)
    ? result.content.find((item) => item && item.type === 'text' && typeof item.text === 'string')
    : null;
  if (!textPart) return result;
  try {
    return JSON.parse(textPart.text);
  } catch {
    return { rawText: textPart.text };
  }
}

function extractPackageNameFromLockPath(lockKey) {
  const idx = lockKey.lastIndexOf('node_modules/');
  if (idx === -1) return null;
  const name = lockKey.slice(idx + 'node_modules/'.length).trim();
  return name || null;
}

function loadPublicLockfilePackages(lockfilePath) {
  const raw = JSON.parse(fs.readFileSync(lockfilePath, 'utf8'));
  const packagesMap = raw.packages && typeof raw.packages === 'object' ? raw.packages : {};
  const seen = new Set();
  const publicPackages = [];
  const skippedNonPublic = [];

  for (const [lockKey, entry] of Object.entries(packagesMap)) {
    if (!lockKey || !entry || typeof entry !== 'object') continue;
    if (entry.link) continue;
    const version = typeof entry.version === 'string' ? entry.version.trim() : '';
    const name =
      (typeof entry.name === 'string' && entry.name.trim()) ||
      extractPackageNameFromLockPath(lockKey);
    if (!name || !version) continue;

    const resolved = typeof entry.resolved === 'string' ? entry.resolved : '';
    if (resolved && !resolved.startsWith(PUBLIC_NPM_PREFIX)) {
      skippedNonPublic.push(`${name}@${version}`);
      continue;
    }

    const dedupeKey = `${name}@${version}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    publicPackages.push({ name, version });
  }

  return { publicPackages, skippedNonPublic };
}

function parsePackageSpec(spec) {
  const trimmed = String(spec || '').trim();
  if (!trimmed) return null;
  const atIndex = trimmed.startsWith('@')
    ? trimmed.indexOf('@', 1)
    : trimmed.indexOf('@');
  if (atIndex === -1) {
    return { name: trimmed, version: 'latest' };
  }
  const name = trimmed.slice(0, atIndex).trim();
  const version = trimmed.slice(atIndex + 1).trim() || 'latest';
  return name ? { name, version } : null;
}

function severityRank(sev) {
  return SEVERITY_RANK[String(sev || '').trim().toUpperCase()] ?? 0;
}

async function runSinglePackageChecks(specs) {
  let hasBlocker = false;
  let reqId = 10;

  for (const rawSpec of specs) {
    const parsed = parsePackageSpec(rawSpec);
    if (!parsed) continue;
    console.log(`\n[npmscan] Checking ${parsed.name}@${parsed.version}...`);

    const versionRes = extractToolPayload(
      await mcpRequest(
        'tools/call',
        { name: 'get_package_version', arguments: { name: parsed.name, version: parsed.version } },
        reqId++
      )
    );
    const resolvedVersion = versionRes?.version || parsed.version;

    const [provRes, scriptRes] = await Promise.all([
      mcpRequest(
        'tools/call',
        { name: 'check_package_provenance', arguments: { name: parsed.name, version: resolvedVersion } },
        reqId++
      ).then(extractToolPayload),
      mcpRequest(
        'tools/call',
        { name: 'analyze_install_script', arguments: { name: parsed.name, version: resolvedVersion } },
        reqId++
      ).then(extractToolPayload),
    ]);

    const vulns = Array.isArray(versionRes?.vulnerabilities) ? versionRes.vulnerabilities : [];
    const malware = vulns.some((v) => v?.isMalware === true);
    const removed = versionRes?.versionExists === false;
    const highOrCrit = vulns.some((v) => severityRank(v?.severity) >= 3);
    const typosquat = versionRes?.possibleTyposquatOf || null;

    console.log(
      JSON.stringify(
        {
          package: `${parsed.name}@${resolvedVersion}`,
          versionExists: versionRes?.versionExists ?? true,
          deprecated: Boolean(versionRes?.deprecated),
          possibleTyposquatOf: typosquat,
          isVulnerable: Boolean(versionRes?.isVulnerable),
          highestSeverity: versionRes?.highestSeverity || 'NONE',
          isMalware: malware,
          hasLifecycleScripts: Boolean(versionRes?.hasLifecycleScripts || scriptRes?.hasLifecycleScripts),
          provenance: provRes?.hasProvenance ?? provRes?.provenance ?? 'unknown',
          npmscanUrl: versionRes?.npmscanUrl || null,
        },
        null,
        2
      )
    );

    if (malware || removed || highOrCrit) {
      hasBlocker = true;
    }
  }

  return hasBlocker ? 1 : 0;
}

async function runLockfileBatchAudit() {
  const lockfilePath = path.resolve(process.cwd(), 'package-lock.json');
  if (!fs.existsSync(lockfilePath)) {
    console.error('[npmscan] package-lock.json not found in current working directory.');
    return 1;
  }

  const { publicPackages, skippedNonPublic } = loadPublicLockfilePackages(lockfilePath);
  if (skippedNonPublic.length > 0) {
    console.log(
      `[npmscan] Skipped ${skippedNonPublic.length} non-public registry package(s) to protect private names.`
    );
  }

  let reqId = 10;
  let totalScanned = 0;
  let malwareCount = 0;
  let highCriticalCount = 0;
  let moderateLowCount = 0;
  let removedCount = 0;
  let incompleteCoverage = false;
  const flaggedFindings = [];

  for (let offset = 0; offset < publicPackages.length; offset += BATCH_LIMIT) {
    const slice = publicPackages.slice(offset, offset + BATCH_LIMIT);
    const payload = extractToolPayload(
      await mcpRequest(
        'tools/call',
        { name: 'batch_query_vulnerabilities', arguments: { packages: slice } },
        reqId++
      )
    );

    totalScanned += slice.length;
    if (
      (payload?.coverage && payload.coverage.complete === false) ||
      (typeof payload?.parsedPackageCount === 'number' &&
        payload.parsedPackageCount < slice.length)
    ) {
      incompleteCoverage = true;
    }

    const results = Array.isArray(payload?.results)
      ? payload.results
      : Array.isArray(payload?.packages)
      ? payload.packages
      : [];

    for (const item of results) {
      if (!item || typeof item !== 'object') continue;
      const pkgName = item.package?.name || item.name || 'unknown';
      const pkgVersion = item.package?.version || item.version || 'unknown';
      const vulns = Array.isArray(item.vulnerabilities) ? item.vulnerabilities : [];
      const isMalware =
        item.isMalware === true || vulns.some((v) => v && v.isMalware === true);
      const isRemoved =
        item.versionExists === false || item.registryStatus === 'removed';
      if (item.scanStatus && item.scanStatus !== 'scanned') {
        incompleteCoverage = true;
      }
      const maxRank = Math.max(
        severityRank(item.highestSeverity),
        ...vulns.map((v) => severityRank(v?.severity))
      );

      if (isMalware) malwareCount += 1;
      if (isRemoved) removedCount += 1;
      if (maxRank >= 3) {
        highCriticalCount += 1;
      } else if (vulns.length > 0 || item.isVulnerable || Number(item.vulnerabilityCount) > 0) {
        moderateLowCount += 1;
      }

      if (isMalware || isRemoved || maxRank >= 3) {
        const topVuln = vulns.find((v) => v?.isMalware || severityRank(v?.severity) >= 3) || vulns[0];
        flaggedFindings.push({
          package: `${pkgName}@${pkgVersion}`,
          highestSeverity: topVuln?.severity || item.highestSeverity || 'UNKNOWN',
          isMalware,
          registryStatus: item.registryStatus || (isRemoved ? 'removed' : 'found'),
          advisories: vulns.map((v) => v?.id).filter(Boolean),
          fixedVersion: topVuln?.fixedVersion || item.fixedVersion || null,
          npmscanUrl: item.npmscanUrl || null,
        });
      }
    }
  }

  console.log(
    `[npmscan] Audited ${totalScanned} locked public packages -> malware=${malwareCount}, removed=${removedCount}, high/critical=${highCriticalCount}, moderate/low=${moderateLowCount}, completeCoverage=${!incompleteCoverage}`
  );

  if (flaggedFindings.length > 0) {
    console.error('[npmscan] Blocking supply-chain findings detected:');
    console.error(JSON.stringify(flaggedFindings, null, 2));
    return 1;
  }
  if (incompleteCoverage) {
    console.error('[npmscan] Audit coverage was incomplete — refusing to report clean.');
    return 1;
  }

  console.log('[npmscan] Supply-chain audit passed with 0 malware and 0 HIGH/CRITICAL vulnerabilities.');
  return 0;
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const init = await mcpRequest(
    'initialize',
    {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'gmao-nexus-supply-chain-gate', version: '5.1.3' },
    },
    1
  );
  const serverName = init?.serverInfo?.name || 'npmscan';
  const serverVersion = init?.serverInfo?.version || 'unknown';
  console.log(`[npmscan] Connected to MCP server: ${serverName} v${serverVersion} (${NPMSCAN_MCP_URL})`);

  const code =
    args.length > 0 ? await runSinglePackageChecks(args) : await runLockfileBatchAudit();
  process.exit(code);
}

main().catch((err) => {
  console.error(`[npmscan] Failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
