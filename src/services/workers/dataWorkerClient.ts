/**
 * @file dataWorkerClient.ts
 * @module services/workers/dataWorkerClient
 * @description
 * Typed, timeout-guarded RPC client for `dataProcessing.worker.ts`.
 *
 * Architectural guarantees:
 *  - Offloads heavy Excel (`.xlsx`), PKZIP (`DEFLATE` + `CRC-32`), and large JSON parsing
 *    to a dedicated Web Worker with zero-copy `Transferable` buffers.
 *  - Clones caller-provided binary inputs before transfer so the caller's `ArrayBuffer`
 *    is never detached (safe for multi-step fallback pipelines).
 *  - Enforces a per-request timeout watchdog (default 30s); if a worker hangs or crashes,
 *    it terminates cleanly, rejects pending promises explicitly, and spawns a fresh worker
 *    on the next request.
 *  - Transparently falls back to `executeDataWorkerOperation` on the main thread when
 *    `Worker` is unavailable (Vitest / Node / SSR / restricted environments).
 */

import type { FolderMaterializedEntry } from '../../application/folderStore/folderStoreEngine';
import type {
  ParseTypeAExcelResult,
  TypeAExcelBundleKind,
} from '../import/typeAExcelBridge';
import {
  DEFAULT_MAX_JSON_WORKER_BYTES,
  executeDataWorkerOperation,
  type DataWorkerRequestMessage,
  type DataWorkerRequestPayload,
  type DataWorkerResponseMessage,
} from '../../workers/dataProcessing.worker';

export const DEFAULT_DATA_WORKER_TIMEOUT_MS = 30_000;

export type DataWorkerRuntimeMode = 'worker' | 'main-thread-fallback';

export interface WorkerLike {
  onmessage: ((ev: MessageEvent<DataWorkerResponseMessage>) => void) | null;
  onerror: ((ev: ErrorEvent | { message?: string }) => void) | null;
  postMessage: (message: DataWorkerRequestMessage, transfer?: Transferable[]) => void;
  terminate: () => void;
}

export interface CreateDataWorkerClientOptions {
  workerFactory?: () => WorkerLike | null;
  timeoutMs?: number;
}

