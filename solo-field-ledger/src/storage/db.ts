import {
  AuditLogEntry,
  EngineeringRecord,
  LocalPeerSyncConfig,
  Machine,
  MachineDocumentMeta,
  MachineDocumentRecord,
  PlantZone,
  SparePartCatalogueItem,
  StockMovementEntry,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';
import { SEED_MACHINES, SEED_RECORDS } from '../domain/seedData';
import { createAuditLogEntry } from '../domain/ledgerLogic';
import { INITIAL_SPARE_PARTS_CATALOGUE } from '../domain/isoCatalog';
import {
  DEFAULT_LOCAL_SYNC_CONFIG,
  DEFAULT_TECHNICIAN_PROFILE,
  generatePersistentDeviceId,
  SEED_TECH_NOTES,
  SEED_WORK_LOGS,
  SEED_ZONES,
} from '../domain/profileAndZonesLogic';

const DB_NAME = 'gmao_field_ledger_idb_v2';
// v1 -> v2 (audit + status index) -> v3 (eCl@ss spare_parts) -> v4 (zones, tech_notes, work_logs, profile, documents) -> v5 (stock_movements) -> v6 (nexus_return_outbox)
const DB_VERSION = 6;

const STORE_MACHINES = 'machines';
const STORE_RECORDS = 'records';
const STORE_AUDIT = 'audit_logs';
const STORE_SPARE_PARTS = 'spare_parts';
const STORE_ZONES = 'zones';
const STORE_TECH_NOTES = 'tech_notes';
const STORE_WORK_LOGS = 'work_logs';
const STORE_PROFILE = 'profile';
const STORE_DOCUMENTS = 'documents';
const STORE_STOCK_MOVEMENTS = 'stock_movements';
export const STORE_NEXUS_OUTBOX = 'nexus_return_outbox';

const LS_MACHINES_KEY = 'gmao_eng_machines_v2';
const LS_RECORDS_KEY = 'gmao_eng_records_v2';
const LS_AUDIT_KEY = 'gmao_eng_audit_v2';
const LS_SPARE_PARTS_KEY = 'gmao_spare_parts_catalogue_v2';
const LS_ZONES_KEY = 'gmao_plant_zones_v4';
const LS_TECH_NOTES_KEY = 'gmao_tech_notes_v4';
const LS_WORK_LOGS_KEY = 'gmao_work_logs_v4';
const LS_PROFILE_KEY = 'gmao_tech_profile_v4';
const LS_LOCAL_SYNC_KEY = 'gmao_local_sync_cfg_v4';
const LS_STOCK_MOVEMENTS_KEY = 'gmao_stock_movements_v5';
const LS_SEEDED_KEY = 'gmao_eng_seeded_v2';
const LS_EMPTY_FACTORY_KEY = 'gmao_eng_empty_factory_v1';
const MAX_LOCALSTORAGE_MIRROR_BYTES = 2 * 1024 * 1024; // 2 MB safety ceiling

export type StorageBackendType = 'IndexedDB' | 'localStorage';

export interface PersistentStorageDiagnostics {
  persisted: boolean;
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
}

export interface FullLedgerSnapshot {
  machines: Machine[];
  records: EngineeringRecord[];
  auditLogs: AuditLogEntry[];
  spareParts: SparePartCatalogueItem[];
  stockMovements: StockMovementEntry[];
  zones: PlantZone[];
  techNotes: TechKnowledgeNote[];
  workLogs: WorkShiftLog[];
  profile: TechnicianProfile;
  localSyncConfig: LocalPeerSyncConfig;
  documentsMeta: MachineDocumentMeta[];
  backend: StorageBackendType;
}

export function isEmptyFactoryModeActive(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(LS_EMPTY_FACTORY_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markEmptyFactoryMode(active: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (active) {
      localStorage.setItem(LS_EMPTY_FACTORY_KEY, 'true');
      localStorage.setItem(LS_SEEDED_KEY, 'true');
    } else {
      localStorage.removeItem(LS_EMPTY_FACTORY_KEY);
    }
  } catch {
    // Ignore LS restrictions
  }
}

let writeQueue: Promise<StorageBackendType> = Promise.resolve('IndexedDB');

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const oldVersion = event.oldVersion;

      // Migration v0 -> v1: core machines and records stores
      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains(STORE_MACHINES)) {
          db.createObjectStore(STORE_MACHINES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_RECORDS)) {
          const recordStore = db.createObjectStore(STORE_RECORDS, { keyPath: 'id' });
          recordStore.createIndex('by_machine', 'machineId', { unique: false });
          recordStore.createIndex('by_date', 'date', { unique: false });
        }
      }

      // Migration v1 -> v2: immutable audit trail store + status index
      if (oldVersion < 2) {
        if (!db.objectStoreNames.contains(STORE_AUDIT)) {
          const auditStore = db.createObjectStore(STORE_AUDIT, { keyPath: 'id' });
          auditStore.createIndex('by_timestamp', 'timestamp', { unique: false });
        }
        if (db.objectStoreNames.contains(STORE_RECORDS) && request.transaction) {
          const recordStore = request.transaction.objectStore(STORE_RECORDS);
          if (!recordStore.indexNames.contains('by_status')) {
            recordStore.createIndex('by_status', 'status', { unique: false });
          }
        }
      }

      // Migration v2 -> v3: dedicated eCl@ss / ISO 8000 spare parts catalogue store
      if (oldVersion < 3) {
        if (!db.objectStoreNames.contains(STORE_SPARE_PARTS)) {
          const spareStore = db.createObjectStore(STORE_SPARE_PARTS, { keyPath: 'sku' });
          spareStore.createIndex('by_domain', 'domainPrefix', { unique: false });
        }
      }

      // Migration v3 -> v4: Plant Zones, Tech Knowledge Notes, Work Shift Logs, Profile/Sync, Binary PDF Documents
      if (oldVersion < 4) {
        if (!db.objectStoreNames.contains(STORE_ZONES)) {
          db.createObjectStore(STORE_ZONES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_TECH_NOTES)) {
          const notesStore = db.createObjectStore(STORE_TECH_NOTES, { keyPath: 'id' });
          notesStore.createIndex('by_category', 'category', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_WORK_LOGS)) {
          const logsStore = db.createObjectStore(STORE_WORK_LOGS, { keyPath: 'id' });
          logsStore.createIndex('by_date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_PROFILE)) {
          db.createObjectStore(STORE_PROFILE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
          const docsStore = db.createObjectStore(STORE_DOCUMENTS, { keyPath: 'id' });
          docsStore.createIndex('by_machine', 'machineId', { unique: false });
        }
      }

      // Migration v4 -> v5: Dedicated Stock Movement Ledger
      if (oldVersion < 5) {
        if (!db.objectStoreNames.contains(STORE_STOCK_MOVEMENTS)) {
          const movStore = db.createObjectStore(STORE_STOCK_MOVEMENTS, { keyPath: 'id' });
          movStore.createIndex('by_sku', 'sku', { unique: false });
          movStore.createIndex('by_timestamp', 'timestamp', { unique: false });
        }
      }

      // Migration v5 -> v6: Durable Nexus LAN Return Outbox (idempotent envelopes)
      if (oldVersion < 6) {
        if (!db.objectStoreNames.contains(STORE_NEXUS_OUTBOX)) {
          const outboxStore = db.createObjectStore(STORE_NEXUS_OUTBOX, {
            keyPath: 'envelopeId',
          });
          outboxStore.createIndex('by_status', 'status', { unique: false });
          outboxStore.createIndex('by_created_at', 'createdAtIso', { unique: false });
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Erreur ouverture IndexedDB'));
  });
}

export function openLedgerDatabase(): Promise<IDBDatabase> {
  return openDatabase();
}

function readAllFromStore<T>(db: IDBDatabase, storeName: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    if (!db.objectStoreNames.contains(storeName)) {
      resolve([]);
      return;
    }
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) || []);
    req.onerror = () => reject(req.error);
  });
}

