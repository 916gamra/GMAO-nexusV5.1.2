/**
 * @file dataProcessing.worker.ts
 * @module workers/dataProcessing
 * @description
 * Dedicated ES Module Web Worker for CPU-intensive GMAO/EAM Nexus data operations:
 *  - Type A Excel (.xlsx) workbook parsing (`parseTypeAExcelWorkbook`)
 *  - Type A Excel (.xlsx) workbook generation (`buildTypeAExcelWorkbookBuffer`)
 *  - PKZIP archive extraction + DEFLATE inflation + CRC-32 verification (`parseZipArchiveEntriesAsync`)
 *  - Large JSON payload parsing with byte-size guard
 *
 * Keeps the React 19 UI main thread responsive at 60fps during multi-megabyte factory imports/exports.
 */

import { parseZipArchiveEntriesAsync } from '../application/folderStore/folderBrowserBridge';
import type { FolderMaterializedEntry } from '../application/folderStore/folderStoreEngine';
import {
  buildTypeAExcelWorkbookBuffer,
  parseTypeAExcelWorkbook,
  type ParseTypeAExcelResult,
  type TypeAExcelBundleKind,
} from '../services/import/typeAExcelBridge';

export const DEFAULT_MAX_JSON_WORKER_BYTES = 25 * 1024 * 1024; // 25 MB safety ceiling

export type DataWorkerRequestPayload =
  | {
      op: 'PARSE_TYPE_A_EXCEL';
      buffer: ArrayBuffer;
    }
  | {
      op: 'BUILD_TYPE_A_EXCEL';
      bundleType: TypeAExcelBundleKind;
      payload: Record<string, unknown>;
    }
  | {
      op: 'PARSE_ZIP_ARCHIVE';
      buffer: ArrayBuffer;
    }
  | {
      op: 'PARSE_JSON_TEXT';
      text: string;
      maxBytes?: number;
    };

export type DataWorkerRequestMessage = DataWorkerRequestPayload & {
  reqId: number;
};

export type DataWorkerSuccessResult =
  | { op: 'PARSE_TYPE_A_EXCEL'; data: ParseTypeAExcelResult }
  | { op: 'BUILD_TYPE_A_EXCEL'; data: ArrayBuffer }
  | {
      op: 'PARSE_ZIP_ARCHIVE';
      data: {
        entries: FolderMaterializedEntry[];
        files: Array<[string, string]>;
      };
    }
  | { op: 'PARSE_JSON_TEXT'; data: unknown };

export type DataWorkerResponseMessage =
  | ({ reqId: number; ok: true } & DataWorkerSuccessResult)
  | { reqId: number; ok: false; op: DataWorkerRequestPayload['op']; error: string };

interface WorkerGlobalLike {
  onmessage: ((ev: MessageEvent<DataWorkerRequestMessage>) => void) | null;
  postMessage: (message: DataWorkerResponseMessage, transfer?: Transferable[]) => void;
}

/**
 * Pure request dispatcher shared by both the real Web Worker runtime and deterministic unit tests.
 */
export async function executeDataWorkerOperation(
  req: DataWorkerRequestPayload
): Promise<{ result: DataWorkerSuccessResult; transfer?: Transferable[] }> {
  switch (req.op) {
    case 'PARSE_TYPE_A_EXCEL': {
      const parsed = parseTypeAExcelWorkbook(req.buffer);
      return {
        result: { op: 'PARSE_TYPE_A_EXCEL', data: parsed },
      };
    }

    case 'BUILD_TYPE_A_EXCEL': {
      const bytes = buildTypeAExcelWorkbookBuffer(
        req.bundleType,
        req.payload as Parameters<typeof buildTypeAExcelWorkbookBuffer>[1]
      );
      const copy = bytes.slice();
      return {
        result: { op: 'BUILD_TYPE_A_EXCEL', data: copy.buffer },
        transfer: [copy.buffer],
      };
    }

    case 'PARSE_ZIP_ARCHIVE': {
      const { entries, filesMap } = await parseZipArchiveEntriesAsync(new Uint8Array(req.buffer));
      return {
        result: {
          op: 'PARSE_ZIP_ARCHIVE',
          data: {
            entries,
            files: Array.from(filesMap.entries()),
          },
        },
      };
    }

    case 'PARSE_JSON_TEXT': {
      const maxBytes =
        typeof req.maxBytes === 'number' && Number.isFinite(req.maxBytes) && req.maxBytes > 0
          ? Math.floor(req.maxBytes)
          : DEFAULT_MAX_JSON_WORKER_BYTES;
      const estimatedBytes = req.text.length * 2;
      if (estimatedBytes > maxBytes) {
        const limitLabel =
          maxBytes >= 1024 * 1024
            ? `${Math.round(maxBytes / (1024 * 1024))} Mo`
            : `${maxBytes} octets`;
        throw new Error(
          `Fichier JSON refusé : taille maximale dépassée (> ${limitLabel}).`
        );
      }
      const parsed: unknown = JSON.parse(req.text);
      return {
        result: { op: 'PARSE_JSON_TEXT', data: parsed },
      };
    }
  }
}

const workerScope = globalThis as unknown as WorkerGlobalLike;

// Bind message handler only when executing inside a real Worker global context (not window/Node)
const isDedicatedWorkerContext =
  typeof window === 'undefined' &&
  typeof workerScope !== 'undefined' &&
  typeof workerScope.postMessage === 'function' &&
  typeof process === 'undefined';

if (isDedicatedWorkerContext) {
  workerScope.onmessage = (event: MessageEvent<DataWorkerRequestMessage>) => {
    const msg = event.data;
    if (!msg || typeof msg.reqId !== 'number') return;

    void executeDataWorkerOperation(msg)
      .then(({ result, transfer }) => {
        workerScope.postMessage(
          {
            reqId: msg.reqId,
            ok: true,
            ...result,
          },
          transfer
        );
      })
      .catch((err: unknown) => {
        workerScope.postMessage({
          reqId: msg.reqId,
          ok: false,
          op: msg.op,
          error: err instanceof Error && err.message ? err.message : 'Worker execution error',
        });
      });
  };
}
