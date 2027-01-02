import { Logger } from '../logger/LoggerService';
import { indexedDBService } from '../../utils/indexedDBService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { DataGateway } from '../../application/DataGateway';
import { movementRepository } from '../../application/MovementRepository';
import { useGmaoStore } from '../../store/useGmaoStore';
import { APP_NAME, APP_VERSION } from '../../config/appVersion';

export const BACKUP_STORAGE_KEY = 'gmao_snapshots_history';
export const MAX_SNAPSHOTS = 12;

export type BackupOperationStatus = 'SUCCESS' | 'PARTIAL' | 'FAILED';

export interface BackupOperationResult {
  operation: 'snapshot' | 'restore_snapshot' | 'import_json' | 'reset_operations';
  ok: boolean;
  status: BackupOperationStatus;
  reason?: string;
  snapshotId?: string;
  rolledBack?: boolean;
  timestamp: number;
}

export const MASTER_REFERENTIAL_KEYS = [
  STORAGE_KEYS.MACHINES,
  STORAGE_KEYS.GENERAL_SYSTEM_TYPES,
  STORAGE_KEYS.ZONES,
  STORAGE_KEYS.FAMILIES,
  STORAGE_KEYS.TEMPLATES,
  STORAGE_KEYS.BLUEPRINTS,
  STORAGE_KEYS.MACHINE_BOM,
  STORAGE_KEYS.STOCK_TYPES,
  STORAGE_KEYS.PDR_GROUPS,
  STORAGE_KEYS.DESIGNATIONS,
  STORAGE_KEYS.PERSONNEL,
  STORAGE_KEYS.TECHNICIANS,
  STORAGE_KEYS.OPERATIONS,
  STORAGE_KEYS.COMP_GROUPS,
  STORAGE_KEYS.COMP_FAMILIES,
  STORAGE_KEYS.COMP_TEMPLATES,
  STORAGE_KEYS.PART_GROUPS,
  STORAGE_KEYS.PART_TYPES,
  STORAGE_KEYS.PART_DESIGNATIONS,
  STORAGE_KEYS.PREVENTIVE_ACTIONS,
  STORAGE_KEYS.PREVENTIVE_GUIDES,
  STORAGE_KEYS.PREVENTIVE_PLANS,
  STORAGE_KEYS.RAW_STOCK,
  STORAGE_KEYS.WAREHOUSE_ITEMS,
  STORAGE_KEYS.ENTREPOT_COMPONENTS,
  STORAGE_KEYS.FINANCIAL_BUDGETS,
  STORAGE_KEYS.CURRENCY_CONFIG,
  STORAGE_KEYS.CBM_MANUAL_RULES,
  STORAGE_KEYS.PLANT_LAYOUT_2D,
  STORAGE_KEYS.MACHINE_DOCUMENTS,
  STORAGE_KEYS.REGULATORY_CONTROLS,
  STORAGE_KEYS.SUPPLIER_CONTRACTS,
  STORAGE_KEYS.TECHNICIAN_HABILITATIONS,
  STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX,
  STORAGE_KEYS.METROLOGY_INSTRUMENTS,
];

export const OPERATIONS_HISTORY_KEYS = [
  STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
  STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES,
  STORAGE_KEYS.CORRECTIVE_TRAVAUX,
  STORAGE_KEYS.CORRECTIVE_INTERVENANTS,
  STORAGE_KEYS.WORKSHOP_ORDERS,
  STORAGE_KEYS.NEED_REQUESTS,
  STORAGE_KEYS.MOUVEMENTS,
  STORAGE_KEYS.SORTIE_DEMANDS,
  STORAGE_KEYS.REPLENISHMENT_ORDERS,
  STORAGE_KEYS.PREVENTIVE_TASKS,
  STORAGE_KEYS.PREVENTIVE_EXECUTIONS,
  STORAGE_KEYS.METER_READINGS,
  STORAGE_KEYS.SORTIE_EXTERNE,
  STORAGE_KEYS.ATELIER_NOTES,
  STORAGE_KEYS.SHIFT_HANDOVERS,
  STORAGE_KEYS.OEE_SHIFT_LOGS,
  STORAGE_KEYS.TPM_FUGUAI_TAGS,
  STORAGE_KEYS.METROLOGY_MEASUREMENTS,
  STORAGE_KEYS.AUDIT_EVENTS,
  'gmao_access_logs',
];

const CRITICAL_KEYS = Array.from(new Set([
  STORAGE_KEYS.FULL_STATE_SNAPSHOT,
  ...MASTER_REFERENTIAL_KEYS,
  ...OPERATIONS_HISTORY_KEYS,
]));

