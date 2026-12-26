import { getClientServerSessionToken } from '../../core/security/serverSession';
import { networkConfigService } from '../networkConfigService';
import type {
  ImportBatchStatus,
  ImportChunkAppendResult,
  ImportCommitResult,
  StreamImportMode,
} from '../../server/types';

export interface ChunkedImportProgress {
  phase: 'STARTING' | 'UPLOADING' | 'COMMITTING' | 'DONE' | 'ABORTED';
  batchId: string | null;
  chunkIndex: number;
  rowsSent: number;
  duplicateChunks: number;
}

export interface ChunkedImportOptions {
  entity: string;
  mode?: StreamImportMode;
  chunkSize?: number;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  signal?: AbortSignal;
  apiBaseUrl?: string;
  extraHeaders?: Record<string, string>;
  fetchImpl?: typeof fetch;
  onProgress?: (progress: ChunkedImportProgress) => void;
}

const DEFAULT_CHUNK_SIZE = 500;
const MAX_CHUNK_SIZE = 1000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 200;

function resolveEndpoint(path: string, apiBaseUrl?: string): string {
  if (apiBaseUrl) {
    return `${apiBaseUrl.replace(/\/+$/, '')}${path}`;
  }
  return networkConfigService.resolveApiUrl(path);
}

function resolveFetchImpl(customFetch?: typeof fetch): typeof fetch {
  if (customFetch) return customFetch;
  return (...args: Parameters<typeof fetch>) => globalThis.fetch(...args);
}

