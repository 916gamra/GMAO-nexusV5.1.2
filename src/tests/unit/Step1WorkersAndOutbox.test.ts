import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { buildEmptyStructureZipBytes } from '../../application/folderStore';
import { getRefParcOfficialTemplate } from '../../services/import/unifiedImportPipeline';
import {
  buildTypeAExcelInWorker,
  createDataWorkerClient,
  getDataWorkerRuntimeMode,
  parseJsonTextInWorker,
  parseTypeAExcelInWorker,
  parseZipArchiveInWorker,
  type WorkerLike,
} from '../../services/workers/dataWorkerClient';
import {
  executeDataWorkerOperation,
  type DataWorkerRequestMessage,
  type DataWorkerResponseMessage,
} from '../../workers/dataProcessing.worker';
import { executeGuardedGlobalFileImportAsync } from '../../hooks/useAppExcelOperations';
import {
  computeBackoffDelayMs,
  syncQueueService,
} from '../../services/syncQueueService';

describe('Step 1 — Off-Main-Thread Web Worker Engine & Hardened Idempotent Outbox', () => {
  describe('1. Data Worker Engine & Main-Thread Fallback', () => {
    it('reports main-thread-fallback in Node/Vitest and round-trips Type A Excel without detaching caller buffer', async () => {
      expect(getDataWorkerRuntimeMode()).toBe('main-thread-fallback');

      const template = getRefParcOfficialTemplate();
      const xlsxBytes = await buildTypeAExcelInWorker(
        'REF_PARC',
        template as unknown as Record<string, unknown>
      );
      expect(xlsxBytes).toBeInstanceOf(Uint8Array);
      expect(xlsxBytes.byteLength).toBeGreaterThan(100);

      const originalArrayBuffer = xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength
      );
      const originalLen = originalArrayBuffer.byteLength;

      const parsed = await parseTypeAExcelInWorker(originalArrayBuffer);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.bundleType).toBe('REF_PARC');
      }
      // Caller's ArrayBuffer must remain intact (never detached)
      expect(originalArrayBuffer.byteLength).toBe(originalLen);
    });

    it('extracts and validates PKZIP archive entries off-main-thread via parseZipArchiveInWorker', async () => {
      const zipBytes = buildEmptyStructureZipBytes();
      expect(zipBytes.byteLength).toBeGreaterThan(200);

      const { entries, filesMap } = await parseZipArchiveInWorker(zipBytes);
      expect(entries.length).toBeGreaterThan(10);
      expect(filesMap.has('manifest.json')).toBe(true);
    });

    it('parses valid JSON and enforces byte ceiling in parseJsonTextInWorker', async () => {
      const parsed = await parseJsonTextInWorker<{ bundleType: string; count: number }>(
        '{"bundleType":"REF_PARC","count":42}'
      );
      expect(parsed).toEqual({ bundleType: 'REF_PARC', count: 42 });

      await expect(
        parseJsonTextInWorker('{"big":"' + 'x'.repeat(256) + '"}', 64)
      ).rejects.toThrow(/taille maximale dépassée/i);
    });

    it('routes Type A Excel through UnifiedImportPipeline and blocks Type B via executeGuardedGlobalFileImportAsync', async () => {
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet([{ Ref: 'PDR-999', Stock: 10 }]),
        'Stock_Actuel'
      );
      const typeBBytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array;

      const blocked = await executeGuardedGlobalFileImportAsync('export_screen.xlsx', {
        kind: 'XLSX',
        buffer: typeBBytes,
      });
      expect(blocked.accepted).toBe(false);
      expect(blocked.code).toBe('TYPE_B_EXCEL_BLOCKED');
    });
  });

  describe('2. Real WorkerLike RPC Transport, Transferable Buffers & Timeout Watchdog', () => {
    it('dispatches RPC over WorkerLike with reqId correlation and Transferable cloning', async () => {
      const transfersSeen: Transferable[][] = [];
      const terminateSpy = vi.fn();

      const fakeWorker: WorkerLike = {
        onmessage: null,
        onerror: null,
        terminate: terminateSpy,
        postMessage(message: DataWorkerRequestMessage, transfer?: Transferable[]) {
          transfersSeen.push(transfer ? [...transfer] : []);
          void executeDataWorkerOperation(message).then(
            ({ result }) => {
              const response = {
                reqId: message.reqId,
                ok: true as const,
                ...result,
              } as DataWorkerResponseMessage;
              fakeWorker.onmessage?.({ data: response } as MessageEvent<DataWorkerResponseMessage>);
            },
            (err: unknown) => {
              const response: DataWorkerResponseMessage = {
                reqId: message.reqId,
                ok: false,
                op: message.op,
                error: err instanceof Error ? err.message : 'Worker error',
              };
              fakeWorker.onmessage?.({ data: response } as MessageEvent<DataWorkerResponseMessage>);
            }
          );
        },
      };

      const client = createDataWorkerClient({
        workerFactory: () => fakeWorker,
        timeoutMs: 2_000,
      });

      expect(client.getRuntimeMode()).toBe('worker');

      const template = getRefParcOfficialTemplate();
      const xlsxBytes = await client.buildTypeAExcel(
        'REF_PARC',
        template as unknown as Record<string, unknown>
      );
      const callerBuf = xlsxBytes.buffer.slice(
        xlsxBytes.byteOffset,
        xlsxBytes.byteOffset + xlsxBytes.byteLength
      );
      const parsed = await client.parseTypeAExcel(callerBuf);

      expect(parsed.ok).toBe(true);
      // Parse call must pass a cloned ArrayBuffer as Transferable (not the caller's exact reference)
      expect(transfersSeen[1]).toHaveLength(1);
      expect(transfersSeen[1][0]).not.toBe(callerBuf);
      expect(callerBuf.byteLength).toBeGreaterThan(100);

      client.terminate();
      expect(terminateSpy).toHaveBeenCalledTimes(1);
    });

    it('terminates a hung worker on timeout watchdog and spawns a fresh worker on subsequent call', async () => {
      let spawnCount = 0;
      const terminatedIndices: number[] = [];

      const client = createDataWorkerClient({
        timeoutMs: 40,
        workerFactory: () => {
          spawnCount += 1;
          const idx = spawnCount;
          const worker: WorkerLike = {
            onmessage: null,
            onerror: null,
            terminate: () => {
              terminatedIndices.push(idx);
            },
            postMessage(message: DataWorkerRequestMessage) {
              if (idx === 1) {
                // First worker hangs intentionally to trigger watchdog
                return;
              }
              void executeDataWorkerOperation(message).then(({ result }) => {
                const response = {
                  reqId: message.reqId,
                  ok: true as const,
                  ...result,
                } as DataWorkerResponseMessage;
                worker.onmessage?.({ data: response } as MessageEvent<DataWorkerResponseMessage>);
              });
            },
          };
          return worker;
        },
      });

      await expect(client.parseJsonText('{"a":1}')).rejects.toThrow(/timed out/i);
      expect(terminatedIndices).toEqual([1]);

      // Next request spawns fresh worker #2 and succeeds cleanly
      const recovered = await client.parseJsonText<{ ok: boolean }>('{"ok":true}');
      expect(recovered).toEqual({ ok: true });
      expect(spawnCount).toBe(2);

      client.terminate();
      expect(terminatedIndices).toEqual([1, 2]);
    });
  });

  describe('3. Hardened Idempotent Offline Outbox (SyncQueueService)', () => {
    const TEST_OP = 'STEP1_TEST_OP';

    beforeEach(async () => {
      await syncQueueService.clearQueue();
      syncQueueService.unregisterOperationHandler(TEST_OP);
      syncQueueService.isOnline = true;
      syncQueueService.maxRetries = 3;
      syncQueueService.baseRetryDelayMs = 1_500;
      syncQueueService.maxRetryDelayMs = 60_000;
    });

    afterEach(async () => {
      syncQueueService.unregisterOperationHandler(TEST_OP);
      await syncQueueService.clearQueue();
      syncQueueService.isOnline = true;
    });

    it('generates strictly monotonic collision-free IDs and unique opIds under rapid burst', async () => {
      syncQueueService.isOnline = false;
      const items = [];
      for (let i = 0; i < 50; i += 1) {
        items.push(
          await syncQueueService.add(
            { type: TEST_OP, payload: { seq: i }, baseRev: 10 + i },
            'normal',
            { seq: i },
            { deferProcess: true }
          )
        );
      }

      const uniqueIds = new Set(items.map((x) => x.id));
      const uniqueOpIds = new Set(items.map((x) => x.opId));
      expect(uniqueIds.size).toBe(50);
      expect(uniqueOpIds.size).toBe(50);

      for (let i = 1; i < items.length; i += 1) {
        expect(items[i].id).toBeGreaterThan(items[i - 1].id);
      }
      expect(items[0].baseRev).toBe(10);
      expect(items[0].operation.baseRev).toBe(10);
    });

    it('deduplicates identical opId while pending and ignores already-acknowledged replays', async () => {
      const handler = vi.fn(async () => ({ ok: true }));
      syncQueueService.registerOperationHandler(TEST_OP, handler);
      syncQueueService.isOnline = false;

      const fixedOpId = 'op-idempotent-wo-42';
      const first = await syncQueueService.add(
        { type: TEST_OP, opId: fixedOpId, payload: { workOrderId: 'BT-42' } },
        'high',
        {},
        { deferProcess: true }
      );
      const duplicatePending = await syncQueueService.add(
        { type: TEST_OP, opId: fixedOpId, payload: { workOrderId: 'BT-42' } },
        'high',
        {},
        { deferProcess: true }
      );

      expect(duplicatePending.id).toBe(first.id);
      expect(syncQueueService.getState().pendingCount).toBe(1);

      syncQueueService.isOnline = true;
      await syncQueueService.processQueue();

      expect(handler).toHaveBeenCalledTimes(1);
      expect(syncQueueService.getState().queueLength).toBe(0);
      expect(syncQueueService.hasCompletedOpId(fixedOpId)).toBe(true);

      // Replaying the same opId after acknowledgement must be safely ignored
      const replayAfterAck = await syncQueueService.add(
        { type: TEST_OP, opId: fixedOpId, payload: { workOrderId: 'BT-42' } },
        'high'
      );
      expect(replayAfterAck.status).toBe('completed');
      expect(syncQueueService.getState().queueLength).toBe(0);
      expect(handler).toHaveBeenCalledTimes(1);
    });

    it('computes bounded exponential backoff with deterministic jitter bounds', () => {
      expect(computeBackoffDelayMs(0)).toBe(0);

      const d1Low = computeBackoffDelayMs(1, {
        baseDelayMs: 1000,
        maxDelayMs: 10_000,
        jitterRatio: 0.2,
        randomFn: () => 0,
      });
      const d1High = computeBackoffDelayMs(1, {
        baseDelayMs: 1000,
        maxDelayMs: 10_000,
        jitterRatio: 0.2,
        randomFn: () => 1,
      });
      expect(d1Low).toBe(800);
      expect(d1High).toBe(1200);

      const d2Mid = computeBackoffDelayMs(2, {
        baseDelayMs: 1000,
        maxDelayMs: 10_000,
        jitterRatio: 0.2,
        randomFn: () => 0.5,
      });
      expect(d2Mid).toBe(2000);

      const capped = computeBackoffDelayMs(10, {
        baseDelayMs: 1000,
        maxDelayMs: 10_000,
        jitterRatio: 0.2,
        randomFn: () => 1,
      });
      expect(capped).toBe(10_000);
    });

    it('defers transient failures via nextRetryAt and replays immediately with ignoreBackoff: true', async () => {
      let attempt = 0;
      const handler = vi.fn(async () => {
        attempt += 1;
        if (attempt === 1) {
          throw new Error('ECONNRESET transient workshop Wi-Fi drop');
        }
        return { synced: true };
      });
      syncQueueService.registerOperationHandler(TEST_OP, handler);
      syncQueueService.baseRetryDelayMs = 5_000;

      await syncQueueService.add(
        { type: TEST_OP, opId: 'op-backoff-1', baseRev: 7, payload: { delta: 1 } },
        'high',
        {},
        { deferProcess: true }
      );

      // First attempt fails -> retries=1, deferred with future nextRetryAt
      await syncQueueService.processQueue();
      expect(handler).toHaveBeenCalledTimes(1);

      const afterFail = syncQueueService.getState();
      expect(afterFail.pendingCount).toBe(1);
      expect(afterFail.deferredBackoffCount).toBe(1);
      expect(afterFail.lastError).toContain('ECONNRESET');
      expect(afterFail.lastErrorAt).not.toBeNull();
      expect(afterFail.items[0].retries).toBe(1);
      expect(afterFail.items[0].nextRetryAt).not.toBeNull();
      expect(Date.parse(afterFail.items[0].nextRetryAt!)).toBeGreaterThan(Date.now());

      // Automatic processQueue() before backoff elapses skips the deferred item
      await syncQueueService.processQueue();
      expect(handler).toHaveBeenCalledTimes(1);

      // Manual replay / reconnect bypasses backoff and succeeds
      await syncQueueService.processQueue({ ignoreBackoff: true });
      expect(handler).toHaveBeenCalledTimes(2);

      const afterRecover = syncQueueService.getState();
      expect(afterRecover.queueLength).toBe(0);
      expect(afterRecover.deferredBackoffCount).toBe(0);
      expect(afterRecover.lastSuccessAt).not.toBeNull();
    });
  });
});
