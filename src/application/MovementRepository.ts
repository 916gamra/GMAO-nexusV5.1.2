import { stockIndexStore } from './StockIndexStore';
import type { IncrementalStockIndex, MovementDelta } from './IncrementalStockIndex';
import { storageService } from '../utils/storageService';
import { Logger } from '../core/logger/LoggerService';
import { STORAGE_KEYS } from '../infrastructure/persistence/storageKeys';

export interface MovementEntity {
  id?: string | number;
  code_bon?: string;
  ref: string;
  quantite: number | string;
  type: string;
  date?: string;
  technicien?: string;
  id_zone?: string;
  id_machine_registered?: string;
  operation?: string;
}

interface RawMovementShape {
  ref?: unknown;
  code_article?: unknown;
  'Référence'?: unknown;
  Reference?: unknown;
  type?: unknown;
  'Type (Entrée/Sortie)'?: unknown;
  quantite?: unknown;
  quantity?: unknown;
  'Quantité'?: unknown;
}

function toMovementDelta(raw: RawMovementShape | null | undefined): MovementDelta {
  const ref = String(raw?.ref ?? raw?.code_article ?? raw?.['Référence'] ?? raw?.Reference ?? '');
  const type = String(raw?.type ?? raw?.['Type (Entrée/Sortie)'] ?? '');
  const rawQty =
    raw?.quantite != null ? raw.quantite : raw?.quantity != null ? raw.quantity : raw?.['Quantité'];
  return {
    ref,
    type,
    quantity: Number(rawQty) || 0,
  };
}

function generateOriginId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `tab-${crypto.randomUUID()}`;
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface StockIndexStoreLike {
  index: IncrementalStockIndex;
  markHydrated: () => void;
  notifyRef: (ref: string) => void;
  notifyAll: () => void;
}

export interface BroadcastChannelLike {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (e: MessageEvent) => void) => void;
  removeEventListener: (type: 'message', listener: (e: MessageEvent) => void) => void;
}

export interface LamportOrderStamp {
  lamport: number;
  originId: string;
}

/**
 * Strict total order over Lamport logical clocks across independent tabs:
 * compares logical `lamport` first, breaking equal-clock ties deterministically via `originId`.
 */
export function compareLamportOrder(a: LamportOrderStamp, b: LamportOrderStamp): number {
  if (a.lamport !== b.lamport) {
    return a.lamport - b.lamport;
  }
  return a.originId.localeCompare(b.originId);
}

const defaultChannel: BroadcastChannelLike | null =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('gmao_cache_sync')
    : null;

export type RemoteStockSyncMessage =
  | {
      kind: 'DELTA';
      revision?: number;
      lamport?: number;
      originId?: string;
      opId?: string;
      ref: string;
      type: string;
      qty: number;
      sign: 1 | -1;
    }
  | {
      kind: 'UPDATE';
      revision?: number;
      lamport?: number;
      originId?: string;
      opId?: string;
      ref: string;
      newRef?: string;
      oldType: string;
      oldQty: number;
      newType: string;
      newQty: number;
    }
  | {
      kind: 'REBUILD';
      revision?: number;
      lamport?: number;
      originId?: string;
      opId?: string;
      deltas?: MovementDelta[];
      initialStocks?: Array<[string, number]>;
    };

const MAX_TRACKED_OP_IDS = 2_000;

export interface MovementRepositoryOptions {
  originId?: string;
  indexStore?: StockIndexStoreLike;
  channel?: BroadcastChannelLike | null;
}

/**
 * Incremental stock ledger coordinator and multi-tab `BroadcastChannel` synchronizer.
 * Uses a Lamport logical clock + `originId` total order and per-operation `opId` deduplication (GDA-009)
 * so concurrent writes across independent browser tabs converge without dropping deltas,
 * while strictly preserving `stockActuel = stockInitial + entrees - sorties`.
 */