function buildAuthHeaders(extraHeaders?: Record<string, string>): Record<string, string> {
  const token = getClientServerSessionToken();
  return {
    Accept: 'application/json',
    'x-gmao-client-origin': 'gmao-web-client',
    ...(token
      ? {
          Authorization: `Bearer ${token}`,
          'X-GMAO-SESSION': token,
        }
      : {}),
    ...(extraHeaders || {}),
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Streaming import aborted.'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new Error('Streaming import aborted.'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function parseErrorMessage(response: Response): Promise<{ code?: string; message: string }> {
  try {
    const json = (await response.json()) as { code?: string; message?: string; error?: string };
    return {
      code: json?.code,
      message: json?.message || json?.error || `HTTP ${response.status}`,
    };
  } catch {
    return { message: `HTTP ${response.status}` };
  }
}

async function postWithRetry<T>(params: {
  url: string;
  headers: Record<string, string>;
  body: string;
  maxRetries: number;
  retryBaseDelayMs: number;
  signal?: AbortSignal;
  fetchImpl: typeof fetch;
}): Promise<T> {
  let attempt = 0;
  while (true) {
    if (params.signal?.aborted) {
      throw params.signal.reason ?? new Error('Streaming import aborted.');
    }
    try {
      const response = await params.fetchImpl(params.url, {
        method: 'POST',
        headers: params.headers,
        body: params.body,
        signal: params.signal,
      });

      if (!response.ok) {
        const isTransient = response.status >= 500 || response.status === 429;
        const parsed = await parseErrorMessage(response);
        if (!isTransient || attempt >= params.maxRetries) {
          const err = new Error(parsed.message) as Error & { status?: number; code?: string };
          err.status = response.status;
          err.code = parsed.code;
          throw err;
        }
        const delay = params.retryBaseDelayMs * 2 ** attempt;
        attempt += 1;
        await sleep(delay, params.signal);
        continue;
      }

      const payload = (await response.json()) as { success: boolean; data: T };
      return payload.data;
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (params.signal?.aborted || (typeof status === 'number' && status >= 400 && status < 500 && status !== 429)) {
        throw err;
      }
      if (attempt >= params.maxRetries) {
        throw err;
      }
      const delay = params.retryBaseDelayMs * 2 ** attempt;
      attempt += 1;
      await sleep(delay, params.signal);
    }
  }
}

async function abortBatchQuietly(params: {
  batchId: string;
  apiBaseUrl?: string;
  extraHeaders?: Record<string, string>;
  fetchImpl: typeof fetch;
}): Promise<void> {
  try {
    await params.fetchImpl(
      resolveEndpoint(`/api/gmao/import/stream/${encodeURIComponent(params.batchId)}`, params.apiBaseUrl),
      {
        method: 'DELETE',
        headers: buildAuthHeaders(params.extraHeaders),
      }
    );
  } catch {
    // Cleanup is best-effort; server TTL expiry also garbage-collects abandoned batches.
  }
}

async function runBatchLifecycle(
  options: ChunkedImportOptions,
  uploadChunks: (batchId: string) => Promise<{ chunkCount: number; rowsSent: number; duplicateChunks: number }>
): Promise<ImportCommitResult> {
  const fetchImpl = resolveFetchImpl(options.fetchImpl);
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES));
  const retryBaseDelayMs = Math.max(10, Math.floor(options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS));
  const mode: StreamImportMode = options.mode === 'REPLACE' ? 'REPLACE' : 'MERGE';

  options.onProgress?.({
    phase: 'STARTING',
    batchId: null,
    chunkIndex: 0,
    rowsSent: 0,
    duplicateChunks: 0,
  });

  const started = await postWithRetry<ImportBatchStatus>({
    url: resolveEndpoint('/api/gmao/import/stream/start', options.apiBaseUrl),
    headers: {
      ...buildAuthHeaders(options.extraHeaders),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ entity: options.entity, mode }),
    maxRetries: 0,
    retryBaseDelayMs,
    signal: options.signal,
    fetchImpl,
  });

  const batchId = started.batchId;

  try {
    const uploadSummary = await uploadChunks(batchId);

    options.onProgress?.({
      phase: 'COMMITTING',
      batchId,
      chunkIndex: uploadSummary.chunkCount,
      rowsSent: uploadSummary.rowsSent,
      duplicateChunks: uploadSummary.duplicateChunks,
    });

    const committed = await postWithRetry<ImportCommitResult>({
      url: resolveEndpoint(
        `/api/gmao/import/stream/${encodeURIComponent(batchId)}/commit`,
        options.apiBaseUrl
      ),
      headers: {
        ...buildAuthHeaders(options.extraHeaders),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
      maxRetries,
      retryBaseDelayMs,
      signal: options.signal,
      fetchImpl,
    });

    options.onProgress?.({
      phase: 'DONE',
      batchId,
      chunkIndex: uploadSummary.chunkCount,
      rowsSent: uploadSummary.rowsSent,
      duplicateChunks: uploadSummary.duplicateChunks,
    });

    return committed;
  } catch (err) {
    await abortBatchQuietly({
      batchId,
      apiBaseUrl: options.apiBaseUrl,
      extraHeaders: options.extraHeaders,
      fetchImpl,
    });
    options.onProgress?.({
      phase: 'ABORTED',
      batchId,
      chunkIndex: 0,
      rowsSent: 0,
      duplicateChunks: 0,
    });
    throw err;
  }
}

/**
 * Streams an NDJSON `Blob`, `File`, or `ReadableStream<Uint8Array>` to the SQLite staging backend
 * using bounded `O(chunk)` line buffers — never calls `file.text()` on large imports.
 */
