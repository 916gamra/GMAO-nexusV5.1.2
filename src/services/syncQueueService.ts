import { Logger } from '../core/logger/LoggerService';
import { randomBytesHex } from '../core/security/nativeCrypto';

export type SyncQueuePriority = 'high' | 'normal' | 'low';
export type SyncQueueItemStatus = 'pending' | 'syncing' | 'completed' | 'failed';

export const DEFAULT_SYNC_RETRY_BASE_MS = 1_500;
export const DEFAULT_SYNC_RETRY_MAX_MS = 60_000;
export const DEFAULT_SYNC_RETRY_JITTER_RATIO = 0.2;
export const DEFAULT_SYNC_LEASE_DURATION_MS = 30_000;
export const MAX_ACKED_OP_IDS_HISTORY = 256;

/**
 * Serializable command descriptor stored safely in IndexedDB (`GMAO_SyncQueue`).
 * Durable offline commands declare a `type` resolved after page reload via `registerOperationHandler()`.
 */
export interface SerializableSyncOperation {
  type: string;
  /** Client-generated idempotency key used to deduplicate pending and recently acknowledged replays. */
  opId?: string;
  /** Optional server revision (`version`) observed when the offline mutation was captured. */
  baseRev?: number;
  coalesceKey?: string;
  payload?: unknown;
  options?: Record<string, unknown>;
  [key: string]: unknown;
}

export type SyncQueueOperationInput =
  | SerializableSyncOperation
  | (() => Promise<unknown> | unknown);

export interface SyncQueueItem {
  id: number;
  /** Stable client-generated idempotency identifier preserved across retries and reloads. */
  opId: string;
  /** Optional base server revision associated with this queued operation. */
  baseRev?: number;
  timestamp: string;
  operation: SerializableSyncOperation;
  metadata: Record<string, unknown>;
  priority: SyncQueuePriority;
  status: SyncQueueItemStatus;
  retries: number;
  error: string | null;
  /** ISO timestamp of the most recent execution attempt, or `null` if never attempted. */
  lastAttemptAt: string | null;
  /** ISO timestamp before which automatic backoff defers retry, or `null` when immediately eligible. */
  nextRetryAt: string | null;
  /** `true` when the command is a JSON-serializable action replayable across browser reloads. */
  replayableAcrossReload: boolean;
  /** Distributed execution lease owner (tab/worker instance ID) while `status === 'syncing'`, or `null`. */
  claimOwner?: string | null;
  /** Epoch timestamp (ms) when the current distributed execution lease expires and becomes reclaimable. */
  leaseExpiresAt?: number | null;
}

export type SyncQueueHandler = (
  operation: SerializableSyncOperation,
  item: SyncQueueItem
) => Promise<unknown>;

export interface SyncQueueAddOptions {
  deferProcess?: boolean;
  /** Explicit idempotency key override (takes precedence over `operation.opId`). */
  opId?: string;
  /** Explicit base revision override (takes precedence over `operation.baseRev`). */
  baseRev?: number;
}

export interface SyncQueueProcessOptions {
  /** When `true`, bypasses `nextRetryAt` backoff deferral (used for manual retry or network reconnect). */
  ignoreBackoff?: boolean;
}

export interface SyncQueueState {
  isOnline: boolean;
  isProcessing: boolean;
  queueLength: number;
  pendingCount: number;
  deferredBackoffCount: number;
  failedCount: number;
  durableCount: number;
  ephemeralCount: number;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  items: SyncQueueItem[];
}

export type SyncQueueSubscriber = (state: SyncQueueState) => void;

const PRIORITY_RANK: Record<SyncQueuePriority, number> = {
  high: 1,
  normal: 2,
  low: 3,
};

/**
 * Generates a collision-resistant client operation idempotency key (`opId`).
 */
export function generateSyncOpId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `op-${Date.now().toString(36)}-${randomBytesHex(12)}`;
}

/**
 * Computes bounded exponential backoff with symmetric jitter for retry scheduling.
 */
