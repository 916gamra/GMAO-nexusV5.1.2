import { useEffect, useRef } from 'react';
import { useAutoSave } from './useAutoSave';
import { useStateSync } from './useStateSync';
import { useEnterpriseDbSync } from './useEnterpriseDbSync';
import { indexedDBService } from '../infrastructure/database/IndexedDBService';
import { storageService } from '../utils/storageService';
import { STORAGE_KEYS } from '../infrastructure/persistence/storageKeys';
import { serverSyncService } from '../services/serverSyncService';
import { syncQueueService } from '../services/syncQueueService';

const ARRAY_FIELD_STORAGE_KEY_MAP: Record<string, string> = {
  pdrGroups: STORAGE_KEYS.PDR_GROUPS,
  types: STORAGE_KEYS.STOCK_TYPES,
  designations: STORAGE_KEYS.DESIGNATIONS,
  rawStock: STORAGE_KEYS.RAW_STOCK,
  families: STORAGE_KEYS.FAMILIES,
  templates: STORAGE_KEYS.TEMPLATES,
  blueprints: STORAGE_KEYS.BLUEPRINTS,
  machines: STORAGE_KEYS.MACHINES,
  generalSystemTypes: STORAGE_KEYS.GENERAL_SYSTEM_TYPES,
  zones: STORAGE_KEYS.ZONES,
  machineElementsLedger: STORAGE_KEYS.MACHINE_BOM,
  warehouseItems: STORAGE_KEYS.WAREHOUSE_ITEMS,
  entrepotComponents: STORAGE_KEYS.ENTREPOT_COMPONENTS,
  compGroups: STORAGE_KEYS.COMP_GROUPS,
  compFamilies: STORAGE_KEYS.COMP_FAMILIES,
  compTemplates: STORAGE_KEYS.COMP_TEMPLATES,
  partGroups: STORAGE_KEYS.PART_GROUPS,
  partTypes: STORAGE_KEYS.PART_TYPES,
  partDesignations: STORAGE_KEYS.PART_DESIGNATIONS,
  users: STORAGE_KEYS.PERSONNEL,
  technicians: STORAGE_KEYS.TECHNICIANS,
  operations: STORAGE_KEYS.OPERATIONS,
  mouvements: STORAGE_KEYS.MOUVEMENTS,
  sortieDemands: STORAGE_KEYS.SORTIE_DEMANDS,
  replenishmentOrders: STORAGE_KEYS.REPLENISHMENT_ORDERS,
  preventiveTasks: STORAGE_KEYS.PREVENTIVE_TASKS,
  preventiveActions: STORAGE_KEYS.PREVENTIVE_ACTIONS,
  preventiveGuides: STORAGE_KEYS.PREVENTIVE_GUIDES,
  preventivePlans: STORAGE_KEYS.PREVENTIVE_PLANS,
  preventiveExecutions: STORAGE_KEYS.PREVENTIVE_EXECUTIONS,
  meterReadings: STORAGE_KEYS.METER_READINGS,
  auditEvents: STORAGE_KEYS.AUDIT_EVENTS,
  sortiesExterne: STORAGE_KEYS.SORTIE_EXTERNE,
  correctiveInterventions: STORAGE_KEYS.CORRECTIVE_INTERVENTIONS,
  correctiveTravauxAFaire: STORAGE_KEYS.CORRECTIVE_TRAVAUX,
  correctiveIntervenants: STORAGE_KEYS.CORRECTIVE_INTERVENANTS,
  workshopOrders: STORAGE_KEYS.WORKSHOP_ORDERS,
  needRequests: STORAGE_KEYS.NEED_REQUESTS,
  atelierNotes: STORAGE_KEYS.ATELIER_NOTES,
  shiftHandovers: STORAGE_KEYS.SHIFT_HANDOVERS,
  machineDocuments: STORAGE_KEYS.MACHINE_DOCUMENTS,
  regulatoryControls: STORAGE_KEYS.REGULATORY_CONTROLS,
  supplierContracts: STORAGE_KEYS.SUPPLIER_CONTRACTS,
  technicianHabilitations: STORAGE_KEYS.TECHNICIAN_HABILITATIONS,
};