function extractDocumentMeta(doc: MachineDocumentRecord): MachineDocumentMeta {
  const ts = doc.uploadedAt || doc.createdAt || new Date().toISOString();
  return {
    id: doc.id,
    machineId: doc.machineId,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    pageCount: doc.pageCount,
    category: doc.category,
    title: doc.title,
    extractedSnippet: doc.extractedSnippet || doc.extractedTextSnippet,
    extractedTextSnippet: doc.extractedTextSnippet || doc.extractedSnippet,
    uploadedBy: doc.uploadedBy,
    createdAt: doc.createdAt || ts,
    uploadedAt: doc.uploadedAt || ts,
  };
}

/**
 * Atomically replaces all structured ledger stores (keeping binary `documents` untouched!).
 */
function replaceStructuredStoresAtomic(
  db: IDBDatabase,
  payload: {
    machines: ReadonlyArray<Machine>;
    records: ReadonlyArray<EngineeringRecord>;
    auditLogs: ReadonlyArray<AuditLogEntry>;
    spareParts: ReadonlyArray<SparePartCatalogueItem>;
    stockMovements: ReadonlyArray<StockMovementEntry>;
    zones: ReadonlyArray<PlantZone>;
    techNotes: ReadonlyArray<TechKnowledgeNote>;
    workLogs: ReadonlyArray<WorkShiftLog>;
    profile: TechnicianProfile;
    localSyncConfig: LocalPeerSyncConfig;
  }
): Promise<void> {
  return new Promise((resolve, reject) => {
    const storeNames = [
      STORE_MACHINES,
      STORE_RECORDS,
      STORE_AUDIT,
      STORE_SPARE_PARTS,
      STORE_ZONES,
      STORE_TECH_NOTES,
      STORE_WORK_LOGS,
      STORE_PROFILE,
    ];
    if (db.objectStoreNames.contains(STORE_STOCK_MOVEMENTS)) {
      storeNames.push(STORE_STOCK_MOVEMENTS);
    }
    const tx = db.transaction(storeNames, 'readwrite');

    const machineStore = tx.objectStore(STORE_MACHINES);
    machineStore.clear();
    for (const machine of payload.machines) machineStore.put(machine);

    const recordStore = tx.objectStore(STORE_RECORDS);
    recordStore.clear();
    for (const record of payload.records) recordStore.put(record);

    const auditStore = tx.objectStore(STORE_AUDIT);
    auditStore.clear();
    for (const entry of payload.auditLogs) auditStore.put(entry);

    const spareStore = tx.objectStore(STORE_SPARE_PARTS);
    spareStore.clear();
    for (const part of payload.spareParts) spareStore.put(part);

    if (db.objectStoreNames.contains(STORE_STOCK_MOVEMENTS)) {
      const movStore = tx.objectStore(STORE_STOCK_MOVEMENTS);
      movStore.clear();
      for (const mov of payload.stockMovements) movStore.put(mov);
    }

    const zoneStore = tx.objectStore(STORE_ZONES);
    zoneStore.clear();
    for (const z of payload.zones) zoneStore.put(z);

    const noteStore = tx.objectStore(STORE_TECH_NOTES);
    noteStore.clear();
    for (const n of payload.techNotes) noteStore.put(n);

    const workStore = tx.objectStore(STORE_WORK_LOGS);
    workStore.clear();
    for (const w of payload.workLogs) workStore.put(w);

    const profileStore = tx.objectStore(STORE_PROFILE);
    profileStore.put(payload.profile);
    profileStore.put(payload.localSyncConfig);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Erreur transaction atomique IndexedDB'));
    tx.onabort = () => reject(tx.error || new Error('Transaction IndexedDB annulée'));
  });
}

