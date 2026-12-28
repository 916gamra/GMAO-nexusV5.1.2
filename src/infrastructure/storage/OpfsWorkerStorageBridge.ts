import { DeltaWalSnapshotStore, type PersistedWalBundle } from './DeltaWalSnapshotStore';

/**
 * NXWL Binary Envelope (41-byte fixed header + payload):
 *   Bytes  0..3  : Magic ASCII 'NXWL' (0x4e, 0x58, 0x57, 0x4c)
 *   Byte   4     : Version (upper nibble 0x10 = v1) | Compression (lower nibble: 0x00=raw, 0x01=gzip)
 *   Bytes  5..8  : Payload byte length (uint32 big-endian)
 *   Bytes  9..40 : SHA-256 digest of the payload bytes (32 bytes)
 *   Bytes 41..   : Raw UTF-8 JSON or gzip-compressed payload bytes
 */
const MAGIC_BYTES: readonly [number, number, number, number] = [0x4e, 0x58, 0x57, 0x4c];
const ENVELOPE_VERSION_NIBBLE = 0x10;
const FLAG_RAW = 0x00;
const FLAG_GZIP = 0x01;
const HEADER_BYTE_LENGTH = 41;
const LOCK_NAME = 'gmao_nxwl_opfs_flush_lock';
const CHANNEL_NAME = 'gmao_nxwl_wal_invalidation';

export interface BinaryStorageBackend {
  readBytes(storageKey: string): Promise<Uint8Array<ArrayBuffer> | null>;
  writeBytesAtomic(storageKey: string, data: Uint8Array<ArrayBuffer>): Promise<void>;
  deleteKey(storageKey: string): Promise<void>;
}

export interface LanSyncTransport {
  pushEnvelope(storageKey: string, envelope: Uint8Array<ArrayBuffer>, meta: EncryptedOrCompressedEnvelopeMeta): Promise<void>;
  pullEnvelope(storageKey: string): Promise<Uint8Array<ArrayBuffer> | null>;
}

export interface EncryptedOrCompressedEnvelopeMeta {
  readonly storageKey: string;
  readonly schemaVersion: 1;
  readonly compression: 'raw' | 'gzip';
  readonly rawByteLength: number;
  readonly envelopeByteLength: number;
  readonly compressionRatio: number;
  readonly payloadSha256Hex: string;
  readonly flushedSeq: number;
  readonly flushedAtMs: number;
}

export interface StorageInvalidationMessage {
  readonly storageKey: string;
  readonly flushedSeq: number;
  readonly payloadSha256Hex: string;
  readonly flushedAtMs: number;
}

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

async function sha256RawAndHex(bytes: Uint8Array<ArrayBuffer>): Promise<{
  readonly raw: Uint8Array<ArrayBuffer>;
  readonly hex: string;
}> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const raw = new Uint8Array(digest);
  return { raw, hex: bytesToHex(raw) };
}

async function readAllStreamChunks(stream: ReadableStream<Uint8Array>): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalLength = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      totalLength += value.byteLength;
    }
  }

  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

async function pipeThroughTransformStream(
  input: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = transform.writable.getWriter();
  const readPromise = readAllStreamChunks(transform.readable);
  await writer.write(input);
  await writer.close();
  return readPromise;
}

async function gzipCompress(input: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return pipeThroughTransformStream(input, new CompressionStream('gzip'));
}

async function gzipDecompress(input: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return pipeThroughTransformStream(input, new DecompressionStream('gzip'));
}

function sanitizeStorageFileName(storageKey: string): string {
  const cleaned = storageKey.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
  if (!cleaned) {
    throw new Error('INVALID_STORAGE_KEY');
  }
  return `${cleaned}.nxwl`;
}

/** ذاكرة ثنائية داخل المعالج للاختبارات الحتمية وبيئات عدم توفر OPFS */
export class InMemoryBinaryBackend implements BinaryStorageBackend {
  private readonly files = new Map<string, Uint8Array<ArrayBuffer>>();

  public async readBytes(storageKey: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const existing = this.files.get(storageKey);
    return existing ? toArrayBufferView(existing) : null;
  }

  public async writeBytesAtomic(storageKey: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
    this.files.set(storageKey, toArrayBufferView(data));
  }

  public async deleteKey(storageKey: string): Promise<void> {
    this.files.delete(storageKey);
  }
}

/** خلفية Origin Private File System (OPFS) للكتابة الذرية الفائقة دون أذونات متكررة */
export class OpfsBinaryBackend implements BinaryStorageBackend {
  private readonly directoryName: string;

  public constructor(directoryName = 'nexus_gmao_wal') {
    this.directoryName = directoryName;
  }

  private async getDir(): Promise<FileSystemDirectoryHandle> {
    const root = await navigator.storage.getDirectory();
    return root.getDirectoryHandle(this.directoryName, { create: true });
  }

