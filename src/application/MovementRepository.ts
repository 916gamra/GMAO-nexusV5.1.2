import { stockIndexStore } from './StockIndexStore';
import type { MovementDelta } from './IncrementalStockIndex';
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

const channel =
  typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('gmao_cache_sync')
    : null;

export type RemoteStockSyncMessage =
  | {
      kind: 'DELTA';
      revision?: number;
      ref: string;
      type: string;
      qty: number;
      sign: 1 | -1;
    }
  | {
      kind: 'UPDATE';
      revision?: number;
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
      deltas?: MovementDelta[];
      initialStocks?: Array<[string, number]>;
    };

/**
 * Incremental stock ledger coordinator and multi-tab `BroadcastChannel` synchronizer.
 * Routes delta additions/edits/rollbacks exclusively through `stockIndexStore.index`
 * to uphold `stockActuel = stockInitial + entrees - sorties`.
 */
export class MovementRepository {
  private static channelBound = false;
  private lastAppliedRevision = 0;

  constructor() {
    if (!MovementRepository.channelBound && channel) {
      channel.addEventListener('message', this.onRemoteDelta);
      MovementRepository.channelBound = true;
    }
  }

  dispose(): void {
    if (MovementRepository.channelBound && channel) {
      channel.removeEventListener('message', this.onRemoteDelta);
      MovementRepository.channelBound = false;
    }
  }

  getLastAppliedRevision(): number {
    return this.lastAppliedRevision;
  }

  resetRevisionForTests(): void {
    this.lastAppliedRevision = 0;
  }

  private nextRevision(): number {
    const candidate = Date.now();
    this.lastAppliedRevision =
      candidate > this.lastAppliedRevision ? candidate : this.lastAppliedRevision + 1;
    return this.lastAppliedRevision;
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
    const revision = this.nextRevision();
    stockIndexStore.index.applyDelta(delta);
    stockIndexStore.notifyRef(m.ref);
    stockIndexStore.notifyAll();

    channel?.postMessage({
      kind: 'DELTA',
      revision,
      ref: m.ref,
      type: m.type,
      qty: delta.quantity ?? 0,
      sign: 1,
    } satisfies RemoteStockSyncMessage);
  }

  edit(oldM: MovementEntity, newM: MovementEntity): void {
    const oldQty = Number(oldM.quantite) || 0;
    const newQty = Number(newM.quantite) || 0;
    const revision = this.nextRevision();

    if (oldM.ref === newM.ref) {
      stockIndexStore.index.updateDelta({
        ref: oldM.ref,
        oldType: oldM.type,
        oldQty,
        newType: newM.type,
        newQty,
      });
    } else {
      // Ref changed: rollback old ref and apply to new ref
      stockIndexStore.index.rollbackDelta({
        ref: oldM.ref,
        type: oldM.type,
        quantity: oldQty,
      });
      stockIndexStore.index.applyDelta({
        ref: newM.ref,
        type: newM.type,
        quantity: newQty,
      });
    }

    stockIndexStore.notifyRef(oldM.ref);
    if (oldM.ref !== newM.ref) {
      stockIndexStore.notifyRef(newM.ref);
    }
    stockIndexStore.notifyAll();

    channel?.postMessage({
      kind: 'UPDATE',
      revision,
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
    const revision = this.nextRevision();
    stockIndexStore.index.rollbackDelta(delta);
    stockIndexStore.notifyRef(m.ref);
    stockIndexStore.notifyAll();

    channel?.postMessage({
      kind: 'DELTA',
      revision,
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
    const revision = this.nextRevision();
    stockIndexStore.index.rebuild(deltas, initialStocks);
    stockIndexStore.markHydrated();
    stockIndexStore.notifyAll();

    channel?.postMessage({
      kind: 'REBUILD',
      revision,
      deltas,
      initialStocks: initialStocks ? Array.from(initialStocks.entries()) : undefined,
    } satisfies RemoteStockSyncMessage);
  }

  /**
   * Processes a remote cross-tab synchronization message with monotonic revision protection
   * and cache-bypassing fresh reads on `REBUILD` (GDA-005).
   */
  async handleRemoteMessage(msg: RemoteStockSyncMessage | null | undefined): Promise<boolean> {
    if (!msg || typeof msg !== 'object') return false;

    if (typeof msg.revision === 'number' && msg.revision <= this.lastAppliedRevision) {
      return false;
    }

    if (msg.kind === 'DELTA') {
      stockIndexStore.index.applyDelta({
        ref: msg.ref,
        type: msg.type,
        quantity: msg.qty * msg.sign,
      });
      if (typeof msg.revision === 'number') {
        this.lastAppliedRevision = msg.revision;
      }
      stockIndexStore.notifyRef(msg.ref);
      stockIndexStore.notifyAll();
      return true;
    }

    if (msg.kind === 'UPDATE') {
      const newRef = msg.newRef || msg.ref;
      if (msg.ref === newRef) {
        stockIndexStore.index.updateDelta(msg);
      } else {
        stockIndexStore.index.rollbackDelta({
          ref: msg.ref,
          type: msg.oldType,
          quantity: msg.oldQty,
        });
        stockIndexStore.index.applyDelta({
          ref: newRef,
          type: msg.newType,
          quantity: msg.newQty,
        });
      }
      if (typeof msg.revision === 'number') {
        this.lastAppliedRevision = msg.revision;
      }
      stockIndexStore.notifyRef(msg.ref);
      if (msg.ref !== newRef) {
        stockIndexStore.notifyRef(newRef);
      }
      stockIndexStore.notifyAll();
      return true;
    }

    if (msg.kind === 'REBUILD') {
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

        if (typeof msg.revision === 'number') {
          this.lastAppliedRevision = msg.revision;
        } else {
          this.nextRevision();
        }

        stockIndexStore.index.rebuild(deltas, initialStockMap);
        stockIndexStore.markHydrated();
        stockIndexStore.notifyAll();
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
