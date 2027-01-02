import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { DatabaseSync } from 'node:sqlite';
import { randomBytesHex } from '../../core/security/nativeCrypto.ts';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  createChainedServerAuditEntry,
  verifyServerAuditChain,
  type AuditChainVerificationResult,
  type ChainedServerAuditRecord,
} from '../../core/security/auditChain.ts';
import { serverLogger } from '../serverLogger.ts';
import { validateProjectedStockInvariant } from '../stockInvariantGuard.ts';
import { validateProjectedLotoInvariant } from '../lotoInvariantGuard.ts';
import { createDefaultState, hydrateInitialDbState } from './stateStore.ts';
import {
  ALLOWED_ENTITIES,
  ALLOWED_ENTITY_SET,
  OBJECT_ENTITY_SET,
  type AuditWriteContext,
  type FieldLedgerEnvelopeInsertInput,
  type FieldLedgerEnvelopeRecord,
  type GmaoDbState,
  type ImportBatchLifecycleStatus,
  type ImportBatchStatus,
  type ImportChunkAppendResult,
  type ImportCommitResult,
  type PersistStateTransactionHooks,
  type ServerRecord,
  type SqliteBackupFileSummary,
  type SqliteBackupResult,
  type SqliteJournalMode,
  type SqliteStorageInfo,
  type StreamImportMode,
} from '../types.ts';

const SQLITE_SCHEMA_VERSION = 3;
const MAX_LEGACY_AUDIT_MIGRATION_ROWS = 5000;

export const MAX_OPEN_IMPORT_BATCHES = 8;
export const MAX_IMPORT_CHUNK_ROWS = 1000;
export const MAX_IMPORT_BATCH_ROWS = 250000;
export const IMPORT_BATCH_TTL_MS = 30 * 60 * 1000;
const IMPORT_COMMIT_PAGE_SIZE = 500;
const MAX_SANITIZE_DEPTH = 12;

export const FORBIDDEN_STREAM_IMPORT_ENTITIES = new Set<string>([
  'authAccounts',
  'users',
  'auditEvents',
  'currencyConfig',
]);

const UNSAFE_OBJECT_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

export class ImportStreamError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: string,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ImportStreamError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function sanitizePlainValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_SANITIZE_DEPTH) return null;
  if (value === null || value === undefined) return value;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizePlainValue(item, depth + 1));
  }
  if (t === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (UNSAFE_OBJECT_KEYS.has(k)) continue;
      out[k] = sanitizePlainValue(v, depth + 1);
    }
    return out;
  }
  return null;
}

export function sanitizePlainRecord(value: unknown): ServerRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return sanitizePlainValue(value, 0) as ServerRecord;
}

function getRecordIdentityKey(record: ServerRecord): string | null {
  const candidates = [
    record.id,
    record.tagId,
    record.instrumentId,
    record.measurementId,
    record.code,
    record.ref,
    record.code_machine,
    record.code_zone,
    record.code_pdr,
    record.codePdr,
    record.matricule,
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return null;
}

export function isUncNetworkPath(filePath: string): boolean {
  return /^(\\\\|\/\/)/.test(String(filePath || '').trim());
}

function getEntityItemCount(key: string, value: unknown): number {
  if (OBJECT_ENTITY_SET.has(key)) {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? Object.keys(value as Record<string, unknown>).length
      : 0;
  }
  return Array.isArray(value) ? value.length : 0;
}

function safeFileSize(filePath: string): number {
  try {
    return fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
  } catch {
    return 0;
  }
}

function listBackupFiles(
  backupDir: string
): Array<{ name: string; full: string; sizeBytes: number; mtimeMs: number }> {
  try {
    const resolvedBackupDir = path.resolve(backupDir);
    if (!fs.existsSync(resolvedBackupDir)) return [];
    const entries = fs
      .readdirSync(resolvedBackupDir)
      .filter((name) => name.endsWith('.db') && name.startsWith('ciob_gmao_'));
    const out: Array<{ name: string; full: string; sizeBytes: number; mtimeMs: number }> = [];
    for (const name of entries) {
      const full = path.resolve(resolvedBackupDir, name);
      if (!full.startsWith(resolvedBackupDir + path.sep)) continue;
      let mtimeMs = 0;
      let sizeBytes = 0;
      try {
        const st = fs.statSync(full);
        mtimeMs = st.mtimeMs;
        sizeBytes = st.size;
      } catch {
        mtimeMs = 0;
        sizeBytes = 0;
      }
      out.push({ name, full, sizeBytes, mtimeMs });
    }
    return out.sort((a, b) => b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name));
  } catch {
    return [];
  }
}

function readLegacyAuditJsonlForMigration(auditFile: string): Array<{
  id: string;
  timestamp: string;
  version: number;
  actor: string;
  action: string;
  entity: string;
  summary: string;
}> {
  if (!auditFile || !fs.existsSync(auditFile)) return [];
  try {
    const raw = fs.readFileSync(auditFile, 'utf-8');
    const lines = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const tail = lines.slice(-MAX_LEGACY_AUDIT_MIGRATION_ROWS);
    const entries: Array<{
      id: string;
      timestamp: string;
      version: number;
      actor: string;
      action: string;
      entity: string;
      summary: string;
    }> = [];
    for (const line of tail) {
      try {
        const parsed: unknown = JSON.parse(line);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        const obj = parsed as Record<string, unknown>;
        entries.push({
          id: typeof obj.id === 'string' && obj.id ? obj.id : `aud_mig_${randomUUID().slice(0, 8)}`,
          timestamp:
            typeof obj.timestamp === 'string' && obj.timestamp
              ? obj.timestamp
              : new Date().toISOString(),
          version:
            typeof obj.version === 'number' && Number.isFinite(obj.version)
              ? Math.floor(obj.version)
              : 1,
          actor: typeof obj.actor === 'string' && obj.actor ? obj.actor : 'system',
          action: typeof obj.action === 'string' && obj.action ? obj.action : 'LEGACY_MIGRATED',
          entity: typeof obj.entity === 'string' && obj.entity ? obj.entity : 'state',
          summary: typeof obj.summary === 'string' ? obj.summary : '',
        });
      } catch {
        // Skip malformed legacy JSONL line cleanly
      }
    }
    return entries;
  } catch (err) {
    serverLogger.warn('[SQLite] Failed to read legacy audit file during migration:', err);
    return [];
  }
}

export interface SqliteStateStore {
  dbState: GmaoDbState;
  dbFile: string;
  journalMode: SqliteJournalMode;
  persistState: (
    auditContext?: AuditWriteContext,
    rollbackState?: () => void,
    txHooks?: PersistStateTransactionHooks
  ) => Promise<void>;
  readRecentAuditEntries: (limit: number) => Promise<Record<string, unknown>[]>;
  verifyAuditIntegrity: () => AuditChainVerificationResult;
  createHotBackup: (backupDir: string, maxBackups?: number) => Promise<SqliteBackupResult>;
  getStorageInfo: (backupDir: string) => SqliteStorageInfo;
  hasFieldLedgerEnvelope: (envelopeId: string) => boolean;
  getFieldLedgerEnvelope: (envelopeId: string) => FieldLedgerEnvelopeRecord | null;
  listRecentFieldLedgerEnvelopes: (limit: number) => FieldLedgerEnvelopeRecord[];
  countFieldLedgerEnvelopes: () => number;
  startImportBatch: (input: {
    entity: string;
    mode: StreamImportMode;
    actor: string;
    actorId: string;
    ttlMs?: number;
  }) => ImportBatchStatus;
  appendImportChunk: (input: {
    batchId: string;
    chunkIndex: number;
    rows: ServerRecord[];
    actorId: string;
    isAdmin?: boolean;
  }) => ImportChunkAppendResult;
  commitImportBatch: (input: {
    batchId: string;
    actor: string;
    actorId: string;
    isAdmin?: boolean;
  }) => Promise<ImportCommitResult>;
  abortImportBatch: (input: {
    batchId: string;
    actorId: string;
    isAdmin?: boolean;
  }) => ImportBatchStatus;
  getImportBatchStatus: (batchId: string) => ImportBatchStatus | null;
  getImportBatchOwnerId: (batchId: string) => string | null;
  purgeExpiredImportBatches: () => number;
  getMetaValue: (key: string) => string | null;
  setMetaValue: (key: string, value: string) => void;
  appendAuditEvent: (auditContext: AuditWriteContext) => Promise<void>;
  close: () => void;
}

