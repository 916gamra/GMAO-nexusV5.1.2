import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AutoBackupService,
  BACKUP_STORAGE_KEY,
} from '../../core/backup/AutoBackupService';
import { BackupService } from '../../utils/BackupService';
import { storageService } from '../../utils/storageService';
import { indexedDBService } from '../../utils/indexedDBService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { useGmaoStore } from '../../store/useGmaoStore';
import {
  DataGateway,
  classifyFactoryDataState,
} from '../../application/DataGateway';
import { movementRepository } from '../../application/MovementRepository';
import { stockIndexStore } from '../../application/StockIndexStore';
import { StockRepo } from '../../application/repositories/StockRepo';

/**
 * Phase 1 Deep Code Audit — Data Integrity & Persistence Regression Suite
 *
 * Proves all fixes for:
 *  - GDA-001: restoreSnapshot fail-closed durability + reload survival
 *  - GDA-002: async importFullBackupJSON fail-closed durability + reload survival
 *  - GDA-003: snapshot metadata written strictly AFTER IndexedDB confirmation (no crash window)
 *  - GDA-004: resetOperationsHistory purges RAM + localStorage + IndexedDB (zero resurrection on reload)
 *  - GDA-005: cross-tab BroadcastChannel REBUILD bypasses stale RAM cache & enforces monotonic revisions
 *  - GDA-006: referential-only plant boot never misclassified as START_MODE='empty'
 *  - Legacy BackupService P2: restores articles, movements, AND machines; fails closed on missing backup
 *  - StockRepo P1: saveMouvementsDurable / saveStockDurable confirm IndexedDB tier honestly
 */