export class MovementRepository {
  public readonly originId: string;
  private readonly targetIndexStore: StockIndexStoreLike;
  private readonly syncChannel: BroadcastChannelLike | null;
  private channelBound = false;
  private lamportClock = 0;
  private localOpSeq = 0;
  private lastRebuildClock: LamportOrderStamp = { lamport: 0, originId: '' };
  private appliedOpIds = new Set<string>();

  constructor(options: MovementRepositoryOptions = {}) {
    this.originId = options.originId?.trim() || generateOriginId();
    this.targetIndexStore = options.indexStore ?? stockIndexStore;
    this.syncChannel = options.channel !== undefined ? options.channel : defaultChannel;

    if (this.syncChannel) {
      this.syncChannel.addEventListener('message', this.onRemoteDelta);
      this.channelBound = true;
    }
  }

  dispose(): void {
    if (this.channelBound && this.syncChannel) {
      this.syncChannel.removeEventListener('message', this.onRemoteDelta);
      this.channelBound = false;
    }
  }

  getLastAppliedRevision(): number {
    return this.lamportClock;
  }

  getLamportClock(): number {
    return this.lamportClock;
  }

  resetRevisionForTests(): void {
    this.lamportClock = 0;
    this.localOpSeq = 0;
    this.lastRebuildClock = { lamport: 0, originId: '' };
    this.appliedOpIds.clear();
  }

  private tickLocalClock(): { lamport: number; opId: string } {
    this.lamportClock += 1;
    this.localOpSeq += 1;
    const opId = `${this.originId}:${this.lamportClock}:${this.localOpSeq}`;
    this.rememberOpId(opId);
    return { lamport: this.lamportClock, opId };
  }

  private advanceClockOnReceive(remoteLamport: number): void {
    if (Number.isFinite(remoteLamport) && remoteLamport > 0) {
      this.lamportClock = Math.max(this.lamportClock, remoteLamport) + 1;
    } else {
      this.lamportClock += 1;
    }
  }

  private rememberOpId(opId: string): void {
    if (!opId) return;
    this.appliedOpIds.add(opId);
    if (this.appliedOpIds.size > MAX_TRACKED_OP_IDS) {
      const oldest = this.appliedOpIds.values().next().value;
      if (oldest !== undefined) {
        this.appliedOpIds.delete(oldest);
      }
    }
  }

  private async readFreshInitialStockMap(): Promise<Map<string, number> | undefined> {
    const rawStockList = await storageService.getFreshItemAsync<unknown[]>(STORAGE_KEYS.RAW_STOCK, []);
    if (!Array.isArray(rawStockList)) return undefined;
    const initialStockMap = new Map<string, number>();
    for (const entry of rawStockList) {
      if (!entry || typeof entry !== 'object') continue;
      const record = entry as Record<string, unknown>;
      const sRef = String(record.ref || record.Ref || '').trim();
      if (sRef) {
        initialStockMap.set(sRef, Number(record.stockInitial) || 0);
      }
    }
    return initialStockMap;
  }

  add(m: MovementEntity): void {
    const delta: MovementDelta = {
      ref: m.ref,
      type: m.type,
      quantity: Number(m.quantite) || 0,
    };
    const { lamport, opId } = this.tickLocalClock();
    this.targetIndexStore.index.applyDelta(delta);
    this.targetIndexStore.notifyRef(m.ref);
    this.targetIndexStore.notifyAll();

    this.syncChannel?.postMessage({
      kind: 'DELTA',
      revision: lamport,
      lamport,
      originId: this.originId,
      opId,
      ref: m.ref,
      type: m.type,
      qty: delta.quantity ?? 0,
      sign: 1,
    } satisfies RemoteStockSyncMessage);
  }