  public async readBytes(storageKey: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const dir = await this.getDir();
    const fileName = sanitizeStorageFileName(storageKey);
    try {
      const handle = await dir.getFileHandle(fileName, { create: false });
      const file = await handle.getFile();
      return new Uint8Array(await file.arrayBuffer());
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        return null;
      }
      throw err;
    }
  }

  public async writeBytesAtomic(storageKey: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
    const dir = await this.getDir();
    const fileName = sanitizeStorageFileName(storageKey);
    const handle = await dir.getFileHandle(fileName, { create: true });
    const writable = await handle.createWritable();
    try {
      await writable.write(toArrayBufferView(data));
      await writable.close();
    } catch (err: unknown) {
      await writable.abort().catch(() => undefined);
      throw err;
    }
  }

  public async deleteKey(storageKey: string): Promise<void> {
    const dir = await this.getDir();
    const fileName = sanitizeStorageFileName(storageKey);
    try {
      await dir.removeEntry(fileName);
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'NotFoundError') {
        return;
      }
      throw err;
    }
  }
}

export class OpfsWorkerStorageBridge {
  private readonly backend: BinaryStorageBackend;
  private readonly lanTransport: LanSyncTransport | undefined;
  private readonly channel: BroadcastChannel | null;
  private mutexTail: Promise<void> = Promise.resolve();

  public constructor(options?: {
    readonly backend?: BinaryStorageBackend;
    readonly lanTransport?: LanSyncTransport;
    readonly enableBroadcast?: boolean;
  }) {
    if (options?.backend) {
      this.backend = options.backend;
    } else if (typeof navigator !== 'undefined' && typeof navigator.storage?.getDirectory === 'function') {
      this.backend = new OpfsBinaryBackend();
    } else {
      this.backend = new InMemoryBinaryBackend();
    }

    this.lanTransport = options?.lanTransport;
    this.channel =
      options?.enableBroadcast !== false && typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(CHANNEL_NAME)
        : null;
  }

  /** قفل تسلسلي مشترك بين التبويبات (Web Locks) أو عبر سلسلة وعود داخل العملية */
  private async withExclusiveLock<T>(operation: () => Promise<T>): Promise<T> {
    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      return navigator.locks.request(LOCK_NAME, operation);
    }

    const previous = this.mutexTail;
    let release!: () => void;
    this.mutexTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  public static async packBinaryEnvelope(
    rawBytes: Uint8Array<ArrayBuffer>,
    preferGzip = true
  ): Promise<{
    readonly envelope: Uint8Array<ArrayBuffer>;
    readonly compression: 'raw' | 'gzip';
    readonly payloadSha256Hex: string;
  }> {
    let payload: Uint8Array<ArrayBuffer> = rawBytes;
    let compression: 'raw' | 'gzip' = 'raw';

    if (preferGzip && typeof CompressionStream !== 'undefined') {
      const compressed = await gzipCompress(rawBytes);
      payload = compressed;
      compression = 'gzip';
    }

    const { raw: shaRaw, hex: payloadSha256Hex } = await sha256RawAndHex(payload);
    const envelope = new Uint8Array(HEADER_BYTE_LENGTH + payload.byteLength);
    envelope[0] = MAGIC_BYTES[0];
    envelope[1] = MAGIC_BYTES[1];
    envelope[2] = MAGIC_BYTES[2];
    envelope[3] = MAGIC_BYTES[3];
    envelope[4] = ENVELOPE_VERSION_NIBBLE | (compression === 'gzip' ? FLAG_GZIP : FLAG_RAW);

    const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
    view.setUint32(5, payload.byteLength, false);
    envelope.set(shaRaw, 9);
    envelope.set(payload, HEADER_BYTE_LENGTH);

    return { envelope, compression, payloadSha256Hex };
  }

  public static async unpackBinaryEnvelope(
    envelope: Uint8Array<ArrayBuffer>
  ): Promise<Uint8Array<ArrayBuffer>> {
    if (envelope.byteLength < HEADER_BYTE_LENGTH) {
      throw new Error('NXWL_ENVELOPE_TRUNCATED');
    }

    if (
      envelope[0] !== MAGIC_BYTES[0] ||
      envelope[1] !== MAGIC_BYTES[1] ||
      envelope[2] !== MAGIC_BYTES[2] ||
      envelope[3] !== MAGIC_BYTES[3]
    ) {
      throw new Error('NXWL_INVALID_MAGIC_BYTES');
    }

    const metaByte = envelope[4] ?? 0;
    const versionNibble = metaByte & 0xf0;
    const compressionFlag = metaByte & 0x0f;
    if (versionNibble !== ENVELOPE_VERSION_NIBBLE) {
      throw new Error(`NXWL_UNSUPPORTED_VERSION_${versionNibble}`);
    }
    if (compressionFlag !== FLAG_RAW && compressionFlag !== FLAG_GZIP) {
      throw new Error(`NXWL_UNKNOWN_COMPRESSION_FLAG_${compressionFlag}`);
    }

    const view = new DataView(envelope.buffer, envelope.byteOffset, envelope.byteLength);
    const declaredPayloadLength = view.getUint32(5, false);
    const actualPayloadLength = envelope.byteLength - HEADER_BYTE_LENGTH;
    if (declaredPayloadLength !== actualPayloadLength) {
      throw new Error('NXWL_PAYLOAD_LENGTH_MISMATCH');
    }

    const expectedShaHex = bytesToHex(envelope.subarray(9, HEADER_BYTE_LENGTH));
    const payload = toArrayBufferView(envelope.subarray(HEADER_BYTE_LENGTH));
    const { hex: actualShaHex } = await sha256RawAndHex(payload);
    if (actualShaHex !== expectedShaHex) {
      throw new Error('NXWL_SHA256_INTEGRITY_FAILED');
    }

    if (compressionFlag === FLAG_GZIP) {
      if (typeof DecompressionStream === 'undefined') {
        throw new Error('NXWL_GZIP_DECOMPRESSION_UNAVAILABLE');
      }
      return gzipDecompress(payload);
    }

    return payload;
  }