function mirrorToLocalStorage(payload: {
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
}): void {
  try {
    const mJson = JSON.stringify(payload.machines);
    const rJson = JSON.stringify(payload.records);
    const aJson = JSON.stringify(payload.auditLogs.slice(0, 250));
    const sJson = JSON.stringify(payload.spareParts);
    const smJson = JSON.stringify((payload.stockMovements || []).slice(0, 250));
    const zJson = JSON.stringify(payload.zones || []);
    const nJson = JSON.stringify(payload.techNotes || []);
    const wJson = JSON.stringify(payload.workLogs || []);
    const pJson = payload.profile ? JSON.stringify(payload.profile) : '';
    const cJson = payload.localSyncConfig ? JSON.stringify(payload.localSyncConfig) : '';

    const totalBytes =
      mJson.length +
      rJson.length +
      aJson.length +
      sJson.length +
      smJson.length +
      zJson.length +
      nJson.length +
      wJson.length +
      pJson.length +
      cJson.length;

    if (totalBytes > MAX_LOCALSTORAGE_MIRROR_BYTES) {
      localStorage.setItem(LS_SEEDED_KEY, 'true');
      return;
    }
    localStorage.setItem(LS_MACHINES_KEY, mJson);
    localStorage.setItem(LS_RECORDS_KEY, rJson);
    localStorage.setItem(LS_AUDIT_KEY, aJson);
    localStorage.setItem(LS_SPARE_PARTS_KEY, sJson);
    if (payload.stockMovements) localStorage.setItem(LS_STOCK_MOVEMENTS_KEY, smJson);
    if (payload.zones) localStorage.setItem(LS_ZONES_KEY, zJson);
    if (payload.techNotes) localStorage.setItem(LS_TECH_NOTES_KEY, nJson);
    if (payload.workLogs) localStorage.setItem(LS_WORK_LOGS_KEY, wJson);
    if (payload.profile) localStorage.setItem(LS_PROFILE_KEY, pJson);
    if (payload.localSyncConfig) localStorage.setItem(LS_LOCAL_SYNC_KEY, cJson);
    localStorage.setItem(LS_SEEDED_KEY, 'true');
  } catch {
    // Ignore storage quota errors on mirror when IndexedDB is primary
  }
}

