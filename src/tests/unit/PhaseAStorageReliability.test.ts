import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { IndexedDBService, indexedDBService } from '../../infrastructure/database/IndexedDBService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { DataGateway } from '../../application/DataGateway';
import { loadCollection } from '../../infrastructure/persistence/migrateStorage';
import { AutoBackupService } from '../../core/backup/AutoBackupService';

describe('Phase A — Data & Storage Reliability Hardening (A-01..A-03)', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    if (typeof localStorage !== 'undefined') {
      localStorage.clear();
    }
    await indexedDBService.clear('app_data');
    storageService.clearCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('A-01: IndexedDBService truthful failures, init recovery, and tx.onabort safety', () => {
    it('returns false honestly on setItem/setItemsBatch/removeItem when IndexedDB is supported but init() returns null', async () => {
      const svc = new IndexedDBService('TEST_FAIL_DB', 1, {
        retries: 1,
        openTimeoutMs: 50,
        retryBaseDelayMs: 5,
      });
      vi.spyOn(svc, 'isSupported').mockReturnValue(true);
      vi.spyOn(svc, 'init').mockResolvedValue(null);

      await expect(svc.setItem(STORAGE_KEYS.RAW_STOCK, [{ ref: 'PDR-1' }])).resolves.toBe(false);
      await expect(
        svc.setItemsBatch({ [STORAGE_KEYS.RAW_STOCK]: [{ ref: 'PDR-1' }] })
      ).resolves.toBe(false);
      await expect(svc.removeItem(STORAGE_KEYS.RAW_STOCK)).resolves.toBe(false);

      const health = svc.getHealthStatus();
      expect(health.supported).toBe(true);
      expect(health.connected).toBe(false);
      expect(health.lastError).toBeTruthy();
      expect(health.lastErrorAt).toBeTypeOf('number');
    });

    it('clears failed initPromise so a transient open failure can recover on subsequent calls', async () => {
      const svc = new IndexedDBService('TEST_RECOVER_DB', 1, {
        retries: 1,
        openTimeoutMs: 50,
        retryBaseDelayMs: 5,
      });
      vi.spyOn(svc, 'isSupported').mockReturnValue(true);

      const fakeDb = {
        objectStoreNames: { contains: () => true },
        close: vi.fn(),
        transaction: () => {
          const tx: Record<string, any> = {
            objectStore: () => ({ put: vi.fn() }),
          };
          queueMicrotask(() => tx.oncomplete?.());
          return tx;
        },
      };

      const openSpy = vi
        .spyOn(svc, '_openDB')
        .mockRejectedValueOnce(new Error('IndexedDB temporarily blocked'))
        .mockResolvedValueOnce(fakeDb);

      // First init fails cleanly and resets initPromise
      await expect(svc.init()).resolves.toBeNull();
      expect(svc.initPromise).toBeNull();
      expect(svc.getHealthStatus().lastError).toContain('temporarily blocked');

      // Second init recovers automatically without page reload
      await expect(svc.init()).resolves.toBe(fakeDb);
      expect(openSpy).toHaveBeenCalledTimes(2);
      expect(svc.getHealthStatus().connected).toBe(true);
      expect(svc.getHealthStatus().lastError).toBeNull();
      await expect(svc.setItem('gmao_probe', { ok: true })).resolves.toBe(true);
    });

    it('resolves false cleanly when a readwrite transaction aborts (tx.onabort)', async () => {
      const svc = new IndexedDBService('TEST_ABORT_DB', 1);
      vi.spyOn(svc, 'isSupported').mockReturnValue(true);

      const abortingDb = {
        objectStoreNames: { contains: () => true },
        transaction: () => {
          const tx: Record<string, any> = {
            error: new Error('QuotaExceededError: transaction aborted'),
            objectStore: () => ({
              put: vi.fn(),
              delete: vi.fn(),
              clear: vi.fn(),
            }),
          };
          queueMicrotask(() => tx.onabort?.());
          return tx;
        },
      };
      vi.spyOn(svc, 'init').mockResolvedValue(abortingDb);

      await expect(svc.setItem('gmao_test_abort', { v: 1 })).resolves.toBe(false);
      await expect(svc.setItemsBatch({ gmao_test_abort: { v: 2 } })).resolves.toBe(false);
      await expect(svc.removeItem('gmao_test_abort')).resolves.toBe(false);
      await expect(svc.put('machines', { id_machine_registered: 'M-1' })).resolves.toBe(false);
      await expect(svc.bulkPut('machines', [{ id_machine_registered: 'M-1' }])).resolves.toBe(false);
      await expect(svc.clear('machines')).resolves.toBe(false);
      expect(svc.getHealthStatus().lastError).toContain('QuotaExceededError');
    });
  });

  describe('A-02: storageService durability, offload rollback, diagnostics & AutoBackupService coherence', () => {
    it('rolls back localStorage deletion if an IndexedDB offload commit fails and reports degraded engine honestly', async () => {
      vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
      const idbSetSpy = vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);

      const previousSnapshot = JSON.stringify({ machines: [{ id: 'PREV-SAFE' }] });
      localStorage.setItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT, previousSnapshot);

      storageService.setItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT, {
        machines: [{ id: 'NEW-UNCOMMITTED' }],
      });
      const flushResult = await storageService.flushPendingWrites();

      expect(idbSetSpy).toHaveBeenCalled();
      expect(flushResult.ok).toBe(false);
      expect(flushResult.failedKeys).toContain(STORAGE_KEYS.FULL_STATE_SNAPSHOT);

      // Prior durable localStorage copy was restored instead of being lost
      expect(localStorage.getItem(STORAGE_KEYS.FULL_STATE_SNAPSHOT)).toBe(previousSnapshot);

      // FULL_STATE_SNAPSHOT is IDB_ONLY, so diagnostics must report memory-degraded
      const diag = storageService.getPersistenceDiagnostics();
      expect(diag.engine).toBe('memory-degraded');
      expect(diag.failedKeys).toContain(STORAGE_KEYS.FULL_STATE_SNAPSHOT);
    });

    it('reports localstorage-fallback when IndexedDB fails on a non-offloaded key still backed by localStorage', async () => {
      vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);

      const commit = await storageService.commitDurable(STORAGE_KEYS.ZONES, [{ id_zone: 'Z-1' }]);
      expect(commit.ok).toBe(false);
      expect(commit.durableTier).toBe('localstorage');
      expect(storageService.getPersistenceDiagnostics().engine).toBe('localstorage-fallback');
    });

    it('propagates IndexedDB delete failures in setItemsBatch and removeItemsBatchAsync and notifies listeners on setItemAsync', async () => {
      vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
      vi.spyOn(indexedDBService, 'setItemsBatch').mockResolvedValue(true);
      vi.spyOn(indexedDBService, 'removeItem').mockResolvedValue(false);
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(true);

      const batchOk = await storageService.setItemsBatch({
        [STORAGE_KEYS.MACHINES]: [{ id: 'M-1' }],
        [STORAGE_KEYS.FULL_STATE_SNAPSHOT]: null,
      });
      expect(batchOk).toBe(false);

      const removeBatchOk = await storageService.removeItemsBatchAsync([
        STORAGE_KEYS.MACHINES,
        STORAGE_KEYS.RAW_STOCK,
      ]);
      expect(removeBatchOk).toBe(false);

      const listener = vi.fn();
      const unsub = storageService.subscribeKeyChange(listener);
      const asyncOk = await storageService.setItemAsync(STORAGE_KEYS.ZONES, [{ id_zone: 'Z-ASYNC' }]);
      unsub();

      expect(asyncOk).toBe(true);
      expect(listener).toHaveBeenCalledWith([STORAGE_KEYS.ZONES]);
    });

    it('keeps RAM cache, localStorage, and IndexedDB coherent during AutoBackupService JSON import and snapshot restore', async () => {
      vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
      const idbBacking = new Map<string, unknown>();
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
      vi.spyOn(indexedDBService, 'getItem').mockImplementation(async (k, fallback = null) =>
        idbBacking.has(k) ? (idbBacking.get(k) as any) : fallback
      );

      // Seed initial state in storageService RAM cache
      storageService.setItem(STORAGE_KEYS.MACHINES, [{ id: 'OLD-M', nom: 'Ancienne Machine' }]);
      const snap = await AutoBackupService.createSnapshotAsync('Pre-import test', true);
      expect(snap).toBeTruthy();

      // Import JSON backup replacing machines -> RAM cache MUST update immediately (no stale shadow)
      const importPayload = JSON.stringify({
        version: '5.1.3',
        exportedAt: new Date().toISOString(),
        data: {
          [STORAGE_KEYS.MACHINES]: [{ id: 'IMP-M', nom: 'Machine Importée' }],
          [STORAGE_KEYS.START_MODE]: 'custom',
          [STORAGE_KEYS.DEMO_MODE]: false,
        },
      });
      expect(await AutoBackupService.importFullBackupJSON(importPayload)).toBe(true);
      await storageService.flushPendingWrites();
      expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([
        expect.objectContaining({ id: 'IMP-M', nom: 'Machine Importée' }),
      ]);

      // Restore earlier snapshot -> atomic batch restores OLD-M cleanly
      expect(await AutoBackupService.restoreSnapshot(snap!.id)).toBe(true);
      expect(storageService.getItem(STORAGE_KEYS.MACHINES)).toEqual([
        expect.objectContaining({ id: 'OLD-M', nom: 'Ancienne Machine' }),
      ]);
      expect(idbBacking.get(STORAGE_KEYS.MACHINES)).toEqual([
        expect.objectContaining({ id: 'OLD-M', nom: 'Ancienne Machine' }),
      ]);
    });
  });

  describe('A-03: DataGateway clearAllForRealFactory full 8-store wipe, honest idbSynced & initRealStock boundary', () => {
    it('wipes all 8 IndexedDB entity stores (including users and bom_ledger) and reports idbSynced honestly', async () => {
      vi.spyOn(indexedDBService, 'isSupported').mockReturnValue(true);
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(true);
      vi.spyOn(indexedDBService, 'setItemsBatch').mockResolvedValue(true);
      vi.spyOn(indexedDBService, 'removeItem').mockResolvedValue(true);
      const clearedStores: string[] = [];
      const clearSpy = vi.spyOn(indexedDBService, 'clear').mockImplementation(async (storeName = 'app_data') => {
        clearedStores.push(storeName);
        return true;
      });

      const okResult = await DataGateway.clearAllForRealFactory();
      expect(okResult.cleared).toBe(true);
      expect(okResult.idbSynced).toBe(true);
      expect(okResult.failedStores).toEqual([]);
      expect(clearedStores).toEqual(
        expect.arrayContaining([
          'preventive',
          'interventions',
          'movements',
          'machines',
          'articles',
          'warehouse_items',
          'users',
          'bom_ledger',
        ])
      );

      // Simulate failure on one entity store -> idbSynced must be false and name the failed store
      clearSpy.mockImplementation(async (storeName = 'app_data') => storeName !== 'bom_ledger');
      const degradedResult = await DataGateway.clearAllForRealFactory();
      expect(degradedResult.cleared).toBe(true);
      expect(degradedResult.idbSynced).toBe(false);
      expect(degradedResult.failedStores).toContain('store:bom_ledger');
    });

    it('keeps empty factory state across simulated reloads without silent demo reinjection', async () => {
      await DataGateway.clearAllForRealFactory();
      storageService.clearCache();

      for (let reload = 0; reload < 3; reload++) {
        await storageService.hydrateAllFromIndexedDB();
        expect(
          loadCollection(STORAGE_KEYS.RAW_STOCK, {
            allowDemoFallback: true,
            demoSeed: [{ ref: 'DEMO-NEVER' }],
          })
        ).toEqual([]);
        expect(
          loadCollection(STORAGE_KEYS.MACHINES, {
            allowDemoFallback: true,
            demoSeed: [{ id: 'DEMO-MACHINE' }],
          })
        ).toEqual([]);
        expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
        expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
      }
    });

    it('ensures deprecated initRealStock alias is never called by any production runtime file', () => {
      const srcRoot = path.resolve(process.cwd(), 'src');
      const hits: string[] = [];

      const scan = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === 'tests' || entry.name === '__tests__' || entry.name === '__mocks__') {
              continue;
            }
            scan(full);
          } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
            const rel = path.relative(srcRoot, full).replace(/\\/g, '/');
            if (rel === 'application/DataGateway.ts' || rel === 'types/store.ts') continue;
            const content = fs.readFileSync(full, 'utf-8');
            if (/\binitRealStock\b/.test(content)) {
              hits.push(rel);
            }
          }
        }
      };

      scan(srcRoot);
      expect(hits).toEqual([]);
    });
  });
});