const CANONICAL_PROP_TO_STORAGE_KEY: Record<string, string> = {
  machines: STORAGE_KEYS.MACHINES,
  generalSystemTypes: STORAGE_KEYS.GENERAL_SYSTEM_TYPES,
  zones: STORAGE_KEYS.ZONES,
  families: STORAGE_KEYS.FAMILIES,
  templates: STORAGE_KEYS.TEMPLATES,
  blueprints: STORAGE_KEYS.BLUEPRINTS,
  machineElementsLedger: STORAGE_KEYS.MACHINE_BOM,
  types: STORAGE_KEYS.STOCK_TYPES,
  pdrGroups: STORAGE_KEYS.PDR_GROUPS,
  designations: STORAGE_KEYS.DESIGNATIONS,
  users: STORAGE_KEYS.PERSONNEL,
  technicians: STORAGE_KEYS.TECHNICIANS,
  operations: STORAGE_KEYS.OPERATIONS,
  compGroups: STORAGE_KEYS.COMP_GROUPS,
  compFamilies: STORAGE_KEYS.COMP_FAMILIES,
  compTemplates: STORAGE_KEYS.COMP_TEMPLATES,
  partGroups: STORAGE_KEYS.PART_GROUPS,
  partTypes: STORAGE_KEYS.PART_TYPES,
  partDesignations: STORAGE_KEYS.PART_DESIGNATIONS,
  preventiveActions: STORAGE_KEYS.PREVENTIVE_ACTIONS,
  preventiveGuides: STORAGE_KEYS.PREVENTIVE_GUIDES,
  preventivePlans: STORAGE_KEYS.PREVENTIVE_PLANS,
  rawStock: STORAGE_KEYS.RAW_STOCK,
  warehouseItems: STORAGE_KEYS.WAREHOUSE_ITEMS,
  entrepotComponents: STORAGE_KEYS.ENTREPOT_COMPONENTS,
  financialBudgets: STORAGE_KEYS.FINANCIAL_BUDGETS,
  currencyConfig: STORAGE_KEYS.CURRENCY_CONFIG,
  correctiveInterventions: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  correctiveActionsByPanne: STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
  correctivePanneCategories: STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES,
  correctiveTravauxAFaire: STORAGE_KEYS.CORRECTIVE_TRAVAUX,
  correctiveIntervenants: STORAGE_KEYS.CORRECTIVE_INTERVENANTS,
  workshopOrders: STORAGE_KEYS.WORKSHOP_ORDERS,
  needRequests: STORAGE_KEYS.NEED_REQUESTS,
  mouvements: STORAGE_KEYS.MOUVEMENTS,
  sortieDemands: STORAGE_KEYS.SORTIE_DEMANDS,
  replenishmentOrders: STORAGE_KEYS.REPLENISHMENT_ORDERS,
  preventiveTasks: STORAGE_KEYS.PREVENTIVE_TASKS,
  preventiveExecutions: STORAGE_KEYS.PREVENTIVE_EXECUTIONS,
  meterReadings: STORAGE_KEYS.METER_READINGS,
  cbmManualRules: STORAGE_KEYS.CBM_MANUAL_RULES,
  sortiesExterne: STORAGE_KEYS.SORTIE_EXTERNE,
  atelierNotes: STORAGE_KEYS.ATELIER_NOTES,
  shiftHandovers: STORAGE_KEYS.SHIFT_HANDOVERS,
  plantLayout2D: STORAGE_KEYS.PLANT_LAYOUT_2D,
  machineDocuments: STORAGE_KEYS.MACHINE_DOCUMENTS,
  regulatoryControls: STORAGE_KEYS.REGULATORY_CONTROLS,
  supplierContracts: STORAGE_KEYS.SUPPLIER_CONTRACTS,
  technicianHabilitations: STORAGE_KEYS.TECHNICIAN_HABILITATIONS,
  oeeShiftLogs: STORAGE_KEYS.OEE_SHIFT_LOGS,
  iluoPolyvalenceMatrix: STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX,
  tpmFuguaiTags: STORAGE_KEYS.TPM_FUGUAI_TAGS,
  metrologyInstruments: STORAGE_KEYS.METROLOGY_INSTRUMENTS,
  metrologyMeasurements: STORAGE_KEYS.METROLOGY_MEASUREMENTS,
  auditEvents: STORAGE_KEYS.AUDIT_EVENTS,
};

const STORAGE_KEY_TO_CANONICAL_PROP: Record<string, string> = Object.entries(
  CANONICAL_PROP_TO_STORAGE_KEY
).reduce((acc, [prop, storageKey]) => {
  acc[storageKey] = prop;
  return acc;
}, {} as Record<string, string>);

const FORBIDDEN_SECRET_FIELD_NAMES = new Set([
  'password',
  'passwordHash',
  'pinHash',
  'masterPin',
  'apiToken',
  'apiKey',
  'secret',
  'privateKey',
  'X-GMAO-API-TOKEN',
]);

function stripSecretsDeep(value: any): any {
  if (Array.isArray(value)) {
    return value.map(stripSecretsDeep);
  }
  if (value && typeof value === 'object') {
    const cleaned: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (FORBIDDEN_SECRET_FIELD_NAMES.has(k)) continue;
      cleaned[k] = stripSecretsDeep(v);
    }
    return cleaned;
  }
  return value;
}

function hydrateStoreFromStorageMap(storageMap: Record<string, any>) {
  const serverState: Record<string, any> = {};
  for (const [key, val] of Object.entries(storageMap)) {
    const canonicalProp = STORAGE_KEY_TO_CANONICAL_PROP[key];
    if (canonicalProp) {
      serverState[canonicalProp] = val;
    } else if (CANONICAL_PROP_TO_STORAGE_KEY[key]) {
      serverState[key] = val;
    }
  }
  if (Object.keys(serverState).length === 0) return;

  try {
    const store = useGmaoStore.getState();
    DataGateway.loadFullServerState(serverState, {
      applyRemoteStateUpdate: store.applyRemoteStateUpdate,
      setPdrGroups: store.setPdrGroups,
      setTypes: store.setTypes,
      setDesignations: store.setDesignations,
      setRawStock: store.setRawStock,
      setFamilies: store.setFamilies,
      setTemplates: store.setTemplates,
      setBlueprints: store.setBlueprints,
      setMachines: store.setMachines,
      setGeneralSystemTypes: store.setGeneralSystemTypes,
      setZones: store.setZones,
      setMachineElementsLedger: store.setMachineElementsLedger,
      setWarehouseItems: store.setWarehouseItems,
      setEntrepotComponents: store.setEntrepotComponents,
      setCompGroups: store.setCompGroups,
      setCompFamilies: store.setCompFamilies,
      setCompTemplates: store.setCompTemplates,
      setPartGroups: store.setPartGroups,
      setPartTypes: store.setPartTypes,
      setPartDesignations: store.setPartDesignations,
      setUsers: store.setUsers,
      setTechnicians: store.setTechnicians,
      setOperations: store.setOperations,
      setMouvements: store.setMouvements,
      setSortieDemands: store.setSortieDemands,
      setReplenishmentOrders: store.setReplenishmentOrders,
      setPreventiveTasks: store.setPreventiveTasks,
      setPreventiveActions: store.setPreventiveActions,
      setPreventiveGuides: store.setPreventiveGuides,
      setPreventivePlans: store.setPreventivePlans,
      setPreventiveExecutions: store.setPreventiveExecutions,
      setMeterReadings: store.setMeterReadings,
      setAuditEvents: store.setAuditEvents,
      setSortiesExterne: store.setSortiesExterne,
      setCorrectiveInterventions: store.setCorrectiveInterventions,
      setCorrectiveActionsByPanne: store.setCorrectiveActionsByPanne,
      setCorrectivePanneCategories: store.setCorrectivePanneCategories,
      setCorrectiveTravauxAFaire: store.setCorrectiveTravauxAFaire,
      setCorrectiveIntervenants: store.setCorrectiveIntervenants,
      setWorkshopOrders: store.setWorkshopOrders,
      setNeedRequests: store.setNeedRequests,
    });
  } catch (err) {
    Logger.warn('[AutoBackupService] Store hydration warning on restore', err);
  }
}