function readJsonFromLs<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function readLegacySparePartsFromLocalStorage(): SparePartCatalogueItem[] | null {
  const parsed = readJsonFromLs<unknown>(LS_SPARE_PARTS_KEY);
  if (!Array.isArray(parsed)) return null;
  return parsed.filter(
    (p): p is SparePartCatalogueItem =>
      Boolean(p && typeof p === 'object' && typeof (p as SparePartCatalogueItem).sku === 'string')
  );
}

function normalizeTechnicianProfile(raw: unknown): TechnicianProfile {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_TECHNICIAN_PROFILE,
      deviceId: generatePersistentDeviceId(),
    };
  }
  const src = raw as Partial<TechnicianProfile>;
  return {
    ...DEFAULT_TECHNICIAN_PROFILE,
    ...src,
    id: 'technician_profile',
    fullName: typeof src.fullName === 'string' && src.fullName.trim() ? src.fullName : DEFAULT_TECHNICIAN_PROFILE.fullName,
    employeeId: typeof src.employeeId === 'string' && src.employeeId.trim() ? src.employeeId : DEFAULT_TECHNICIAN_PROFILE.employeeId,
    role: typeof src.role === 'string' && src.role.trim() ? src.role : DEFAULT_TECHNICIAN_PROFILE.role,
    department: typeof src.department === 'string' && src.department.trim() ? src.department : DEFAULT_TECHNICIAN_PROFILE.department,
    companyName: typeof src.companyName === 'string' && src.companyName.trim() ? src.companyName : DEFAULT_TECHNICIAN_PROFILE.companyName,
    assignedZoneCode: typeof src.assignedZoneCode === 'string' && src.assignedZoneCode.trim() ? src.assignedZoneCode : DEFAULT_TECHNICIAN_PROFILE.assignedZoneCode,
    shiftLabel: typeof src.shiftLabel === 'string' ? src.shiftLabel : DEFAULT_TECHNICIAN_PROFILE.shiftLabel,
    standardDailyHours: typeof src.standardDailyHours === 'number' && Number.isFinite(src.standardDailyHours) ? src.standardDailyHours : DEFAULT_TECHNICIAN_PROFILE.standardDailyHours,
    certifications: Array.isArray(src.certifications) ? src.certifications.filter((c): c is string => typeof c === 'string') : [...DEFAULT_TECHNICIAN_PROFILE.certifications],
    deviceId: typeof src.deviceId === 'string' && src.deviceId.trim() ? src.deviceId : generatePersistentDeviceId(),
    deviceAlias: typeof src.deviceAlias === 'string' && src.deviceAlias.trim() ? src.deviceAlias : DEFAULT_TECHNICIAN_PROFILE.deviceAlias,
  };
}

function normalizeLocalSyncConfig(raw: unknown): LocalPeerSyncConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_LOCAL_SYNC_CONFIG };
  }
  const src = raw as Partial<LocalPeerSyncConfig>;
  const resolvedIp =
    (typeof src.lanHostIp === 'string' && src.lanHostIp.trim()) ||
    (typeof src.localHostIp === 'string' && src.localHostIp.trim()) ||
    DEFAULT_LOCAL_SYNC_CONFIG.lanHostIp;
  const resolvedPort =
    typeof src.lanPort === 'number' && Number.isFinite(src.lanPort)
      ? src.lanPort
      : typeof src.port === 'number' && Number.isFinite(src.port)
      ? src.port
      : DEFAULT_LOCAL_SYNC_CONFIG.lanPort;
  const resolvedSubPath =
    (typeof src.ftpSubPath === 'string' && src.ftpSubPath.trim()) ||
    (typeof src.ftpRootPath === 'string' && src.ftpRootPath.trim()) ||
    DEFAULT_LOCAL_SYNC_CONFIG.ftpSubPath;
  const resolvedChannel =
    typeof src.syncChannelCode === 'string' && src.syncChannelCode.trim()
      ? src.syncChannelCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-').slice(0, 32)
      : DEFAULT_LOCAL_SYNC_CONFIG.syncChannelCode;
  const cleanedPeers = Array.isArray(src.trustedPeers)
    ? src.trustedPeers.filter((p) => p && p.id !== 'peer_colleague_01')
    : [];

  return {
    ...DEFAULT_LOCAL_SYNC_CONFIG,
    ...src,
    id: 'local_sync_config',
    mode:
      src.mode === 'OFFLINE_ONLY' || src.mode === 'LAN_WIFI_HTTP' || src.mode === 'LAN_FTP_LOCAL'
        ? src.mode
        : DEFAULT_LOCAL_SYNC_CONFIG.mode,
    syncChannelCode: resolvedChannel,
    syncChannelPin: typeof src.syncChannelPin === 'string' ? src.syncChannelPin : '',
    autoMergeIncomingPackets:
      typeof src.autoMergeIncomingPackets === 'boolean'
        ? src.autoMergeIncomingPackets
        : true,
    lanHostIp: resolvedIp,
    lanPort: resolvedPort,
    ftpSubPath: resolvedSubPath,
    autoSyncOnWifi:
      typeof src.autoSyncOnWifi === 'boolean'
        ? src.autoSyncOnWifi
        : Boolean(src.autoBroadcastAlertsOnLan ?? DEFAULT_LOCAL_SYNC_CONFIG.autoSyncOnWifi),
    trustedPeers: cleanedPeers,
  };
}