function countIsoEntries(obj: unknown): number {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 0;
  const rec = obj as { modes?: unknown[]; causes?: unknown[]; actions?: unknown[] };
  return (
    (Array.isArray(rec.modes) ? rec.modes.length : 0) +
    (Array.isArray(rec.causes) ? rec.causes.length : 0) +
    (Array.isArray(rec.actions) ? rec.actions.length : 0)
  );
}

function buildRehydrationPatch(
  currentState: Record<string, unknown>,
  snapshot?: Record<string, unknown> | null
): Record<string, unknown> {
  const offloadedSet = new Set(storageService.getPersistenceDiagnostics().offloadedKeys);
  const patch: Record<string, unknown> = {};

  for (const [field, storageKey] of Object.entries(ARRAY_FIELD_STORAGE_KEY_MAP)) {
    const currentVal = currentState?.[field];
    const mirrorVal = storageService.getItem<unknown>(storageKey, null);
    const snapVal = snapshot?.[field];
    const candidateVal =
      Array.isArray(mirrorVal) && mirrorVal.length > 0
        ? mirrorVal
        : Array.isArray(snapVal) && snapVal.length > 0
        ? snapVal
        : null;

    if (!candidateVal) continue;

    const isCurrentEmpty = !Array.isArray(currentVal) || currentVal.length === 0;
    const isOffloadedAndRicher =
      offloadedSet.has(storageKey) &&
      (!Array.isArray(currentVal) || candidateVal.length > currentVal.length);

    if (isCurrentEmpty || isOffloadedAndRicher) {
      patch[field] = candidateVal;
    }
  }

  const mirrorActionsByPanne = storageService.getItem<Record<string, unknown>>(
    STORAGE_KEYS.CORRECTIVE_ACTIONS_BY_PANNE,
    null
  );
  const snapActionsByPanne = snapshot?.correctiveActionsByPanne as Record<string, unknown> | undefined;
  const candidateActionsByPanne =
    mirrorActionsByPanne && typeof mirrorActionsByPanne === 'object' && !Array.isArray(mirrorActionsByPanne) && Object.keys(mirrorActionsByPanne).length > 0
      ? mirrorActionsByPanne
      : snapActionsByPanne && typeof snapActionsByPanne === 'object' && !Array.isArray(snapActionsByPanne) && Object.keys(snapActionsByPanne).length > 0
      ? snapActionsByPanne
      : null;
  const curActionsByPanne = currentState?.correctiveActionsByPanne as Record<string, unknown> | undefined;
  if (
    candidateActionsByPanne &&
    (!curActionsByPanne || typeof curActionsByPanne !== 'object' || Object.keys(curActionsByPanne).length === 0)
  ) {
    patch.correctiveActionsByPanne = candidateActionsByPanne;
  }

  const mirrorPanneCats = storageService.getItem<Record<string, unknown>>(
    STORAGE_KEYS.CORRECTIVE_PANNE_CATEGORIES,
    null
  );
  const snapPanneCats = snapshot?.correctivePanneCategories as Record<string, unknown> | undefined;
  const candidatePanneCats =
    mirrorPanneCats && typeof mirrorPanneCats === 'object' && !Array.isArray(mirrorPanneCats) && Object.keys(mirrorPanneCats).length > 0
      ? mirrorPanneCats
      : snapPanneCats && typeof snapPanneCats === 'object' && !Array.isArray(snapPanneCats) && Object.keys(snapPanneCats).length > 0
      ? snapPanneCats
      : null;
  const curPanneCats = currentState?.correctivePanneCategories as Record<string, unknown> | undefined;
  if (
    candidatePanneCats &&
    (!curPanneCats || typeof curPanneCats !== 'object' || Object.keys(curPanneCats).length === 0)
  ) {
    patch.correctivePanneCategories = candidatePanneCats;
  }

  const mirrorIso = storageService.getItem(STORAGE_KEYS.ISO14224_CUSTOM_CODES, null);
  const candidateIso = countIsoEntries(mirrorIso) > 0 ? mirrorIso : snapshot?.iso14224CustomCodes;
  if (countIsoEntries(currentState?.iso14224CustomCodes) === 0 && countIsoEntries(candidateIso) > 0) {
    patch.iso14224CustomCodes = candidateIso;
  }

  return patch;
}