  public async flushWalStore<TEntity extends { readonly id: string }>(
    storageKey: string,
    store: DeltaWalSnapshotStore<TEntity>,
    nowMs: number,
    options?: { readonly preferGzip?: boolean; readonly syncToLan?: boolean }
  ): Promise<EncryptedOrCompressedEnvelopeMeta> {
    return this.withExclusiveLock(async () => {
      const bundle = store.exportBundle();
      const rawBytes = toArrayBufferView(new TextEncoder().encode(JSON.stringify(bundle)));
      const { envelope, compression, payloadSha256Hex } =
        await OpfsWorkerStorageBridge.packBinaryEnvelope(rawBytes, options?.preferGzip ?? true);

      await this.backend.writeBytesAtomic(storageKey, envelope);

      const meta: EncryptedOrCompressedEnvelopeMeta = {
        storageKey,
        schemaVersion: 1,
        compression,
        rawByteLength: rawBytes.byteLength,
        envelopeByteLength: envelope.byteLength,
        compressionRatio:
          rawBytes.byteLength > 0
            ? Number((envelope.byteLength / rawBytes.byteLength).toFixed(4))
            : 1,
        payloadSha256Hex,
        flushedSeq: store.currentSeq,
        flushedAtMs: nowMs,
      };

      if (options?.syncToLan && this.lanTransport) {
        await this.lanTransport.pushEnvelope(storageKey, toArrayBufferView(envelope), meta);
      }

      if (this.channel) {
        const msg: StorageInvalidationMessage = {
          storageKey,
          flushedSeq: meta.flushedSeq,
          payloadSha256Hex: meta.payloadSha256Hex,
          flushedAtMs: nowMs,
        };
        this.channel.postMessage(msg);
      }

      return meta;
    });
  }

  /**
   * Zero Silent Seed:
   * عند عدم وجود ملف محفوظ أو فراغه، يعيد متجراً فارغاً تماماً (0 سجلات) دون أي حقن وهمي.
   */
  public async hydrateWalStore<TEntity extends { readonly id: string }>(
    storageKey: string,
    options?: { readonly autoCompactThreshold?: number; readonly fallbackToLan?: boolean }
  ): Promise<DeltaWalSnapshotStore<TEntity>> {
    return this.withExclusiveLock(async () => {
      let envelope = await this.backend.readBytes(storageKey);

      if (!envelope && options?.fallbackToLan && this.lanTransport) {
        envelope = await this.lanTransport.pullEnvelope(storageKey);
        if (envelope) {
          await this.backend.writeBytesAtomic(storageKey, toArrayBufferView(envelope));
        }
      }

      if (!envelope) {
        return new DeltaWalSnapshotStore<TEntity>(undefined, options?.autoCompactThreshold ?? 250);
      }

      const rawBytes = await OpfsWorkerStorageBridge.unpackBinaryEnvelope(envelope);
      const parsed = JSON.parse(new TextDecoder().decode(rawBytes)) as PersistedWalBundle<TEntity>;
      return DeltaWalSnapshotStore.fromBundle<TEntity>(parsed);
    });
  }

  public async deleteWalStore(storageKey: string): Promise<void> {
    return this.withExclusiveLock(async () => {
      await this.backend.deleteKey(storageKey);
    });
  }

  public onInvalidation(handler: (msg: StorageInvalidationMessage) => void): () => void {
    if (!this.channel) {
      return () => undefined;
    }
    const listener = (event: MessageEvent<StorageInvalidationMessage>): void => {
      if (event.data && typeof event.data.storageKey === 'string') {
        handler(event.data);
      }
    };
    this.channel.addEventListener('message', listener);
    return () => {
      this.channel?.removeEventListener('message', listener);
    };
  }

  public dispose(): void {
    this.channel?.close();
  }
}
