/**
 * @file auditChain.ts
 * @module core/security/auditChain
 * @description
 * Cryptographic SHA-256 hash chaining for tamper-evident server audit trails
 * (shared across SQLite `gmao_audit_log` and fallback `gmao_audit.jsonl`).
 *
 * Security guarantees:
 *  - Deterministic canonical tuple serialization (`[id, timestamp, version, actor, action, entity, summary, previous_hash]`)
 *    prevents false mismatches from JSON key reordering and strictly excludes `current_hash` from its own digest.
 *  - Constant-time hash comparison during verification (`constantTimeEqual`).
 *  - Clean backward compatibility with pre-upgrade unchained rows (counted explicitly as `legacyUnchainedCount`),
 *    while strictly rejecting any gap, deletion, reordering, or unchained row inserted after chaining starts.
 */

import { constantTimeEqual, sha256Hex } from './nativeCrypto.ts';

export const AUDIT_CHAIN_GENESIS_HASH = 'GENESIS_HASH_GMAO_NEXUS_V5';

export interface ServerAuditRecord {
  id: string;
  timestamp: string;
  version: number;
  actor: string;
  action: string;
  entity: string;
  summary: string;
}

export interface ChainedServerAuditRecord extends ServerAuditRecord {
  previous_hash: string;
  current_hash: string;
}

export type AuditChainTamperReason =
  | 'PREVIOUS_HASH_MISMATCH'
  | 'CURRENT_HASH_MISMATCH'
  | 'MISSING_HASH_AFTER_CHAIN_START'
  | 'ALL_RECORDS_UNCHAINED'
  | 'CHECKPOINT_MISMATCH';

export type AuditChainStatus =
  | 'INTACT'
  | 'PARTIAL_LEGACY'
  | 'LEGACY_UNVERIFIED'
  | 'EMPTY'
  | 'TAMPERED';

export interface AuditChainCheckpoint {
  headHash: string;
  checkedCount: number;
  capturedAt: string;
  lastEntryId?: string;
}

export interface AuditChainVerificationOptions {
  /** Optional external head checkpoint stored outside the audit log to detect full-log rewrite or hash stripping. */
  checkpoint?: AuditChainCheckpoint | null;
}

export interface AuditChainVerificationResult {
  /** Explicit forensic integrity status (SEC-004). Only `INTACT` denotes a 100% cryptographically verified chain. */
  status: AuditChainStatus;
  /** `true` only when `status === 'INTACT'` (all records cryptographically chained and verified). */
  isCryptographicallyVerified: boolean;
  /** `true` for intact chains (or empty/partial-legacy prefix with valid chained tail); `false` for `TAMPERED` or `LEGACY_UNVERIFIED`. */
  isValid: boolean;
  checkedCount: number;
  legacyUnchainedCount: number;
  firstTamperedIndex?: number;
  firstTamperedId?: string;
  reason?: AuditChainTamperReason;
  latestHash: string;
}

/**
 * Computes the deterministic SHA-256 hex digest for an audit entry linked to `previousHash`.
 * Strictly excludes `current_hash` and uses fixed field ordering.
 */
export function computeServerAuditHash(
  entry: ServerAuditRecord,
  previousHash: string
): string {
  const canonicalPayload = JSON.stringify([
    String(entry.id ?? ''),
    String(entry.timestamp ?? ''),
    Number.isFinite(entry.version) ? Math.floor(entry.version) : 0,
    String(entry.actor ?? ''),
    String(entry.action ?? ''),
    String(entry.entity ?? ''),
    String(entry.summary ?? ''),
    String(previousHash ?? ''),
  ]);
  return sha256Hex(canonicalPayload);
}

/**
 * Produces a tamper-evident chained audit entry linking to `previousHash`
 * (or `AUDIT_CHAIN_GENESIS_HASH` for the first entry in a chain).
 */
export function createChainedServerAuditEntry(
  entry: ServerAuditRecord,
  previousHash?: string | null
): ChainedServerAuditRecord {
  const normalizedPrev =
    typeof previousHash === 'string' && previousHash.trim().length > 0
      ? previousHash.trim()
      : AUDIT_CHAIN_GENESIS_HASH;
  const current_hash = computeServerAuditHash(entry, normalizedPrev);
  return {
    id: String(entry.id),
    timestamp: String(entry.timestamp),
    version: Number.isFinite(entry.version) ? Math.floor(entry.version) : 0,
    actor: String(entry.actor),
    action: String(entry.action),
    entity: String(entry.entity),
    summary: String(entry.summary),
    previous_hash: normalizedPrev,
    current_hash,
  };
}

/**
 * Builds an external chain-head checkpoint that can be stored outside the audit DB/JSONL file
 * (SEC-004) to detect full-chain rewrites, truncation, or complete hash stripping.
 */
export function createAuditChainCheckpoint(
  entriesOldestFirst: ReadonlyArray<Partial<ChainedServerAuditRecord>>
): AuditChainCheckpoint | null {
  const verification = verifyServerAuditChain(entriesOldestFirst);
  if (
    (verification.status !== 'INTACT' && verification.status !== 'PARTIAL_LEGACY') ||
    verification.checkedCount === 0
  ) {
    return null;
  }
  const lastRow = entriesOldestFirst[entriesOldestFirst.length - 1];
  return {
    headHash: verification.latestHash,
    checkedCount: verification.checkedCount,
    capturedAt: new Date().toISOString(),
    ...(typeof lastRow?.id === 'string' ? { lastEntryId: lastRow.id } : {}),
  };
}

