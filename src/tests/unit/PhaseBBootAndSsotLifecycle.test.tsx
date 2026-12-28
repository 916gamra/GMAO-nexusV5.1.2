import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { indexedDBService } from '../../infrastructure/database/IndexedDBService';
import { migrateStorageOnce, loadCollection } from '../../infrastructure/persistence/migrateStorage';
import { DataGateway } from '../../application/DataGateway';
import { AutoBackupService } from '../../core/backup/AutoBackupService';
import { serverSyncService } from '../../services/serverSyncService';
import { syncQueueService } from '../../services/syncQueueService';
import { useAutoSave } from '../../hooks/useAutoSave';
import { useGmaoPersistence } from '../../hooks/useGmaoPersistence';
import {
  getInitialMachines,
  getInitialStock,
  getInitialMovements,
  getInitialPreventive,
  getInitialCorrective,
} from '../../store/slices/storeBootstrapSlice';

function createEmptyAutoSaveState(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pdrGroups: [],
    types: [],
    designations: [],
    families: [],
    templates: [],
    blueprints: [],
    compGroups: [],
    compFamilies: [],
    compTemplates: [],
    partGroups: [],
    partTypes: [],
    partDesignations: [],
    machines: [],
    generalSystemTypes: [],
    machineElementsLedger: [],
    warehouseItems: [],
    entrepotComponents: [],
    zones: [],
    users: [],
    technicians: [],
    operations: [],
    mouvements: [],
    sortieDemands: [],
    replenishmentOrders: [],
    rawStock: [],
    preventiveTasks: [],
    preventiveActions: [],
    preventiveGuides: [],
    preventivePlans: [],
    preventiveExecutions: [],
    meterReadings: [],
    auditEvents: [],
    sortiesExterne: [],
    correctiveInterventions: [],
    correctiveActionsByPanne: {},
    correctivePanneCategories: {},
    correctiveTravauxAFaire: [],
    correctiveIntervenants: [],
    iso14224CustomCodes: { modes: [], causes: [], actions: [] },
    workshopOrders: [],
    needRequests: [],
    atelierNotes: [],
    shiftHandovers: [],
    plantLayout2D: { positions: {} },
    machineDocuments: [],
    regulatoryControls: [],
    supplierContracts: [],
    technicianHabilitations: [],
    ...overrides,
  };
}