export async function streamNdjsonImport(
  source: Blob | ReadableStream<Uint8Array>,
  options: ChunkedImportOptions
): Promise<ImportCommitResult> {
  const fetchImpl = resolveFetchImpl(options.fetchImpl);
  const chunkSize = Math.min(
    MAX_CHUNK_SIZE,
    Math.max(1, Math.floor(options.chunkSize ?? DEFAULT_CHUNK_SIZE))
  );
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES));
  const retryBaseDelayMs = Math.max(10, Math.floor(options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS));

  return runBatchLifecycle(options, async (batchId) => {
    const stream = source instanceof Blob ? source.stream() : source;
    const reader = stream.getReader();
    const decoder = new TextDecoder('utf-8');

    let buffer = '';
    let pendingLines: string[] = [];
    let chunkIndex = 0;
    let rowsSent = 0;
    let duplicateChunks = 0;

    const flushPending = async () => {
      if (pendingLines.length === 0) return;
      const lineCount = pendingLines.length;
      const body = pendingLines.join('\n');
      pendingLines = [];

      const res = await postWithRetry<ImportChunkAppendResult>({
        url: resolveEndpoint(
          `/api/gmao/import/stream/${encodeURIComponent(batchId)}/chunk`,
          options.apiBaseUrl
        ),
        headers: {
          ...buildAuthHeaders(options.extraHeaders),
          'Content-Type': 'application/x-ndjson',
          'x-chunk-index': String(chunkIndex),
        },
        body,
        maxRetries,
        retryBaseDelayMs,
        signal: options.signal,
        fetchImpl,
      });

      chunkIndex += 1;
      rowsSent += lineCount;
      if (res.duplicateChunk) {
        duplicateChunks += 1;
      }

      options.onProgress?.({
        phase: 'UPLOADING',
        batchId,
        chunkIndex,
        rowsSent,
        duplicateChunks,
      });
    };

    try {
      while (true) {
        if (options.signal?.aborted) {
          throw options.signal.reason ?? new Error('Streaming import aborted.');
        }
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;

        buffer += decoder.decode(value, { stream: true });
        let newlineIdx = buffer.indexOf('\n');
        while (newlineIdx !== -1) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (line) {
            pendingLines.push(line);
            if (pendingLines.length >= chunkSize) {
              await flushPending();
            }
          }
          newlineIdx = buffer.indexOf('\n');
        }
      }

      buffer += decoder.decode();
      const trailing = buffer.trim();
      if (trailing) {
        pendingLines.push(trailing);
      }
      await flushPending();
    } finally {
      reader.releaseLock();
    }

    return { chunkCount: chunkIndex, rowsSent, duplicateChunks };
  });
}

/**
 * Streams an in-memory iterable or async iterable of row objects in bounded idempotent JSON chunks
 * backed by SQLite staging tables.
 */
export async function uploadChunkedRows(
  rows: Iterable<Record<string, unknown>> | AsyncIterable<Record<string, unknown>>,
  options: ChunkedImportOptions
): Promise<ImportCommitResult> {
  const fetchImpl = resolveFetchImpl(options.fetchImpl);
  const chunkSize = Math.min(
    MAX_CHUNK_SIZE,
    Math.max(1, Math.floor(options.chunkSize ?? DEFAULT_CHUNK_SIZE))
  );
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? DEFAULT_MAX_RETRIES));
  const retryBaseDelayMs = Math.max(10, Math.floor(options.retryBaseDelayMs ?? DEFAULT_RETRY_BASE_DELAY_MS));

  return runBatchLifecycle(options, async (batchId) => {
    let batch: Record<string, unknown>[] = [];
    let chunkIndex = 0;
    let rowsSent = 0;
    let duplicateChunks = 0;

    const flushBatch = async () => {
      if (batch.length === 0) return;
      const toSend = batch;
      batch = [];

      const res = await postWithRetry<ImportChunkAppendResult>({
        url: resolveEndpoint(
          `/api/gmao/import/stream/${encodeURIComponent(batchId)}/chunk`,
          options.apiBaseUrl
        ),
        headers: {
          ...buildAuthHeaders(options.extraHeaders),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ chunkIndex, rows: toSend }),
        maxRetries,
        retryBaseDelayMs,
        signal: options.signal,
        fetchImpl,
      });

      chunkIndex += 1;
      rowsSent += toSend.length;
      if (res.duplicateChunk) {
        duplicateChunks += 1;
      }

      options.onProgress?.({
        phase: 'UPLOADING',
        batchId,
        chunkIndex,
        rowsSent,
        duplicateChunks,
      });
    };

    for await (const row of rows) {
      if (options.signal?.aborted) {
        throw options.signal.reason ?? new Error('Streaming import aborted.');
      }
      batch.push(row);
      if (batch.length >= chunkSize) {
        await flushBatch();
      }
    }
    await flushBatch();

    return { chunkCount: chunkIndex, rowsSent, duplicateChunks };
  });
}