describe('Phase 1 Deep Code Audit — Data Integrity & Persistence (GDA-001..GDA-006)', () => {
  let idbStore: Map<string, unknown>;
  let initialStoreSnapshot: ReturnType<typeof useGmaoStore.getState>;

  const installInMemoryIdb = () => {
    idbStore = new Map<string, unknown>();
    vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
    vi.spyOn(indexedDBService, 'setItem').mockImplementation(async (k: string, v: unknown) => {
      idbStore.set(k, structuredClone(v));
      return true;
    });
    vi.spyOn(indexedDBService, 'setItemsBatch').mockImplementation(
      async (map: Record<string, unknown>) => {
        for (const [k, v] of Object.entries(map)) {
          idbStore.set(k, structuredClone(v));
        }
        return true;
      }
    );
    vi.spyOn(indexedDBService, 'getItem').mockImplementation(
      async (k: string, fallback: any = null) =>
        idbStore.has(k) ? structuredClone(idbStore.get(k)) : fallback
    );
    vi.spyOn(indexedDBService, 'getAllEntries').mockImplementation(async () => {
      const entries: Record<string, unknown> = {};
      for (const [k, v] of idbStore.entries()) {
        entries[k] = structuredClone(v);
      }
      return entries;
    });
    vi.spyOn(indexedDBService, 'removeItem').mockImplementation(async (k: string) => {
      idbStore.delete(k);
      return true;
    });
    vi.spyOn(indexedDBService, 'deleteItem').mockImplementation(async (k: string) => {
      idbStore.delete(k);
      return true;
    });
  };

  beforeEach(() => {
    initialStoreSnapshot = useGmaoStore.getState();
    localStorage.clear();
    storageService.clearCache();
    AutoBackupService.clearSnapshotCacheForTests();
    AutoBackupService.isSanitized = false;
    AutoBackupService.lastOperationResult = null;
    movementRepository.resetRevisionForTests();
    stockIndexStore.index.rebuild([], new Map());
    useGmaoStore.setState({
      machines: [],
      zones: [],
      rawStock: [],
      mouvements: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      sortieDemands: [],
      technicians: [],
      operations: [],
      users: [],
      families: [],
      types: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useGmaoStore.setState(initialStoreSnapshot);
    localStorage.clear();
    storageService.clearCache();
    AutoBackupService.clearSnapshotCacheForTests();
  });

  describe('GDA-001 & GDA-002: Durable Restore / JSON Import + Reload Survival & IDB Failure Fail-Closed', () => {
    it('persists JSON backup import and snapshot restore durably to IndexedDB and survives full reload', async () => {
      installInMemoryIdb();

      // 1. Seed initial state & capture durable snapshot
      await storageService.setItemsBatch({
        [STORAGE_KEYS.MACHINES]: [{ id: 'M-INIT', id_machine_registered: 'M-INIT', nom: 'Presse 1' }],
        [STORAGE_KEYS.RAW_STOCK]: [{ id: 'S-1', ref: 'PDR-001', designation: 'Joint', stockInitial: 12 }],
      });
      useGmaoStore.setState({
        machines: [{ id: 'M-INIT', id_machine_registered: 'M-INIT', nom: 'Presse 1' }] as any,
        rawStock: [{ id: 'S-1', ref: 'PDR-001', designation: 'Joint', stockInitial: 12 }] as any,
      });

      const snap = await AutoBackupService.createSnapshotAsync('Before import', true);
      expect(snap).not.toBeNull();
      expect(idbStore.has(`gmao_snap_${snap!.id}`)).toBe(true);

      // 2. Import JSON backup (async durable commit)
      const jsonBackup = JSON.stringify({
        version: '5.1.3',
        partition: 'full',
        exportDate: new Date().toISOString(),
        data: {
          [STORAGE_KEYS.MACHINES]: [{ id: 'M-IMP', id_machine_registered: 'M-IMP', nom: 'Tour CNC' }],
          [STORAGE_KEYS.RAW_STOCK]: [{ id: 'S-2', ref: 'PDR-999', designation: 'Roulement', stockInitial: 50 }],
        },
      });

      const importOk = await AutoBackupService.importFullBackupJSON(jsonBackup);
      expect(importOk).toBe(true);
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('SUCCESS');
      expect(useGmaoStore.getState().machines[0]).toMatchObject({ id_machine_registered: 'M-IMP' });

      // Simulate full page reload (clear RAM + localStorage, re-hydrate from IndexedDB)
      storageService.clearCache();
      localStorage.clear();
      await storageService.hydrateAllFromIndexedDB();
      expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([
        expect.objectContaining({ id_machine_registered: 'M-IMP' }),
      ]);

      // 3. Restore original snapshot and verify reload survival back to M-INIT
      AutoBackupService.clearSnapshotCacheForTests();
      const restoreOk = await AutoBackupService.restoreSnapshot(snap!.id);
      expect(restoreOk).toBe(true);
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('SUCCESS');

      storageService.clearCache();
      localStorage.clear();
      await storageService.hydrateAllFromIndexedDB();
      expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([
        expect.objectContaining({ id_machine_registered: 'M-INIT' }),
      ]);
    });

    it('fails closed on IndexedDB failure during restoreSnapshot and importFullBackupJSON without mutating Zustand', async () => {
      installInMemoryIdb();

      // Seed live state that MUST remain untouched when IDB write fails
      const liveMachine = { id: 'M-LIVE', id_machine_registered: 'M-LIVE', nom: 'Ligne Active' };
      await storageService.setItemsBatch({ [STORAGE_KEYS.MACHINES]: [liveMachine] });
      useGmaoStore.setState({ machines: [liveMachine] as any });

      // Create a valid snapshot pointing to a different machine state
      const targetSnap = {
        id: 'snap-target-fail',
        timestamp: Date.now(),
        dateStr: '02/01/2027 10:00:00',
        reason: 'Target snapshot',
        isManual: true,
        counts: { machines: 1 },
        data: {
          [STORAGE_KEYS.MACHINES]: [
            { id: 'M-STALE', id_machine_registered: 'M-STALE', nom: 'Ancienne Ligne' },
          ],
        },
        version: '5.1.3',
      };
      idbStore.set(`gmao_snap_${targetSnap.id}`, targetSnap);

      // Force IndexedDB batch commit to fail
      vi.spyOn(indexedDBService, 'setItemsBatch').mockResolvedValue(false);

      const syncedEvents: Event[] = [];
      const listener = (e: Event) => syncedEvents.push(e);
      window.addEventListener('gmao:state_synced', listener);

      try {
        // GDA-001: restoreSnapshot MUST return false and NOT mutate Zustand
        const restoreOk = await AutoBackupService.restoreSnapshot(targetSnap.id);
        expect(restoreOk).toBe(false);
        expect(AutoBackupService.getLastOperationResult()?.status).toBe('FAILED');
        expect(useGmaoStore.getState().machines).toEqual([liveMachine]);
        expect(syncedEvents).toHaveLength(0);

        // GDA-002: importFullBackupJSON MUST return false and NOT mutate Zustand
        const importPayload = JSON.stringify({
          version: '5.1.3',
          partition: 'full',
          data: {
            [STORAGE_KEYS.MACHINES]: [
              { id: 'M-CORRUPT-IMPORT', id_machine_registered: 'M-CORRUPT-IMPORT', nom: 'Phantom' },
            ],
          },
        });
        const importOk = await AutoBackupService.importFullBackupJSON(importPayload);
        expect(importOk).toBe(false);
        expect(AutoBackupService.getLastOperationResult()?.status).toBe('FAILED');
        expect(useGmaoStore.getState().machines).toEqual([liveMachine]);
        expect(syncedEvents).toHaveLength(0);
      } finally {
        window.removeEventListener('gmao:state_synced', listener);
      }
    });
  });

  describe('GDA-003: Snapshot Crash Window — Metadata Written Strictly After IndexedDB Commit', () => {
    it('does not write metadata to localStorage when IndexedDB snapshot persistence fails', async () => {
      installInMemoryIdb();
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);

      const snap = await AutoBackupService.createSnapshotAsync('Crash window test', true);
      expect(snap).toBeNull();
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('FAILED');
      expect(AutoBackupService.listSnapshots()).toHaveLength(0);
      expect(localStorage.getItem(BACKUP_STORAGE_KEY)).toBeNull();
    });

    it('defers metadata commit in legacy sync createSnapshot until IndexedDB resolves true', async () => {
      installInMemoryIdb();
      let resolveIdb!: (ok: boolean) => void;
      vi.spyOn(indexedDBService, 'setItem').mockImplementation(
        () =>
          new Promise<boolean>((resolve) => {
            resolveIdb = resolve;
          })
      );

      const snap = AutoBackupService.createSnapshot('Deferred metadata test', false);
      expect(snap).not.toBeNull();
      // Before IDB resolves, metadata MUST NOT yet be published in localStorage
      expect(AutoBackupService.listSnapshots()).toHaveLength(0);

      // Simulate IDB failure -> metadata stays empty and cache entry is purged
      resolveIdb(false);
      await new Promise((r) => setTimeout(r, 0));
      expect(AutoBackupService.listSnapshots()).toHaveLength(0);
      expect(AutoBackupService.getSnapshot(snap!.id)).toBeNull();
    });
  });

  describe('GDA-004: Operations Reset Durable Purge Across RAM, localStorage, and IndexedDB', () => {
    it('purges operational keys from IndexedDB so zero deleted records resurrect on reload while preserving Master Referential', async () => {
      installInMemoryIdb();

      const masterMachine = { id: 'M-MASTER', id_machine_registered: 'M-MASTER', nom: 'Compresseur Master' };
      const masterStock = { id: 'ART-1', ref: 'PDR-100', designation: 'Filtre', stockInitial: 20 };
      const movement = { id: 'MVT-DEL-1', ref: 'PDR-100', type: 'Sortie', quantite: 5 };
      const intervention = { id: 'BT-DEL-1', code_machine: 'M-MASTER', statut: 'CLOTURE' };

      await storageService.setItemsBatch({
        [STORAGE_KEYS.MACHINES]: [masterMachine],
        [STORAGE_KEYS.RAW_STOCK]: [masterStock],
        [STORAGE_KEYS.MOUVEMENTS]: [movement],
        [STORAGE_KEYS.CORRECTIVE_INTERVENTIONS]: [intervention],
      });
      useGmaoStore.setState({
        machines: [masterMachine] as any,
        rawStock: [masterStock] as any,
        mouvements: [movement] as any,
        correctiveInterventions: [intervention] as any,
      });

      const ok = await AutoBackupService.resetOperationsHistory();
      expect(ok).toBe(true);
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('SUCCESS');

      // Live Zustand store: operations cleared, Master Referential preserved
      expect(useGmaoStore.getState().mouvements).toEqual([]);
      expect(useGmaoStore.getState().correctiveInterventions).toEqual([]);
      expect(useGmaoStore.getState().machines).toEqual([masterMachine]);
      expect(useGmaoStore.getState().rawStock).toEqual([masterStock]);

      // IndexedDB MUST NOT still retain the deleted operational keys
      expect(idbStore.has(STORAGE_KEYS.MOUVEMENTS)).toBe(false);
      expect(idbStore.has(STORAGE_KEYS.CORRECTIVE_INTERVENTIONS)).toBe(false);
      expect(idbStore.has(STORAGE_KEYS.MACHINES)).toBe(true);

      // Simulate hard reload: clear RAM + localStorage, hydrate from IndexedDB -> ZERO resurrection
      storageService.clearCache();
      localStorage.clear();
      await storageService.hydrateAllFromIndexedDB();
      expect(storageService.getItem(STORAGE_KEYS.MOUVEMENTS)).toBeNull();
      expect(storageService.getItem(STORAGE_KEYS.CORRECTIVE_INTERVENTIONS)).toBeNull();
      expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([masterMachine]);
    });

    it('fails closed if IndexedDB deletion fails during resetOperationsHistory without falsely clearing Zustand', async () => {
      installInMemoryIdb();
      const movement = { id: 'MVT-KEEP', ref: 'PDR-100', type: 'Sortie', quantite: 3 };
      await storageService.setItemsBatch({ [STORAGE_KEYS.MOUVEMENTS]: [movement] });
      useGmaoStore.setState({ mouvements: [movement] as any });

      vi.spyOn(indexedDBService, 'removeItem').mockResolvedValue(false);

      const ok = await AutoBackupService.resetOperationsHistory();
      expect(ok).toBe(false);
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('FAILED');
      expect(useGmaoStore.getState().mouvements).toEqual([movement]);
    });
  });

  describe('Legacy BackupService DB Restore Path (P2)', () => {
    it('restores articles, movements, AND machines and fails closed when backup key is missing', async () => {
      const updatedRecords: Array<{ store: string; record: unknown }> = [];
      const mockDb = {
        async update(store: string, record: unknown) {
          updatedRecords.push({ store, record });
        },
      };

      // Missing backup MUST fail closed (false), never silently return true
      expect(await BackupService.restoreBackup(mockDb, 'backup_missing_999')).toBe(false);

      const backupId = 'backup_legacy_full_1';
      localStorage.setItem(
        backupId,
        JSON.stringify({
          id: backupId,
          timestamp: new Date().toISOString(),
          data: {
            articles: [{ id: 'A-1', ref: 'REF-1' }],
            movements: [{ id: 'M-1', ref: 'REF-1', quantite: 2 }],
            machines: [{ id: 'MAC-1', nom: 'Pompe' }],
          },
        })
      );

      const ok = await BackupService.restoreBackup(mockDb, backupId);
      expect(ok).toBe(true);
      expect(updatedRecords).toEqual([
        { store: 'articles', record: { id: 'A-1', ref: 'REF-1' } },
        { store: 'movements', record: { id: 'M-1', ref: 'REF-1', quantite: 2 } },
        { store: 'machines', record: { id: 'MAC-1', nom: 'Pompe' } },
      ]);
    });
  });

  describe('GDA-005: Cross-Tab REBUILD Cache Freshness & Monotonic Revision Ordering', () => {
    it('rebuilds stock index accurately on payloaded and bare REBUILD even when tab RAM cache is stale, and rejects older revisions', async () => {
      installInMemoryIdb();

      // Tab B initially caches stale stock & movements in RAM
      storageService.setItem(STORAGE_KEYS.RAW_STOCK, [
        { ref: 'PDR-SYNC', stockInitial: 100 },
      ]);
      storageService.setItem(STORAGE_KEYS.MOUVEMENTS, [
        { id: 'OLD-1', ref: 'PDR-SYNC', type: 'Sortie', quantite: 10 },
      ]);
      movementRepository.bulkReplace(
        [{ id: 'OLD-1', ref: 'PDR-SYNC', type: 'Sortie', quantite: 10 }],
        new Map([['PDR-SYNC', 100]])
      );
      expect(stockIndexStore.index.getStock('PDR-SYNC')).toBe(90);

      // Simulate Tab A writing newer authoritative state directly to IndexedDB (bypassing Tab B RAM cache)
      idbStore.set(STORAGE_KEYS.RAW_STOCK, [{ ref: 'PDR-SYNC', stockInitial: 100 }]);
      idbStore.set(STORAGE_KEYS.MOUVEMENTS, [
        { id: 'NEW-1', ref: 'PDR-SYNC', type: 'Sortie', quantite: 35 },
      ]);

      // Bare REBUILD without inline payload MUST bypass Tab B stale RAM cache via getFreshItemAsync
      const newerRev = movementRepository.getLastAppliedRevision() + 100;
      const appliedBare = await movementRepository.handleRemoteMessage({
        kind: 'REBUILD',
        revision: newerRev,
      });
      expect(appliedBare).toBe(true);
      expect(stockIndexStore.index.getStock('PDR-SYNC')).toBe(65);

      // Stale older REBUILD MUST be ignored
      const appliedStale = await movementRepository.handleRemoteMessage({
        kind: 'REBUILD',
        revision: newerRev - 50,
        deltas: [{ ref: 'PDR-SYNC', type: 'Sortie', quantity: 1 }],
        initialStocks: [['PDR-SYNC', 100]],
      });
      expect(appliedStale).toBe(false);
      expect(stockIndexStore.index.getStock('PDR-SYNC')).toBe(65);

      // Newer payloaded REBUILD applies immediately
      const appliedPayloaded = await movementRepository.handleRemoteMessage({
        kind: 'REBUILD',
        revision: newerRev + 10,
        deltas: [{ ref: 'PDR-SYNC', type: 'Sortie', quantity: 40 }],
        initialStocks: [['PDR-SYNC', 100]],
      });
      expect(appliedPayloaded).toBe(true);
      expect(stockIndexStore.index.getStock('PDR-SYNC')).toBe(60);
    });

    it('invalidates storageService memoryCache when another tab fires a window storage event', () => {
      storageService.setItem(STORAGE_KEYS.ZONES, [{ id_zone: 'Z-OLD', nom: 'Old' }]);
      expect(storageService.getItem(STORAGE_KEYS.ZONES)).toEqual([{ id_zone: 'Z-OLD', nom: 'Old' }]);

      // Simulate Tab A mutating localStorage directly and firing browser storage event
      const updated = [{ id_zone: 'Z-NEW', nom: 'Atelier Sud' }];
      localStorage.setItem(STORAGE_KEYS.ZONES, JSON.stringify(updated));
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEYS.ZONES,
          newValue: JSON.stringify(updated),
        })
      );

      expect(storageService.getItem(STORAGE_KEYS.ZONES)).toEqual(updated);
    });
  });

  describe('GDA-006: Referential-Only Plant Boot Classification', () => {
    it('classifies empty, referential-only, custom, and demo states accurately and sets START_MODE="custom" for referential-only server payloads', () => {
      expect(classifyFactoryDataState({})).toBe('EMPTY');
      expect(classifyFactoryDataState({ isDemoMode: true })).toBe('DEMO');
      expect(
        classifyFactoryDataState({
          zones: [{ id_zone: 'Z-1', nom: 'Atelier Nord' }],
          technicians: [{ id: 'T-1', nom: 'Karim' }],
        })
      ).toBe('REFERENTIAL_ONLY');
      expect(
        classifyFactoryDataState({
          zones: [{ id_zone: 'Z-1', nom: 'Atelier Nord' }],
          machines: [{ id_machine_registered: 'M-1', nom: 'Presse' }],
        })
      ).toBe('CUSTOM');

      // Referential-only loadFullServerState MUST NOT set START_MODE = 'empty'
      DataGateway.loadFullServerState({
        zones: [{ id_zone: 'Z-1', nom: 'Zone Production' }],
        families: [{ id: 'FAM-1', label: 'Compresseurs' }],
      });
      expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('custom');

      // Genuinely empty factory payload still sets START_MODE = 'empty'
      DataGateway.loadFullServerState({});
      expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    });
  });

  describe('StockRepo P1: Durable Async Movement & Stock Commits', () => {
    it('commits movements durably to IndexedDB and reports failure honestly when IDB fails', async () => {
      installInMemoryIdb();

      const okRes = await StockRepo.saveMouvementsDurable([
        { id: 'MVT-D1', ref: 'PDR-01', type: 'Entrée', quantite: 15 },
      ]);
      expect(okRes.ok).toBe(true);
      expect(okRes.durableTier).toBe('indexeddb');
      expect(idbStore.get(STORAGE_KEYS.MOUVEMENTS)).toHaveLength(1);

      // Force IndexedDB failure -> durable commit MUST report ok=false
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);
      const failRes = await DataGateway.saveMouvementsDurable([
        { id: 'MVT-D2', ref: 'PDR-01', type: 'Sortie', quantite: 5 },
      ]);
      expect(failRes.ok).toBe(false);
    });
  });
});