function readValidatedLocalStorageFallback(): Omit<
  FullLedgerSnapshot,
  'backend' | 'documentsMeta'
> | null {
  try {
    const parsedM = readJsonFromLs<unknown>(LS_MACHINES_KEY);
    const parsedR = readJsonFromLs<unknown>(LS_RECORDS_KEY);
    if (!Array.isArray(parsedM) || !Array.isArray(parsedR)) return null;

    const alreadySeeded = localStorage.getItem(LS_SEEDED_KEY) === 'true';
    const emptyMode = isEmptyFactoryModeActive();

    const validMachines = parsedM.filter(
      (m): m is Machine => Boolean(m && typeof m === 'object' && m.id && m.code && m.name)
    );
    const validRecords = parsedR.filter(
      (r): r is EngineeringRecord =>
        Boolean(r && typeof r === 'object' && r.id && r.machineId && r.title)
    );
    const parsedA = readJsonFromLs<unknown>(LS_AUDIT_KEY);
    const validAudit = Array.isArray(parsedA)
      ? parsedA.filter(
          (a): a is AuditLogEntry => Boolean(a && typeof a === 'object' && a.id && a.summary)
        )
      : [];
    const legacySpares = readLegacySparePartsFromLocalStorage();
    const validSpareParts =
      legacySpares !== null
        ? legacySpares
        : alreadySeeded || emptyMode
        ? []
        : [...INITIAL_SPARE_PARTS_CATALOGUE];
    const stockMovements = readJsonFromLs<StockMovementEntry[]>(LS_STOCK_MOVEMENTS_KEY) || [];
    const zones =
      readJsonFromLs<PlantZone[]>(LS_ZONES_KEY) ??
      (alreadySeeded || emptyMode ? [] : [...SEED_ZONES]);
    const techNotes =
      readJsonFromLs<TechKnowledgeNote[]>(LS_TECH_NOTES_KEY) ??
      (alreadySeeded || emptyMode ? [] : [...SEED_TECH_NOTES]);
    const workLogs =
      readJsonFromLs<WorkShiftLog[]>(LS_WORK_LOGS_KEY) ??
      (alreadySeeded || emptyMode ? [] : [...SEED_WORK_LOGS]);
    const profile = normalizeTechnicianProfile(readJsonFromLs<TechnicianProfile>(LS_PROFILE_KEY));
    const localSyncConfig = normalizeLocalSyncConfig(
      readJsonFromLs<LocalPeerSyncConfig>(LS_LOCAL_SYNC_KEY)
    );

    return {
      machines: validMachines,
      records: validRecords,
      auditLogs: validAudit,
      spareParts: validSpareParts,
      stockMovements,
      zones,
      techNotes,
      workLogs,
      profile,
      localSyncConfig,
    };
  } catch {
    return null;
  }
}

function ensureSeedTemplateSkusPresent(
  parts: SparePartCatalogueItem[]
): { parts: SparePartCatalogueItem[]; changed: boolean } {
  const existingSkus = new Set(parts.map((p) => p.sku));
  const isSeededCatalogue = existingSkus.has('20-04-0001') || existingSkus.has('10-01-0001');
  if (!isSeededCatalogue) return { parts, changed: false };

  const missingDefaults = INITIAL_SPARE_PARTS_CATALOGUE.filter(
    (seed) =>
      (seed.sku === '20-02-0001' || seed.sku === '30-02-0001') &&
      !existingSkus.has(seed.sku)
  );
  if (missingDefaults.length === 0) return { parts, changed: false };
  return { parts: [...parts, ...missingDefaults], changed: true };
}