function hydrateOperationsResetInStore(emptyOpsStorageMap: Record<string, any>) {
  const canonicalUpdates: Record<string, any> = {};
  for (const [key, val] of Object.entries(emptyOpsStorageMap)) {
    const canonicalProp = STORAGE_KEY_TO_CANONICAL_PROP[key];
    if (canonicalProp) {
      canonicalUpdates[canonicalProp] = val;
    }
  }
  if (Object.keys(canonicalUpdates).length === 0) return;

  try {
    const store = useGmaoStore.getState();
    store.applyRemoteStateUpdate(canonicalUpdates);

    const initialStocks = new Map<string, number>();
    const currentRawStock = Array.isArray(store.rawStock) ? store.rawStock : [];
    for (const item of currentRawStock) {
      if (item && typeof item.ref === 'string') {
        initialStocks.set(item.ref, Number(item.stockInitial ?? 0));
      }
    }
    movementRepository.bulkReplace([], initialStocks);
  } catch (err) {
    Logger.warn('[AutoBackupService] Store reset hydration warning', err);
  }
}

// In-memory cache for fast, synchronous retrieval of recent snapshot payloads
const snapshotDataCache = new Map();

/**
 * High-Capacity, Quota-Safe AutoBackupService.
 * Stores lightweight metadata in localStorage (<2KB) and full snapshot dumps in IndexedDB.
 */
export class AutoBackupService {
  static changeCounter = 0;
  static autoIntervalId = null;
  static isSanitized = false;
  static lastOperationResult: BackupOperationResult | null = null;

  static getLastOperationResult(): BackupOperationResult | null {
    return this.lastOperationResult;
  }

  static clearSnapshotCacheForTests(): void {
    snapshotDataCache.clear();
  }

