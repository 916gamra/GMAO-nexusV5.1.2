import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type express from 'express';
import { createServerSessionStore } from '../../core/security/serverSessionStore';
import { hashPasswordPBKDF2 } from '../../core/security/serverSession';
import {
  mountAuthRoutes,
  pruneAndCapThrottleMap,
  type LoginThrottleConfig,
} from '../../server/routes/authRoutes';
import type { GmaoDbState, LoginThrottleEntry } from '../../server/types';
import {
  AutoBackupService,
  BACKUP_STORAGE_KEY,
} from '../../core/backup/AutoBackupService';
import { indexedDBService } from '../../utils/indexedDBService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { useGmaoStore } from '../../store/useGmaoStore';
import { DataGateway } from '../../application/DataGateway';
import { StockRepo } from '../../application/repositories/StockRepo';
import { IncrementalStockIndex } from '../../application/IncrementalStockIndex';
import {
  MovementRepository,
  compareLamportOrder,
  type BroadcastChannelLike,
  type RemoteStockSyncMessage,
  type StockIndexStoreLike,
} from '../../application/MovementRepository';
import {
  SyncQueueService,
  type SyncQueueItem,
} from '../../services/syncQueueService';
import {
  AUDIT_CHAIN_GENESIS_HASH,
  createAuditChainCheckpoint,
  createChainedServerAuditEntry,
  verifyServerAuditChain,
} from '../../core/security/auditChain';

type RouteHandler = (req: any, res: any) => unknown;

function createMockExpressHarness() {
  const routes = new Map<string, RouteHandler>();
  const app = {
    post: (routePath: string, handler: RouteHandler) => {
      routes.set(`POST ${routePath}`, handler);
    },
    get: (routePath: string, handler: RouteHandler) => {
      routes.set(`GET ${routePath}`, handler);
    },
  } as unknown as express.Application;

  const invoke = (
    method: 'POST' | 'GET',
    routePath: string,
    options: {
      body?: Record<string, unknown>;
      headers?: Record<string, string>;
      ip?: string;
    } = {}
  ) => {
    const handler = routes.get(`${method} ${routePath}`);
    if (!handler) {
      throw new Error(`Route not registered: ${method} ${routePath}`);
    }
    let statusCode = 200;
    let jsonPayload: any = undefined;
    const responseHeaders: Record<string, string> = {};

    const req = {
      body: options.body ?? {},
      headers: options.headers ?? {},
      ip: options.ip ?? '127.0.0.1',
      socket: { remoteAddress: options.ip ?? '127.0.0.1' },
    };

    const res = {
      status(code: number) {
        statusCode = code;
        return this;
      },
      setHeader(name: string, val: string) {
        responseHeaders[name.toLowerCase()] = val;
      },
      json(payload: unknown) {
        jsonPayload = payload;
        return this;
      },
    };

    handler(req, res);
    return { status: statusCode, body: jsonPayload, headers: responseHeaders };
  };

  return { app, invoke };
}

/**
 * Realistic shared in-memory IDBDatabase mock implementing W3C IndexedDB serialized
 * `readwrite` transactions over the `'queue'` object store so two `SyncQueueService`
 * instances can race concurrently on the exact same storage backend.
 */