export function computeBackoffDelayMs(
  retries: number,
  options: {
    baseDelayMs?: number;
    maxDelayMs?: number;
    jitterRatio?: number;
    randomFn?: () => number;
  } = {}
): number {
  if (!Number.isFinite(retries) || retries <= 0) return 0;

  const baseDelayMs =
    typeof options.baseDelayMs === 'number' &&
    Number.isFinite(options.baseDelayMs) &&
    options.baseDelayMs > 0
      ? options.baseDelayMs
      : DEFAULT_SYNC_RETRY_BASE_MS;

  const maxDelayMs =
    typeof options.maxDelayMs === 'number' &&
    Number.isFinite(options.maxDelayMs) &&
    options.maxDelayMs >= baseDelayMs
      ? options.maxDelayMs
      : Math.max(baseDelayMs, DEFAULT_SYNC_RETRY_MAX_MS);

  const jitterRatio =
    typeof options.jitterRatio === 'number' &&
    Number.isFinite(options.jitterRatio) &&
    options.jitterRatio >= 0 &&
    options.jitterRatio <= 0.5
      ? options.jitterRatio
      : DEFAULT_SYNC_RETRY_JITTER_RATIO;

  const randomFn = typeof options.randomFn === 'function' ? options.randomFn : Math.random;
  const exponent = Math.min(retries - 1, 12);
  const rawDelay = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, exponent));
  const jitterFactor = 1 + (randomFn() * 2 - 1) * jitterRatio;
  const jittered = Math.round(rawDelay * jitterFactor);

  return Math.max(Math.round(baseDelayMs * 0.5), Math.min(maxDelayMs, jittered));
}

function sanitizeSerializableRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  try {
    const cloned = JSON.parse(JSON.stringify(value)) as unknown;
    return cloned && typeof cloned === 'object' && !Array.isArray(cloned)
      ? (cloned as Record<string, unknown>)
      : {};
  } catch {
    throw new Error('La charge utile hors-ligne doit être sérialisable en JSON.');
  }
}

function normalizeSerializableOperation(operation: SerializableSyncOperation): SerializableSyncOperation {
  const cleanType = String(operation?.type || '').trim();
  if (!cleanType) {
    throw new Error("Toute opération hors-ligne sérialisable doit spécifier un champ 'type' non vide.");
  }
  const cloned = sanitizeSerializableRecord(operation);
  return {
    ...cloned,
    type: cleanType,
  };
}

function normalizeOptionalBaseRev(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return undefined;
}

/**
 * Offline Synchronization Outbox Queue backed by IndexedDB (`GMAO_SyncQueue`).
 *
 * Design principles:
 *  - Strictly monotonic numeric IDs (collision-free even under tight bursts).
 *  - Idempotency via client-generated `opId`: prevents duplicate pending entries and safely
 *    ignores replays of recently acknowledged operations.
 *  - Single-flight sequential processor with bounded exponential backoff + jitter (`nextRetryAt`),
 *    automatic retry scheduling, network `online` flush, and foreground `visibilitychange` resume.
 *  - Prefer JSON-serializable commands (`{ type, opId?, baseRev?, coalesceKey?, payload?, options? }`)
 *    mapped to persistent handlers via `registerOperationHandler()`, surviving F5 reloads in the workshop.
 *  - Reject circular/non-serializable payloads immediately upon `add()`.
 *  - Legacy function closures passed inside the same browser session remain supported in
 *    `inMemoryOperations` (`replayableAcrossReload = false`), but fail explicitly with an audit-safe
 *    error if orphaned after reload rather than being silently dropped.
 */
export class SyncQueueService {
  readonly instanceId: string;
  leaseDurationMs: number;
  queue: SyncQueueItem[];
  /** Same-session closure fallback map; cleared on page reload (kept for legacy callers/tests). */
  inMemoryOperations: Map<number, () => Promise<unknown> | unknown>;
  operationHandlers: Map<string, SyncQueueHandler>;
  isOnline: boolean;
  isProcessing: boolean;
  private activeProcessPromise: Promise<void> | null;
  private rerunRequested: boolean;
  private rerunIgnoreBackoff: boolean;
  private lastGeneratedId: number;
  private retryTimer: ReturnType<typeof setTimeout> | null;
  private completedOpIds: string[];
  private completedOpIdSet: Set<string>;
  private lastSuccessAt: string | null;
  private lastError: string | null;
  private lastErrorAt: string | null;
  db: IDBDatabase | null;
  maxRetries: number;
  baseRetryDelayMs: number;
  maxRetryDelayMs: number;
  subscribers: Set<SyncQueueSubscriber>;