  /**
   * Request persistent storage to prevent automatic browser deletion of IndexedDB / LocalStorage
   * @returns {Promise<boolean>}
   */
  static async requestPersistentStorage() {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
      try {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) {
          const granted = await navigator.storage.persist();
          Logger.info(`[AutoBackupService] Persistent storage requested. Granted: ${granted}`);
          return granted;
        }
        return isPersisted;
      } catch (err) {
        Logger.warn('[AutoBackupService] Persistent storage request error:', err);
      }
    }
    return false;
  }

  /**
   * Check storage quota using navigator.storage.estimate().
   * Creates an emergency restore snapshot if quota usage exceeds 80%.
   * @returns {Promise<{ usage: number, quota: number, percentage: number, isCritical: boolean }>}
   */
  static async checkStorageQuota() {
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      try {
        const estimate = await navigator.storage.estimate();
        const usage = estimate.usage || 0;
        const quota = estimate.quota || 1;
        const percentage = Math.min(100, Number(((usage / quota) * 100).toFixed(2)));
        const isCritical = percentage >= 80;

        if (isCritical) {
          Logger.warn(`[AutoBackupService] CRITICAL Storage Quota Warning: ${percentage}% used (${(usage/1024/1024).toFixed(1)}MB / ${(quota/1024/1024).toFixed(1)}MB)`);
          await this.createSnapshotAsync("Sauvegarde d'urgence - Quota stockage > 80%", false);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('gmao:storage_quota_critical', {
              detail: { usage, quota, percentage }
            }));
          }
        }

        return { usage, quota, percentage, isCritical };
      } catch (err) {
        Logger.warn('[AutoBackupService] Storage estimate error:', err);
      }
    }
    return { usage: 0, quota: 0, percentage: 0, isCritical: false };
  }

  /**
   * Direct export using File System Access API (showSaveFilePicker) with blob download fallback
   * @param {object} payloadData
   * @param {string} suggestedName
   */
  static async exportBackupToFileSystem(payloadData, suggestedName = '') {
    const defaultName = suggestedName || `CIOB_GMAO_Enterprise_Backup_${new Date().toISOString().split('T')[0]}.json`;
    const jsonStr = JSON.stringify(payloadData, null, 2);

    if (typeof window !== 'undefined' && (window as any).showSaveFilePicker) {
      try {
        const handle = await (window as any).showSaveFilePicker({
          suggestedName: defaultName,
          types: [{
            description: 'Fichier de sauvegarde GMAO (JSON)',
            accept: { 'application/json': ['.json'] }
          }]
        });
        const writable = await handle.createWritable();
        await writable.write(jsonStr);
        await writable.close();
        Logger.info('[AutoBackupService] Backup written directly to file system via File System Access API');
        return true;
      } catch (err: any) {
        if (err && err.name === 'AbortError') {
          return false; // User cancelled dialog
        }
        Logger.warn('[AutoBackupService] File System Access API error, falling back to standard download', err);
      }
    }

    // Fallback standard browser download
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = defaultName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  }

  /**
   * Safely writes a key to localStorage with automatic quota management
   * @param {string} key
   * @param {string} value
   */
  static safeSetLocalStorage(key, value) {
    try {
      const parsedVal = typeof value === 'string' ? (() => { try { return JSON.parse(value); } catch { return value; } })() : value;
      return storageService.setItem(key, parsedVal);
    } catch (e) {
      Logger.warn(`[AutoBackupService] LocalStorage quota pressure on '${key}'. Purging legacy history...`, e);
      try {
        const rawHistory = storageService.getItem(BACKUP_STORAGE_KEY, []);
        if (Array.isArray(rawHistory)) {
          const stripped = rawHistory.map((s) => ({
            id: s.id,
            timestamp: s.timestamp,
            dateStr: s.dateStr,
            reason: s.reason,
            isManual: s.isManual,
            counts: s.counts,
            version: s.version || '3.0.0',
          }));
          storageService.setItem(BACKUP_STORAGE_KEY, stripped.slice(0, 5));
        }
        return storageService.setItem(key, value);
      } catch (retryErr) {
        Logger.warn('[AutoBackupService] LocalStorage write failed after recovery attempt', retryErr);
        return false;
      }
    }
  }

  /**
   * Cleans up legacy localStorage snapshots that contain large nested data objects
   */
  static sanitizeLegacyStorage() {
    if (this.isSanitized) return;
    this.isSanitized = true;

    try {
      const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
      if (!raw) return;

      const history = JSON.parse(raw);
      if (!Array.isArray(history)) return;

      let hasHeavyPayloads = false;
      const cleanMetadataList = [];

      for (const item of history) {
        if (!item || !item.id) continue;

        if (item.data) {
          hasHeavyPayloads = true;
          snapshotDataCache.set(item.id, item);
          indexedDBService.setItem(`gmao_snap_${item.id}`, item).catch(() => {});
        }

        cleanMetadataList.push({
          id: item.id,
          timestamp: item.timestamp || Date.now(),
          dateStr: item.dateStr || new Date().toLocaleString('fr-FR'),
          reason: item.reason || 'Sauvegarde',
          isManual: Boolean(item.isManual),
          counts: item.counts || {},
          version: item.version || '3.0.0',
        });
      }

      if (hasHeavyPayloads) {
        const trimmed = cleanMetadataList.slice(0, MAX_SNAPSHOTS);
        this.safeSetLocalStorage(BACKUP_STORAGE_KEY, JSON.stringify(trimmed));
        Logger.info(`[AutoBackupService] Successfully sanitized ${history.length} snapshots in localStorage`);
      }
    } catch (err) {
      Logger.warn('[AutoBackupService] Sanitization warning', err);
    }
  }

  /**
   * Collects sanitized canonical storage data for target keys from localStorage and live Zustand store.
   */
  static collectStorageDataForKeys(targetKeys = CRITICAL_KEYS) {
    const data: Record<string, any> = {};
    let storeState: Record<string, any> = {};
    try {
      storeState = (useGmaoStore.getState() as unknown as Record<string, any>) || {};
    } catch {
      storeState = {};
    }

    const offloadedKeys = new Set(storageService.getPersistenceDiagnostics().offloadedKeys);

    for (const key of targetKeys) {
      try {
        let value: any = undefined;
        if (offloadedKeys.has(key)) {
          value = storageService.getItem(key, undefined);
        } else {
          const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
          if (raw) {
            value = JSON.parse(raw);
          }
        }
        const canonicalProp = STORAGE_KEY_TO_CANONICAL_PROP[key];
        if (
          canonicalProp &&
          storeState[canonicalProp] !== undefined &&
          (value === undefined ||
            (Array.isArray(value) &&
              value.length === 0 &&
              Array.isArray(storeState[canonicalProp]) &&
              storeState[canonicalProp].length > 0))
        ) {
          value = storeState[canonicalProp];
        }
        if (value !== undefined) {
          data[key] = stripSecretsDeep(value);
        }
      } catch {
        // ignore corrupted single key
      }
    }
    return data;
  }

  /**
   * Computes normalized entity counts from a storage or canonical state map.
   */
  static summarizeCounts(rawMap: Record<string, any> = {}) {
    const counts: Record<string, number> = {};
    for (const [key, val] of Object.entries(rawMap)) {
      if (Array.isArray(val)) {
        counts[key.replace('gmao_', '')] = val.length;
      }
    }
    const getLen = (storageKey: string, propName: string) => {
      if (Array.isArray(rawMap[storageKey])) return rawMap[storageKey].length;
      if (Array.isArray(rawMap[propName])) return rawMap[propName].length;
      return 0;
    };
    counts.machines = getLen(STORAGE_KEYS.MACHINES, 'machines');
    counts.spare_parts = getLen(STORAGE_KEYS.RAW_STOCK, 'rawStock');
    counts.movements = getLen(STORAGE_KEYS.MOUVEMENTS, 'mouvements');
    counts.corrective = getLen(STORAGE_KEYS.CORRECTIVE_INTERVENTIONS, 'correctiveInterventions');
    counts.preventive = getLen(STORAGE_KEYS.PREVENTIVE_TASKS, 'preventiveTasks');
    counts.preventive_executions = getLen(STORAGE_KEYS.PREVENTIVE_EXECUTIONS, 'preventiveExecutions');
    counts.sortie_demands = getLen(STORAGE_KEYS.SORTIE_DEMANDS, 'sortieDemands');
    return counts;
  }

  private static buildSnapshotPayload(reason: string, isManual: boolean) {
    const data = this.collectStorageDataForKeys(CRITICAL_KEYS);
    const counts = this.summarizeCounts(data);

    const timestamp = Date.now();
    const dateStr = new Date(timestamp).toLocaleString('fr-FR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const snapshotId = `snap-${timestamp}-${Math.random().toString(36).substring(2, 7)}`;

    const fullSnapshot = {
      id: snapshotId,
      timestamp,
      dateStr,
      reason,
      isManual,
      counts,
      data,
      version: APP_VERSION,
    };

    const metadata = {
      id: snapshotId,
      timestamp,
      dateStr,
      reason,
      isManual,
      counts,
      version: APP_VERSION,
    };

    return { fullSnapshot, metadata };
  }

  private static commitSnapshotMetadata(metadata: Record<string, any>): boolean {
    const history = this.listSnapshots();
    const filtered = history.filter((s) => s.id !== metadata.id);
    filtered.unshift(metadata);

    const trimmedHistory = filtered.slice(0, MAX_SNAPSHOTS);
    const serialized = JSON.stringify(trimmedHistory);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BACKUP_STORAGE_KEY, serialized);
        // Keep storageService RAM cache coherent without silently masking localStorage failure
        storageService.invalidateCacheKey(BACKUP_STORAGE_KEY);
        return true;
      }
      return Boolean(this.safeSetLocalStorage(BACKUP_STORAGE_KEY, serialized));
    } catch (err) {
      Logger.warn(
        `[AutoBackupService] Failed to persist snapshot metadata index in localStorage (${metadata.id})`,
        err
      );
      return false;
    }
  }

  /**
   * Scans IndexedDB (`gmao_snap_*`) to recover snapshot payloads whose metadata was not
   * indexed in `localStorage` (e.g. after a `PARTIAL` metadata write failure under quota pressure, GDA-007).
   */
  static async recoverUnindexedSnapshotsAsync(): Promise<{
    recoveredCount: number;
    snapshots: Array<Record<string, any>>;
  }> {
    const existing = this.listSnapshots();
    const byId = new Map<string, Record<string, any>>();
    for (const item of existing) {
      if (item && typeof item.id === 'string') {
        byId.set(item.id, item);
      }
    }

    let recoveredCount = 0;
    try {
      if (indexedDBService && typeof indexedDBService.getAllEntries === 'function') {
        const entries = await indexedDBService.getAllEntries();
        for (const [key, value] of Object.entries(entries || {})) {
          if (!key.startsWith('gmao_snap_') || !value || typeof value !== 'object') continue;
          const snap = value as Record<string, any>;
          const snapId =
            typeof snap.id === 'string' && snap.id.trim()
              ? snap.id.trim()
              : key.slice('gmao_snap_'.length);
          if (!snapId || !snap.data || typeof snap.data !== 'object') continue;

          snapshotDataCache.set(snapId, { ...snap, id: snapId });
          if (!byId.has(snapId)) {
            byId.set(snapId, {
              id: snapId,
              timestamp: typeof snap.timestamp === 'number' ? snap.timestamp : Date.now(),
              dateStr:
                typeof snap.dateStr === 'string'
                  ? snap.dateStr
                  : new Date(snap.timestamp || Date.now()).toLocaleString('fr-FR'),
              reason: typeof snap.reason === 'string' ? snap.reason : 'Snapshot récupéré (IDB)',
              isManual: Boolean(snap.isManual),
              counts: snap.counts && typeof snap.counts === 'object' ? snap.counts : {},
              version: typeof snap.version === 'string' ? snap.version : APP_VERSION,
            });
            recoveredCount += 1;
          }
        }
      }
    } catch (err) {
      Logger.warn('[AutoBackupService] Snapshot metadata recovery scan failed', err);
    }

    const merged = Array.from(byId.values())
      .sort((a, b) => Number(b.timestamp || 0) - Number(a.timestamp || 0))
      .slice(0, MAX_SNAPSHOTS);

    if (recoveredCount > 0 && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(merged));
        storageService.invalidateCacheKey(BACKUP_STORAGE_KEY);
      } catch (err) {
        Logger.warn('[AutoBackupService] Could not rewrite recovered metadata index to localStorage', err);
      }
    }

    return { recoveredCount, snapshots: merged };
  }

  /**
   * Durable async snapshot creation (GDA-003 + GDA-007):
   * Persists full snapshot payload to IndexedDB and awaits completion BEFORE recording metadata
   * in localStorage. If IndexedDB succeeds but localStorage metadata fails, marks `status: 'PARTIAL'`
   * and returns `null` rather than claiming full success for an invisible snapshot.
   */
  static async createSnapshotAsync(
    reason = 'Point de restauration automatique',
    isManual = false
  ) {
    try {
      this.sanitizeLegacyStorage();
      void this.requestPersistentStorage();

      const { fullSnapshot, metadata } = this.buildSnapshotPayload(reason, isManual);
      const idbSupported =
        Boolean(indexedDBService) &&
        typeof indexedDBService.isSupported === 'function' &&
        indexedDBService.isSupported();

      if (idbSupported && typeof indexedDBService.setItem === 'function') {
        let idbSaved = false;
        try {
          idbSaved = Boolean(await indexedDBService.setItem(`gmao_snap_${fullSnapshot.id}`, fullSnapshot));
        } catch (idbErr) {
          Logger.error('[AutoBackupService] IndexedDB snapshot write threw', idbErr);
          idbSaved = false;
        }

        if (!idbSaved) {
          this.lastOperationResult = {
            operation: 'snapshot',
            ok: false,
            status: 'FAILED',
            reason: 'Échec de persistance IndexedDB du point de restauration.',
            snapshotId: fullSnapshot.id,
            timestamp: Date.now(),
          };
          Logger.error(`[AutoBackupService] Aborted snapshot ${fullSnapshot.id}: IndexedDB commit failed`);
          return null;
        }
      }

      const metaWritten = this.commitSnapshotMetadata(metadata);
      if (!metaWritten) {
        if (idbSupported) {
          // Payload exists durably in IndexedDB and can be recovered via recoverUnindexedSnapshotsAsync(),
          // but metadata indexing failed -> report PARTIAL explicitly and do not return false SUCCESS (GDA-007).
          snapshotDataCache.set(fullSnapshot.id, fullSnapshot);
          this.lastOperationResult = {
            operation: 'snapshot',
            ok: false,
            status: 'PARTIAL',
            reason:
              'Payload enregistré dans IndexedDB mais échec d’indexation des métadonnées (localStorage plein). Utilisez la récupération des sauvegardes.',
            snapshotId: fullSnapshot.id,
            timestamp: Date.now(),
          };
          Logger.warn(
            `[AutoBackupService] Partial snapshot ${fullSnapshot.id}: payload saved in IndexedDB but metadata index write failed`
          );
          return null;
        }
        this.lastOperationResult = {
          operation: 'snapshot',
          ok: false,
          status: 'FAILED',
          reason: 'Échec d’écriture des métadonnées de sauvegarde (quota localStorage).',
          snapshotId: fullSnapshot.id,
          timestamp: Date.now(),
        };
        return null;
      }

      snapshotDataCache.set(fullSnapshot.id, fullSnapshot);
      this.changeCounter = 0;
      this.lastOperationResult = {
        operation: 'snapshot',
        ok: true,
        status: 'SUCCESS',
        snapshotId: fullSnapshot.id,
        timestamp: Date.now(),
      };
      Logger.info(`[AutoBackupService] Durable snapshot created: ${fullSnapshot.id} (${reason})`, {
        counts: fullSnapshot.counts,
      });
      return fullSnapshot;
    } catch (err) {
      Logger.error('[AutoBackupService] Failed to create durable snapshot', err);
      this.lastOperationResult = {
        operation: 'snapshot',
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : 'Erreur inattendue de sauvegarde.',
        timestamp: Date.now(),
      };
      return null;
    }
  }

  /**
   * Captures the current snapshot of all application data (legacy sync entry point).
   * When IndexedDB is supported, metadata commit to localStorage is deferred until IDB confirms
   * persistence (GDA-003), eliminating orphaned metadata on crash or IDB error.
   * Prefer `createSnapshotAsync()` in all async workflows.
   * @param {string} reason - Cause of snapshot
   * @param {boolean} isManual - Whether triggered manually
   * @returns {object|null} The created snapshot payload object
   */
  static createSnapshot(reason = 'Point de restauration automatique', isManual = false) {
    try {
      this.sanitizeLegacyStorage();
      void this.requestPersistentStorage();

      const { fullSnapshot, metadata } = this.buildSnapshotPayload(reason, isManual);
      const idbSupported =
        Boolean(indexedDBService) &&
        typeof indexedDBService.isSupported === 'function' &&
        indexedDBService.isSupported();

      if (idbSupported && typeof indexedDBService.setItem === 'function') {
        snapshotDataCache.set(fullSnapshot.id, fullSnapshot);
        void indexedDBService
          .setItem(`gmao_snap_${fullSnapshot.id}`, fullSnapshot)
          .then((saved) => {
            if (saved) {
              this.commitSnapshotMetadata(metadata);
              this.changeCounter = 0;
              this.lastOperationResult = {
                operation: 'snapshot',
                ok: true,
                status: 'SUCCESS',
                snapshotId: fullSnapshot.id,
                timestamp: Date.now(),
              };
            } else {
              snapshotDataCache.delete(fullSnapshot.id);
              this.lastOperationResult = {
                operation: 'snapshot',
                ok: false,
                status: 'FAILED',
                reason: 'Échec de persistance IndexedDB du point de restauration.',
                snapshotId: fullSnapshot.id,
                timestamp: Date.now(),
              };
              Logger.error(
                `[AutoBackupService] Sync snapshot ${fullSnapshot.id} aborted: IndexedDB commit failed`
              );
            }
          })
          .catch((idbErr) => {
            snapshotDataCache.delete(fullSnapshot.id);
            this.lastOperationResult = {
              operation: 'snapshot',
              ok: false,
              status: 'FAILED',
              reason: 'Erreur IndexedDB lors de la sauvegarde.',
              snapshotId: fullSnapshot.id,
              timestamp: Date.now(),
            };
            Logger.warn('[AutoBackupService] IndexedDB snapshot persistence error', idbErr);
          });
        return fullSnapshot;
      }

      // Environments without IndexedDB support (fallback / unit tests without IDB)
      snapshotDataCache.set(fullSnapshot.id, fullSnapshot);
      const metaWritten = this.commitSnapshotMetadata(metadata);
      if (!metaWritten) {
        snapshotDataCache.delete(fullSnapshot.id);
        return null;
      }

      this.changeCounter = 0;
      this.lastOperationResult = {
        operation: 'snapshot',
        ok: true,
        status: 'SUCCESS',
        snapshotId: fullSnapshot.id,
        timestamp: Date.now(),
      };
      Logger.info(`[AutoBackupService] Snapshot created: ${fullSnapshot.id} (${reason})`, {
        counts: fullSnapshot.counts,
      });
      return fullSnapshot;
    } catch (err) {
      Logger.error('[AutoBackupService] Failed to create snapshot', err);
      return null;
    }
  }

  /**
   * List all stored snapshots sorted by most recent first
   * @returns {Array} List of snapshot headers/metadata items
   */
  static listSnapshots() {
    try {
      this.sanitizeLegacyStorage();
      const raw = localStorage.getItem(BACKUP_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      Logger.warn('[AutoBackupService] Could not parse snapshot history', err);
      return [];
    }
  }

  /**
   * Get a specific snapshot (with data payload) by ID
   * @param {string} snapshotId 
   * @returns {Promise<object|null>}
   */
  static async getSnapshotAsync(snapshotId) {
    if (snapshotDataCache.has(snapshotId)) {
      return snapshotDataCache.get(snapshotId);
    }

    try {
      if (indexedDBService && typeof indexedDBService.getItem === 'function') {
        const fromIDB = await indexedDBService.getItem(`gmao_snap_${snapshotId}`);
        if (fromIDB && fromIDB.data) {
          snapshotDataCache.set(snapshotId, fromIDB);
          return fromIDB;
        }
      }
    } catch (e) {
      Logger.warn(`[AutoBackupService] IDB read failed for ${snapshotId}`, e);
    }

    const list = this.listSnapshots();
    const found = list.find((s) => s.id === snapshotId);
    if (found && found.data) {
      snapshotDataCache.set(snapshotId, found);
      return found;
    }

    return found || null;
  }

  /**
   * Synchronous getSnapshot (checks cache and legacy storage)
   * @param {string} snapshotId 
   * @returns {object|null}
   */
  static getSnapshot(snapshotId) {
    if (snapshotDataCache.has(snapshotId)) {
      return snapshotDataCache.get(snapshotId);
    }
    const list = this.listSnapshots();
    return list.find((s) => s.id === snapshotId) || null;
  }

  /**
   * Restore state from a specific snapshot (GDA-001 fail-closed durability).
   * Never mutates Zustand or returns `true` when durable persistence (`setItemsBatch`) fails.
   * @param {string} snapshotId
   * @returns {Promise<boolean>}
   */
  static async restoreSnapshot(snapshotId) {
    try {
      let snapshot = snapshotDataCache.get(snapshotId);

      if (!snapshot || !snapshot.data) {
        snapshot = await this.getSnapshotAsync(snapshotId);
      }

      if (!snapshot || !snapshot.data) {
        this.lastOperationResult = {
          operation: 'restore_snapshot',
          ok: false,
          status: 'FAILED',
          reason: `Point de restauration introuvable ou vide (${snapshotId}).`,
          snapshotId,
          timestamp: Date.now(),
        };
        throw new Error(`Snapshot ${snapshotId} not found or has no restorable data`);
      }

      const preRestoreData = this.collectStorageDataForKeys(CRITICAL_KEYS);
      await this.createSnapshotAsync('Sauvegarde de sécurité avant restauration', false);

      const restorableEntries: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(snapshot.data)) {
        if (value !== undefined && value !== null) {
          restorableEntries[key] = value;
        }
      }

      const batchOk = await storageService.setItemsBatch(restorableEntries);
      if (!batchOk) {
        let rolledBack = false;
        if (Object.keys(preRestoreData).length > 0) {
          try {
            rolledBack = await storageService.setItemsBatch(preRestoreData);
          } catch {
            rolledBack = false;
          }
        }
        this.lastOperationResult = {
          operation: 'restore_snapshot',
          ok: false,
          status: 'FAILED',
          reason: 'Échec de persistance durable (IndexedDB / stockage local) lors de la restauration.',
          snapshotId,
          rolledBack,
          timestamp: Date.now(),
        };
        Logger.error(
          `[AutoBackupService] Restore aborted for ${snapshotId}: durable batch commit failed (rolledBack=${rolledBack})`
        );
        return false;
      }

      hydrateStoreFromStorageMap(snapshot.data);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gmao:state_synced', { detail: snapshot.data }));
      }

      this.lastOperationResult = {
        operation: 'restore_snapshot',
        ok: true,
        status: 'SUCCESS',
        snapshotId,
        timestamp: Date.now(),
      };
      Logger.info(`[AutoBackupService] Successfully restored snapshot: ${snapshotId}`);
      return true;
    } catch (err) {
      Logger.error(`[AutoBackupService] Restore failed for ${snapshotId}`, err);
      this.lastOperationResult = {
        operation: 'restore_snapshot',
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : 'Erreur lors de la restauration.',
        snapshotId,
        timestamp: Date.now(),
      };
      return false;
    }
  }

  /**
   * Delete a specific snapshot
   * @param {string} snapshotId 
   * @returns {boolean}
   */
  static deleteSnapshot(snapshotId) {
    try {
      snapshotDataCache.delete(snapshotId);
      if (indexedDBService && typeof indexedDBService.deleteItem === 'function') {
        indexedDBService.deleteItem(`gmao_snap_${snapshotId}`).catch(() => {});
      }

      const history = this.listSnapshots();
      const filtered = history.filter((s) => s.id !== snapshotId);
      this.safeSetLocalStorage(BACKUP_STORAGE_KEY, JSON.stringify(filtered));

      Logger.info(`[AutoBackupService] Deleted snapshot: ${snapshotId}`);
      return true;
    } catch (err) {
      Logger.error(`[AutoBackupService] Failed to delete snapshot ${snapshotId}`, err);
      return false;
    }
  }

  /**
   * Builds the operational JSON backup payload (without secrets or session tokens).
   */
  static buildOperationalSnapshotPayload(partitionType: 'master' | 'operations' | 'full' = 'full') {
    let targetKeys = CRITICAL_KEYS;
    if (partitionType === 'master') {
      targetKeys = MASTER_REFERENTIAL_KEYS;
    } else if (partitionType === 'operations') {
      targetKeys = OPERATIONS_HISTORY_KEYS;
    }

    const data = this.collectStorageDataForKeys(targetKeys);
    const counts = this.summarizeCounts(data);

    return {
      app: APP_NAME,
      partition: partitionType,
      exportDate: new Date().toISOString(),
      version: APP_VERSION,
      counts,
      data,
    };
  }

  /**
   * Export all current data as a standalone JSON backup file
   */
  static exportFullBackupJSON() {
    return this.exportPartitionJSON('full');
  }

  /**
   * Export specific partition
   * @param {'master'|'operations'|'full'} partitionType
   */
  static exportPartitionJSON(partitionType: 'master' | 'operations' | 'full' = 'full') {
    let label = 'Full';
    if (partitionType === 'master') {
      label = 'Referentiel_Master';
    } else if (partitionType === 'operations') {
      label = 'Historique_Operations';
    }

    const payload = this.buildOperationalSnapshotPayload(partitionType);
    const fileName = `CIOB_GMAO_${label}_${new Date().toISOString().split('T')[0]}.json`;
    void this.exportBackupToFileSystem(payload, fileName);
    return payload;
  }

  /**
   * Normalize any valid backup JSON (AutoBackupService format or gmao_state.json format)
   * into a sanitized map of canonical STORAGE_KEYS.
   */
  static parseAndNormalizeBackupJSON(jsonText: string): {
    valid: boolean;
    partition: string;
    exportDate: string | null;
    storageMap: Record<string, any>;
    counts: Record<string, number>;
    error?: string;
  } {
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          valid: false,
          partition: 'full',
          exportDate: null,
          storageMap: {},
          counts: {},
          error: 'Structure JSON invalide.',
        };
      }

      const rawData =
        parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)
          ? parsed.data
          : parsed;
      const partition = typeof parsed.partition === 'string' ? parsed.partition : 'full';
      const exportDate =
        typeof parsed.exportDate === 'string'
          ? parsed.exportDate
          : typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : null;

      const storageMap: Record<string, any> = {};
      for (const [key, value] of Object.entries(rawData)) {
        if (value === undefined) continue;
        if (CRITICAL_KEYS.includes(key)) {
          storageMap[key] = stripSecretsDeep(value);
        } else if (CANONICAL_PROP_TO_STORAGE_KEY[key]) {
          storageMap[CANONICAL_PROP_TO_STORAGE_KEY[key]] = stripSecretsDeep(value);
        }
      }

      const recognizedCount = Object.keys(storageMap).length;
      if (recognizedCount === 0) {
        return {
          valid: false,
          partition,
          exportDate,
          storageMap: {},
          counts: {},
          error: 'Aucune entité GMAO reconnue dans ce fichier JSON.',
        };
      }

      const counts = this.summarizeCounts(storageMap);
      return {
        valid: true,
        partition,
        exportDate,
        storageMap,
        counts,
      };
    } catch {
      return {
        valid: false,
        partition: 'full',
        exportDate: null,
        storageMap: {},
        counts: {},
        error: 'Fichier JSON illisible ou corrompu.',
      };
    }
  }

  /**
   * Import data from a JSON backup file (GDA-002 async fail-closed durability).
   * Awaits durable batch commit before mutating Zustand or returning `true`.
   * @param {string} jsonText
   * @returns {Promise<boolean>}
   */
  static async importFullBackupJSON(jsonText: string): Promise<boolean> {
    try {
      const normalized = this.parseAndNormalizeBackupJSON(jsonText);
      if (!normalized.valid) {
        this.lastOperationResult = {
          operation: 'import_json',
          ok: false,
          status: 'FAILED',
          reason: normalized.error || 'Fichier de sauvegarde invalide.',
          timestamp: Date.now(),
        };
        Logger.warn('[AutoBackupService] Rejected invalid backup JSON:', normalized.error);
        return false;
      }

      const { storageMap, partition } = normalized;
      const preImportData = this.collectStorageDataForKeys(CRITICAL_KEYS);
      await this.createSnapshotAsync(`Sauvegarde avant import ${partition}`, false);

      const criticalMap: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(storageMap)) {
        if (CRITICAL_KEYS.includes(key)) {
          criticalMap[key] = value;
        }
      }

      const batchOk = await storageService.setItemsBatch(criticalMap);
      if (!batchOk) {
        let rolledBack = false;
        if (Object.keys(preImportData).length > 0) {
          try {
            rolledBack = await storageService.setItemsBatch(preImportData);
          } catch {
            rolledBack = false;
          }
        }
        this.lastOperationResult = {
          operation: 'import_json',
          ok: false,
          status: 'FAILED',
          reason: 'Échec de persistance durable (IndexedDB / stockage local) lors de l’importation.',
          rolledBack,
          timestamp: Date.now(),
        };
        Logger.error(
          `[AutoBackupService] JSON backup import aborted (${partition}): durable batch commit failed (rolledBack=${rolledBack})`
        );
        return false;
      }

      hydrateStoreFromStorageMap(storageMap);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gmao:state_synced', { detail: storageMap }));
      }

      this.lastOperationResult = {
        operation: 'import_json',
        ok: true,
        status: 'SUCCESS',
        timestamp: Date.now(),
      };
      Logger.info(`[AutoBackupService] Backup imported durably (${partition})`);
      return true;
    } catch (err) {
      Logger.error('[AutoBackupService] Failed to import JSON backup', err);
      this.lastOperationResult = {
        operation: 'import_json',
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : "Erreur lors de l'importation.",
        timestamp: Date.now(),
      };
      return false;
    }
  }

  /**
   * Safely purge operations history partition across RAM, localStorage, and IndexedDB
   * while preserving 100% of Master Referential (GDA-004 + GDA-008).
   * Fails closed if the pre-reset safety snapshot cannot be durably persisted (unless explicitly overridden)
   * or if durable IndexedDB deletion fails.
   * @returns {Promise<boolean>}
   */
  static async resetOperationsHistory(
    options: { allowWithoutSafetyBackup?: boolean } = {}
  ): Promise<boolean> {
    try {
      const preResetOpsData = this.collectStorageDataForKeys(OPERATIONS_HISTORY_KEYS);
      const safetySnapshot = await this.createSnapshotAsync(
        'Sauvegarde avant réinitialisation des opérations',
        false
      );
      if (!safetySnapshot && !options.allowWithoutSafetyBackup) {
        this.lastOperationResult = {
          operation: 'reset_operations',
          ok: false,
          status: 'FAILED',
          reason:
            'Réinitialisation bloquée : impossible de confirmer la sauvegarde de sécurité préalable (GDA-008).',
          timestamp: Date.now(),
        };
        Logger.error(
          '[AutoBackupService] Operations reset aborted: pre-reset safety snapshot failed (GDA-008)'
        );
        return false;
      }

      const removedOk = await storageService.removeItemsBatchAsync([...OPERATIONS_HISTORY_KEYS]);
      if (!removedOk) {
        let rolledBack = false;
        if (Object.keys(preResetOpsData).length > 0) {
          try {
            rolledBack = await storageService.setItemsBatch(preResetOpsData);
          } catch {
            rolledBack = false;
          }
        }
        this.lastOperationResult = {
          operation: 'reset_operations',
          ok: false,
          status: 'FAILED',
          reason: 'Échec de purge durable (IndexedDB) de l’historique des opérations.',
          rolledBack,
          timestamp: Date.now(),
        };
        Logger.error(
          `[AutoBackupService] Operations reset aborted: durable IndexedDB purge failed (rolledBack=${rolledBack})`
        );
        return false;
      }

      const emptyOpsMap: Record<string, any> = {};
      for (const key of OPERATIONS_HISTORY_KEYS) {
        if (
          key === STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE ||
          key === STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES
        ) {
          emptyOpsMap[key] = {};
        } else if (key !== 'gmao_access_logs') {
          emptyOpsMap[key] = [];
        }
      }

      hydrateOperationsResetInStore(emptyOpsMap);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('gmao:state_synced', { detail: { action: 'reset_operations' } })
        );
      }

      this.lastOperationResult = {
        operation: 'reset_operations',
        ok: true,
        status: 'SUCCESS',
        timestamp: Date.now(),
      };
      Logger.info('[AutoBackupService] Operations history partition reset durably');
      return true;
    } catch (err) {
      Logger.error('[AutoBackupService] Failed to reset operations partition', err);
      this.lastOperationResult = {
        operation: 'reset_operations',
        ok: false,
        status: 'FAILED',
        reason: err instanceof Error ? err.message : 'Erreur lors de la réinitialisation.',
        timestamp: Date.now(),
      };
      return false;
    }
  }

  /**
   * Notify that data was modified; triggers an auto-snapshot every N changes
   * @param {number} threshold - Number of changes before auto-snapshot
   */
  static recordChange(threshold = 10) {
    this.changeCounter++;
    if (this.changeCounter >= threshold) {
      this.createSnapshot('Sauvegarde automatique après modifications', false);
    }
  }
}

// Automatically trigger persistent storage & sanitization on startup
if (typeof window !== 'undefined') {
  setTimeout(() => {
    AutoBackupService.sanitizeLegacyStorage();
    void AutoBackupService.requestPersistentStorage();
  }, 100);
}