export async function requestAndInspectPersistentStorage(): Promise<PersistentStorageDiagnostics> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { persisted: false, supported: false, usageBytes: 0, quotaBytes: 0 };
  }

  let persisted = false;
  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
    if (!persisted && typeof navigator.storage.persist === 'function') {
      persisted = await navigator.storage.persist();
    }
  } catch {
    // Ignore permission prompt restriction errors
  }

  let usageBytes = 0;
  let quotaBytes = 0;
  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage || 0;
      quotaBytes = est.quota || 0;
    }
  } catch {
    // Ignore estimate failure
  }

  return { persisted, supported: true, usageBytes, quotaBytes };
}

const INITIAL_SEED_AUDIT: AuditLogEntry[] = [
  createAuditLogEntry({
    action: 'LOTO_SAFETY_UPDATED',
    targetCode: 'PRM-11',
    summary:
      'Consignation LOTO 380V AC et validation VAT 0.0V sur bâti suite au retrait du piquage sauvage.',
    nowIso: '2026-11-10T11:30:00.000Z',
  }),
  createAuditLogEntry({
    action: 'RECORD_CREATED',
    targetCode: 'GMAO-RPT-2026-001',
    summary:
      'Enregistrement diagnostic court-circuit chargeur 48V (ELV-06) et remplacement fusibles 2x 30A DC + 1x 15A AC.',
    nowIso: '2026-11-11T14:20:00.000Z',
  }),
];

export interface LoadLedgerProgressEvent {
  stage: 'STORAGE_OPEN' | 'DATA_HYDRATED';
  backend: StorageBackendType;
  machineCount?: number;
  recordCount?: number;
  sparePartCount?: number;
  auditCount?: number;
}

