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
  | 'MISSING_HASH_AFTER_CHAIN_START';

export interface AuditChainVerificationResult {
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
 * Verifies an ordered audit log (oldest -> newest) for tampering, deletion, insertion, or reordering.
 */
export function verifyServerAuditChain(
  entriesOldestFirst: ReadonlyArray<Partial<ChainedServerAuditRecord>>
): AuditChainVerificationResult {
  let expectedPrev = AUDIT_CHAIN_GENESIS_HASH;
  let chainStarted = false;
  let checkedCount = 0;
  let legacyUnchainedCount = 0;

  for (let i = 0; i < entriesOldestFirst.length; i++) {
    const row = entriesOldestFirst[i];
    const rowPrev = typeof row.previous_hash === 'string' ? row.previous_hash.trim() : '';
    const rowCurr = typeof row.current_hash === 'string' ? row.current_hash.trim() : '';
    const rowId = typeof row.id === 'string' ? row.id : `index_${i}`;

    const hasAnyHash = rowPrev.length > 0 || rowCurr.length > 0;
    if (!hasAnyHash) {
      if (chainStarted) {
        return {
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
  }

  return {
    isValid: true,
    checkedCount,
    legacyUnchainedCount,
    latestHash: expectedPrev,
  };
}