  constructor(options: { instanceId?: string; leaseDurationMs?: number; attachListeners?: boolean } = {}) {
    this.instanceId = options.instanceId?.trim() || `sync-tab-${generateSyncOpId()}`;
    this.leaseDurationMs =
      typeof options.leaseDurationMs === 'number' &&
      Number.isFinite(options.leaseDurationMs) &&
      options.leaseDurationMs > 0
        ? options.leaseDurationMs
        : DEFAULT_SYNC_LEASE_DURATION_MS;
    this.queue = [];
    this.inMemoryOperations = new Map();
    this.operationHandlers = new Map();
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.isProcessing = false;
    this.activeProcessPromise = null;
    this.rerunRequested = false;
    this.rerunIgnoreBackoff = false;
    this.lastGeneratedId = 0;
    this.retryTimer = null;
    this.completedOpIds = [];
    this.completedOpIdSet = new Set();
    this.lastSuccessAt = null;
    this.lastError = null;
    this.lastErrorAt = null;
    this.db = null;
    this.maxRetries = 3;
    this.baseRetryDelayMs = DEFAULT_SYNC_RETRY_BASE_MS;
    this.maxRetryDelayMs = DEFAULT_SYNC_RETRY_MAX_MS;
    this.subscribers = new Set();
    if (options.attachListeners !== false) {
      this.setupListeners();
    }
  }

  private nextQueueNumericId(): number {
    const candidate = Date.now() * 1000;
    this.lastGeneratedId =
      candidate > this.lastGeneratedId ? candidate : this.lastGeneratedId + 1;
    return this.lastGeneratedId;
  }

  private recordAcknowledgedOpId(opId: string): void {
    const clean = String(opId || '').trim();
    if (!clean || this.completedOpIdSet.has(clean)) return;
    this.completedOpIds.push(clean);
    this.completedOpIdSet.add(clean);
    while (this.completedOpIds.length > MAX_ACKED_OP_IDS_HISTORY) {
      const evicted = this.completedOpIds.shift();
      if (evicted) {
        this.completedOpIdSet.delete(evicted);
      }
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleNextBackoffRun(): void {
    this.clearRetryTimer();
    if (!this.isOnline) return;

    const nowMs = Date.now();
    let earliestMs = Number.POSITIVE_INFINITY;

    for (const item of this.queue) {
      if (item.status !== 'pending' || !item.nextRetryAt) continue;
      const dueMs = Date.parse(item.nextRetryAt);
      if (Number.isFinite(dueMs) && dueMs < earliestMs) {
        earliestMs = dueMs;
      }
    }

    if (!Number.isFinite(earliestMs)) return;

    const delayMs = Math.max(50, earliestMs - nowMs);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.isOnline) {
        void this.processQueue();
      }
    }, delayMs);