function createSharedInMemorySyncIdb() {
  const records = new Map<number, SyncQueueItem>();
  let rwTail: Promise<void> = Promise.resolve();

  const db = {
    transaction(_storeNames: string[], mode: IDBTransactionMode = 'readonly') {
      const tx: {
        oncomplete?: (() => void) | null;
        onerror?: (() => void) | null;
        onabort?: (() => void) | null;
        objectStore: (name: string) => any;
      } = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({}),
      };

      const runInTx = <T>(
        fn: () => T,
        onDone: (req: any, result: T) => void,
        finalizeAfter = false
      ) => {
        const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
        const execute = () =>
          new Promise<void>((resolve) => {
            queueMicrotask(() => {
              try {
                const value = fn();
                req.result = value;
                onDone(req, value);
                if (finalizeAfter) {
                  queueMicrotask(() => {
                    tx.oncomplete?.();
                    resolve();
                  });
                } else {
                  resolve();
                }
              } catch (err) {
                req.error = err;
                req.onerror?.();
                tx.onerror?.();
                resolve();
              }
            });
          });

        if (mode === 'readwrite') {
          // Hold exclusive transaction lock across get -> put chains within the same tx
          rwTail = rwTail.then(() => execute());
        } else {
          void execute();
        }
        return req;
      };

      // For readwrite transactions, hold the lock until the transaction settles
      let releaseTxLock: (() => void) | null = null;
      let txStarted = false;
      const ensureReadWriteLock = (work: () => void) => {
        if (mode !== 'readwrite') {
          queueMicrotask(work);
          return;
        }
        if (!txStarted) {
          txStarted = true;
          rwTail = rwTail.then(
            () =>
              new Promise<void>((resolve) => {
                releaseTxLock = resolve;
                queueMicrotask(work);
              })
          );
        } else {
          queueMicrotask(work);
        }
      };

      const finishTx = () => {
        const release = releaseTxLock;
        releaseTxLock = null;
        tx.oncomplete?.();
        release?.();
      };

      tx.objectStore = () => ({
        get(id: number) {
          const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
          ensureReadWriteLock(() => {
            const found = records.get(id);
            req.result = found ? structuredClone(found) : undefined;
            const beforeHasPut = { called: false };
            (tx as any)._markPut = () => {
              beforeHasPut.called = true;
            };
            req.onsuccess?.();
            // If callback did NOT enqueue a follow-up `put()`, release the tx lock immediately
            if (!beforeHasPut.called) {
              finishTx();
            }
          });
          return req;
        },
        put(item: SyncQueueItem) {
          (tx as any)._markPut?.();
          const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
          ensureReadWriteLock(() => {
            records.set(item.id, structuredClone(item));
            req.result = item.id;
            req.onsuccess?.();
            finishTx();
          });
          return req;
        },
        add(item: SyncQueueItem) {
          const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
          ensureReadWriteLock(() => {
            records.set(item.id, structuredClone(item));
            req.result = item.id;
            req.onsuccess?.();
            finishTx();
          });
          return req;
        },
        delete(id: number) {
          const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
          ensureReadWriteLock(() => {
            records.delete(id);
            req.onsuccess?.();
            finishTx();
          });
          return req;
        },
        clear() {
          const req: any = { result: undefined, error: null, onsuccess: null, onerror: null };
          ensureReadWriteLock(() => {
            records.clear();
            req.onsuccess?.();
            finishTx();
          });
          return req;
        },
        getAll() {
          return runInTx(
            () => Array.from(records.values()).map((r) => structuredClone(r)),
            (req) => req.onsuccess?.(),
            false
          );
        },
      });

      return tx;
    },
  } as unknown as IDBDatabase;

  return { db, records };
}

function createManualIndexStore(): StockIndexStoreLike {
  const index = new IncrementalStockIndex();
  return {
    index,
    markHydrated: () => undefined,
    notifyRef: () => undefined,
    notifyAll: () => undefined,
  };
}