export async function loadLedgerData(
  onProgress?: (event: LoadLedgerProgressEvent) => void
): Promise<FullLedgerSnapshot> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    onProgress?.({ stage: 'STORAGE_OPEN', backend: 'IndexedDB' });

    let [
      machines,
      records,
      auditLogs,
      spareParts,
      stockMovements,
      zones,
      techNotes,
      workLogs,
      profileEntries,
      documentRecords,
    ] = await Promise.all([
      readAllFromStore<Machine>(db, STORE_MACHINES),
      readAllFromStore<EngineeringRecord>(db, STORE_RECORDS),
      readAllFromStore<AuditLogEntry>(db, STORE_AUDIT),
      readAllFromStore<SparePartCatalogueItem>(db, STORE_SPARE_PARTS),
      readAllFromStore<StockMovementEntry>(db, STORE_STOCK_MOVEMENTS),
      readAllFromStore<PlantZone>(db, STORE_ZONES),
      readAllFromStore<TechKnowledgeNote>(db, STORE_TECH_NOTES),
      readAllFromStore<WorkShiftLog>(db, STORE_WORK_LOGS),
      readAllFromStore<TechnicianProfile | LocalPeerSyncConfig>(db, STORE_PROFILE),
      readAllFromStore<MachineDocumentRecord>(db, STORE_DOCUMENTS),
    ]);

    let profile = profileEntries.find(
      (e): e is TechnicianProfile => e.id === 'technician_profile'
    );
    let localSyncConfig = profileEntries.find(
      (e): e is LocalPeerSyncConfig => e.id === 'local_sync_config'
    );

    const alreadySeeded = localStorage.getItem(LS_SEEDED_KEY) === 'true';
    const emptyMode = isEmptyFactoryModeActive();
    let needsPersist = false;

    if (machines.length === 0 && records.length === 0 && !alreadySeeded && !emptyMode) {
      const fallback = readValidatedLocalStorageFallback();
      if (fallback) {
        machines = fallback.machines;
        records = fallback.records;
        auditLogs = fallback.auditLogs.length > 0 ? fallback.auditLogs : [...INITIAL_SEED_AUDIT];
        spareParts = fallback.spareParts;
        stockMovements = fallback.stockMovements;
        zones = fallback.zones;
        techNotes = fallback.techNotes;
        workLogs = fallback.workLogs;
        profile = fallback.profile;
        localSyncConfig = fallback.localSyncConfig;
      } else {
        machines = [...SEED_MACHINES];
        records = [...SEED_RECORDS];
        auditLogs = [...INITIAL_SEED_AUDIT];
        spareParts = [...INITIAL_SPARE_PARTS_CATALOGUE];
        stockMovements = [];
        zones = [...SEED_ZONES];
        techNotes = [...SEED_TECH_NOTES];
        workLogs = [...SEED_WORK_LOGS];
        profile = {
          ...DEFAULT_TECHNICIAN_PROFILE,
          deviceId: generatePersistentDeviceId(),
        };
        localSyncConfig = { ...DEFAULT_LOCAL_SYNC_CONFIG };
      }
      needsPersist = true;
    } else {
      // ZERO SILENT SEED REINJECTION: If alreadySeeded or emptyMode, empty collections (0 records) are valid factory states.
      const upgradedSpares = ensureSeedTemplateSkusPresent(spareParts);
      if (upgradedSpares.changed) {
        spareParts = upgradedSpares.parts;
        needsPersist = true;
      }
      if (!profile) {
        profile = normalizeTechnicianProfile(readJsonFromLs<TechnicianProfile>(LS_PROFILE_KEY));
        needsPersist = true;
      }
      if (!localSyncConfig) {
        localSyncConfig = normalizeLocalSyncConfig(
          readJsonFromLs<LocalPeerSyncConfig>(LS_LOCAL_SYNC_KEY)
        );
        needsPersist = true;
      }
    }

    const finalProfile = normalizeTechnicianProfile(profile);
    const finalSync = normalizeLocalSyncConfig(localSyncConfig);
    if (
      !localSyncConfig ||
      localSyncConfig.lanHostIp !== finalSync.lanHostIp ||
      !Array.isArray(localSyncConfig.trustedPeers)
    ) {
      needsPersist = true;
    }

    if (needsPersist) {
      await replaceStructuredStoresAtomic(db, {
        machines,
        records,
        auditLogs,
        spareParts,
        stockMovements,
        zones,
        techNotes,
        workLogs,
        profile: finalProfile,
        localSyncConfig: finalSync,
      });
      mirrorToLocalStorage({
        machines,
        records,
        auditLogs,
        spareParts,
        stockMovements,
        zones,
        techNotes,
        workLogs,
        profile: finalProfile,
        localSyncConfig: finalSync,
      });
    }

    auditLogs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    stockMovements.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    workLogs.sort((a, b) => b.date.localeCompare(a.date));
    const documentsMeta = documentRecords
      .map(extractDocumentMeta)
      .sort((a, b) =>
        (b.uploadedAt || b.createdAt || '').localeCompare(a.uploadedAt || a.createdAt || '')
      );

    onProgress?.({
      stage: 'DATA_HYDRATED',
      backend: 'IndexedDB',
      machineCount: machines.length,
      recordCount: records.length,
      sparePartCount: spareParts.length,
      auditCount: auditLogs.length,
    });

    return {
      machines,
      records,
      auditLogs,
      spareParts,
      stockMovements,
      zones,
      techNotes,
      workLogs,
      profile: finalProfile,
      localSyncConfig: finalSync,
      documentsMeta,
      backend: 'IndexedDB',
    };
  } catch {
    onProgress?.({ stage: 'STORAGE_OPEN', backend: 'localStorage' });
    const fallback = readValidatedLocalStorageFallback();
    if (fallback) {
      const upgraded = ensureSeedTemplateSkusPresent(fallback.spareParts);
      onProgress?.({
        stage: 'DATA_HYDRATED',
        backend: 'localStorage',
        machineCount: fallback.machines.length,
        recordCount: fallback.records.length,
        sparePartCount: upgraded.parts.length,
        auditCount: fallback.auditLogs.length,
      });
      return {
        ...fallback,
        spareParts: upgraded.parts,
        documentsMeta: [],
        backend: 'localStorage',
      };
    }

    const alreadySeeded =
      typeof localStorage !== 'undefined' && localStorage.getItem(LS_SEEDED_KEY) === 'true';
    const emptyMode = isEmptyFactoryModeActive();
    const defaultProfile: TechnicianProfile = {
      ...DEFAULT_TECHNICIAN_PROFILE,
      deviceId: generatePersistentDeviceId(),
    };
    const defaultSync: LocalPeerSyncConfig = { ...DEFAULT_LOCAL_SYNC_CONFIG };

    const initMachines = alreadySeeded || emptyMode ? [] : [...SEED_MACHINES];
    const initRecords = alreadySeeded || emptyMode ? [] : [...SEED_RECORDS];
    const initAudits = alreadySeeded || emptyMode ? [] : [...INITIAL_SEED_AUDIT];
    const initSpares = alreadySeeded || emptyMode ? [] : [...INITIAL_SPARE_PARTS_CATALOGUE];
    const initZones = alreadySeeded || emptyMode ? [] : [...SEED_ZONES];
    const initNotes = alreadySeeded || emptyMode ? [] : [...SEED_TECH_NOTES];
    const initLogs = alreadySeeded || emptyMode ? [] : [...SEED_WORK_LOGS];

    mirrorToLocalStorage({
      machines: initMachines,
      records: initRecords,
      auditLogs: initAudits,
      spareParts: initSpares,
      stockMovements: [],
      zones: initZones,
      techNotes: initNotes,
      workLogs: initLogs,
      profile: defaultProfile,
      localSyncConfig: defaultSync,
    });
    onProgress?.({
      stage: 'DATA_HYDRATED',
      backend: 'localStorage',
      machineCount: initMachines.length,
      recordCount: initRecords.length,
      sparePartCount: initSpares.length,
      auditCount: initAudits.length,
    });
    return {
      machines: initMachines,
      records: initRecords,
      auditLogs: initAudits,
      spareParts: initSpares,
      stockMovements: [],
      zones: initZones,
      techNotes: initNotes,
      workLogs: initLogs,
      profile: defaultProfile,
      localSyncConfig: defaultSync,
      documentsMeta: [],
      backend: 'localStorage',
    };
  } finally {
    db?.close();
  }
}