describe('Phase B — Boot Lifecycle, Data Injection & SSOT Integrity', () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(async () => {
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    await indexedDBService.clear('app_data');
    storageService.clearCache();
    syncQueueService.queue = [];
    syncQueueService.inMemoryOperations.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
      container = null;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('B-01a: cold boot and repeated simulated F5 reloads remain 100% empty with zero silent demo injection', async () => {
    for (let reload = 1; reload <= 3; reload++) {
      storageService.clearCache();
      migrateStorageOnce();
      await storageService.hydrateAllFromIndexedDB();

      const machines = getInitialMachines();
      const stock = getInitialStock();
      const movements = getInitialMovements();
      const preventive = getInitialPreventive();
      const corrective = getInitialCorrective();

      expect(machines.machines).toEqual([]);
      expect(machines.zones).toEqual([]);
      expect(stock.rawStock).toEqual([]);
      expect(movements.mouvements).toEqual([]);
      expect(preventive.tasks).toEqual([]);
      expect(corrective.interventions).toEqual([]);

      // Even if a caller passes allowDemoFallback: true with a demo seed, fresh boot MUST stay empty
      expect(
        loadCollection(STORAGE_KEYS.MACHINES, {
          allowDemoFallback: true,
          demoSeed: [{ id: 'FAKE-DEMO-1' }],
        })
      ).toEqual([]);
    }
  });

  it('B-02: promotes START_MODE from empty -> custom when real factory data is saved and preserves >128KB offloaded collections across F5 reload', async () => {
    const idbBacking = new Map<string, unknown>();
    vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
    vi.spyOn(indexedDBService, 'setItem').mockImplementation(async (k, v) => {
      idbBacking.set(k, v);
      return true;
    });
    vi.spyOn(indexedDBService, 'setItemsBatch').mockImplementation(async (map) => {
      for (const [k, v] of Object.entries(map)) {
        idbBacking.set(k, v);
      }
      return true;
    });
    vi.spyOn(indexedDBService, 'removeItem').mockImplementation(async (k) => {
      idbBacking.delete(k);
      return true;
    });
    vi.spyOn(indexedDBService, 'getAllEntries').mockImplementation(async () =>
      Object.fromEntries(idbBacking.entries())
    );
    vi.spyOn(indexedDBService, 'clear').mockResolvedValue(true);

    // 1. Factory clears all data explicitly (START_MODE='empty', DEMO_MODE=false)
    await DataGateway.clearAllForRealFactory();
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);

    // 2. Factory user saves real machines and a >128KB movements ledger (offloaded to IndexedDB!)
    const realMachine = { id: 'USINE-EXT-01', id_machine_registered: 'USINE-EXT-01', nom: 'Extrudeuse Principale' };
    const largeRealMovements = Array.from({ length: 1200 }, (_, i) => ({
      id: `REAL-MVT-${i + 1}`,
      ref: `PDR-${String(i).padStart(4, '0')}`,
      type: 'Sortie',
      quantite: 1,
      date: '2026-11-10',
      motif: 'Consommation réelle atelier production usine ligne 1',
    }));

    DataGateway.saveMachines([realMachine as any]);
    DataGateway.saveMouvements(largeRealMovements as any);
    await storageService.flushPendingWrites();

    // START_MODE MUST have transitioned to 'custom' (NOT stayed 'empty' and NOT become 'demo')
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('custom');
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    // Confirm movements were genuinely offloaded from localStorage (>128KB)
    expect(localStorage.getItem(STORAGE_KEYS.MOUVEMENTS)).toBeNull();
    expect(idbBacking.get(STORAGE_KEYS.MOUVEMENTS)).toHaveLength(1200);

    // Also simulate a stale START_MODE='empty' lingering in IndexedDB while localStorage has 'custom'
    idbBacking.set(STORAGE_KEYS.START_MODE, 'empty');

    // 3. Simulate F5 reload: clear RAM cache and run pre-boot hydration
    storageService.clearCache();
    const hydrated = await storageService.hydrateAllFromIndexedDB();
    expect(hydrated.source).toBe('indexeddb');

    // ALL 1,200 offloaded real movements and the real machine MUST survive reload intact!
    expect(storageService.getItem<unknown[]>(STORAGE_KEYS.MOUVEMENTS)).toHaveLength(1200);
    expect(storageService.getItem<any[]>(STORAGE_KEYS.MACHINES)).toEqual([
      expect.objectContaining({ id: 'USINE-EXT-01', nom: 'Extrudeuse Principale' }),
    ]);
  });

  it('B-01b: guards IndexedDB against useAutoSave overwriting with [] during slow hydration and rehydrates store on gmao:idb_hydrated', async () => {
    vi.useFakeTimers();

    const realMachines = [{ id: 'M-SLOW-IDB', nom: 'Presse Hydraulique 500T' }];
    const realMovements = [{ id: 'MVT-SLOW-1', ref: 'PDR-99', quantite: 3, type: 'Sortie' }];

    let resolveIdbRead!: (entries: Record<string, unknown>) => void;
    const deferredIdbEntries = new Promise<Record<string, unknown>>((resolve) => {
      resolveIdbRead = resolve;
    });

    vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
    vi.spyOn(indexedDBService, 'getAllEntries').mockReturnValue(deferredIdbEntries);
    vi.spyOn(indexedDBService, 'getItem').mockResolvedValue(null);
    const batchWriteSpy = vi.spyOn(indexedDBService, 'setItemsBatch').mockResolvedValue(true);
    vi.spyOn(serverSyncService, 'fetchServerState').mockResolvedValue({
      online: false,
      state: null,
      summary: serverSyncService.summarizeState({}),
    });
    vi.spyOn(serverSyncService, 'scheduleAutoPush').mockImplementation(() => {});

    // Mark MOUVEMENTS as offloaded in localStorage offload index (so localStorage has no copy)
    localStorage.setItem(STORAGE_KEYS.START_MODE, 'custom');
    localStorage.setItem(STORAGE_KEYS.IDB_OFFLOADED_KEYS, JSON.stringify([STORAGE_KEYS.MOUVEMENTS]));
    storageService.clearCache();

    // Start pre-boot hydration (still pending — simulates slow device exceeding 600ms fallback timer)
    const hydrationPromise = storageService.hydrateAllFromIndexedDB();
    expect(storageService.isHydrationInProgress()).toBe(true);

    const appliedPatches: Record<string, unknown>[] = [];
    const emptyMountedState = createEmptyAutoSaveState();

    function EarlyMountHarness() {
      useGmaoPersistence({
        state: emptyMountedState,
        setters: {
          applyRemoteStateUpdate: (patch: Record<string, unknown>) => {
            appliedPatches.push(patch);
          },
          setPreventiveTasks: () => {},
          setPreventiveExecutions: () => {},
        },
        validators: {},
        onStateChange: null,
      });
      return null;
    }

    await act(async () => {
      root!.render(React.createElement(EarlyMountHarness));
    });

    // Advance past useAutoSave's 1000ms debounce while IndexedDB hydration is STILL in flight
    await act(async () => {
      vi.advanceTimersByTime(1500);
    });

    // CRITICAL INVARIANT: useAutoSave MUST NOT have written empty [] over IndexedDB!
    expect(batchWriteSpy).not.toHaveBeenCalled();

    // Now IndexedDB finishes hydrating after mount
    resolveIdbRead({
      [STORAGE_KEYS.START_MODE]: 'custom',
      [STORAGE_KEYS.IDB_PRIMARY_MIGRATED]: 'true',
      [STORAGE_KEYS.MACHINES]: realMachines,
      [STORAGE_KEYS.MOUVEMENTS]: realMovements,
    });

    await act(async () => {
      await hydrationPromise;
    });

    expect(storageService.isHydrationInProgress()).toBe(false);
    // useGmaoPersistence MUST have caught gmao:idb_hydrated and patched the mounted store!
    expect(appliedPatches.length).toBeGreaterThanOrEqual(1);
    const mergedPatch = Object.assign({}, ...appliedPatches);
    expect(mergedPatch.machines).toEqual(realMachines);
    expect(mergedPatch.mouvements).toEqual(realMovements);
  });

  it('B-03a: startup sync NEVER force-overwrites unsynced local real-factory data when connecting to a server for the first time', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'custom');

    const localMachine = { id: 'M-LOCAL-1', nom: 'Compresseur Local' };
    const serverMachine = { id: 'M-SERVER-9', nom: 'Ancienne Machine Serveur' };

    vi.spyOn(serverSyncService, 'fetchServerState').mockResolvedValue({
      online: true,
      state: { version: 3, updatedAt: '2026-12-01T10:00:00Z', machines: [serverMachine] },
      summary: {
        version: 3,
        updatedAt: '2026-12-01T10:00:00Z',
        machinesCount: 1,
        stockCount: 0,
        preventiveCount: 0,
        correctiveCount: 0,
        movementsCount: 0,
        zonesCount: 0,
        totalItems: 1,
      },
    });
    const pullSpy = vi
      .spyOn(serverSyncService, 'pullFromServer')
      .mockResolvedValue({ success: false, conflict: { hasConflict: true } as any });

    function Harness() {
      useGmaoPersistence({
        state: createEmptyAutoSaveState({ machines: [localMachine] }),
        setters: {
          applyRemoteStateUpdate: () => {},
          setPreventiveTasks: () => {},
          setPreventiveExecutions: () => {},
        },
        validators: {},
        onStateChange: null,
      });
      return null;
    }

    await act(async () => {
      root!.render(React.createElement(Harness));
      await Promise.resolve();
      await Promise.resolve();
    });

    // Must call pullFromServer with force: false (NEVER force: true!)
    expect(pullSpy).toHaveBeenCalledTimes(1);
    expect(pullSpy.mock.calls[0][0]?.force).toBe(false);
  });

  it('B-03b: startup sync replays pending offline SyncQueue instead of wiping offline edits, and detectConflict catches same-count field edits', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'custom');
    serverSyncService.setLastSyncAt('2026-12-01T08:00:00.000Z');
    // Simulate a field-level edit (same record count: 1 machine locally, 1 machine on server)
    storageService.setItem('gmao_local_modified_at', '2026-12-01T09:30:00.000Z');

    const conflict = serverSyncService.detectConflict(
      { machines: [{ id: 'M-1', nom: 'Nom Modifié Hors-Ligne' }] },
      { machines: [{ id: 'M-1', nom: 'Ancien Nom Serveur' }], updatedAt: '2026-12-01T09:00:00.000Z' },
      'pull'
    );
    expect(conflict.hasConflict).toBe(true);
    expect(conflict.reason).toBe('DATA_DIVERGENCE');

    // Now test pending offline outbox queue on boot -> must replay queue, NOT force-pull
    syncQueueService.queue = [
      {
        id: 1,
        opId: 'op-offline-1',
        timestamp: '2026-12-01T09:30:00.000Z',
        operation: { type: 'PUSH_SERVER_STATE', options: { merge: true } },
        metadata: {},
        priority: 'high',
        status: 'pending',
        retries: 0,
        error: null,
        lastAttemptAt: null,
        nextRetryAt: null,
        replayableAcrossReload: true,
      },
    ];

    vi.spyOn(serverSyncService, 'fetchServerState').mockResolvedValue({
      online: true,
      state: { version: 4, updatedAt: '2026-12-01T10:00:00Z', machines: [{ id: 'M-1' }] },
      summary: {
        version: 4,
        updatedAt: '2026-12-01T10:00:00Z',
        machinesCount: 1,
        stockCount: 0,
        preventiveCount: 0,
        correctiveCount: 0,
        movementsCount: 0,
        zonesCount: 0,
        totalItems: 1,
      },
    });
    const pullSpy = vi.spyOn(serverSyncService, 'pullFromServer');
    const processSpy = vi.spyOn(syncQueueService, 'processQueue').mockResolvedValue(undefined);

    function Harness() {
      useGmaoPersistence({
        state: createEmptyAutoSaveState({ machines: [{ id: 'M-1', nom: 'Nom Modifié Hors-Ligne' }] }),
        setters: {
          applyRemoteStateUpdate: () => {},
          setPreventiveTasks: () => {},
          setPreventiveExecutions: () => {},
        },
        validators: {},
        onStateChange: null,
      });
      return null;
    }

    await act(async () => {
      root!.render(React.createElement(Harness));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(processSpy).toHaveBeenCalledWith({ ignoreBackoff: true });
    expect(pullSpy).not.toHaveBeenCalled();
  });

  it('B-04: clearAllForRealFactory keeps FULL_STATE_SNAPSHOT absent, blocks auto-push and server resurrection across reload', async () => {
    vi.useFakeTimers();
    const pushSpy = vi.spyOn(serverSyncService, 'scheduleAutoPush').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(serverSyncService, 'fetchServerState').mockResolvedValue({
      online: true,
      state: { version: 9, machines: [{ id: 'OLD-SERVER-MACHINE' }] },
      summary: {
        version: 9,
        updatedAt: '2026-12-01T10:00:00Z',
        machinesCount: 1,
        stockCount: 0,
        preventiveCount: 0,
        correctiveCount: 0,
        movementsCount: 0,
        zonesCount: 0,
        totalItems: 1,
      },
    });
    const pullSpy = vi.spyOn(serverSyncService, 'pullFromServer');

    // Seed real data + legacy key, then wipe factory
    DataGateway.saveMachines([{ id: 'M-OLD', nom: 'Old' } as any]);
    localStorage.setItem('gmao_machines', JSON.stringify([{ id: 'M-LEGACY' }]));
    await DataGateway.clearAllForRealFactory();

    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    expect(storageService.getItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT)).toBeNull();
    expect(localStorage.getItem('gmao_machines')).toBeNull();

    // Mount persistence + autosave with empty factory state (simulates post-clear + F5 reload)
    function EmptyFactoryHarness({ tick }: { tick: number }) {
      useAutoSave(createEmptyAutoSaveState(), 50);
      useGmaoPersistence({
        state: createEmptyAutoSaveState({ tick }),
        setters: {
          applyRemoteStateUpdate: () => {},
          setPreventiveTasks: () => {},
          setPreventiveExecutions: () => {},
        },
        validators: {},
        onStateChange: null,
      });
      return null;
    }

    await act(async () => {
      root!.render(React.createElement(EmptyFactoryHarness, { tick: 1 }));
    });
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });
    await act(async () => {
      root!.render(React.createElement(EmptyFactoryHarness, { tick: 2 }));
    });
    await act(async () => {
      vi.advanceTimersByTime(1200);
    });

    // Neither FULL_STATE_SNAPSHOT nor server pull nor destructive empty auto-push should fire
    expect(storageService.getItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT)).toBeNull();
    expect(pushSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(pullSpy).not.toHaveBeenCalled();
  });

  it('B-05: backup export -> factory clear -> backup import restores exact real factory data across simulated F5 reload', async () => {
    const idbBacking = new Map<string, unknown>();
    vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
    vi.spyOn(indexedDBService, 'setItem').mockImplementation(async (k, v) => {
      idbBacking.set(k, v);
      return true;
    });
    vi.spyOn(indexedDBService, 'setItemsBatch').mockImplementation(async (map) => {
      for (const [k, v] of Object.entries(map)) {
        idbBacking.set(k, v);
      }
      return true;
    });
    vi.spyOn(indexedDBService, 'removeItem').mockImplementation(async (k) => {
      idbBacking.delete(k);
      return true;
    });
    vi.spyOn(indexedDBService, 'getAllEntries').mockImplementation(async () =>
      Object.fromEntries(idbBacking.entries())
    );
    vi.spyOn(indexedDBService, 'clear').mockResolvedValue(true);

    // 1. Create real factory data
    DataGateway.saveZones([{ id_zone: 'Z-PROD-1', code_zone: 'Z-PROD-1', nom: 'Atelier Extrusion' } as any]);
    DataGateway.saveMachines([
      { id: 'M-REAL-77', id_machine_registered: 'M-REAL-77', nom: 'Extrudeuse Battenfeld', id_zone_default: 'Z-PROD-1' } as any,
    ]);
    DataGateway.saveStock([
      { ref: 'PDR-77', designation: 'Courroie Trapézoïdale', stockInitial: 15, prixUnitaire: 120 } as any,
    ]);
    await storageService.flushPendingWrites();

    // 2. Build full backup JSON snapshot
    const backupPayload = AutoBackupService.buildOperationalSnapshotPayload('full');
    const backupJson = JSON.stringify(backupPayload);

    // 3. Clear factory completely
    await DataGateway.clearAllForRealFactory();
    expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([]);
    expect(storageService.getItem(STORAGE_KEYS.RAW_STOCK)).toEqual([]);

    // 4. Restore backup JSON
    const restored = await AutoBackupService.importFullBackupJSON(backupJson);
    expect(restored).toBe(true);
    await storageService.flushPendingWrites();

    // 5. Simulate F5 reload
    storageService.clearCache();
    await storageService.hydrateAllFromIndexedDB();

    expect(storageService.getItem<any[]>(STORAGE_KEYS.MACHINES)).toEqual([
      expect.objectContaining({ id: 'M-REAL-77', nom: 'Extrudeuse Battenfeld' }),
    ]);
    expect(storageService.getItem<any[]>(STORAGE_KEYS.RAW_STOCK)).toEqual([
      expect.objectContaining({ ref: 'PDR-77', stockInitial: 15 }),
    ]);
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).not.toBe(true);
  });
});