describe('Deep Code Audit — Phase 1 Residuals & Phase 2 Security / Distributed Operations (SEC-001..004, GDA-007..010)', () => {
  const tempDirs: string[] = [];
  let idbStore: Map<string, unknown>;
  let initialStoreSnapshot: ReturnType<typeof useGmaoStore.getState>;

  const createTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-audit-sec-'));
    tempDirs.push(dir);
    return dir;
  };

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
    StockRepo.resetDurableCommitStateForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useGmaoStore.setState(initialStoreSnapshot);
    localStorage.clear();
    storageService.clearCache();
    AutoBackupService.clearSnapshotCacheForTests();
    StockRepo.resetDurableCommitStateForTests();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir) {
        try {
          fs.rmSync(dir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }
  });

  describe('SEC-001: Server Session Store Fail-Closed Disk Persistence & RAM Rollback', () => {
    const SESSION_SECRET = 'prod-strong-session-secret-2027-xyz';

    const buildAuthFixture = (dataDir: string, throttleConfig?: LoginThrottleConfig) => {
      const sessionStore = createServerSessionStore({ dataDir });
      const loginThrottleMap = new Map<string, LoginThrottleEntry>();
      const ipThrottleMap = new Map<string, LoginThrottleEntry>();
      const accountThrottleMap = new Map<string, LoginThrottleEntry>();
      const adminPasswordHash = hashPasswordPBKDF2('SuperSecure#2027!');
      const dbState = {
        authAccounts: [
          {
            id: 'ACC-ADMIN',
            username: 'admin',
            personnelId: 'USR-ADMIN',
            role: 'ADMIN',
            name: 'Directeur Usine',
            isActive: true,
            passwordHash: adminPasswordHash,
          },
        ],
        users: [
          {
            id: 'USR-ADMIN',
            nom: 'Directeur Usine',
            role: 'ADMIN',
            is_active: true,
          },
        ],
        technicians: [],
        operations: [],
      } as unknown as GmaoDbState;

      const harness = createMockExpressHarness();
      mountAuthRoutes(harness.app, {
        dbState,
        sessionStore,
        loginThrottleMap,
        ipThrottleMap,
        accountThrottleMap,
        throttleConfig,
        isProduction: true,
        getSessionSecretInfo: () => ({
          secret: SESSION_SECRET,
          source: 'ENV_SESSION_SECRET',
          missingInProduction: false,
        }),
      });

      return {
        harness,
        sessionStore,
        loginThrottleMap,
        ipThrottleMap,
        accountThrottleMap,
      };
    };

    it('fails closed (HTTP 503) on /auth/login and rolls back RAM when disk writeFileSync fails', () => {
      const dir = createTempDir();
      const { harness, sessionStore } = buildAuthFixture(dir);

      const writeSpy = vi.spyOn(fs, 'writeFileSync').mockImplementation(() => {
        throw new Error('ENOSPC: no space left on device');
      });

      const loginRes = harness.invoke('POST', '/api/gmao/auth/login', {
        body: { identifier: 'admin', password: 'SuperSecure#2027!' },
        ip: '10.0.0.10',
      });

      expect(loginRes.status).toBe(503);
      expect(loginRes.body).toMatchObject({
        success: false,
        code: 'SESSION_STORE_PERSIST_FAILED',
      });
      expect(loginRes.body.token).toBeUndefined();
      // RAM state MUST be rolled back cleanly — no ghost active session left behind
      expect(sessionStore.activeBySub.size).toBe(0);
      expect(sessionStore.revokedSessionIds.size).toBe(0);

      writeSpy.mockRestore();
    });

    it('fails closed (HTTP 503) on /auth/refresh and /auth/logout when renameSync fails, and persists revocation across restart once disk recovers', () => {
      const dir = createTempDir();
      const { harness, sessionStore } = buildAuthFixture(dir);

      // 1. Successful login persists session cleanly
      const loginRes = harness.invoke('POST', '/api/gmao/auth/login', {
        body: { identifier: 'admin', password: 'SuperSecure#2027!' },
        ip: '10.0.0.11',
      });
      expect(loginRes.status).toBe(200);
      const token = String(loginRes.body.token);
      expect(token.length).toBeGreaterThan(20);
      const initialActive = sessionStore.activeBySub.get('USR-ADMIN') || [];
      expect(initialActive).toHaveLength(1);
      const originalSid = initialActive[0].sid;

      // 2. Simulate disk failure during /auth/refresh -> HTTP 503 & RAM rolled back so old SID stays intact
      const renameSpy = vi.spyOn(fs, 'renameSync').mockImplementation(() => {
        throw new Error('EACCES: read-only filesystem');
      });

      const refreshFail = harness.invoke('POST', '/api/gmao/auth/refresh', {
        headers: { 'x-gmao-session': token },
        ip: '10.0.0.11',
      });
      expect(refreshFail.status).toBe(503);
      expect(refreshFail.body).toMatchObject({
        success: false,
        code: 'SESSION_STORE_PERSIST_FAILED',
      });
      expect(sessionStore.revokedSessionIds.has(originalSid)).toBe(false);
      expect(sessionStore.activeBySub.get('USR-ADMIN')?.[0]?.sid).toBe(originalSid);

      // 3. Simulate disk failure during /auth/logout -> HTTP 503 (never falsely reports success)
      const logoutFail = harness.invoke('POST', '/api/gmao/auth/logout', {
        headers: { 'x-gmao-session': token },
        ip: '10.0.0.11',
      });
      expect(logoutFail.status).toBe(503);
      expect(logoutFail.body).toMatchObject({
        success: false,
        code: 'SESSION_REVOCATION_PERSIST_FAILED',
      });
      // Defense-in-depth: revocation still active in live process RAM
      expect(sessionStore.revokedSessionIds.has(originalSid)).toBe(true);

      // 4. Restore disk writes, retry logout -> HTTP 200 and survives full server restart
      renameSpy.mockRestore();
      const logoutOk = harness.invoke('POST', '/api/gmao/auth/logout', {
        headers: { 'x-gmao-session': token },
        ip: '10.0.0.11',
      });
      expect(logoutOk.status).toBe(200);
      expect(logoutOk.body).toEqual({ success: true });

      const restartedStore = createServerSessionStore({ dataDir: dir });
      expect(restartedStore.revokedSessionIds.has(originalSid)).toBe(true);
    });
  });

  describe('GDA-007: Snapshot Metadata Write Failure Reporting (PARTIAL) & IndexedDB Recovery', () => {
    it('reports status=PARTIAL and returns null when IDB succeeds but localStorage metadata fails, then recovers unindexed snapshots cleanly', async () => {
      installInMemoryIdb();
      const machine = { id: 'M-REC-1', id_machine_registered: 'M-REC-1', nom: 'Compresseur Vis' };
      await storageService.setItemsBatch({ [STORAGE_KEYS.MACHINES]: [machine] });
      useGmaoStore.setState({ machines: [machine] as any });

      const originalSetItem = Storage.prototype.setItem;
      const setItemSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
        this: Storage,
        key: string,
        val: string
      ) {
        if (key === BACKUP_STORAGE_KEY) {
          throw new DOMException('QuotaExceededError', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, val);
      });

      const snap = await AutoBackupService.createSnapshotAsync('Quota pressure test', true);
      expect(snap).toBeNull();

      const lastResult = AutoBackupService.getLastOperationResult();
      expect(lastResult).not.toBeNull();
      expect(lastResult?.ok).toBe(false);
      expect(lastResult?.status).toBe('PARTIAL');
      expect(lastResult?.snapshotId).toBeTruthy();
      expect(AutoBackupService.listSnapshots()).toHaveLength(0);
      // Confirm full payload was actually written to IndexedDB
      expect(idbStore.has(`gmao_snap_${lastResult!.snapshotId}`)).toBe(true);

      // Restore localStorage quota, clear RAM cache, and run recovery scan
      setItemSpy.mockRestore();
      AutoBackupService.clearSnapshotCacheForTests();
      const recovery = await AutoBackupService.recoverUnindexedSnapshotsAsync();
      expect(recovery.recoveredCount).toBe(1);
      expect(AutoBackupService.listSnapshots()).toHaveLength(1);
      expect(AutoBackupService.listSnapshots()[0].id).toBe(lastResult!.snapshotId);

      // Prove recovered snapshot is genuinely restorable
      useGmaoStore.setState({ machines: [] });
      const restored = await AutoBackupService.restoreSnapshot(lastResult!.snapshotId!);
      expect(restored).toBe(true);
      expect(useGmaoStore.getState().machines).toEqual([expect.objectContaining(machine)]);
    });
  });

  describe('GDA-008: resetOperationsHistory Safety Snapshot Fail-Closed Guard', () => {
    it('aborts operations purge before deletion when pre-reset safety snapshot fails, unless explicitly overridden', async () => {
      installInMemoryIdb();
      const machine = { id: 'M-SAFE', id_machine_registered: 'M-SAFE', nom: 'Presse Hydr.' };
      const movement = { id: 'MV-SAFE-1', ref: 'PDR-SAFE', type: 'Sortie', quantite: 4 };
      await storageService.setItemsBatch({
        [STORAGE_KEYS.MACHINES]: [machine],
        [STORAGE_KEYS.MOUVEMENTS]: [movement],
      });
      useGmaoStore.setState({
        machines: [machine] as any,
        mouvements: [movement] as any,
      });

      // Force safety snapshot IDB write to fail
      const setItemSpy = vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);
      const removeSpy = vi.spyOn(indexedDBService, 'removeItem');

      const blockedOk = await AutoBackupService.resetOperationsHistory();
      expect(blockedOk).toBe(false);
      expect(AutoBackupService.getLastOperationResult()?.status).toBe('FAILED');
      // ZERO deletion attempts occurred
      expect(removeSpy).not.toHaveBeenCalled();
      expect(useGmaoStore.getState().mouvements).toEqual([movement]);
      expect(idbStore.get(STORAGE_KEYS.MOUVEMENTS)).toEqual([movement]);

      // Explicit override bypasses safety backup requirement when authorized
      const overrideOk = await AutoBackupService.resetOperationsHistory({
        allowWithoutSafetyBackup: true,
      });
      expect(overrideOk).toBe(true);
      expect(useGmaoStore.getState().mouvements).toEqual([]);
      expect(useGmaoStore.getState().machines).toEqual([machine]);

      setItemSpy.mockRestore();
    });
  });

  describe('GDA-009: Two-Tab Concurrent MovementRepository Convergence via Lamport Clock + opId', () => {
    it('converges concurrent equal-clock deltas across two independent tabs without dropping updates or double-applying replays', async () => {
      const storeA = createManualIndexStore();
      const storeB = createManualIndexStore();

      const outboundFromA: RemoteStockSyncMessage[] = [];
      const outboundFromB: RemoteStockSyncMessage[] = [];

      const createBufferedChannel = (
        bucket: RemoteStockSyncMessage[]
      ): BroadcastChannelLike => ({
        postMessage: (msg) => {
          bucket.push(structuredClone(msg) as RemoteStockSyncMessage);
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      });

      const tabA = new MovementRepository({
        originId: 'tab-alpha',
        indexStore: storeA,
        channel: createBufferedChannel(outboundFromA),
      });
      const tabB = new MovementRepository({
        originId: 'tab-beta',
        indexStore: storeB,
        channel: createBufferedChannel(outboundFromB),
      });

      try {
        // Initialize both tabs to identical stock baseline (100 units)
        storeA.index.rebuild([], new Map([['PDR-CONC', 100]]));
        storeB.index.rebuild([], new Map([['PDR-CONC', 100]]));

        // Concurrent mutations on both tabs BEFORE either receives the other's message
        // Both emit lamport = 1 simultaneously!
        tabA.add({ ref: 'PDR-CONC', type: 'Sortie', quantite: 15 });
        tabB.add({ ref: 'PDR-CONC', type: 'Sortie', quantite: 25 });

        expect(storeA.index.getStock('PDR-CONC')).toBe(85);
        expect(storeB.index.getStock('PDR-CONC')).toBe(75);
        expect(outboundFromA[0].lamport).toBe(1);
        expect(outboundFromB[0].lamport).toBe(1);

        // Cross-deliver messages in both directions
        expect(await tabB.handleRemoteMessage(outboundFromA[0])).toBe(true);
        expect(await tabA.handleRemoteMessage(outboundFromB[0])).toBe(true);

        // Both tabs MUST converge to 100 - 15 - 25 = 60 (neither delta dropped!)
        expect(storeA.index.getStock('PDR-CONC')).toBe(60);
        expect(storeB.index.getStock('PDR-CONC')).toBe(60);

        // Replaying the same messages or self-echo MUST be idempotent (zero double deduction)
        expect(await tabB.handleRemoteMessage(outboundFromA[0])).toBe(false);
        expect(await tabA.handleRemoteMessage(outboundFromB[0])).toBe(false);
        expect(await tabA.handleRemoteMessage(outboundFromA[0])).toBe(false);
        expect(storeA.index.getStock('PDR-CONC')).toBe(60);
        expect(storeB.index.getStock('PDR-CONC')).toBe(60);

        // Verify deterministic total-order tie-breaker on equal-lamport REBUILD
        expect(
          compareLamportOrder(
            { lamport: 5, originId: 'tab-alpha' },
            { lamport: 5, originId: 'tab-beta' }
          )
        ).toBeLessThan(0);

        const rebuildWinner = await tabA.handleRemoteMessage({
          kind: 'REBUILD',
          lamport: 10,
          originId: 'tab-beta',
          opId: 'tab-beta:10:1',
          deltas: [{ ref: 'PDR-CONC', type: 'Sortie', quantity: 30 }],
          initialStocks: [['PDR-CONC', 100]],
        });
        expect(rebuildWinner).toBe(true);
        expect(storeA.index.getStock('PDR-CONC')).toBe(70);

        // Equal lamport from lexicographically smaller originId MUST lose tie-break
        const rebuildLoser = await tabA.handleRemoteMessage({
          kind: 'REBUILD',
          lamport: 10,
          originId: 'tab-aaaa',
          opId: 'tab-aaaa:10:1',
          deltas: [{ ref: 'PDR-CONC', type: 'Sortie', quantity: 5 }],
          initialStocks: [['PDR-CONC', 100]],
        });
        expect(rebuildLoser).toBe(false);
        expect(storeA.index.getStock('PDR-CONC')).toBe(70);
      } finally {
        tabA.dispose();
        tabB.dispose();
      }
    });
  });

  describe('SEC-002: Two-Tab Concurrent SyncQueueService Distributed Claim & Lease Reclamation', () => {
    it('executes a shared IndexedDB queue item exactly once across two racing tabs and safely reclaims expired leases', async () => {
      const { db, records } = createSharedInMemorySyncIdb();

      const tabA = new SyncQueueService({
        instanceId: 'tab-worker-A',
        leaseDurationMs: 5_000,
        attachListeners: false,
      });
      const tabB = new SyncQueueService({
        instanceId: 'tab-worker-B',
        leaseDurationMs: 5_000,
        attachListeners: false,
      });
      tabA.db = db;
      tabB.db = db;
      tabA.isOnline = true;
      tabB.isOnline = true;

      let executionCount = 0;
      const winners: string[] = [];

      const createHandler = (tabName: string) => async () => {
        executionCount += 1;
        winners.push(tabName);
        await new Promise((r) => setTimeout(r, 15));
      };

      tabA.registerOperationHandler('SYNC_STOCK_DELTA', createHandler('A'));
      tabB.registerOperationHandler('SYNC_STOCK_DELTA', createHandler('B'));

      await tabA.add(
        { type: 'SYNC_STOCK_DELTA', payload: { ref: 'PDR-LEASE', qty: 2 } },
        'high',
        {},
        { deferProcess: true }
      );
      expect(records.size).toBe(1);

      // Both tabs race concurrently against the exact same IndexedDB queue
      await Promise.all([tabA.processQueue(), tabB.processQueue()]);

      expect(executionCount).toBe(1);
      expect(winners).toHaveLength(1);
      expect(records.size).toBe(0);

      // Active lease held by another live tab MUST NOT be stolen
      const activeLeaseItem: SyncQueueItem = {
        id: 900_001,
        opId: 'op-live-lease',
        timestamp: new Date().toISOString(),
        operation: { type: 'SYNC_STOCK_DELTA', opId: 'op-live-lease', payload: { ref: 'PDR-LIVE' } },
        metadata: {},
        priority: 'high',
        status: 'syncing',
        retries: 0,
        error: null,
        lastAttemptAt: new Date().toISOString(),
        nextRetryAt: null,
        replayableAcrossReload: true,
        claimOwner: 'live-tab-Z',
        leaseExpiresAt: Date.now() + 60_000,
      };
      records.set(activeLeaseItem.id, activeLeaseItem);

      await tabB.processQueue();
      expect(executionCount).toBe(1);
      expect(records.has(activeLeaseItem.id)).toBe(true);

      // Expired lease from a crashed tab MUST be reclaimed and executed exactly once
      const expiredLeaseItem: SyncQueueItem = {
        ...activeLeaseItem,
        id: 900_002,
        opId: 'op-expired-lease',
        operation: { type: 'SYNC_STOCK_DELTA', opId: 'op-expired-lease', payload: { ref: 'PDR-DEAD' } },
        claimOwner: 'crashed-tab-X',
        leaseExpiresAt: Date.now() - 2_000,
      };
      records.set(expiredLeaseItem.id, expiredLeaseItem);

      await tabB.processQueue();
      expect(executionCount).toBe(2);
      expect(winners[1]).toBe('B');
      expect(records.has(expiredLeaseItem.id)).toBe(false);
    });
  });

  describe('GDA-010: Serialized Durable Stock & Movement Commits from Store Actions', () => {
    it('routes setMouvements & setRawStock through serialized IndexedDB commits and emits gmao:stock_persistence_error on failure', async () => {
      installInMemoryIdb();

      const mvt = { id: 'MV-GDA10', ref: 'PDR-GDA10', type: 'Entrée', quantite: 12 };
      useGmaoStore.getState().setMouvements([mvt] as any);

      const okStatus = await DataGateway.flushStockDurableCommits();
      expect(okStatus.status).toBe('COMMITTED');
      expect(okStatus.durableTier).toBe('indexeddb');
      expect(okStatus.key).toBe(STORAGE_KEYS.MOUVEMENTS);
      expect(idbStore.get(STORAGE_KEYS.MOUVEMENTS)).toEqual([mvt]);

      // Simulate IndexedDB failure on stock catalog mutation -> FAILED status + observable event
      vi.spyOn(indexedDBService, 'setItem').mockResolvedValue(false);
      const persistenceErrors: CustomEvent[] = [];
      const onError = (e: Event) => persistenceErrors.push(e as CustomEvent);
      window.addEventListener('gmao:stock_persistence_error', onError);

      try {
        useGmaoStore.getState().setRawStock([
          { id: 'S-GDA10', ref: 'PDR-GDA10', designation: 'Courroie', stockInitial: 40 },
        ] as any);

        const failStatus = await DataGateway.flushStockDurableCommits();
        expect(failStatus.status).toBe('FAILED');
        expect(failStatus.key).toBe(STORAGE_KEYS.RAW_STOCK);
        expect(DataGateway.getStockDurableCommitStatus().status).toBe('FAILED');
        expect(persistenceErrors).toHaveLength(1);
        expect(persistenceErrors[0].detail).toMatchObject({
          status: 'FAILED',
          key: STORAGE_KEYS.RAW_STOCK,
        });
      } finally {
        window.removeEventListener('gmao:stock_persistence_error', onError);
      }
    });
  });

  describe('SEC-003: Bounded Login Throttle Maps & Independent Per-IP / Per-Account Rate Limits', () => {
    it('caps throttle maps under fake-identifier DoS spray and enforces per-account and per-IP locks independently', () => {
      const dir = createTempDir();
      const sessionStore = createServerSessionStore({ dataDir: dir });
      const loginThrottleMap = new Map<string, LoginThrottleEntry>();
      const ipThrottleMap = new Map<string, LoginThrottleEntry>();
      const accountThrottleMap = new Map<string, LoginThrottleEntry>();

      const dbState = {
        authAccounts: [
          {
            id: 'ACC-1',
            username: 'admin',
            personnelId: 'USR-ADMIN',
            role: 'ADMIN',
            name: 'Admin',
            isActive: true,
            passwordHash: hashPasswordPBKDF2('RealPass#2027'),
          },
        ],
        users: [{ id: 'USR-ADMIN', nom: 'Admin', role: 'ADMIN', is_active: true }],
        technicians: [],
        operations: [],
      } as unknown as GmaoDbState;

      const harness = createMockExpressHarness();
      mountAuthRoutes(harness.app, {
        dbState,
        sessionStore,
        loginThrottleMap,
        ipThrottleMap,
        accountThrottleMap,
        throttleConfig: {
          maxEntries: 35,
          combinedMaxFailures: 5,
          accountMaxFailures: 6,
          ipMaxFailures: 10,
        },
        isProduction: true,
        getSessionSecretInfo: () => ({
          secret: 'prod-secret-throttle-test-2027',
          source: 'ENV_SESSION_SECRET',
          missingInProduction: false,
        }),
      });

      // 1. DoS spray with 110 unique fake accounts & IPs -> all three maps strictly capped <= 35
      for (let i = 0; i < 110; i += 1) {
        const res = harness.invoke('POST', '/api/gmao/auth/login', {
          body: { identifier: `spray_user_${i}`, password: 'wrong' },
          ip: `10.10.${Math.floor(i / 250)}.${(i % 250) + 1}`,
        });
        expect(res.status).toBe(401);
      }
      expect(loginThrottleMap.size).toBeLessThanOrEqual(35);
      expect(ipThrottleMap.size).toBeLessThanOrEqual(35);
      expect(accountThrottleMap.size).toBeLessThanOrEqual(35);

      // 2. Distributed brute-force against 'admin' from 6 different IPs -> 7th attempt from new IP gets 429
      for (let i = 0; i < 6; i += 1) {
        const res = harness.invoke('POST', '/api/gmao/auth/login', {
          body: { identifier: 'admin', password: `bad-guess-${i}` },
          ip: `172.16.0.${i + 1}`,
        });
        expect(res.status).toBe(401);
      }
      const accountLockedRes = harness.invoke('POST', '/api/gmao/auth/login', {
        body: { identifier: 'admin', password: 'RealPass#2027' },
        ip: '172.16.0.99',
      });
      expect(accountLockedRes.status).toBe(429);
      expect(accountLockedRes.body).toMatchObject({ code: 'LOGIN_RATE_LIMITED' });

      // 3. Single-IP password spray across 10 distinct usernames -> 11th attempt from same IP gets 429
      for (let i = 0; i < 10; i += 1) {
        const res = harness.invoke('POST', '/api/gmao/auth/login', {
          body: { identifier: `target_acct_${i}`, password: 'wrong' },
          ip: '192.168.99.55',
        });
        expect(res.status).toBe(401);
      }
      const ipLockedRes = harness.invoke('POST', '/api/gmao/auth/login', {
        body: { identifier: 'brand_new_target', password: 'wrong' },
        ip: '192.168.99.55',
      });
      expect(ipLockedRes.status).toBe(429);
      expect(ipLockedRes.body).toMatchObject({ code: 'LOGIN_RATE_LIMITED' });

      // 4. Direct unit check on pruneAndCapThrottleMap expiry removal
      const testMap = new Map<string, LoginThrottleEntry>([
        ['expired', { failures: 1, lockUntil: 0, resetAt: 100 }],
        ['active', { failures: 1, lockUntil: 0, resetAt: 10_000 }],
      ]);
      pruneAndCapThrottleMap(testMap, 500, 10);
      expect(testMap.has('expired')).toBe(false);
      expect(testMap.has('active')).toBe(true);
    });
  });

  describe('SEC-004: Audit Chain Forensic Status & External Checkpoint Tamper Detection', () => {
    it('flags all-unchained logs as LEGACY_UNVERIFIED (isValid=false) and detects stripping, truncation, or full-chain rewrites via checkpoint', () => {
      const e1 = createChainedServerAuditEntry(
        {
          id: 'AUD-1',
          timestamp: '2027-01-02T08:00:00.000Z',
          version: 1,
          actor: 'ADMIN',
          action: 'UPDATE',
          entity: 'rawStock',
          summary: 'Initial stock',
        },
        AUDIT_CHAIN_GENESIS_HASH
      );
      const e2 = createChainedServerAuditEntry(
        {
          id: 'AUD-2',
          timestamp: '2027-01-02T08:05:00.000Z',
          version: 2,
          actor: 'ADMIN',
          action: 'UPDATE',
          entity: 'mouvements',
          summary: 'Sortie 5 units',
        },
        e1.current_hash
      );
      const e3 = createChainedServerAuditEntry(
        {
          id: 'AUD-3',
          timestamp: '2027-01-02T08:10:00.000Z',
          version: 3,
          actor: 'ADMIN',
          action: 'APPROVE',
          entity: 'sortieDemands',
          summary: 'Approved demand',
        },
        e2.current_hash
      );

      // 1. Intact chain
      const intact = verifyServerAuditChain([e1, e2]);
      expect(intact).toMatchObject({
        status: 'INTACT',
        isValid: true,
        isCryptographicallyVerified: true,
        checkedCount: 2,
        legacyUnchainedCount: 0,
      });

      // 2. Attacker strips hashes from ALL rows -> MUST NEVER return INTACT or isValid=true
      const stripped = [e1, e2].map(({ previous_hash: _p, current_hash: _c, ...rest }) => rest);
      const unchainedRes = verifyServerAuditChain(stripped);
      expect(unchainedRes).toMatchObject({
        status: 'LEGACY_UNVERIFIED',
        isValid: false,
        isCryptographicallyVerified: false,
        checkedCount: 0,
        legacyUnchainedCount: 2,
        reason: 'ALL_RECORDS_UNCHAINED',
      });

      // 3. External checkpoint captured at e2 passes when chain legitimately grows to e3
      const checkpoint = createAuditChainCheckpoint([e1, e2]);
      expect(checkpoint).not.toBeNull();
      expect(checkpoint?.checkedCount).toBe(2);
      expect(checkpoint?.headHash).toBe(e2.current_hash);

      const grownOk = verifyServerAuditChain([e1, e2, e3], { checkpoint });
      expect(grownOk).toMatchObject({
        status: 'INTACT',
        isValid: true,
        isCryptographicallyVerified: true,
        checkedCount: 3,
      });

      // 4. Checkpoint catches log truncation ([e1] only)
      const truncated = verifyServerAuditChain([e1], { checkpoint });
      expect(truncated).toMatchObject({
        status: 'TAMPERED',
        isValid: false,
        isCryptographicallyVerified: false,
        reason: 'CHECKPOINT_MISMATCH',
      });

      // 5. Checkpoint catches hash stripping
      const strippedWithCp = verifyServerAuditChain(stripped, { checkpoint });
      expect(strippedWithCp).toMatchObject({
        status: 'TAMPERED',
        isValid: false,
        reason: 'CHECKPOINT_MISMATCH',
      });

      // 6. Checkpoint catches complete chain rewrite from genesis
      const forged1 = createChainedServerAuditEntry(
        {
          id: 'AUD-1',
          timestamp: '2027-01-02T08:00:00.000Z',
          version: 1,
          actor: 'ADMIN',
          action: 'UPDATE',
          entity: 'rawStock',
          summary: 'Tampered initial stock',
        },
        AUDIT_CHAIN_GENESIS_HASH
      );
      const forged2 = createChainedServerAuditEntry(
        {
          id: 'AUD-2',
          timestamp: '2027-01-02T08:05:00.000Z',
          version: 2,
          actor: 'ADMIN',
          action: 'UPDATE',
          entity: 'mouvements',
          summary: 'Forged movement',
        },
        forged1.current_hash
      );
      const forgedWithCp = verifyServerAuditChain([forged1, forged2], { checkpoint });
      expect(forgedWithCp).toMatchObject({
        status: 'TAMPERED',
        isValid: false,
        isCryptographicallyVerified: false,
        reason: 'CHECKPOINT_MISMATCH',
      });
    });
  });
});