/**
 * Verifies an ordered audit log (oldest -> newest) for tampering, deletion, insertion,
 * hash stripping (`LEGACY_UNVERIFIED`), or external checkpoint divergence (`SEC-004`).
 */
export function verifyServerAuditChain(
  entriesOldestFirst: ReadonlyArray<Partial<ChainedServerAuditRecord>>,
  options: AuditChainVerificationOptions = {}
): AuditChainVerificationResult {
  let expectedPrev = AUDIT_CHAIN_GENESIS_HASH;
  let chainStarted = false;
  let checkedCount = 0;
  let legacyUnchainedCount = 0;
  const verifiedHashesBySeq: string[] = [];

  for (let i = 0; i < entriesOldestFirst.length; i++) {
    const row = entriesOldestFirst[i];
    const rowPrev = typeof row.previous_hash === 'string' ? row.previous_hash.trim() : '';
    const rowCurr = typeof row.current_hash === 'string' ? row.current_hash.trim() : '';
    const rowId = typeof row.id === 'string' ? row.id : `index_${i}`;

    const hasAnyHash = rowPrev.length > 0 || rowCurr.length > 0;
    if (!hasAnyHash) {
      if (chainStarted) {
        return {
          status: 'TAMPERED',
          isCryptographicallyVerified: false,
          isValid: false,
          checkedCount,
          legacyUnchainedCount,
          firstTamperedIndex: i,
          firstTamperedId: rowId,
          reason: 'MISSING_HASH_AFTER_CHAIN_START',
          latestHash: expectedPrev,
        };
      }
      legacyUnchainedCount += 1;
      continue;
    }

    chainStarted = true;

    if (!constantTimeEqual(rowPrev, expectedPrev)) {
      return {
        status: 'TAMPERED',
        isCryptographicallyVerified: false,
        isValid: false,
        checkedCount,
        legacyUnchainedCount,
        firstTamperedIndex: i,
        firstTamperedId: rowId,
        reason: 'PREVIOUS_HASH_MISMATCH',
        latestHash: expectedPrev,
      };
    }

    const expectedCurr = computeServerAuditHash(
      {
        id: String(row.id ?? ''),
        timestamp: String(row.timestamp ?? ''),
        version: typeof row.version === 'number' && Number.isFinite(row.version) ? row.version : 0,
        actor: String(row.actor ?? ''),
        action: String(row.action ?? ''),
        entity: String(row.entity ?? ''),
        summary: String(row.summary ?? ''),
      },
      expectedPrev
    );

    if (!constantTimeEqual(rowCurr, expectedCurr)) {
      return {
        status: 'TAMPERED',
        isCryptographicallyVerified: false,
        isValid: false,
        checkedCount,
        legacyUnchainedCount,
        firstTamperedIndex: i,
        firstTamperedId: rowId,
        reason: 'CURRENT_HASH_MISMATCH',
        latestHash: expectedPrev,
      };
    }

    expectedPrev = expectedCurr;
    checkedCount += 1;
    verifiedHashesBySeq.push(expectedCurr);
  }

  // External checkpoint verification catches log truncation, complete hash stripping, and full-chain rewrites
  const checkpoint = options.checkpoint;
  if (checkpoint && checkpoint.checkedCount > 0) {
    const hashAtCheckpoint = verifiedHashesBySeq[checkpoint.checkedCount - 1];
    if (
      checkedCount < checkpoint.checkedCount ||
      !hashAtCheckpoint ||
      !constantTimeEqual(hashAtCheckpoint, checkpoint.headHash)
    ) {
      return {
        status: 'TAMPERED',
        isCryptographicallyVerified: false,
        isValid: false,
        checkedCount,
        legacyUnchainedCount,
        reason: 'CHECKPOINT_MISMATCH',
        latestHash: expectedPrev,
      };
    }
  }

  if (entriesOldestFirst.length === 0) {
    return {
      status: 'EMPTY',
      isCryptographicallyVerified: false,
      isValid: true,
      checkedCount: 0,
      legacyUnchainedCount: 0,
      latestHash: expectedPrev,
    };
  }

  // SEC-004: All records unchained (e.g., stripped hashes or purely legacy log) MUST NEVER be reported as INTACT/valid
  if (checkedCount === 0 && legacyUnchainedCount > 0) {
    return {
      status: 'LEGACY_UNVERIFIED',
      isCryptographicallyVerified: false,
      isValid: false,
      checkedCount: 0,
      legacyUnchainedCount,
      reason: 'ALL_RECORDS_UNCHAINED',
      latestHash: expectedPrev,
    };
  }

  if (legacyUnchainedCount > 0) {
    return {
      status: 'PARTIAL_LEGACY',
      isCryptographicallyVerified: false,
      isValid: true,
      checkedCount,
      legacyUnchainedCount,
      latestHash: expectedPrev,
    };
  }

  return {
    status: 'INTACT',
    isCryptographicallyVerified: true,
    isValid: true,
    checkedCount,
    legacyUnchainedCount: 0,
    latestHash: expectedPrev,
  };
}