interface PendingWorkerRequest {
  resolve: (msg: Extract<DataWorkerResponseMessage, { ok: true }>) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

function toCopiedArrayBuffer(input: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (input instanceof Uint8Array) {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    return copy.buffer;
  }
  return input.slice(0);
}

function defaultWorkerFactory(): WorkerLike | null {
  if (typeof Worker === 'undefined' || typeof window === 'undefined') {
    return null;
  }
  try {
    return new Worker(new URL('../../workers/dataProcessing.worker.ts', import.meta.url), {
      type: 'module',
    }) as unknown as WorkerLike;
  } catch {
    return null;
  }
}

export interface DataWorkerClient {
  parseTypeAExcel: (buffer: ArrayBuffer | Uint8Array) => Promise<ParseTypeAExcelResult>;
  buildTypeAExcel: (
    bundleType: TypeAExcelBundleKind,
    payload: Record<string, unknown>
  ) => Promise<Uint8Array>;
  parseZipArchive: (zipBytes: Uint8Array | ArrayBuffer) => Promise<{
    entries: FolderMaterializedEntry[];
    filesMap: Map<string, string>;
  }>;
  parseJsonText: <T = unknown>(text: string, maxBytes?: number) => Promise<T>;
  getRuntimeMode: () => DataWorkerRuntimeMode;
  terminate: () => void;
}

export function createDataWorkerClient(
  options: CreateDataWorkerClientOptions = {}
): DataWorkerClient {
  const factory = options.workerFactory ?? defaultWorkerFactory;
  const timeoutMs =
    typeof options.timeoutMs === 'number' &&
    Number.isFinite(options.timeoutMs) &&
    options.timeoutMs > 0
      ? Math.floor(options.timeoutMs)
      : DEFAULT_DATA_WORKER_TIMEOUT_MS;

  let worker: WorkerLike | null = null;
  let workerUnavailable = false;
  let nextReqId = 1;
  const pending = new Map<number, PendingWorkerRequest>();

  const rejectAllPending = (reason: string) => {
    for (const [id, entry] of pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      pending.delete(id);
    }
  };

  const resetWorker = (reason?: string) => {
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // ignore termination error
      }
      worker = null;
    }
    if (reason) {
      rejectAllPending(reason);
    }
  };

  const ensureWorker = (): WorkerLike | null => {
    if (workerUnavailable) return null;
    if (worker) return worker;

    const created = factory();
    if (!created) {
      workerUnavailable = true;
      return null;
    }

    created.onmessage = (event: MessageEvent<DataWorkerResponseMessage>) => {
      const msg = event.data;
      if (!msg || typeof msg.reqId !== 'number') return;
      const entry = pending.get(msg.reqId);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(msg.reqId);

      if (msg.ok === true) {
        entry.resolve(msg);
      } else {
        const errMsg =
          'error' in msg && typeof msg.error === 'string' && msg.error
            ? msg.error
            : `Worker operation '${msg.op}' failed.`;
        entry.reject(new Error(errMsg));
      }
    };

    created.onerror = (errEv) => {
      const msg =
        errEv && typeof errEv.message === 'string' && errEv.message
          ? errEv.message
          : 'Web Worker crashed unexpectedly.';
      resetWorker(msg);
    };

    worker = created;
    return worker;
  };

  const dispatch = async (
    payload: DataWorkerRequestPayload,
    transfer?: Transferable[]
  ): Promise<Extract<DataWorkerResponseMessage, { ok: true }>> => {
    const activeWorker = ensureWorker();
    if (!activeWorker) {
      const { result } = await executeDataWorkerOperation(payload);
      return { reqId: 0, ok: true, ...result };
    }

    const reqId = nextReqId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(reqId);
        resetWorker(`Worker operation '${payload.op}' timed out after ${timeoutMs}ms.`);
        reject(new Error(`Worker operation '${payload.op}' timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      if (typeof (timer as { unref?: () => void }).unref === 'function') {
        (timer as { unref: () => void }).unref();
      }

      pending.set(reqId, { resolve, reject, timer });

      try {
        activeWorker.postMessage({ ...payload, reqId }, transfer);
      } catch (postErr) {
        clearTimeout(timer);
        pending.delete(reqId);
        resetWorker();
        // Graceful fallback if structured clone / transfer fails on an unsupported runtime
        void executeDataWorkerOperation(payload)
          .then(({ result }) => resolve({ reqId, ok: true, ...result }))
          .catch((fallbackErr) =>
            reject(
              fallbackErr instanceof Error
                ? fallbackErr
                : postErr instanceof Error
                ? postErr
                : new Error('Worker dispatch failed.')
            )
          );
      }
    });
  };

  return {
    async parseTypeAExcel(buffer: ArrayBuffer | Uint8Array): Promise<ParseTypeAExcelResult> {
      const clonedBuffer = toCopiedArrayBuffer(buffer);
      const response = await dispatch(
        { op: 'PARSE_TYPE_A_EXCEL', buffer: clonedBuffer },
        [clonedBuffer]
      );
      if (response.op !== 'PARSE_TYPE_A_EXCEL') {
        throw new Error('Unexpected worker response for PARSE_TYPE_A_EXCEL.');
      }
      return response.data;
    },

    async buildTypeAExcel(
      bundleType: TypeAExcelBundleKind,
      payload: Record<string, unknown>
    ): Promise<Uint8Array> {
      const response = await dispatch({
        op: 'BUILD_TYPE_A_EXCEL',
        bundleType,
        payload,
      });
      if (response.op !== 'BUILD_TYPE_A_EXCEL') {
        throw new Error('Unexpected worker response for BUILD_TYPE_A_EXCEL.');
      }
      return new Uint8Array(response.data);
    },

    async parseZipArchive(zipBytes: Uint8Array | ArrayBuffer): Promise<{
      entries: FolderMaterializedEntry[];
      filesMap: Map<string, string>;
    }> {
      const clonedBuffer = toCopiedArrayBuffer(zipBytes);
      const response = await dispatch(
        { op: 'PARSE_ZIP_ARCHIVE', buffer: clonedBuffer },
        [clonedBuffer]
      );
      if (response.op !== 'PARSE_ZIP_ARCHIVE') {
        throw new Error('Unexpected worker response for PARSE_ZIP_ARCHIVE.');
      }
      return {
        entries: response.data.entries,
        filesMap: new Map(response.data.files),
      };
    },

    async parseJsonText<T = unknown>(
      text: string,
      maxBytes: number = DEFAULT_MAX_JSON_WORKER_BYTES
    ): Promise<T> {
      const response = await dispatch({
        op: 'PARSE_JSON_TEXT',
        text,
        maxBytes,
      });
      if (response.op !== 'PARSE_JSON_TEXT') {
        throw new Error('Unexpected worker response for PARSE_JSON_TEXT.');
      }
      return response.data as T;
    },

    getRuntimeMode(): DataWorkerRuntimeMode {
      return ensureWorker() ? 'worker' : 'main-thread-fallback';
    },

    terminate(): void {
      resetWorker('Data worker terminated.');
    },
  };
}

export const dataWorkerClient = createDataWorkerClient();

export const parseTypeAExcelInWorker = (
  buffer: ArrayBuffer | Uint8Array
): Promise<ParseTypeAExcelResult> => dataWorkerClient.parseTypeAExcel(buffer);

export const buildTypeAExcelInWorker = (
  bundleType: TypeAExcelBundleKind,
  payload: Record<string, unknown>
): Promise<Uint8Array> => dataWorkerClient.buildTypeAExcel(bundleType, payload);

export const parseZipArchiveInWorker = (
  zipBytes: Uint8Array | ArrayBuffer
): Promise<{ entries: FolderMaterializedEntry[]; filesMap: Map<string, string> }> =>
  dataWorkerClient.parseZipArchive(zipBytes);

export const parseJsonTextInWorker = <T = unknown>(
  text: string,
  maxBytes?: number
): Promise<T> => dataWorkerClient.parseJsonText<T>(text, maxBytes);

export const getDataWorkerRuntimeMode = (): DataWorkerRuntimeMode =>
  dataWorkerClient.getRuntimeMode();

export const terminateDataWorker = (): void => dataWorkerClient.terminate();

export const XLSX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Triggers a browser download from worker-generated binary bytes without
 * touching the main-thread XLSX serializer.
 */
export function triggerBinaryBlobDownload(
  filename: string,
  bytes: Uint8Array,
  mimeType: string = XLSX_MIME_TYPE
): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy.buffer], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