  edit(oldM: MovementEntity, newM: MovementEntity): void {
    const oldQty = Number(oldM.quantite) || 0;
    const newQty = Number(newM.quantite) || 0;
    const { lamport, opId } = this.tickLocalClock();

    if (oldM.ref === newM.ref) {
      this.targetIndexStore.index.updateDelta({
        ref: oldM.ref,
        oldType: oldM.type,
        oldQty,
        newType: newM.type,
        newQty,
      });
    } else {
      // Ref changed: rollback old ref and apply to new ref
      this.targetIndexStore.index.rollbackDelta({
        ref: oldM.ref,
        type: oldM.type,
        quantity: oldQty,
      });
      this.targetIndexStore.index.applyDelta({
        ref: newM.ref,
        type: newM.type,
        quantity: newQty,
      });
    }

    this.targetIndexStore.notifyRef(oldM.ref);
    if (oldM.ref !== newM.ref) {
      this.targetIndexStore.notifyRef(newM.ref);
    }
    this.targetIndexStore.notifyAll();

    this.syncChannel?.postMessage({
      kind: 'UPDATE',
      revision: lamport,
      lamport,
      originId: this.originId,
      opId,
      ref: oldM.ref,
      newRef: newM.ref,
      oldType: oldM.type,
      oldQty,
      newType: newM.type,
      newQty,
    } satisfies RemoteStockSyncMessage);
  }

  remove(m: MovementEntity): void {
    const delta: MovementDelta = {
      ref: m.ref,
      type: m.type,
      quantity: Number(m.quantite) || 0,
    };
    const { lamport, opId } = this.tickLocalClock();
    this.targetIndexStore.index.rollbackDelta(delta);
    this.targetIndexStore.notifyRef(m.ref);
    this.targetIndexStore.notifyAll();

    this.syncChannel?.postMessage({
      kind: 'DELTA',
      revision: lamport,
      lamport,
      originId: this.originId,
      opId,
      ref: m.ref,
      type: m.type,
      qty: delta.quantity ?? 0,
      sign: -1,
    } satisfies RemoteStockSyncMessage);
  }

  /** Rebuilds the entire in-memory stock index from authoritative persisted movements and initial balances. */
  bulkReplace(
    movements: ReadonlyArray<MovementEntity | RawMovementShape>,
    initialStocks?: Map<string, number>
  ): void {
    const list = Array.isArray(movements) ? movements : [];
    const deltas: MovementDelta[] = list.map((m) => toMovementDelta(m as RawMovementShape));
    const { lamport, opId } = this.tickLocalClock();
    this.lastRebuildClock = { lamport, originId: this.originId };
    this.targetIndexStore.index.rebuild(deltas, initialStocks);
    this.targetIndexStore.markHydrated();
    this.targetIndexStore.notifyAll();

    this.syncChannel?.postMessage({
      kind: 'REBUILD',
      revision: lamport,
      lamport,
      originId: this.originId,
      opId,
      deltas,
      initialStocks: initialStocks ? Array.from(initialStocks.entries()) : undefined,
    } satisfies RemoteStockSyncMessage);
  }