    if (typeof (this.retryTimer as { unref?: () => void }).unref === 'function') {
      (this.retryTimer as { unref: () => void }).unref();
    }
  }

  /**
   * Registers a durable handler for a serializable command type (e.g., `PUSH_SERVER_STATE`).
   * Allows queued operations stored in IndexedDB to replay automatically after reload (F5).
   */
  registerOperationHandler(opType: string, handler: SyncQueueHandler): void {
    const cleanType = String(opType || '').trim();
    if (!cleanType || typeof handler !== 'function') return;
    this.operationHandlers.set(cleanType, handler);
  }

  unregisterOperationHandler(opType: string): void {
    const cleanType = String(opType || '').trim();
    if (!cleanType) return;
    this.operationHandlers.delete(cleanType);
  }

  hasOperationHandler(opType: string): boolean {
    const cleanType = String(opType || '').trim();
    return Boolean(cleanType && this.operationHandlers.has(cleanType));
  }

  hasCompletedOpId(opId: string): boolean {
    const clean = String(opId || '').trim();
    return Boolean(clean && this.completedOpIdSet.has(clean));
  }

  async init(): Promise<IDBDatabase | null> {
    if (this.db) return this.db;
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }

      const request = indexedDB.open('GMAO_SyncQueue', 1);

      request.onupgradeneeded = (event: IDBVersionChangeEvent) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains('queue')) {
          const store = db.createObjectStore('queue', {
            keyPath: 'id',
            autoIncrement: true,
          });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('timestamp', 'timestamp', { unique: false });
          store.createIndex('priority', 'priority', { unique: false });
        }
      };

      request.onsuccess = () => {
        this.db = request.result;
        void this.loadQueueFromDB().then(() => resolve(this.db));
      };

      request.onerror = () => {
        Logger.warn(
          'Impossible d’initialiser IndexedDB pour la SyncQueue, fallback en mémoire:',
          request.error,
          'SyncQueueService'
        );
        resolve(null);
      };
    });
  }

  async loadQueueFromDB(): Promise<void> {
    try {
      const items = await this.getQueue();
      this.queue = (items || []).map((item) => this.hydrateLoadedItem(item));
      for (const item of this.queue) {
        if (item.id > this.lastGeneratedId) {
          this.lastGeneratedId = item.id;
        }
      }
      this.notifySubscribers();
      this.scheduleNextBackoffRun();
    } catch (e) {
      Logger.warn('Erreur chargement SyncQueue depuis DB:', e, 'SyncQueueService');
    }
  }

  private hydrateLoadedItem(raw: Partial<SyncQueueItem>): SyncQueueItem {
    const numericId =
      typeof raw.id === 'number' && Number.isFinite(raw.id)
        ? raw.id
        : this.nextQueueNumericId();
    const opObj: SerializableSyncOperation =
      raw.operation && typeof raw.operation === 'object' && typeof raw.operation.type === 'string'
        ? { ...raw.operation }
        : { type: 'UNKNOWN' };
    const resolvedOpId =
      typeof raw.opId === 'string' && raw.opId.trim()
        ? raw.opId.trim()
        : typeof opObj.opId === 'string' && opObj.opId.trim()
          ? opObj.opId.trim()
          : `legacy-${numericId}`;
    opObj.opId = resolvedOpId;

    const baseRev = normalizeOptionalBaseRev(raw.baseRev ?? opObj.baseRev);
    if (baseRev !== undefined) {
      opObj.baseRev = baseRev;
    }

    const isEphemeralClosure =
      opObj.type === 'FUNCTION_CALL' && !this.inMemoryOperations.has(numericId);

    return {
      id: numericId,
      opId: resolvedOpId,
      ...(baseRev !== undefined ? { baseRev } : {}),
      timestamp: typeof raw.timestamp === 'string' ? raw.timestamp : new Date().toISOString(),
      operation: opObj,
      metadata: raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {},
      priority: raw.priority === 'high' || raw.priority === 'low' ? raw.priority : 'normal',
      status:
        raw.status === 'completed' || raw.status === 'failed' || raw.status === 'syncing'
          ? raw.status
          : 'pending',
      retries: Number.isFinite(raw.retries) ? Number(raw.retries) : 0,
      error: typeof raw.error === 'string' ? raw.error : null,
      lastAttemptAt: typeof raw.lastAttemptAt === 'string' ? raw.lastAttemptAt : null,
      nextRetryAt: typeof raw.nextRetryAt === 'string' ? raw.nextRetryAt : null,
      replayableAcrossReload: !isEphemeralClosure && opObj.type !== 'FUNCTION_CALL',
      claimOwner: typeof raw.claimOwner === 'string' ? raw.claimOwner : null,
      leaseExpiresAt:
        typeof raw.leaseExpiresAt === 'number' && Number.isFinite(raw.leaseExpiresAt)
          ? raw.leaseExpiresAt
          : null,
    };
  }

  setupListeners(): void {
    if (typeof window === 'undefined') return;

    window.addEventListener('online', () => {
      Logger.info(
        '[SyncQueueService] 🌐 Connexion rétablie - Traitement de la file de synchronisation...'
      );
      this.isOnline = true;
      void this.processQueue({ ignoreBackoff: true });
      this.notifySubscribers();
    });

    window.addEventListener('offline', () => {
      Logger.info(
        '[SyncQueueService] 📡 Passage en mode hors-ligne - Les opérations sont mises en file d’attente.'
      );
      this.isOnline = false;
      this.clearRetryTimer();
      this.notifySubscribers();
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (
          document.visibilityState === 'visible' &&
          this.isOnline &&
          this.queue.some((q) => q.status === 'pending')
        ) {
          void this.processQueue();
        }
      });
    }
  }

  subscribe(callback: SyncQueueSubscriber): () => void {
    this.subscribers.add(callback);
    callback(this.getState());
    return () => {
      this.subscribers.delete(callback);
    };
  }

  notifySubscribers(): void {
    const state = this.getState();
    this.subscribers.forEach((cb) => {
      try {
        cb(state);
      } catch (err) {
        Logger.error('Erreur subscriber SyncQueue:', err, 'SyncQueueService');
      }
    });
  }

  getState(): SyncQueueState {
    const nowMs = Date.now();
    const durableCount = this.queue.filter((q) => q.replayableAcrossReload).length;
    const pendingItems = this.queue.filter((q) => q.status === 'pending');
    const deferredBackoffCount = pendingItems.filter(
      (q) => q.nextRetryAt !== null && Date.parse(q.nextRetryAt) > nowMs
    ).length;

    return {
      isOnline: this.isOnline,
      isProcessing: this.isProcessing,
      queueLength: this.queue.length,
      pendingCount: pendingItems.length,
      deferredBackoffCount,
      failedCount: this.queue.filter((q) => q.status === 'failed').length,
      durableCount,
      ephemeralCount: this.queue.length - durableCount,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
      lastErrorAt: this.lastErrorAt,
      items: [...this.queue],
    };
  }

  /**
   * Enqueues either a durable serializable command `{ type, opId?, baseRev?, payload?, coalesceKey? }`
   * or a same-session callback closure.
   *
   * Guarantees:
   *  - Idempotency by `opId`: deduplicates pending entries and ignores already-acknowledged replays.
   *  - Coalescing by `coalesceKey`: collapses redundant pending snapshots (e.g. `PUSH_SERVER_STATE`).
   *  - Strictly monotonic numeric IDs with zero timestamp collision.
   */
  async add(
    operation: SyncQueueOperationInput,
    priority: SyncQueuePriority = 'normal',
    metadata: Record<string, unknown> = {},
    addOptions: SyncQueueAddOptions = {}
  ): Promise<SyncQueueItem> {
    try {
      if (!this.db) {
        await this.init();
      }

      const id = this.nextQueueNumericId();
      const safeMetadata = sanitizeSerializableRecord(metadata);
      let serializableOp: SerializableSyncOperation;
      let replayableAcrossReload = true;

      if (typeof operation === 'function') {
        replayableAcrossReload = false;
        serializableOp = {
          type: 'FUNCTION_CALL',
          name: operation.name || 'anonymous_operation',
          metadata: safeMetadata,
        };
      } else {
        serializableOp = normalizeSerializableOperation(operation);
      }

      const explicitOpId =
        typeof addOptions.opId === 'string' && addOptions.opId.trim()
          ? addOptions.opId.trim()
          : typeof serializableOp.opId === 'string' && serializableOp.opId.trim()
            ? serializableOp.opId.trim()
            : undefined;
      const opId = explicitOpId || generateSyncOpId();
      serializableOp.opId = opId;

      const baseRev = normalizeOptionalBaseRev(addOptions.baseRev ?? serializableOp.baseRev);
      if (baseRev !== undefined) {
        serializableOp.baseRev = baseRev;
      }

      // Idempotency guard 1: already acknowledged in recent outbox history
      if (explicitOpId && this.completedOpIdSet.has(explicitOpId)) {
        Logger.debug('[SyncQueueService] 🔁 Duplicate opId already acknowledged; skipping replay:', {
          opId: explicitOpId,
          type: serializableOp.type,
        });
        return {
          id,
          opId: explicitOpId,
          ...(baseRev !== undefined ? { baseRev } : {}),
          timestamp: new Date().toISOString(),
          operation: serializableOp,
          metadata: safeMetadata,
          priority,
          status: 'completed',
          retries: 0,
          error: null,
          lastAttemptAt: this.lastSuccessAt,
          nextRetryAt: null,
          replayableAcrossReload,
        };
      }

      // Idempotency guard 2: already queued as pending with identical opId
      if (explicitOpId) {
        const existingByOpId = this.queue.find(
          (q) => q.status === 'pending' && q.opId === explicitOpId
        );
        if (existingByOpId) {
          Logger.debug('[SyncQueueService] 🔁 Duplicate pending opId deduplicated:', {
            opId: explicitOpId,
            existingId: existingByOpId.id,
          });
          return existingByOpId;
        }
      }

      if (typeof operation === 'function') {
        this.inMemoryOperations.set(id, operation);
        Logger.warn(
          '[SyncQueueService] Enqueued ephemeral FUNCTION_CALL closure; prefer a serializable command descriptor { type, payload } for reload durability.',
          { id, opId, name: serializableOp.name }
        );
      }

      const coalesceKey =
        typeof serializableOp.coalesceKey === 'string' && serializableOp.coalesceKey.trim()
          ? serializableOp.coalesceKey.trim()
          : undefined;
      if (coalesceKey) {
        const existing = this.queue.find(
          (q) => q.status === 'pending' && q.operation?.coalesceKey === coalesceKey
        );
        if (existing) {
          existing.opId = opId;
          if (baseRev !== undefined) {
            existing.baseRev = baseRev;
          }
          existing.timestamp = new Date().toISOString();
          existing.operation = serializableOp;
          existing.metadata = safeMetadata;
          existing.priority = priority;
          existing.retries = 0;
          existing.error = null;
          existing.nextRetryAt = null;
          existing.replayableAcrossReload = replayableAcrossReload;
          if (this.db) {
            await this.updateQueueItem(existing);
          }
          this.notifySubscribers();
          if (this.isOnline && !addOptions.deferProcess) {
            void this.processQueue();
          }
          return existing;
        }
      }

      const queueItem: SyncQueueItem = {
        id,
        opId,
        ...(baseRev !== undefined ? { baseRev } : {}),
        timestamp: new Date().toISOString(),
        operation: serializableOp,
        metadata: safeMetadata,
        priority,
        status: 'pending',
        retries: 0,
        error: null,
        lastAttemptAt: null,
        nextRetryAt: null,
        replayableAcrossReload,
        claimOwner: null,
        leaseExpiresAt: null,
      };

      if (this.db) {
        await this.saveToQueue(queueItem);
      }

      this.queue.push(queueItem);
      this.notifySubscribers();

      Logger.debug('[SyncQueueService] 📝 Opération ajoutée à la file d’attente:', queueItem);

      if (this.isOnline && !addOptions.deferProcess) {
        void this.processQueue();
      }

      return queueItem;
    } catch (error) {
      Logger.error('[SyncQueueService] ❌ Erreur lors de l’ajout à la Sync Queue:', error);
      throw error;
    }
  }

  async saveToQueue(item: SyncQueueItem): Promise<unknown> {
    const db = this.db;
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(['queue'], 'readwrite');
        const store = tx.objectStore('queue');
        const request = store.add(item);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  /**
   * Atomically claims a queue item inside ONE IndexedDB `readwrite` transaction (SEC-002).
   * Prevents two browser tabs sharing IndexedDB from executing the same pending operation concurrently,
   * while allowing safe reclamation after `leaseExpiresAt` if an owning tab crashed mid-flight.
   */
  async claimItemAtomically(itemId: number, nowMs = Date.now()): Promise<SyncQueueItem | null> {
    const db = this.db;
    if (db) {
      return new Promise<SyncQueueItem | null>((resolve) => {
        try {
          const tx = db.transaction(['queue'], 'readwrite');
          const store = tx.objectStore('queue');
          const getReq = store.get(itemId);

          getReq.onsuccess = () => {
            const freshRaw = getReq.result as Partial<SyncQueueItem> | undefined;
            if (!freshRaw) {
              // Already completed/deleted by another tab
              this.queue = this.queue.filter((q) => q.id !== itemId);
              resolve(null);
              return;
            }
            const fresh = this.hydrateLoadedItem(freshRaw);
            if (fresh.status === 'completed' || fresh.status === 'failed') {
              resolve(null);
              return;
            }
            if (
              fresh.status === 'syncing' &&
              fresh.claimOwner &&
              fresh.claimOwner !== this.instanceId &&
              typeof fresh.leaseExpiresAt === 'number' &&
              fresh.leaseExpiresAt > nowMs
            ) {
              // Active lease held by another tab
              resolve(null);
              return;
            }

            const claimed: SyncQueueItem = {
              ...fresh,
              status: 'syncing',
              claimOwner: this.instanceId,
              leaseExpiresAt: nowMs + this.leaseDurationMs,
              lastAttemptAt: new Date(nowMs).toISOString(),
            };

            const putReq = store.put(claimed);
            let settled = false;
            const finish = (result: SyncQueueItem | null) => {
              if (settled) return;
              settled = true;
              resolve(result);
            };
            putReq.onsuccess = () => {
              // Update local mirror entry immediately
              const idx = this.queue.findIndex((q) => q.id === itemId);
              if (idx >= 0) {
                this.queue[idx] = claimed;
              }
              if (typeof tx.oncomplete === 'undefined') {
                finish(claimed);
              }
            };
            putReq.onerror = () => finish(null);
            tx.oncomplete = () => finish(claimed);
            tx.onerror = () => finish(null);
            tx.onabort = () => finish(null);
          };

          getReq.onerror = () => resolve(null);
        } catch (err) {
          Logger.warn('[SyncQueueService] Atomic claim failed:', err);
          resolve(null);
        }
      });
    }

    // Memory-only fallback (no IndexedDB instance attached)
    const localItem = this.queue.find((q) => q.id === itemId);
    if (!localItem) return null;
    if (localItem.status === 'completed' || localItem.status === 'failed') return null;
    if (
      localItem.status === 'syncing' &&
      localItem.claimOwner &&
      localItem.claimOwner !== this.instanceId &&
      typeof localItem.leaseExpiresAt === 'number' &&
      localItem.leaseExpiresAt > nowMs
    ) {
      return null;
    }
    localItem.status = 'syncing';
    localItem.claimOwner = this.instanceId;
    localItem.leaseExpiresAt = nowMs + this.leaseDurationMs;
    localItem.lastAttemptAt = new Date(nowMs).toISOString();
    return localItem;
  }

  /**
   * Single-flight sequential queue processor protected by `activeProcessPromise` (same tab)
   * AND atomic IndexedDB distributed claim/lease (`claimOwner` + `leaseExpiresAt`, cross-tab, SEC-002).
   * Respects exponential backoff (`nextRetryAt`) unless `options.ignoreBackoff` is `true`.
   */
  async processQueue(options: SyncQueueProcessOptions = {}): Promise<void> {
    if (!this.isOnline) {
      return;
    }
    if (!this.db && this.queue.length === 0) {
      return;
    }

    if (this.activeProcessPromise !== null) {
      this.rerunRequested = true;
      if (options.ignoreBackoff) {
        this.rerunIgnoreBackoff = true;
      }
      return this.activeProcessPromise;
    }

    this.clearRetryTimer();
    this.isProcessing = true;
    this.notifySubscribers();

    let currentIgnoreBackoff = Boolean(options.ignoreBackoff);

    let runPromise: Promise<void> | null = null;
    runPromise = (async () => {
      try {
        // Yield one microtask so `this.activeProcessPromise` is always assigned before `finally` runs,
        // even when `pendingBatch` is empty (all items deferred by backoff).
        await Promise.resolve();
        do {
          this.rerunRequested = false;
          if (!this.isOnline) break;

          // Refresh local queue view from shared IndexedDB so cross-tab claims & new items are visible
          if (this.db) {
            const dbItems = await this.getQueue();
            this.queue = dbItems;
          }

          if (this.queue.length === 0) break;

          Logger.debug('[SyncQueueService] 🔄 Traitement de la file de synchronisation...');

          this.queue.sort((a, b) => {
            const pA = PRIORITY_RANK[a.priority] || 2;
            const pB = PRIORITY_RANK[b.priority] || 2;
            if (pA !== pB) return pA - pB;
            return a.id - b.id;
          });

          const nowMs = Date.now();
          const eligibleBatch = [...this.queue].filter((item) => {
            const isReclaimableExpiredLease =
              item.status === 'syncing' &&
              (!item.leaseExpiresAt || item.leaseExpiresAt <= nowMs);
            if (item.status !== 'pending' && !isReclaimableExpiredLease) return false;
            if (currentIgnoreBackoff || !item.nextRetryAt) return true;
            const dueMs = Date.parse(item.nextRetryAt);
            return !Number.isFinite(dueMs) || dueMs <= nowMs;
          });

          for (const item of eligibleBatch) {
            if (!this.isOnline) break;
            await this.processItem(item);
          }

          if (this.rerunRequested) {
            currentIgnoreBackoff = this.rerunIgnoreBackoff;
            this.rerunIgnoreBackoff = false;
          }
        } while (this.rerunRequested && this.isOnline);
      } finally {
        this.isProcessing = false;
        this.rerunIgnoreBackoff = false;
        if (this.activeProcessPromise === runPromise) {
          this.activeProcessPromise = null;
        }
        this.scheduleNextBackoffRun();
        this.notifySubscribers();
      }
    })();

    if (this.isProcessing) {
      this.activeProcessPromise = runPromise;
    }

    return runPromise;
  }

  /**
   * Executes one queued item after acquiring an exclusive distributed lease (`claimItemAtomically`):
   *  1. Resolves durable registered handler (`operationHandlers.get(op.type)`) when available
   *  2. Falls back to same-session in-memory closure if present
   *  3. Fails explicitly (fail-closed) when an orphaned closure cannot be replayed after reload
   */
  async processItem(item: SyncQueueItem): Promise<void> {
    const claimedItem = await this.claimItemAtomically(item.id);
    if (!claimedItem) {
      Logger.debug(
        `[SyncQueueService] Skipping item ${item.id}: already claimed by another tab or completed.`
      );
      return;
    }

    try {
      Logger.debug('[SyncQueueService] ⏳ Traitement de l’opération:', claimedItem.id);

      const opType = String(claimedItem.operation?.type || '').trim();
      const registeredHandler = opType ? this.operationHandlers.get(opType) : undefined;

      if (typeof registeredHandler === 'function') {
        await registeredHandler(claimedItem.operation, claimedItem);
        this.inMemoryOperations.delete(claimedItem.id);
      } else {
        const fn = this.inMemoryOperations.get(claimedItem.id);
        if (typeof fn === 'function') {
          await fn();
          this.inMemoryOperations.delete(claimedItem.id);
        } else {
          throw new Error(
            `Opération hors-ligne non rejouable (${opType || 'INCONNUE'}) : aucun gestionnaire enregistré après rechargement.`
          );
        }
      }

      claimedItem.status = 'completed';
      claimedItem.claimOwner = null;
      claimedItem.leaseExpiresAt = null;
      claimedItem.error = null;
      claimedItem.nextRetryAt = null;
      this.lastSuccessAt = new Date().toISOString();
      this.recordAcknowledgedOpId(claimedItem.opId);

      if (this.db) {
        await this.updateQueueItem(claimedItem);
      }

      this.queue = this.queue.filter((q) => q.id !== claimedItem.id);
      if (this.db) {
        await this.removeItem(claimedItem.id);
      }

      Logger.info('[SyncQueueService] ✅ Opération synchronisée avec succès:', claimedItem.id);
    } catch (error) {
      Logger.error('[SyncQueueService] ❌ Erreur d’exécution de l’opération:', error);

      claimedItem.claimOwner = null;
      claimedItem.leaseExpiresAt = null;
      claimedItem.retries = (claimedItem.retries || 0) + 1;
      claimedItem.error = error instanceof Error && error.message ? error.message : 'Erreur inconnue';
      this.lastError = claimedItem.error;
      this.lastErrorAt = new Date().toISOString();

      if (claimedItem.retries >= this.maxRetries) {
        claimedItem.status = 'failed';
        claimedItem.nextRetryAt = null;
        Logger.error(
          `[SyncQueueService] ❌ Échec définitif après ${this.maxRetries} tentatives pour l’item ${claimedItem.id}`
        );
      } else {
        claimedItem.status = 'pending';
        const delayMs = computeBackoffDelayMs(claimedItem.retries, {
          baseDelayMs: this.baseRetryDelayMs,
          maxDelayMs: this.maxRetryDelayMs,
        });
        claimedItem.nextRetryAt = new Date(Date.now() + delayMs).toISOString();
        Logger.debug(
          `[SyncQueueService] 🔄 Nouvelle tentative programmée (${claimedItem.retries}/${this.maxRetries}) dans ${delayMs}ms`
        );
      }

      const localIdx = this.queue.findIndex((q) => q.id === claimedItem.id);
      if (localIdx >= 0) {
        this.queue[localIdx] = claimedItem;
      }

      if (this.db) {
        await this.updateQueueItem(claimedItem);
      }
    }
  }

  async retryFailed(): Promise<number> {
    let resetCount = 0;
    for (const item of this.queue) {
      if (item.status === 'failed') {
        item.status = 'pending';
        item.retries = 0;
        item.error = null;
        item.nextRetryAt = null;
        resetCount += 1;
        if (this.db) {
          await this.updateQueueItem(item);
        }
      }
    }
    this.notifySubscribers();
    if (resetCount > 0 && this.isOnline) {
      await this.processQueue({ ignoreBackoff: true });
    }
    return resetCount;
  }

  async updateQueueItem(item: SyncQueueItem): Promise<unknown> {
    const db = this.db;
    if (!db) return undefined;
    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(['queue'], 'readwrite');
        const store = tx.objectStore('queue');
        const request = store.put(item);

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      } catch (err) {
        reject(err);
      }
    });
  }

  async getQueue(): Promise<SyncQueueItem[]> {
    if (!this.db) {
      await this.init();
    }
    const db = this.db;
    if (!db) return this.queue;

    return new Promise((resolve, reject) => {
      try {
        const tx = db.transaction(['queue'], 'readonly');
        const store = tx.objectStore('queue');
        const request = store.getAll();

        request.onsuccess = () => {
          const rows = Array.isArray(request.result) ? request.result : [];
          resolve(rows.map((r) => this.hydrateLoadedItem(r as Partial<SyncQueueItem>)));
        };
        request.onerror = () => reject(request.error);
      } catch {
        resolve(this.queue);
      }
    });
  }

  async removeItem(itemId: number): Promise<void> {
    const db = this.db;
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(['queue'], 'readwrite');
          const store = tx.objectStore('queue');
          const request = store.delete(itemId);
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.inMemoryOperations.delete(itemId);
    this.queue = this.queue.filter((q) => q.id !== itemId);
    this.notifySubscribers();
  }

  async clearQueue(): Promise<void> {
    this.clearRetryTimer();
    const db = this.db;
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(['queue'], 'readwrite');
          const store = tx.objectStore('queue');
          const request = store.clear();
          request.onsuccess = () => resolve();
          request.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.inMemoryOperations.clear();
    this.completedOpIds = [];
    this.completedOpIdSet.clear();
    this.lastError = null;
    this.lastErrorAt = null;
    this.queue = [];
    this.notifySubscribers();
  }
}

export const syncQueueService = new SyncQueueService();
export default syncQueueService;