/**
 * Single-File ACID SQLite Persistence Engine powered by Node 22 built-in `node:sqlite` (`DatabaseSync`).
 *
 * Design guarantees:
 *  - Zero native C++ build dependencies (portable across Windows desktop PCs and Linux containers).
 *  - Transactional writes (`BEGIN IMMEDIATE ... COMMIT`) with dirty-entity diffing so single edits
 *    touch only the modified entity row, metadata row, and audit log row.
 *  - Automatic one-time zero-loss migration from legacy `gmao_state.json` + `gmao_audit.jsonl`.
 *  - Network-share safety: automatically switches from `WAL` to `DELETE` + `synchronous=FULL` when
 *    pointed at a UNC SMB path (`\\server\share\...`), preventing WAL shared-memory corruption.
 *  - Consistent online hot backups via `VACUUM INTO` with automatic snapshot retention pruning.
 */
export function createSqliteStateStore(params: {
  dbFile: string;
  legacyStateFile?: string;
  legacyAuditFile?: string;
  initialState?: Record<string, unknown>;
  journalMode?: SqliteJournalMode;
  onStatePersisted?: (eventPayload: Record<string, unknown>) => void;
}): SqliteStateStore {
  const resolvedDbFile = path.resolve(params.dbFile);
  const dbParentDir = path.dirname(resolvedDbFile);
  if (!fs.existsSync(dbParentDir)) {
    fs.mkdirSync(dbParentDir, { recursive: true });
  }

  const networkPath = isUncNetworkPath(params.dbFile);
  const requestedMode =
    params.journalMode ||
    (String(process.env.GMAO_SQLITE_JOURNAL_MODE || '').toUpperCase() === 'DELETE'
      ? 'DELETE'
      : 'WAL');
  const effectiveJournalMode: SqliteJournalMode = networkPath ? 'DELETE' : requestedMode;

  if (networkPath) {
    serverLogger.warn(
      `[SQLite] UNC/SMB network path detected (${params.dbFile}). Switching to journal_mode=DELETE & synchronous=FULL. For multi-PC Wi-Fi LAN usage, run 1 Host PC locally and connect other PCs/phones over HTTP LAN.`
    );
  }

  const db = new DatabaseSync(resolvedDbFile);
  let isClosed = false;

  db.exec('PRAGMA busy_timeout = 5000;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(`PRAGMA journal_mode = ${effectiveJournalMode};`);
  db.exec(
    effectiveJournalMode === 'WAL' ? 'PRAGMA synchronous = NORMAL;' : 'PRAGMA synchronous = FULL;'
  );

  db.exec(`
    CREATE TABLE IF NOT EXISTS gmao_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gmao_entities (
      entity_key TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      item_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gmao_audit_log (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      version INTEGER NOT NULL,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      entity TEXT NOT NULL,
      summary TEXT NOT NULL,
      previous_hash TEXT NOT NULL DEFAULT '',
      current_hash TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_gmao_audit_version_seq
      ON gmao_audit_log (version DESC, seq DESC);
    CREATE TABLE IF NOT EXISTS gmao_import_batches (
      batch_id TEXT PRIMARY KEY,
      entity_key TEXT NOT NULL,
      mode TEXT NOT NULL CHECK (mode IN ('MERGE', 'REPLACE')),
      actor TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('OPEN', 'COMMITTED', 'ABORTED')),
      row_count INTEGER NOT NULL DEFAULT 0,
      chunk_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      committed_version INTEGER
    );
    CREATE TABLE IF NOT EXISTS gmao_import_chunks (
      batch_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      row_count INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (batch_id, chunk_index),
      FOREIGN KEY (batch_id) REFERENCES gmao_import_batches(batch_id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS gmao_import_staging_rows (
      batch_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      row_ordinal INTEGER NOT NULL,
      payload_json TEXT NOT NULL,
      PRIMARY KEY (batch_id, chunk_index, row_ordinal),
      FOREIGN KEY (batch_id) REFERENCES gmao_import_batches(batch_id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_gmao_import_batches_status_exp
      ON gmao_import_batches (status, expires_at);
    CREATE TABLE IF NOT EXISTS gmao_field_ledger_envelopes (
      envelope_id TEXT PRIMARY KEY,
      ingested_at TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      governance_mode TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'FIELD_LEDGER',
      operator_name TEXT NOT NULL DEFAULT '',
      summary_json TEXT NOT NULL,
      state_version INTEGER NOT NULL DEFAULT 1
    );
    CREATE INDEX IF NOT EXISTS idx_gmao_fl_envelopes_ingested_at
      ON gmao_field_ledger_envelopes (ingested_at DESC, envelope_id DESC);
  `);

  // Idempotent additive migration for pre-existing SQLite DBs created before hash chaining
  const auditCols = new Set(
    (db.prepare('PRAGMA table_info(gmao_audit_log)').all() as Array<{ name?: string }>).map((c) =>
      String(c.name || '')
    )
  );
  if (!auditCols.has('previous_hash')) {
    db.exec("ALTER TABLE gmao_audit_log ADD COLUMN previous_hash TEXT NOT NULL DEFAULT '';");
  }
  if (!auditCols.has('current_hash')) {
    db.exec("ALTER TABLE gmao_audit_log ADD COLUMN current_hash TEXT NOT NULL DEFAULT '';");
  }

  const upsertMetaStmt = db.prepare(`
    INSERT INTO gmao_meta (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  const selectMetaStmt = db.prepare('SELECT key, value FROM gmao_meta');
  const selectMetaByKeyStmt = db.prepare('SELECT value FROM gmao_meta WHERE key = ?');
  const upsertEntityStmt = db.prepare(`
    INSERT INTO gmao_entities (entity_key, payload_json, item_count, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(entity_key) DO UPDATE SET
      payload_json = excluded.payload_json,
      item_count = excluded.item_count,
      updated_at = excluded.updated_at
  `);
  const selectEntitiesStmt = db.prepare('SELECT entity_key, payload_json FROM gmao_entities');
  const countEntitiesStmt = db.prepare('SELECT COUNT(*) AS cnt FROM gmao_entities');
  const insertAuditStmt = db.prepare(`
    INSERT INTO gmao_audit_log (
      id, timestamp, version, actor, action, entity, summary, previous_hash, current_hash
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const selectRecentAuditStmt = db.prepare(`
    SELECT id, timestamp, version, actor, action, entity, summary, previous_hash, current_hash
    FROM gmao_audit_log
    ORDER BY seq DESC
    LIMIT ?
  `);
  const selectAllAuditForVerifyStmt = db.prepare(`
    SELECT id, timestamp, version, actor, action, entity, summary, previous_hash, current_hash
    FROM gmao_audit_log
    ORDER BY seq ASC
  `);
  const selectLatestAuditHashStmt = db.prepare(`
    SELECT current_hash
    FROM gmao_audit_log
    WHERE current_hash <> ''
    ORDER BY seq DESC
    LIMIT 1
  `);
  const countAuditStmt = db.prepare('SELECT COUNT(*) AS cnt FROM gmao_audit_log');

  // Parameterized statements for O(1) indexed Field-Ledger envelope registry
  const insertFieldLedgerEnvelopeStmt = db.prepare(`
    INSERT INTO gmao_field_ledger_envelopes (
      envelope_id, ingested_at, actor_id, actor_name, actor_role,
      governance_mode, source, operator_name, summary_json, state_version
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertFieldLedgerEnvelopeIgnoreStmt = db.prepare(`
    INSERT OR IGNORE INTO gmao_field_ledger_envelopes (
      envelope_id, ingested_at, actor_id, actor_name, actor_role,
      governance_mode, source, operator_name, summary_json, state_version
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const existsFieldLedgerEnvelopeStmt = db.prepare(
    'SELECT 1 AS found FROM gmao_field_ledger_envelopes WHERE envelope_id = ? LIMIT 1'
  );
  const selectFieldLedgerEnvelopeByIdStmt = db.prepare(`
    SELECT envelope_id, ingested_at, actor_id, actor_name, actor_role,
           governance_mode, source, operator_name, summary_json, state_version
    FROM gmao_field_ledger_envelopes
    WHERE envelope_id = ?
    LIMIT 1
  `);
  const selectRecentFieldLedgerEnvelopesStmt = db.prepare(`
    SELECT envelope_id, ingested_at, actor_id, actor_name, actor_role,
           governance_mode, source, operator_name, summary_json, state_version
    FROM gmao_field_ledger_envelopes
    ORDER BY ingested_at DESC, envelope_id DESC
    LIMIT ?
  `);
  const countFieldLedgerEnvelopesStmt = db.prepare(
    'SELECT COUNT(*) AS cnt FROM gmao_field_ledger_envelopes'
  );

  // Parameterized statements for streaming batch staging engine
  const insertImportBatchStmt = db.prepare(`
    INSERT INTO gmao_import_batches (
      batch_id, entity_key, mode, actor, actor_id, status, row_count, chunk_count,
      created_at, updated_at, expires_at, committed_version
    )
    VALUES (?, ?, ?, ?, ?, 'OPEN', 0, 0, ?, ?, ?, NULL)
  `);
  const selectImportBatchStmt = db.prepare(`
    SELECT batch_id, entity_key, mode, actor, actor_id, status, row_count, chunk_count,
           created_at, updated_at, expires_at, committed_version
    FROM gmao_import_batches
    WHERE batch_id = ?
  `);
  const countOpenImportBatchesStmt = db.prepare(`
    SELECT COUNT(*) AS cnt FROM gmao_import_batches WHERE status = 'OPEN'
  `);
  const selectImportChunkStmt = db.prepare(`
    SELECT row_count FROM gmao_import_chunks WHERE batch_id = ? AND chunk_index = ?
  `);
  const insertImportChunkStmt = db.prepare(`
    INSERT INTO gmao_import_chunks (batch_id, chunk_index, row_count, created_at)
    VALUES (?, ?, ?, ?)
  `);
  const insertStagingRowStmt = db.prepare(`
    INSERT INTO gmao_import_staging_rows (batch_id, chunk_index, row_ordinal, payload_json)
    VALUES (?, ?, ?, ?)
  `);
  const updateBatchCountersStmt = db.prepare(`
    UPDATE gmao_import_batches
    SET row_count = ?, chunk_count = ?, updated_at = ?
    WHERE batch_id = ?
  `);
  const markBatchCommittedStmt = db.prepare(`
    UPDATE gmao_import_batches
    SET status = 'COMMITTED', committed_version = ?, updated_at = ?
    WHERE batch_id = ?
  `);
  const markBatchAbortedStmt = db.prepare(`
    UPDATE gmao_import_batches
    SET status = 'ABORTED', updated_at = ?
    WHERE batch_id = ?
  `);
  const selectStagingPageStmt = db.prepare(`
    SELECT payload_json
    FROM gmao_import_staging_rows
    WHERE batch_id = ?
    ORDER BY chunk_index ASC, row_ordinal ASC
    LIMIT ? OFFSET ?
  `);
  const deleteStagingRowsForBatchStmt = db.prepare(`
    DELETE FROM gmao_import_staging_rows WHERE batch_id = ?
  `);
  const deleteChunksForBatchStmt = db.prepare(`
    DELETE FROM gmao_import_chunks WHERE batch_id = ?
  `);
  const deleteExpiredOpenBatchesStmt = db.prepare(`
    DELETE FROM gmao_import_batches WHERE status = 'OPEN' AND expires_at < ?
  `);

  let lastAuditHash: string = (() => {
    const latestRow = selectLatestAuditHashStmt.get() as { current_hash?: string } | undefined;
    const h = typeof latestRow?.current_hash === 'string' ? latestRow.current_hash.trim() : '';
    return h || AUDIT_CHAIN_GENESIS_HASH;
  })();

  const lastPersistedJsonByEntity = new Map<string, string>();
  let migratedFromJsonAt: string | null = null;
  let dbState: GmaoDbState;

  if (params.initialState && typeof params.initialState === 'object') {
    dbState = hydrateInitialDbState({
      stateFile: '',
      initialState: params.initialState,
    });
  } else {
    const rowCountRow = countEntitiesStmt.get() as { cnt?: number } | undefined;
    const existingEntityCount = Number(rowCountRow?.cnt || 0);

    if (existingEntityCount > 0) {
      dbState = createDefaultState();
      const stateMap: Record<string, unknown> = dbState;
      const metaRows = selectMetaStmt.all() as Array<{ key: string; value: string }>;
      for (const row of metaRows) {
        if (row.key === 'state_version') {
          const parsedVersion = Number(row.value);
          if (Number.isFinite(parsedVersion) && parsedVersion >= 1) {
            dbState.version = Math.floor(parsedVersion);
          }
        } else if (row.key === 'updated_at' && row.value) {
          dbState.updatedAt = row.value;
        } else if (row.key === 'migrated_from_json_at' && row.value) {
          migratedFromJsonAt = row.value;
        }
      }

      const entityRows = selectEntitiesStmt.all() as Array<{
        entity_key: string;
        payload_json: string;
      }>;
      const allowedSet = new Set<string>(ALLOWED_ENTITIES);
      for (const row of entityRows) {
        if (!allowedSet.has(row.entity_key)) continue;
        try {
          const parsed: unknown = JSON.parse(row.payload_json);
          if (OBJECT_ENTITY_SET.has(row.entity_key)) {
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              stateMap[row.entity_key] = parsed;
              lastPersistedJsonByEntity.set(row.entity_key, row.payload_json);
            }
          } else if (Array.isArray(parsed)) {
            stateMap[row.entity_key] = parsed;
            lastPersistedJsonByEntity.set(row.entity_key, row.payload_json);
          }
        } catch (err) {
          serverLogger.error(`[SQLite] Failed to parse entity '${row.entity_key}':`, err);
        }
      }
    } else if (params.legacyStateFile && fs.existsSync(params.legacyStateFile)) {
      // Automatic one-time migration from legacy gmao_state.json (+ optional gmao_audit.jsonl)
      dbState = hydrateInitialDbState({ stateFile: params.legacyStateFile });
      const migratedAt = new Date().toISOString();
      const legacyAuditEntries = params.legacyAuditFile
        ? readLegacyAuditJsonlForMigration(params.legacyAuditFile)
        : [];

      db.exec('BEGIN IMMEDIATE');
      try {
        for (const key of ALLOWED_ENTITIES) {
          const val = dbState[key];
          const serialized = JSON.stringify(val ?? (OBJECT_ENTITY_SET.has(key) ? {} : []));
          upsertEntityStmt.run(key, serialized, getEntityItemCount(key, val), dbState.updatedAt);
          lastPersistedJsonByEntity.set(key, serialized);
        }
        upsertMetaStmt.run('schema_version', String(SQLITE_SCHEMA_VERSION));
        upsertMetaStmt.run('state_version', String(dbState.version));
        upsertMetaStmt.run('updated_at', dbState.updatedAt);
        upsertMetaStmt.run('migrated_from_json_at', migratedAt);

        let migChainHash = lastAuditHash;
        for (const entry of legacyAuditEntries) {
          const chained = createChainedServerAuditEntry(entry, migChainHash);
          insertAuditStmt.run(
            chained.id,
            chained.timestamp,
            chained.version,
            chained.actor,
            chained.action,
            chained.entity,
            chained.summary,
            chained.previous_hash,
            chained.current_hash
          );
          migChainHash = chained.current_hash;
        }
        db.exec('COMMIT');
        lastAuditHash = migChainHash;
        migratedFromJsonAt = migratedAt;
        serverLogger.info(
          `[SQLite] Migrated legacy JSON state (${params.legacyStateFile}, v${dbState.version}, ${legacyAuditEntries.length} audit entries) into ${resolvedDbFile}`
        );
      } catch (err) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore rollback error
        }
        serverLogger.error('[SQLite] Legacy JSON migration failed:', err);
        throw err;
      }
    } else {
      dbState = createDefaultState();
      upsertMetaStmt.run('schema_version', String(SQLITE_SCHEMA_VERSION));
      upsertMetaStmt.run('state_version', String(dbState.version));
      upsertMetaStmt.run('updated_at', dbState.updatedAt);
    }
  }

  // Idempotent additive backfill: index any legacy FIELD_LEDGER_RETURN_INGESTED events
  // from dbState.auditEvents without deleting them (keeps legacy history readable).
  const backfillLegacyFieldLedgerEnvelopes = (): number => {
    const legacyAudit = Array.isArray(dbState.auditEvents) ? dbState.auditEvents : [];
    if (legacyAudit.length === 0) return 0;

    const toInsert: Array<FieldLedgerEnvelopeInsertInput & { stateVersion: number }> = [];
    for (const rawEv of legacyAudit) {
      if (!rawEv || typeof rawEv !== 'object') continue;
      const ev = rawEv as Record<string, unknown>;
      if (String(ev.actionType || '') !== 'FIELD_LEDGER_RETURN_INGESTED') continue;
      const meta =
        ev.meta && typeof ev.meta === 'object' && !Array.isArray(ev.meta)
          ? (ev.meta as Record<string, unknown>)
          : undefined;
      const envelopeId = String(ev.entityId || meta?.envelopeId || '').trim().slice(0, 200);
      if (!envelopeId) continue;

      const sanitizedSummary = sanitizePlainRecord(ev.after);
      toInsert.push({
        envelopeId,
        ingestedAt: String(ev.ts || dbState.updatedAt || new Date().toISOString()).slice(0, 64),
        actorId: String(ev.actorId || '').trim().slice(0, 120),
        actorName: String(ev.actorName || '').trim().slice(0, 160),
        actorRole: String(ev.actorRole || '').trim().slice(0, 64),
        governanceMode: String(meta?.governanceMode || '').trim().slice(0, 64),
        source: String(meta?.source || 'FIELD_LEDGER').trim().slice(0, 64) || 'FIELD_LEDGER',
        operatorName: String(meta?.operatorName || ev.actorName || '').trim().slice(0, 160),
        summary: sanitizedSummary,
        stateVersion:
          typeof dbState.version === 'number' && Number.isFinite(dbState.version)
            ? Math.floor(dbState.version)
            : 1,
      });
    }

    if (toInsert.length === 0) return 0;

    let inserted = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const row of toInsert) {
        const res = insertFieldLedgerEnvelopeIgnoreStmt.run(
          row.envelopeId,
          row.ingestedAt,
          row.actorId,
          row.actorName,
          row.actorRole,
          row.governanceMode,
          row.source,
          row.operatorName,
          JSON.stringify(row.summary),
          row.stateVersion
        );
        inserted += Number(res.changes || 0);
      }
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      serverLogger.warn('[SQLite] Legacy field-ledger envelope backfill failed:', err);
      return 0;
    }

    if (inserted > 0) {
      serverLogger.info(
        `[SQLite] Indexed ${inserted} legacy Field-Ledger envelope(s) from auditEvents into gmao_field_ledger_envelopes.`
      );
    }
    return inserted;
  };

  backfillLegacyFieldLedgerEnvelopes();

  let writeQueue: Promise<void> = Promise.resolve();

  const persistState = (
    auditContext?: AuditWriteContext,
    rollbackState?: () => void,
    txHooks?: PersistStateTransactionHooks
  ): Promise<void> => {
    const writeTask = writeQueue.then(async () => {
      if (isClosed) {
        if (rollbackState) {
          try {
            rollbackState();
          } catch {
            // ignore
          }
        }
        throw new Error('SQLite database connection is closed.');
      }

      const prevVersion = typeof dbState.version === 'number' ? dbState.version : 1;
      const prevUpdatedAt = dbState.updatedAt;
      const currentVersion = prevVersion + 1;
      const currentUpdatedAt = new Date().toISOString();
      dbState.version = currentVersion;
      dbState.updatedAt = currentUpdatedAt;

      const changedEntities: Array<{ key: string; json: string; count: number }> = [];
      for (const key of ALLOWED_ENTITIES) {
        const val = dbState[key] ?? (OBJECT_ENTITY_SET.has(key) ? {} : []);
        const serialized = JSON.stringify(val);
        if (lastPersistedJsonByEntity.get(key) !== serialized) {
          changedEntities.push({
            key,
            json: serialized,
            count: getEntityItemCount(key, val),
          });
        }
      }

      const auditRow = auditContext
        ? createChainedServerAuditEntry(
            {
              id: `aud_${Date.now()}_${randomUUID().slice(0, 8)}`,
              timestamp: currentUpdatedAt,
              version: currentVersion,
              actor: auditContext.actor || 'system',
              action: auditContext.action,
              entity: auditContext.entity,
              summary: auditContext.summary || '',
            },
            lastAuditHash
          )
        : null;

      const envelopeHook = txHooks?.fieldLedgerEnvelope;
      const sanitizedEnvelope = envelopeHook
        ? {
            envelopeId: String(envelopeHook.envelopeId || '').trim().slice(0, 200),
            ingestedAt: String(envelopeHook.ingestedAt || currentUpdatedAt).slice(0, 64),
            actorId: String(envelopeHook.actorId || '').trim().slice(0, 120),
            actorName: String(envelopeHook.actorName || '').trim().slice(0, 160),
            actorRole: String(envelopeHook.actorRole || '').trim().slice(0, 64),
            governanceMode: String(envelopeHook.governanceMode || '').trim().slice(0, 64),
            source:
              String(envelopeHook.source || 'FIELD_LEDGER').trim().slice(0, 64) || 'FIELD_LEDGER',
            operatorName: String(envelopeHook.operatorName || '').trim().slice(0, 160),
            summaryJson: JSON.stringify(
              envelopeHook.summary ? sanitizePlainValue(envelopeHook.summary) : null
            ),
          }
        : null;

      if (sanitizedEnvelope && !sanitizedEnvelope.envelopeId) {
        if (dbState.version === currentVersion) {
          dbState.version = prevVersion;
          dbState.updatedAt = prevUpdatedAt;
        }
        if (rollbackState) {
          try {
            rollbackState();
          } catch {
            // ignore
          }
        }
        throw new Error('Field-Ledger envelopeId must not be empty.');
      }

      let inTx = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        inTx = true;

        for (const item of changedEntities) {
          upsertEntityStmt.run(item.key, item.json, item.count, currentUpdatedAt);
        }

        if (sanitizedEnvelope) {
          insertFieldLedgerEnvelopeStmt.run(
            sanitizedEnvelope.envelopeId,
            sanitizedEnvelope.ingestedAt,
            sanitizedEnvelope.actorId,
            sanitizedEnvelope.actorName,
            sanitizedEnvelope.actorRole,
            sanitizedEnvelope.governanceMode,
            sanitizedEnvelope.source,
            sanitizedEnvelope.operatorName,
            sanitizedEnvelope.summaryJson,
            currentVersion
          );
        }

        upsertMetaStmt.run('schema_version', String(SQLITE_SCHEMA_VERSION));
        upsertMetaStmt.run('state_version', String(currentVersion));
        upsertMetaStmt.run('updated_at', currentUpdatedAt);

        if (auditRow) {
          insertAuditStmt.run(
            auditRow.id,
            auditRow.timestamp,
            auditRow.version,
            auditRow.actor,
            auditRow.action,
            auditRow.entity,
            auditRow.summary,
            auditRow.previous_hash,
            auditRow.current_hash
          );
        }

        db.exec('COMMIT');
        inTx = false;

        if (auditRow) {
          lastAuditHash = auditRow.current_hash;
        }

        for (const item of changedEntities) {
          lastPersistedJsonByEntity.set(item.key, item.json);
        }

        params.onStatePersisted?.({
          type: 'STATE_UPDATED',
          version: currentVersion,
          updatedAt: currentUpdatedAt,
          actor: auditContext?.actor || 'system',
          action: auditContext?.action || 'SYNC_STATE',
          entity: auditContext?.entity || 'state',
        });
      } catch (err) {
        if (inTx) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore rollback error
          }
        }
        if (dbState.version === currentVersion) {
          dbState.version = prevVersion;
          dbState.updatedAt = prevUpdatedAt;
        }
        if (rollbackState) {
          try {
            rollbackState();
          } catch {
            // ignore rollback error
          }
        }
        serverLogger.error('[SQLite] Failed to persist state transaction:', err);
        throw err;
      }
    });

    writeQueue = writeTask.catch(() => undefined);
    return writeTask;
  };

  const readRecentAuditEntries = async (limit: number): Promise<Record<string, unknown>[]> => {
    if (isClosed) return [];
    const safeLimit = Math.min(Math.max(1, Math.floor(limit) || 100), 500);
    const rows = selectRecentAuditStmt.all(safeLimit) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      id: String(row.id || ''),
      timestamp: String(row.timestamp || ''),
      version: Number(row.version || 1),
      actor: String(row.actor || 'system'),
      action: String(row.action || ''),
      entity: String(row.entity || ''),
      summary: String(row.summary || ''),
      ...(typeof row.previous_hash === 'string' && row.previous_hash
        ? { previous_hash: row.previous_hash }
        : {}),
      ...(typeof row.current_hash === 'string' && row.current_hash
        ? { current_hash: row.current_hash }
        : {}),
    }));
  };

  const verifyAuditIntegrity = (): AuditChainVerificationResult => {
    if (isClosed) {
      return {
        status: 'EMPTY',
        isCryptographicallyVerified: false,
        isValid: true,
        checkedCount: 0,
        legacyUnchainedCount: 0,
        latestHash: lastAuditHash,
      };
    }
    const rows = selectAllAuditForVerifyStmt.all() as Array<Partial<ChainedServerAuditRecord>>;
    return verifyServerAuditChain(rows);
  };

  const createHotBackup = (
    backupDir: string,
    maxBackups = 10
  ): Promise<SqliteBackupResult> => {
    const task = writeQueue.then(async (): Promise<SqliteBackupResult> => {
      if (isClosed) {
        throw new Error('Cannot back up a closed SQLite database.');
      }
      const resolvedBackupDir = path.resolve(backupDir);
      if (!fs.existsSync(resolvedBackupDir)) {
        fs.mkdirSync(resolvedBackupDir, { recursive: true });
      }

      // Ensure at least the current state is materialized in the DB before VACUUM INTO
      if (lastPersistedJsonByEntity.size === 0) {
        db.exec('BEGIN IMMEDIATE');
        try {
          for (const key of ALLOWED_ENTITIES) {
            const val = dbState[key] ?? (OBJECT_ENTITY_SET.has(key) ? {} : []);
            const serialized = JSON.stringify(val);
            upsertEntityStmt.run(key, serialized, getEntityItemCount(key, val), dbState.updatedAt);
            lastPersistedJsonByEntity.set(key, serialized);
          }
          upsertMetaStmt.run('schema_version', String(SQLITE_SCHEMA_VERSION));
          upsertMetaStmt.run('state_version', String(dbState.version));
          upsertMetaStmt.run('updated_at', dbState.updatedAt);
          db.exec('COMMIT');
        } catch (err) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore
          }
          throw err;
        }
      }

      const now = new Date();
      const stamp = now.toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
      const fileName = `ciob_gmao_${stamp}_v${dbState.version}_${randomBytesHex(3)}.db`;
      const targetFile = path.resolve(resolvedBackupDir, fileName);

      if (!targetFile.startsWith(resolvedBackupDir + path.sep)) {
        throw new Error('Invalid backup target path.');
      }

      const escapedPath = targetFile.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escapedPath}'`);

      // Verify the newly created hot backup is non-empty and structurally intact BEFORE pruning older backups
      const backupSizeBytes = safeFileSize(targetFile);
      if (backupSizeBytes <= 0) {
        try {
          if (fs.existsSync(targetFile)) fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup failure
        }
        throw new Error('SQLite hot backup produced an empty file; existing backups preserved.');
      }

      let verifyDb: DatabaseSync | null = null;
      try {
        verifyDb = new DatabaseSync(targetFile, { readOnly: true });
        const checkRow = verifyDb.prepare('PRAGMA quick_check(1);').get() as
          | Record<string, unknown>
          | undefined;
        const checkResult = String(checkRow?.quick_check ?? Object.values(checkRow || {})[0] ?? '')
          .trim()
          .toLowerCase();
        if (checkResult !== 'ok') {
          throw new Error(`SQLite backup quick_check failed (${checkResult || 'unknown'})`);
        }
      } catch (verifyErr) {
        try {
          verifyDb?.close();
        } catch {
          // ignore close error
        }
        verifyDb = null;
        try {
          if (fs.existsSync(targetFile)) fs.unlinkSync(targetFile);
        } catch {
          // ignore cleanup error
        }
        throw verifyErr;
      } finally {
        try {
          verifyDb?.close();
        } catch {
          // ignore close error
        }
      }

      const safeRetention = Math.min(Math.max(1, Math.floor(maxBackups) || 10), 100);
      const existingBackups = listBackupFiles(resolvedBackupDir).sort((a, b) => {
        if (a.name === fileName && b.name !== fileName) return -1;
        if (b.name === fileName && a.name !== fileName) return 1;
        return b.mtimeMs - a.mtimeMs || b.name.localeCompare(a.name);
      });

      for (const stale of existingBackups.slice(safeRetention)) {
        try {
          fs.unlinkSync(stale.full);
        } catch {
          // ignore cleanup failure on locked old backup
        }
      }

      const retainedBackups = Math.min(existingBackups.length, safeRetention);

      return {
        backupFile: targetFile,
        fileName,
        sizeBytes: backupSizeBytes,
        version: dbState.version,
        createdAt: now.toISOString(),
        retainedBackups,
      };
    });

    writeQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };

  const getStorageInfo = (backupDir: string): SqliteStorageInfo => {
    let entityCount = 0;
    let auditCount = 0;
    if (!isClosed) {
      try {
        entityCount = Number((countEntitiesStmt.get() as { cnt?: number } | undefined)?.cnt || 0);
        auditCount = Number((countAuditStmt.get() as { cnt?: number } | undefined)?.cnt || 0);
      } catch {
        // ignore if read fails on closing handle
      }
    }
    const backups = listBackupFiles(backupDir);
    const recentBackups: SqliteBackupFileSummary[] = backups.slice(0, 10).map((b) => ({
      fileName: b.name,
      sizeBytes: b.sizeBytes,
      createdAt: new Date(b.mtimeMs || Date.now()).toISOString(),
    }));
    return {
      engine: 'sqlite',
      dbFile: resolvedDbFile,
      journalMode: effectiveJournalMode,
      schemaVersion: SQLITE_SCHEMA_VERSION,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      sizeBytes: safeFileSize(resolvedDbFile),
      walSizeBytes: safeFileSize(`${resolvedDbFile}-wal`),
      entityCount,
      auditCount,
      backupsCount: backups.length,
      recentBackups,
      migratedFromJsonAt,
      isNetworkPath: networkPath,
    };
  };

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    try {
      if (effectiveJournalMode === 'WAL') {
        db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      }
    } catch {
      // ignore checkpoint error on shutdown
    }
    try {
      db.close();
    } catch {
      // ignore close error
    }
  };

  interface RawImportBatchRow {
    batch_id: string;
    entity_key: string;
    mode: string;
    actor: string;
    actor_id: string;
    status: string;
    row_count: number;
    chunk_count: number;
    created_at: string;
    updated_at: string;
    expires_at: string;
    committed_version: number | null;
  }

  const mapBatchRow = (row: RawImportBatchRow): ImportBatchStatus => ({
    batchId: String(row.batch_id),
    entity: String(row.entity_key),
    mode: row.mode === 'REPLACE' ? 'REPLACE' : 'MERGE',
    status: row.status as ImportBatchLifecycleStatus,
    rowCount: Number(row.row_count || 0),
    chunkCount: Number(row.chunk_count || 0),
    actor: String(row.actor || 'system'),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    expiresAt: String(row.expires_at),
    committedVersion:
      row.committed_version === null || row.committed_version === undefined
        ? null
        : Number(row.committed_version),
  });

  const assertDbOpen = () => {
    if (isClosed) {
      throw new ImportStreamError('DB_CLOSED', 503, 'SQLite database connection is closed.');
    }
  };

  const purgeExpiredImportBatches = (): number => {
    if (isClosed) return 0;
    const nowIso = new Date().toISOString();
    const res = deleteExpiredOpenBatchesStmt.run(nowIso);
    return Number(res.changes || 0);
  };

  const getImportBatchRow = (batchId: string): RawImportBatchRow | null => {
    assertDbOpen();
    const cleanId = String(batchId || '').trim();
    if (!cleanId) return null;
    const row = selectImportBatchStmt.get(cleanId) as unknown as RawImportBatchRow | undefined;
    return row ?? null;
  };

  const getImportBatchStatus = (batchId: string): ImportBatchStatus | null => {
    const row = getImportBatchRow(batchId);
    return row ? mapBatchRow(row) : null;
  };

  const getImportBatchOwnerId = (batchId: string): string | null => {
    const row = getImportBatchRow(batchId);
    return row ? String(row.actor_id || '') : null;
  };

  const assertBatchOwnership = (row: RawImportBatchRow, actorId: string, isAdmin?: boolean) => {
    if (isAdmin) return;
    if (row.actor_id !== String(actorId || '').trim()) {
      throw new ImportStreamError(
        'BATCH_FORBIDDEN',
        403,
        'Only the batch owner or an ADMIN can mutate this import batch.'
      );
    }
  };

  const startImportBatch = (input: {
    entity: string;
    mode: StreamImportMode;
    actor: string;
    actorId: string;
    ttlMs?: number;
  }): ImportBatchStatus => {
    assertDbOpen();
    purgeExpiredImportBatches();

    const entity = String(input.entity || '').trim();
    if (!ALLOWED_ENTITY_SET.has(entity)) {
      throw new ImportStreamError('ENTITY_FORBIDDEN', 403, `Entity '${entity}' is not allowed.`);
    }
    if (FORBIDDEN_STREAM_IMPORT_ENTITIES.has(entity)) {
      throw new ImportStreamError(
        'ENTITY_STREAM_PROTECTED',
        403,
        `Entity '${entity}' cannot be bulk-imported via the streaming staging endpoint.`
      );
    }
    if (OBJECT_ENTITY_SET.has(entity)) {
      throw new ImportStreamError(
        'ENTITY_NOT_COLLECTION',
        400,
        `Entity '${entity}' is a dictionary object, not a row collection.`
      );
    }

    const mode: StreamImportMode = input.mode === 'REPLACE' ? 'REPLACE' : 'MERGE';
    const openCount = Number(
      (countOpenImportBatchesStmt.get() as { cnt?: number } | undefined)?.cnt || 0
    );
    if (openCount >= MAX_OPEN_IMPORT_BATCHES) {
      throw new ImportStreamError(
        'TOO_MANY_OPEN_BATCHES',
        429,
        `Maximum concurrent open import batches reached (${MAX_OPEN_IMPORT_BATCHES}). Commit or abort an existing batch first.`
      );
    }

    const batchId = `imp_${randomUUID()}`;
    const now = Date.now();
    const safeTtlMs = Math.min(
      Math.max(60_000, Math.floor(input.ttlMs ?? IMPORT_BATCH_TTL_MS)),
      2 * 60 * 60 * 1000
    );
    const createdAt = new Date(now).toISOString();
    const expiresAt = new Date(now + safeTtlMs).toISOString();
    const safeActor = String(input.actor || 'system').trim().slice(0, 120) || 'system';
    const safeActorId = String(input.actorId || safeActor).trim().slice(0, 120) || 'system';

    insertImportBatchStmt.run(
      batchId,
      entity,
      mode,
      safeActor,
      safeActorId,
      createdAt,
      createdAt,
      expiresAt
    );

    const created = getImportBatchRow(batchId);
    if (!created) {
      throw new ImportStreamError('BATCH_CREATE_FAILED', 500, 'Failed to initialize import batch.');
    }
    return mapBatchRow(created);
  };

  const appendImportChunk = (input: {
    batchId: string;
    chunkIndex: number;
    rows: ServerRecord[];
    actorId: string;
    isAdmin?: boolean;
  }): ImportChunkAppendResult => {
    assertDbOpen();
    purgeExpiredImportBatches();

    const chunkIndex = Math.floor(Number(input.chunkIndex));
    if (!Number.isFinite(chunkIndex) || chunkIndex < 0 || chunkIndex > 1_000_000) {
      throw new ImportStreamError(
        'INVALID_CHUNK_INDEX',
        400,
        'chunkIndex must be a non-negative integer.'
      );
    }
    if (!Array.isArray(input.rows)) {
      throw new ImportStreamError('INVALID_ROWS', 400, 'rows must be an array of JSON objects.');
    }
    if (input.rows.length > MAX_IMPORT_CHUNK_ROWS) {
      throw new ImportStreamError(
        'CHUNK_TOO_LARGE',
        413,
        `Chunk exceeds maximum allowed row count (${MAX_IMPORT_CHUNK_ROWS}).`
      );
    }

    const row = getImportBatchRow(input.batchId);
    if (!row) {
      throw new ImportStreamError('BATCH_NOT_FOUND', 404, 'Import batch not found or expired.');
    }
    assertBatchOwnership(row, input.actorId, input.isAdmin);
    if (row.status !== 'OPEN') {
      throw new ImportStreamError(
        'BATCH_NOT_OPEN',
        409,
        `Import batch is already ${row.status} and cannot accept chunks.`
      );
    }
    if (row.expires_at < new Date().toISOString()) {
      throw new ImportStreamError('BATCH_EXPIRED', 410, 'Import batch has expired.');
    }

    // Idempotent duplicate chunk detection
    const existingChunk = selectImportChunkStmt.get(row.batch_id, chunkIndex) as
      | { row_count?: number }
      | undefined;
    if (existingChunk) {
      return {
        batchId: row.batch_id,
        chunkIndex,
        acceptedRows: Number(existingChunk.row_count || 0),
        duplicateChunk: true,
        totalRows: Number(row.row_count || 0),
        totalChunks: Number(row.chunk_count || 0),
      };
    }

    if (Number(row.row_count || 0) + input.rows.length > MAX_IMPORT_BATCH_ROWS) {
      throw new ImportStreamError(
        'BATCH_ROW_LIMIT',
        413,
        `Batch exceeds maximum allowed total rows (${MAX_IMPORT_BATCH_ROWS}).`
      );
    }

    const sanitizedRows: string[] = [];
    for (let i = 0; i < input.rows.length; i += 1) {
      const clean = sanitizePlainRecord(input.rows[i]);
      if (!clean) {
        throw new ImportStreamError(
          'INVALID_ROW_OBJECT',
          400,
          `Row ${i} in chunk ${chunkIndex} must be a JSON object.`
        );
      }
      sanitizedRows.push(JSON.stringify(clean));
    }

    const nowIso = new Date().toISOString();
    const nextTotalRows = Number(row.row_count || 0) + sanitizedRows.length;
    const nextTotalChunks = Number(row.chunk_count || 0) + 1;

    let inTx = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      insertImportChunkStmt.run(row.batch_id, chunkIndex, sanitizedRows.length, nowIso);
      for (let i = 0; i < sanitizedRows.length; i += 1) {
        insertStagingRowStmt.run(row.batch_id, chunkIndex, i, sanitizedRows[i]!);
      }
      updateBatchCountersStmt.run(nextTotalRows, nextTotalChunks, nowIso, row.batch_id);
      db.exec('COMMIT');
      inTx = false;
    } catch (err) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
      }
      // Handle rare concurrent identical chunk replay gracefully via PRIMARY KEY conflict
      const recheck = selectImportChunkStmt.get(row.batch_id, chunkIndex) as
        | { row_count?: number }
        | undefined;
      if (recheck) {
        const refreshed = getImportBatchRow(row.batch_id);
        return {
          batchId: row.batch_id,
          chunkIndex,
          acceptedRows: Number(recheck.row_count || 0),
          duplicateChunk: true,
          totalRows: Number(refreshed?.row_count || row.row_count || 0),
          totalChunks: Number(refreshed?.chunk_count || row.chunk_count || 0),
        };
      }
      throw err;
    }

    return {
      batchId: row.batch_id,
      chunkIndex,
      acceptedRows: sanitizedRows.length,
      duplicateChunk: false,
      totalRows: nextTotalRows,
      totalChunks: nextTotalChunks,
    };
  };

  const commitImportBatch = (input: {
    batchId: string;
    actor: string;
    actorId: string;
    isAdmin?: boolean;
  }): Promise<ImportCommitResult> => {
    const task = writeQueue.then(async (): Promise<ImportCommitResult> => {
      assertDbOpen();
      purgeExpiredImportBatches();

      const row = getImportBatchRow(input.batchId);
      if (!row) {
        throw new ImportStreamError('BATCH_NOT_FOUND', 404, 'Import batch not found or expired.');
      }
      assertBatchOwnership(row, input.actorId, input.isAdmin);
      if (row.status !== 'OPEN') {
        throw new ImportStreamError(
          'BATCH_NOT_OPEN',
          409,
          `Import batch is already ${row.status}.`
        );
      }

      const entityKey = row.entity_key;
      const mode: StreamImportMode = row.mode === 'REPLACE' ? 'REPLACE' : 'MERGE';
      const existingRaw = dbState[entityKey];
      const existingList: ServerRecord[] = Array.isArray(existingRaw)
        ? (existingRaw as ServerRecord[])
        : [];

      let nextList: ServerRecord[];
      const keyToIndex = new Map<string, number>();
      let insertedCount = 0;
      let updatedCount = 0;

      if (mode === 'REPLACE') {
        nextList = [];
      } else {
        nextList = existingList.map((item) =>
          item && typeof item === 'object' ? { ...item } : item
        );
        for (let i = 0; i < nextList.length; i += 1) {
          const rec = nextList[i];
          if (!rec || typeof rec !== 'object') continue;
          const idKey = getRecordIdentityKey(rec);
          if (idKey && !keyToIndex.has(idKey)) {
            keyToIndex.set(idKey, i);
          }
        }
      }

      // Stream staged rows back in bounded pages rather than loading raw SQLite results all at once
      let offset = 0;
      let stagedRows = 0;
      while (true) {
        const page = selectStagingPageStmt.all(
          row.batch_id,
          IMPORT_COMMIT_PAGE_SIZE,
          offset
        ) as Array<{ payload_json: string }>;
        if (page.length === 0) break;

        for (const item of page) {
          const parsed = sanitizePlainRecord(JSON.parse(item.payload_json));
          if (!parsed) continue;
          stagedRows += 1;
          const idKey = getRecordIdentityKey(parsed);
          if (idKey && keyToIndex.has(idKey)) {
            const idx = keyToIndex.get(idKey)!;
            const prev = nextList[idx];
            nextList[idx] =
              prev && typeof prev === 'object' ? { ...prev, ...parsed } : parsed;
            updatedCount += 1;
          } else {
            if (idKey) {
              keyToIndex.set(idKey, nextList.length);
            }
            nextList.push(parsed);
            insertedCount += 1;
          }
        }

        offset += page.length;
        if (page.length < IMPORT_COMMIT_PAGE_SIZE) break;
      }

      // Stock conservation invariant guard before committing any stock-affecting collection
      if (entityKey === 'mouvements' || entityKey === 'rawStock' || entityKey === 'stock') {
        const prevRawStock = Array.isArray(dbState.rawStock) ? dbState.rawStock : [];
        const prevMouvements = Array.isArray(dbState.mouvements) ? dbState.mouvements : [];
        const nextRawStock = entityKey === 'rawStock' ? nextList : prevRawStock;
        const nextMouvements = entityKey === 'mouvements' ? nextList : prevMouvements;
        const guard = validateProjectedStockInvariant({
          previousRawStock: prevRawStock,
          previousMouvements: prevMouvements,
          nextRawStock,
          nextMouvements,
        });
        if (!guard.valid) {
          throw new ImportStreamError(
            'STOCK_NEGATIVE_PREVENTED',
            409,
            'Streaming import rejected because it would result in negative stock.',
            { violations: guard.violations.slice(0, 10) }
          );
        }
      }

      // LOTO safety invariant guard before committing correctiveInterventions
      if (entityKey === 'correctiveInterventions') {
        const lotoGuard = validateProjectedLotoInvariant({
          previousCorrective: existingList,
          nextCorrective: nextList,
        });
        if (!lotoGuard.valid) {
          throw new ImportStreamError(
            'LOTO_CONSISTENCY_VIOLATION',
            409,
            'Streaming import rejected because it violates LOTO work-order safety invariants.',
            { violations: lotoGuard.violations.slice(0, 10) }
          );
        }
      }

      const prevVersion = typeof dbState.version === 'number' ? dbState.version : 1;
      const prevUpdatedAt = dbState.updatedAt;
      const currentVersion = prevVersion + 1;
      const currentUpdatedAt = new Date().toISOString();
      const serialized = JSON.stringify(nextList);
      const actor = String(input.actor || row.actor || 'system').trim().slice(0, 120) || 'system';
      const summary = `Streaming import (${mode}): ${stagedRows} staged (${insertedCount} inserted, ${updatedCount} updated) into ${entityKey} [${row.batch_id}]`;

      const auditRow = createChainedServerAuditEntry(
        {
          id: `aud_${Date.now()}_${randomUUID().slice(0, 8)}`,
          timestamp: currentUpdatedAt,
          version: currentVersion,
          actor,
          action: 'STREAM_IMPORT_COMMITTED',
          entity: entityKey,
          summary,
        },
        lastAuditHash
      );

      let inTx = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        inTx = true;
        upsertEntityStmt.run(entityKey, serialized, nextList.length, currentUpdatedAt);
        upsertMetaStmt.run('schema_version', String(SQLITE_SCHEMA_VERSION));
        upsertMetaStmt.run('state_version', String(currentVersion));
        upsertMetaStmt.run('updated_at', currentUpdatedAt);
        insertAuditStmt.run(
          auditRow.id,
          auditRow.timestamp,
          auditRow.version,
          auditRow.actor,
          auditRow.action,
          auditRow.entity,
          auditRow.summary,
          auditRow.previous_hash,
          auditRow.current_hash
        );
        markBatchCommittedStmt.run(currentVersion, currentUpdatedAt, row.batch_id);
        deleteStagingRowsForBatchStmt.run(row.batch_id);
        deleteChunksForBatchStmt.run(row.batch_id);
        db.exec('COMMIT');
        inTx = false;

        lastAuditHash = auditRow.current_hash;
        lastPersistedJsonByEntity.set(entityKey, serialized);
        (dbState as Record<string, unknown>)[entityKey] = nextList;
        dbState.version = currentVersion;
        dbState.updatedAt = currentUpdatedAt;

        params.onStatePersisted?.({
          type: 'STATE_UPDATED',
          version: currentVersion,
          updatedAt: currentUpdatedAt,
          actor,
          action: 'STREAM_IMPORT_COMMITTED',
          entity: entityKey,
        });
      } catch (err) {
        if (inTx) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore
          }
        }
        dbState.version = prevVersion;
        dbState.updatedAt = prevUpdatedAt;
        throw err;
      }

      return {
        batchId: row.batch_id,
        entity: entityKey,
        mode,
        stagedRows,
        insertedCount,
        updatedCount,
        totalCount: nextList.length,
        version: currentVersion,
        updatedAt: currentUpdatedAt,
      };
    });

    writeQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  };

  const abortImportBatch = (input: {
    batchId: string;
    actorId: string;
    isAdmin?: boolean;
  }): ImportBatchStatus => {
    assertDbOpen();
    const row = getImportBatchRow(input.batchId);
    if (!row) {
      throw new ImportStreamError('BATCH_NOT_FOUND', 404, 'Import batch not found or expired.');
    }
    assertBatchOwnership(row, input.actorId, input.isAdmin);
    if (row.status === 'COMMITTED') {
      throw new ImportStreamError(
        'BATCH_ALREADY_COMMITTED',
        409,
        'Cannot abort a batch that has already been committed.'
      );
    }
    const nowIso = new Date().toISOString();
    let inTx = false;
    try {
      db.exec('BEGIN IMMEDIATE');
      inTx = true;
      markBatchAbortedStmt.run(nowIso, row.batch_id);
      deleteStagingRowsForBatchStmt.run(row.batch_id);
      deleteChunksForBatchStmt.run(row.batch_id);
      db.exec('COMMIT');
      inTx = false;
    } catch (err) {
      if (inTx) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // ignore
        }
      }
      throw err;
    }
    const updated = getImportBatchRow(row.batch_id);
    return mapBatchRow(updated ?? { ...row, status: 'ABORTED', updated_at: nowIso });
  };

  const getMetaValue = (key: string): string | null => {
    if (isClosed) return null;
    const cleanKey = String(key || '').trim();
    if (!cleanKey) return null;
    const row = selectMetaByKeyStmt.get(cleanKey) as unknown as { value?: string } | undefined;
    return typeof row?.value === 'string' ? row.value : null;
  };

  const setMetaValue = (key: string, value: string): void => {
    assertDbOpen();
    const cleanKey = String(key || '').trim();
    if (!cleanKey) {
      throw new Error('Meta key must not be empty.');
    }
    upsertMetaStmt.run(cleanKey, String(value));
  };

  const appendAuditEvent = (auditContext: AuditWriteContext): Promise<void> => {
    const task = writeQueue.then(async () => {
      if (isClosed) return;
      const nowIso = new Date().toISOString();
      const auditRow = createChainedServerAuditEntry(
        {
          id: `aud_${Date.now()}_${randomUUID().slice(0, 8)}`,
          timestamp: nowIso,
          version: typeof dbState.version === 'number' ? dbState.version : 1,
          actor: String(auditContext.actor || 'system').trim().slice(0, 120) || 'system',
          action: String(auditContext.action || 'CONFIG_UPDATED').trim().slice(0, 80),
          entity: String(auditContext.entity || 'settings').trim().slice(0, 80),
          summary: String(auditContext.summary || '').slice(0, 500),
        },
        lastAuditHash
      );
      let inTx = false;
      try {
        db.exec('BEGIN IMMEDIATE');
        inTx = true;
        insertAuditStmt.run(
          auditRow.id,
          auditRow.timestamp,
          auditRow.version,
          auditRow.actor,
          auditRow.action,
          auditRow.entity,
          auditRow.summary,
          auditRow.previous_hash,
          auditRow.current_hash
        );
        db.exec('COMMIT');
        inTx = false;
        lastAuditHash = auditRow.current_hash;
      } catch (err) {
        if (inTx) {
          try {
            db.exec('ROLLBACK');
          } catch {
            // ignore
          }
        }
        throw err;
      }
    });
    writeQueue = task.catch(() => undefined);
    return task;
  };

  const mapFieldLedgerEnvelopeRow = (row: Record<string, unknown>): FieldLedgerEnvelopeRecord => {
    let summary: Record<string, unknown> | null = null;
    if (typeof row.summary_json === 'string' && row.summary_json) {
      try {
        const parsed: unknown = JSON.parse(row.summary_json);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          summary = parsed as Record<string, unknown>;
        }
      } catch {
        summary = null;
      }
    }
    return {
      envelopeId: String(row.envelope_id || ''),
      ingestedAt: String(row.ingested_at || ''),
      actorId: String(row.actor_id || ''),
      actorName: String(row.actor_name || ''),
      actorRole: String(row.actor_role || ''),
      governanceMode: String(row.governance_mode || ''),
      source: String(row.source || 'FIELD_LEDGER'),
      operatorName: String(row.operator_name || ''),
      summary,
      stateVersion: Number(row.state_version || 1),
    };
  };

  const hasFieldLedgerEnvelope = (envelopeId: string): boolean => {
    if (isClosed) return false;
    const cleanId = String(envelopeId || '').trim();
    if (!cleanId) return false;
    return Boolean(existsFieldLedgerEnvelopeStmt.get(cleanId));
  };

  const getFieldLedgerEnvelope = (envelopeId: string): FieldLedgerEnvelopeRecord | null => {
    if (isClosed) return null;
    const cleanId = String(envelopeId || '').trim();
    if (!cleanId) return null;
    const row = selectFieldLedgerEnvelopeByIdStmt.get(cleanId) as
      | Record<string, unknown>
      | undefined;
    return row ? mapFieldLedgerEnvelopeRow(row) : null;
  };

  const listRecentFieldLedgerEnvelopes = (limit: number): FieldLedgerEnvelopeRecord[] => {
    if (isClosed) return [];
    const safeLimit = Math.min(Math.max(1, Math.floor(Number(limit) || 50)), 100);
    const rows = selectRecentFieldLedgerEnvelopesStmt.all(safeLimit) as Array<
      Record<string, unknown>
    >;
    return rows.map(mapFieldLedgerEnvelopeRow);
  };

  const countFieldLedgerEnvelopes = (): number => {
    if (isClosed) return 0;
    return Number((countFieldLedgerEnvelopesStmt.get() as { cnt?: number } | undefined)?.cnt || 0);
  };

  return {
    dbState,
    dbFile: resolvedDbFile,
    journalMode: effectiveJournalMode,
    persistState,
    readRecentAuditEntries,
    verifyAuditIntegrity,
    createHotBackup,
    getStorageInfo,
    hasFieldLedgerEnvelope,
    getFieldLedgerEnvelope,
    listRecentFieldLedgerEnvelopes,
    countFieldLedgerEnvelopes,
    startImportBatch,
    appendImportChunk,
    commitImportBatch,
    abortImportBatch,
    getImportBatchStatus,
    getImportBatchOwnerId,
    purgeExpiredImportBatches,
    getMetaValue,
    setMetaValue,
    appendAuditEvent,
    close,
  };
}