  /**
   * Processes a remote cross-tab synchronization message with Lamport clock + `originId` total order,
   * `opId` idempotency deduplication, and cache-bypassing fresh reads on `REBUILD` (GDA-005 + GDA-009).
   */
  async handleRemoteMessage(msg: RemoteStockSyncMessage | null | undefined): Promise<boolean> {
    if (!msg || typeof msg !== 'object') return false;

    const remoteOrigin = typeof msg.originId === 'string' ? msg.originId.trim() : '';
    // Ignore self-echoed messages from our own origin
    if (remoteOrigin && remoteOrigin === this.originId) {
      return false;
    }

    const remoteOpId = typeof msg.opId === 'string' ? msg.opId.trim() : '';
    if (remoteOpId && this.appliedOpIds.has(remoteOpId)) {
      return false;
    }

    const incomingLamport =
      typeof msg.lamport === 'number' && Number.isFinite(msg.lamport)
        ? msg.lamport
        : typeof msg.revision === 'number' && Number.isFinite(msg.revision)
          ? msg.revision
          : 0;

    if (msg.kind === 'DELTA') {
      // Concurrent deltas from distinct tabs MUST all apply (commutativity of stock sums)
      // and are deduplicated strictly via `opId` rather than dropped by scalar revision (GDA-009).
      this.targetIndexStore.index.applyDelta({
        ref: msg.ref,
        type: msg.type,
        quantity: msg.qty * msg.sign,
      });
      if (remoteOpId) this.rememberOpId(remoteOpId);
      this.advanceClockOnReceive(incomingLamport);
      this.targetIndexStore.notifyRef(msg.ref);
      this.targetIndexStore.notifyAll();
      return true;
    }

    if (msg.kind === 'UPDATE') {
      const newRef = msg.newRef || msg.ref;
      if (msg.ref === newRef) {
        this.targetIndexStore.index.updateDelta(msg);
      } else {
        this.targetIndexStore.index.rollbackDelta({
          ref: msg.ref,
          type: msg.oldType,
          quantity: msg.oldQty,
        });
        this.targetIndexStore.index.applyDelta({
          ref: newRef,
          type: msg.newType,
          quantity: msg.newQty,
        });
      }
      if (remoteOpId) this.rememberOpId(remoteOpId);
      this.advanceClockOnReceive(incomingLamport);
      this.targetIndexStore.notifyRef(msg.ref);
      if (msg.ref !== newRef) {
        this.targetIndexStore.notifyRef(newRef);
      }
      this.targetIndexStore.notifyAll();
      return true;
    }

    if (msg.kind === 'REBUILD') {
      const incomingStamp: LamportOrderStamp = {
        lamport: incomingLamport,
        originId: remoteOrigin,
      };
      if (
        incomingLamport > 0 &&
        this.lastRebuildClock.lamport > 0 &&
        compareLamportOrder(incomingStamp, this.lastRebuildClock) <= 0
      ) {
        return false;
      }

      try {
        // Always invalidate tab-local RAM mirror before rebuilding so stale cache cannot leak
        storageService.invalidateCacheKey(STORAGE_KEYS.MOUVEMENTS);
        storageService.invalidateCacheKey(STORAGE_KEYS.RAW_STOCK);

        let deltas: MovementDelta[];
        let initialStockMap: Map<string, number> | undefined;

        if (Array.isArray(msg.deltas)) {
          deltas = msg.deltas.map((d) => ({
            ref: String(d.ref ?? ''),
            type: String(d.type ?? ''),
            quantity: Number(d.quantity) || 0,
          }));
          initialStockMap = Array.isArray(msg.initialStocks)
            ? new Map<string, number>(
                msg.initialStocks.map(([ref, qty]) => [String(ref), Number(qty) || 0])
              )
            : await this.readFreshInitialStockMap();
        } else {
          const rawMovements = await storageService.getFreshItemAsync<unknown[]>(
            STORAGE_KEYS.MOUVEMENTS,
            []
          );
          const savedMovements = Array.isArray(rawMovements) ? rawMovements : [];
          deltas = savedMovements.map((m) => toMovementDelta(m as RawMovementShape));
          initialStockMap = await this.readFreshInitialStockMap();
        }

        if (remoteOpId) this.rememberOpId(remoteOpId);
        this.advanceClockOnReceive(incomingLamport);
        this.lastRebuildClock =
          incomingLamport > 0
            ? incomingStamp
            : { lamport: this.lamportClock, originId: remoteOrigin || this.originId };

        this.targetIndexStore.index.rebuild(deltas, initialStockMap);
        this.targetIndexStore.markHydrated();
        this.targetIndexStore.notifyAll();
        return true;
      } catch (err) {
        Logger.error('[MovementRepository] Failed to handle remote REBUILD message:', err);
        return false;
      }
    }

    return false;
  }

  private onRemoteDelta = async (e: MessageEvent) => {
    await this.handleRemoteMessage(e.data as RemoteStockSyncMessage);
  };
}

export const movementRepository = new MovementRepository();
