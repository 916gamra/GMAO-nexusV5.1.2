import type {
  AuditLogEntry,
  EngineeringRecord,
  LocalPeerSyncConfig,
  Machine,
  PlantZone,
  SparePartCatalogueItem,
  StockMovementEntry,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';

export const LS_MACHINES_KEY = 'gmao_eng_machines_v2';
export const LS_RECORDS_KEY = 'gmao_eng_records_v2';
export const LS_AUDIT_KEY = 'gmao_eng_audit_v2';
export const LS_SPARE_PARTS_KEY = 'gmao_spare_parts_catalogue_v2';
export const LS_ZONES_KEY = 'gmao_plant_zones_v4';
export const LS_TECH_NOTES_KEY = 'gmao_tech_notes_v4';
export const LS_WORK_LOGS_KEY = 'gmao_work_logs_v4';
export const LS_PROFILE_KEY = 'gmao_tech_profile_v4';
export const LS_LOCAL_SYNC_KEY = 'gmao_local_sync_cfg_v4';
export const LS_STOCK_MOVEMENTS_KEY = 'gmao_stock_movements_v5';
export const LS_SEEDED_KEY = 'gmao_eng_seeded_v2';
export const LS_EMPTY_FACTORY_KEY = 'gmao_eng_empty_factory_v1';

export const MAX_LOCALSTORAGE_MIRROR_BYTES = 2 * 1024 * 1024; // 2 MB total mirror ceiling
export const MAX_SINGLE_MIRROR_KEY_BYTES = 1 * 1024 * 1024; // 1 MB per-key ceiling

/** Fixed allowlist of localStorage keys that Field Ledger is allowed to read/write as a non-authoritative mirror. */
export const ALLOWED_LEDGER_LS_KEYS: ReadonlySet<string> = new Set([
  LS_MACHINES_KEY,
  LS_RECORDS_KEY,
  LS_AUDIT_KEY,
  LS_SPARE_PARTS_KEY,
  LS_ZONES_KEY,
  LS_TECH_NOTES_KEY,
  LS_WORK_LOGS_KEY,
  LS_PROFILE_KEY,
  LS_LOCAL_SYNC_KEY,
  LS_STOCK_MOVEMENTS_KEY,
  LS_SEEDED_KEY,
  LS_EMPTY_FACTORY_KEY,
]);

const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasForbiddenKeys(value: unknown, depth = 0): boolean {
  if (depth > 6 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeys(item, depth + 1));
  }
  const keys = Object.keys(value as Record<string, unknown>);
  for (const key of keys) {
    if (FORBIDDEN_OBJECT_KEYS.has(key)) {
      return true;
    }
    if (hasForbiddenKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

function isNonEmptyString(val: unknown): val is string {
  return typeof val === 'string' && val.trim().length > 0;
}

export function isValidMachineMirrorItem(item: unknown): item is Machine {
  return (
    isPlainObject(item) &&
    isNonEmptyString(item.id) &&
    isNonEmptyString(item.code) &&
    isNonEmptyString(item.name)
  );
}

export function isValidRecordMirrorItem(item: unknown): item is EngineeringRecord {
  return (
    isPlainObject(item) &&
    isNonEmptyString(item.id) &&
    isNonEmptyString(item.machineId) &&
    isNonEmptyString(item.title)
  );
}

export function isValidAuditMirrorItem(item: unknown): item is AuditLogEntry {
  return isPlainObject(item) && isNonEmptyString(item.id) && isNonEmptyString(item.summary);
}

export function isValidSparePartMirrorItem(item: unknown): item is SparePartCatalogueItem {
  return isPlainObject(item) && isNonEmptyString(item.sku);
}

export function isValidStockMovementMirrorItem(item: unknown): item is StockMovementEntry {
  return isPlainObject(item) && isNonEmptyString(item.id) && isNonEmptyString(item.sku);
}

export function isValidZoneMirrorItem(item: unknown): item is PlantZone {
  return isPlainObject(item) && isNonEmptyString(item.id) && isNonEmptyString(item.code);
}

export function isValidTechNoteMirrorItem(item: unknown): item is TechKnowledgeNote {
  return isPlainObject(item) && isNonEmptyString(item.id) && isNonEmptyString(item.title);
}

export function isValidWorkLogMirrorItem(item: unknown): item is WorkShiftLog {
  return isPlainObject(item) && isNonEmptyString(item.id) && isNonEmptyString(item.date);
}

export interface MirrorPayloadInput {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  auditLogs: ReadonlyArray<AuditLogEntry>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  stockMovements?: ReadonlyArray<StockMovementEntry>;
  zones?: ReadonlyArray<PlantZone>;
  techNotes?: ReadonlyArray<TechKnowledgeNote>;
  workLogs?: ReadonlyArray<WorkShiftLog>;
  profile?: TechnicianProfile;
  localSyncConfig?: LocalPeerSyncConfig;
}

export interface ValidatedMirrorResult {
  ok: boolean;
  reason?: 'INVALID_SCHEMA' | 'OVER_SIZE_LIMIT' | 'SERIALIZATION_ERROR';
  entries: ReadonlyArray<{ key: string; serialized: string }>;
  totalBytes: number;
}

/**
 * Validates shallow schema, rejects forbidden prototype keys, enforces fixed key allowlist,
 * and checks per-key + total byte size before any write to localStorage.
 * If validation fails, callers MUST skip mirroring (IndexedDB remains SSOT).
 */
export function prepareValidatedMirrorEntries(payload: unknown): ValidatedMirrorResult {
  if (!isPlainObject(payload) || hasForbiddenKeys(payload)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }

  const p = payload as unknown as MirrorPayloadInput;
  if (
    !Array.isArray(p.machines) ||
    !Array.isArray(p.records) ||
    !Array.isArray(p.auditLogs) ||
    !Array.isArray(p.spareParts)
  ) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }

  if (p.stockMovements !== undefined && !Array.isArray(p.stockMovements)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }
  if (p.zones !== undefined && !Array.isArray(p.zones)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }
  if (p.techNotes !== undefined && !Array.isArray(p.techNotes)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }
  if (p.workLogs !== undefined && !Array.isArray(p.workLogs)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }
  if (p.profile !== undefined && !isPlainObject(p.profile)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }
  if (p.localSyncConfig !== undefined && !isPlainObject(p.localSyncConfig)) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }

  // Validate array elements against expected shallow shapes
  if (
    !p.machines.every(isValidMachineMirrorItem) ||
    !p.records.every(isValidRecordMirrorItem) ||
    !p.auditLogs.every(isValidAuditMirrorItem) ||
    !p.spareParts.every(isValidSparePartMirrorItem) ||
    (p.stockMovements !== undefined && !p.stockMovements.every(isValidStockMovementMirrorItem)) ||
    (p.zones !== undefined && !p.zones.every(isValidZoneMirrorItem)) ||
    (p.techNotes !== undefined && !p.techNotes.every(isValidTechNoteMirrorItem)) ||
    (p.workLogs !== undefined && !p.workLogs.every(isValidWorkLogMirrorItem))
  ) {
    return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
  }

  const candidatePairs: Array<{ key: string; data: unknown }> = [
    { key: LS_MACHINES_KEY, data: p.machines },
    { key: LS_RECORDS_KEY, data: p.records },
    { key: LS_AUDIT_KEY, data: p.auditLogs.slice(0, 250) },
    { key: LS_SPARE_PARTS_KEY, data: p.spareParts },
  ];
  if (p.stockMovements !== undefined) {
    candidatePairs.push({ key: LS_STOCK_MOVEMENTS_KEY, data: p.stockMovements.slice(0, 250) });
  }
  if (p.zones !== undefined) {
    candidatePairs.push({ key: LS_ZONES_KEY, data: p.zones });
  }
  if (p.techNotes !== undefined) {
    candidatePairs.push({ key: LS_TECH_NOTES_KEY, data: p.techNotes });
  }
  if (p.workLogs !== undefined) {
    candidatePairs.push({ key: LS_WORK_LOGS_KEY, data: p.workLogs });
  }
  if (p.profile !== undefined) {
    candidatePairs.push({ key: LS_PROFILE_KEY, data: p.profile });
  }
  if (p.localSyncConfig !== undefined) {
    // Never mirror any sensitive auth/session token if somehow attached
    const { ...safeConfig } = p.localSyncConfig as LocalPeerSyncConfig & Record<string, unknown>;
    delete safeConfig.token;
    delete safeConfig.accessToken;
    delete safeConfig.password;
    candidatePairs.push({ key: LS_LOCAL_SYNC_KEY, data: safeConfig });
  }

  const entries: Array<{ key: string; serialized: string }> = [];
  let totalBytes = 0;

  try {
    for (const pair of candidatePairs) {
      if (!ALLOWED_LEDGER_LS_KEYS.has(pair.key)) {
        return { ok: false, reason: 'INVALID_SCHEMA', entries: [], totalBytes: 0 };
      }
      const serialized = JSON.stringify(pair.data);
      if (typeof serialized !== 'string') {
        return { ok: false, reason: 'SERIALIZATION_ERROR', entries: [], totalBytes: 0 };
      }
      if (serialized.length > MAX_SINGLE_MIRROR_KEY_BYTES) {
        return { ok: false, reason: 'OVER_SIZE_LIMIT', entries: [], totalBytes: serialized.length };
      }
      totalBytes += serialized.length;
      if (totalBytes > MAX_LOCALSTORAGE_MIRROR_BYTES) {
        return { ok: false, reason: 'OVER_SIZE_LIMIT', entries: [], totalBytes };
      }
      entries.push({ key: pair.key, serialized });
    }
  } catch {
    return { ok: false, reason: 'SERIALIZATION_ERROR', entries: [], totalBytes: 0 };
  }

  return { ok: true, entries, totalBytes };
}

/**
 * Safely parses a JSON value read from localStorage (non-authoritative mirror).
 * Enforces key allowlist, size limit, prototype-pollution rejection, and expected JSON root type.
 */
export function parseValidatedStorageJson<T>(
  key: string,
  raw: string | null,
  expectedKind: 'array' | 'object'
): T | null {
  if (!ALLOWED_LEDGER_LS_KEYS.has(key)) return null;
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_SINGLE_MIRROR_KEY_BYTES) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (expectedKind === 'array') {
      if (!Array.isArray(parsed)) return null;
    } else if (!isPlainObject(parsed)) {
      return null;
    }
    if (hasForbiddenKeys(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}