async function performPersistLedgerData(payload: {
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  auditLogs: ReadonlyArray<AuditLogEntry>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  stockMovements: ReadonlyArray<StockMovementEntry>;
  zones: ReadonlyArray<PlantZone>;
  techNotes: ReadonlyArray<TechKnowledgeNote>;
  workLogs: ReadonlyArray<WorkShiftLog>;
  profile: TechnicianProfile;
  localSyncConfig: LocalPeerSyncConfig;
}): Promise<StorageBackendType> {
  mirrorToLocalStorage(payload);
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await replaceStructuredStoresAtomic(db, payload);
    return 'IndexedDB';
  } catch {
    return 'localStorage';
  } finally {
    db?.close();
  }
}

export function persistLedgerData(
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>,
  auditLogs: ReadonlyArray<AuditLogEntry> = [],
  spareParts: ReadonlyArray<SparePartCatalogueItem> = [],
  extras?: {
    stockMovements?: ReadonlyArray<StockMovementEntry>;
    zones?: ReadonlyArray<PlantZone>;
    techNotes?: ReadonlyArray<TechKnowledgeNote>;
    workLogs?: ReadonlyArray<WorkShiftLog>;
    profile?: TechnicianProfile;
    localSyncConfig?: LocalPeerSyncConfig;
  }
): Promise<StorageBackendType> {
  const fullPayload = {
    machines,
    records,
    auditLogs,
    spareParts,
    stockMovements: extras?.stockMovements ?? [],
    zones: extras?.zones ?? [],
    techNotes: extras?.techNotes ?? [],
    workLogs: extras?.workLogs ?? [],
    profile: extras?.profile ?? DEFAULT_TECHNICIAN_PROFILE,
    localSyncConfig: extras?.localSyncConfig ?? DEFAULT_LOCAL_SYNC_CONFIG,
  };
  const nextWrite = writeQueue.then(
    () => performPersistLedgerData(fullPayload),
    () => performPersistLedgerData(fullPayload)
  );
  writeQueue = nextWrite;
  return nextWrite;
}

// ============================================================================
// DEDICATED BINARY PDF DOCUMENT STORAGE (IndexedDB v4 `documents` store)
// ============================================================================

const inMemoryDocumentFallback = new Map<string, MachineDocumentRecord>();

export async function saveMachineDocumentRecord(
  doc: MachineDocumentRecord
): Promise<MachineDocumentMeta> {
  inMemoryDocumentFallback.set(doc.id, doc);
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Erreur sauvegarde PDF'));
    });
  } catch {
    // Fallback kept in session memory if IndexedDB is blocked
  } finally {
    db?.close();
  }
  return extractDocumentMeta(doc);
}

export async function loadMachineDocumentRecordById(
  docId: string
): Promise<MachineDocumentRecord | null> {
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    const found = await new Promise<MachineDocumentRecord | null>((resolve, reject) => {
      const tx = db!.transaction(STORE_DOCUMENTS, 'readonly');
      const req = tx.objectStore(STORE_DOCUMENTS).get(docId);
      req.onsuccess = () => resolve((req.result as MachineDocumentRecord) || null);
      req.onerror = () => reject(req.error);
    });
    if (found) return found;
  } catch {
    // Fallback below
  } finally {
    db?.close();
  }
  return inMemoryDocumentFallback.get(docId) || null;
}

export async function deleteMachineDocumentRecord(docId: string): Promise<void> {
  inMemoryDocumentFallback.delete(docId);
  let db: IDBDatabase | null = null;
  try {
    db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db!.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore if IDB unavailable
  } finally {
    db?.close();
  }
}