function hasUnsyncedLocalMutations(): boolean {
  const queueState = syncQueueService.getState();
  if (queueState.pendingCount > 0) return true;

  const pendingDeleted = serverSyncService.getPendingDeletedIdsByEntity();
  if (Object.keys(pendingDeleted).length > 0) return true;

  const localModifiedAt = serverSyncService.getLocalModifiedAt();
  const lastSyncAt = serverSyncService.getLastSyncAt();
  const localTime = localModifiedAt ? new Date(localModifiedAt).getTime() : 0;
  const lastSyncTime = lastSyncAt ? new Date(lastSyncAt).getTime() : 0;

  return localTime > 0 && (!lastSyncTime || localTime > lastSyncTime + 1000);
}

/**
 * Handles persistence, debounced storage, multi-tab sync, and Enterprise database sync
 * Modularized and composed of useAutoSave, useStateSync, and useEnterpriseDbSync
 */
export function useGmaoPersistence({
  state,
  setters,
  validators,
  onStateChange,
}) {
  const hydratedFromIdb = useRef(false);
  const settersRef = useRef(setters);
  const stateRef = useRef(state);

  useEffect(() => {
    settersRef.current = setters;
    stateRef.current = state;
  });

  // 0.0 Rehydrate Zustand store immediately if pre-boot IndexedDB hydration finishes AFTER React mounted (600ms fallback race)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleIdbHydrated = () => {
      const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
      if (startMode === 'empty') return;
      const mirrorSnapshot = storageService.getItem<Record<string, unknown> | null>(
        STORAGE_KEYS.FULL_STATE_SNAPSHOT,
        null
      );
      const patch = buildRehydrationPatch(stateRef.current || {}, mirrorSnapshot);
      if (Object.keys(patch).length > 0 && typeof settersRef.current?.applyRemoteStateUpdate === 'function') {
        settersRef.current.applyRemoteStateUpdate(patch);
      }
    };
    window.addEventListener('gmao:idb_hydrated', handleIdbHydrated);
    return () => {
      window.removeEventListener('gmao:idb_hydrated', handleIdbHydrated);
    };
  }, []);

  // 0. L2 -> L1 Self-Healing Hydration from IndexedDB & Server-Authoritative Sync on initial mount
  useEffect(() => {
    if (hydratedFromIdb.current) return;
    hydratedFromIdb.current = true;

    const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
    // Block auto-hydration ONLY when factory was explicitly cleared to empty mode.
    // Real Factory Mode has DEMO_MODE === false and START_MODE === 'custom' (or unset) and MUST sync cleanly.
    if (startMode === 'empty') {
      return;
    }

    void (async () => {
      try {
        // First check if Server has authoritative persisted state
        const serverCheck = await serverSyncService.fetchServerState();
        if (serverCheck.online && serverCheck.state && serverCheck.summary.totalItems > 0) {
          const lastSyncAt = serverSyncService.getLastSyncAt();
          const localModifiedAt = serverSyncService.getLocalModifiedAt();
          const serverTime = serverCheck.summary.updatedAt
            ? new Date(serverCheck.summary.updatedAt).getTime()
            : 0;
          const localTime = localModifiedAt ? new Date(localModifiedAt).getTime() : 0;
          const lastSyncTime = lastSyncAt ? new Date(lastSyncAt).getTime() : 0;

          const pendingQueueCount = syncQueueService.getState().pendingCount;
          const localSummary = serverSyncService.summarizeState(stateRef.current || {});
          const unsyncedLocal = hasUnsyncedLocalMutations();

          if (pendingQueueCount > 0) {
            // Replay queued offline mutations before pulling so offline work is merged, never overwritten
            void syncQueueService.processQueue({ ignoreBackoff: true });
            return;
          }

          if (!lastSyncAt && localSummary.totalItems > 0) {
            // First connection of a workstation that already created local real-factory data:
            // use conflict-checked pull (force: false) so local data is NEVER silently destroyed
            await serverSyncService.pullFromServer({ force: false, setters: settersRef.current });
            return;
          }

          if (unsyncedLocal && localSummary.totalItems > 0) {
            // Local edits exist after last sync: never force-overwrite local state
            await serverSyncService.pullFromServer({ force: false, setters: settersRef.current });
            return;
          }

          // Safe authoritative pull: either an empty workstation joining the LAN, or clean synced client behind server
          if ((!lastSyncAt && localSummary.totalItems === 0) || (lastSyncTime > 0 && serverTime >= localTime)) {
            await serverSyncService.pullFromServer({ force: true, setters: settersRef.current });
            return;
          }
        }

        const idbSnap = await indexedDBService.getItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT);
        const snapshotObj =
          idbSnap && typeof idbSnap === 'object' ? (idbSnap as Record<string, unknown>) : null;
        const patch = buildRehydrationPatch(stateRef.current || {}, snapshotObj);

        if (Object.keys(patch).length > 0 && settersRef.current?.applyRemoteStateUpdate) {
          settersRef.current.applyRemoteStateUpdate(patch);
        }
      } catch {
        // Ignore IndexedDB or network read errors in restricted environments
      }
    })();
  }, []);

  // Synchronize external preventive_tasks_updated events (e.g. Excel / JSON import) with Zustand store
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleTasksUpdated = (e: any) => {
      if (e?.detail && Array.isArray(e.detail) && typeof settersRef.current?.setPreventiveTasks === 'function') {
        settersRef.current.setPreventiveTasks(e.detail);
      }
    };
    const handleExecutionsUpdated = (e: any) => {
      if (e?.detail && Array.isArray(e.detail) && typeof settersRef.current?.setPreventiveExecutions === 'function') {
        settersRef.current.setPreventiveExecutions(e.detail);
      }
    };
    window.addEventListener('preventive_tasks_updated', handleTasksUpdated);
    window.addEventListener('preventive_executions_updated', handleExecutionsUpdated);
    return () => {
      window.removeEventListener('preventive_tasks_updated', handleTasksUpdated);
      window.removeEventListener('preventive_executions_updated', handleExecutionsUpdated);
    };
  }, []);

  // 0.5 Periodic Network Polling controlled by SettingsDirectoryTab (gmao_polling_interval: 'off' | '5s' | '10s' | '30s')
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let intervalId: ReturnType<typeof setInterval> | null = null;

    const parseIntervalMs = (raw: string | null): number => {
      const val = String(raw || '10s').trim().toLowerCase();
      if (val === 'off' || val === 'manual') return 0;
      if (val === '5s') return 5000;
      if (val === '30s') return 30000;
      return 10000; // default 10s
    };

    let authPaused = false;

    const setupPolling = () => {
      authPaused = false;
      if (intervalId) {
        clearInterval(intervalId);
        intervalId = null;
      }
      const rawInterval = storageService.getItem(STORAGE_KEYS.POLLING_INTERVAL);
      const ms = parseIntervalMs(rawInterval != null ? String(rawInterval) : null);
      if (ms <= 0) return;

      intervalId = setInterval(async () => {
        if (authPaused) return;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
        const startMode = storageService.getItem(STORAGE_KEYS.START_MODE);
        if (startMode === 'empty') return;
        // Never overwrite unsynced local edits or race an active offline outbox replay during background polling
        if (hasUnsyncedLocalMutations()) return;
        try {
          const check = await serverSyncService.fetchServerState();
          if (check.authRejected) {
            authPaused = true;
            return;
          }
          if (!check.online || !check.state) return;
          const serverVersion = Number(check.state.version || 0);
          const localVersion = Number(serverSyncService.getLastServerVersion() || 0);
          if (serverVersion > 0 && serverVersion > localVersion) {
            await serverSyncService.pullFromServer({ force: false, setters: settersRef.current });
          }
        } catch {
          // Silent background check
        }
      }, ms);
    };

    setupPolling();
    window.addEventListener('gmao:sync_settings_updated', setupPolling);
    window.addEventListener('gmao:server_session_updated', setupPolling);
    return () => {
      if (intervalId) clearInterval(intervalId);
      window.removeEventListener('gmao:sync_settings_updated', setupPolling);
      window.removeEventListener('gmao:server_session_updated', setupPolling);
    };
  }, []);

  // 1. Debounced auto-save to LocalStorage and IndexedDB batch writes
  const { saveAllState } = useAutoSave(state, 1000, onStateChange);

  // 2. Real-time Multi-Window / Multi-Tab Synchronization via storage events
  useStateSync(setters, validators);

  // 3. Enterprise Domain Repositories synchronization with IndexedDB
  const { syncEnterpriseDb } = useEnterpriseDbSync(state);
  // Manual sync function is now exposed
  const manualSyncToIdb = syncEnterpriseDb;

  return { saveAllState, manualSyncToIdb };
}
