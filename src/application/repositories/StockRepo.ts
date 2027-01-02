import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import type {
  IMouvement,
  IPartDesignation,
  ISortieDemand,
  IStockItem,
  IType,
  PdrGroup,
} from '../../types/domain';
import type { IReplenishmentOrder } from '../../types/replenishment';
import type { SortieExterneItem } from '../../types/store';

export interface StockRefLike {
  ref?: unknown;
  Ref?: unknown;
  stockInitial?: unknown;
}

export interface MovementRefLike {
  ref?: unknown;
  [key: string]: unknown;
}

/**
 * Builds an initial stock lookup map (`ref -> stockInitial`) used to re-prime
 * `movementRepository` during bulk seed or server state synchronization.
 */
export function buildInitialStockMap(rawStock: ReadonlyArray<StockRefLike> = []): Map<string, number> {
  const map = new Map<string, number>();
  if (!Array.isArray(rawStock)) return map;
  for (const item of rawStock) {
    if (!item) continue;
    const ref = String(item.ref || item.Ref || '').trim();
    if (!ref) continue;
    map.set(ref, Number(item.stockInitial) || 0);
  }
  return map;
}

export interface DurableRepoResult<T> {
  items: T[];
  ok: boolean;
  durableTier: 'indexeddb' | 'localstorage' | 'memory-only';
  error?: string;
}

export interface StockDurableCommitStatus {
  status: 'IDLE' | 'PENDING' | 'COMMITTED' | 'FAILED';
  key: string | null;
  durableTier: 'indexeddb' | 'localstorage' | 'memory-only' | null;
  error: string | null;
  updatedAt: number;
}

let durableCommitTail: Promise<void> = Promise.resolve();
let lastDurableCommit: StockDurableCommitStatus = {
  status: 'IDLE',
  key: null,
  durableTier: null,
  error: null,
  updatedAt: 0,
};

function dispatchStockPersistenceError(detail: StockDurableCommitStatus): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('gmao:stock_persistence_error', { detail }));
  }
}

function enqueueDurableStockCommit<T>(
  key: string,
  clean: T[]
): Promise<DurableRepoResult<T>> {
  // Synchronously persist RAM mirror + tiered localStorage immediately so synchronous Zustand/UI
  // reads stay coherent on the exact same tick, then serialize the IndexedDB durable commit.
  lastDurableCommit = {
    status: 'PENDING',
    key,
    durableTier: null,
    error: null,
    updatedAt: Date.now(),
  };

  const commitPromise = durableCommitTail.then(async (): Promise<DurableRepoResult<T>> => {
    const commit = await storageService.commitDurable(key, clean);
    const snapshot: StockDurableCommitStatus = {
      status: commit.ok ? 'COMMITTED' : 'FAILED',
      key,
      durableTier: commit.durableTier,
      error: commit.ok ? null : commit.error || 'Échec de persistance durable IndexedDB.',
      updatedAt: Date.now(),
    };
    lastDurableCommit = snapshot;
    if (!commit.ok) {
      dispatchStockPersistenceError(snapshot);
    }
    return {
      items: clean,
      ok: commit.ok,
      durableTier: commit.durableTier,
      ...(commit.error ? { error: commit.error } : {}),
    };
  });

  // Advance queue tail without propagating rejection to subsequent queued commits
  durableCommitTail = commitPromise.then(
    () => undefined,
    () => undefined
  );

  return commitPromise;
}

function sanitizeMovementList<T extends MovementRefLike>(
  list: ReadonlyArray<T> = [],
  options: { stock?: ReadonlyArray<StockRefLike> | null; strict?: boolean } = {}
): T[] {
  const { stock = null, strict = false } = options;
  let clean: T[] = Array.isArray(list) ? [...list] : [];
  if (strict && Array.isArray(stock) && stock.length > 0) {
    const validRefs = new Set(
      stock.map((s) => String(s.ref || '').trim().toUpperCase()).filter(Boolean)
    );
    clean = clean.filter((m) => {
      const ref = String(m.ref || '').trim().toUpperCase();
      return !ref || validRefs.has(ref);
    });
  }
  return clean;
}

/**
 * Domain repository owning spare parts catalog (`RAW_STOCK`), PDR groups/types/designations,
 * stock movements, sortie demands, replenishment POs, and external workshop exits.
 * All stock and movement mutations participate in the serialized durable commit pipeline (GDA-010).
 */
export const StockRepo = {
  getLastDurableCommitStatus(): StockDurableCommitStatus {
    return { ...lastDurableCommit };
  },

  async flushDurableCommits(): Promise<StockDurableCommitStatus> {
    await durableCommitTail;
    return { ...lastDurableCommit };
  },

  resetDurableCommitStateForTests(): void {
    durableCommitTail = Promise.resolve();
    lastDurableCommit = {
      status: 'IDLE',
      key: null,
      durableTier: null,
      error: null,
      updatedAt: 0,
    };
  },

  saveStock<T = IStockItem>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    // Update RAM + tiered localStorage synchronously for immediate read consistency,
    // then commit durably through the serialized IndexedDB pipeline (GDA-010).
    storageService.setItem(STORAGE_KEYS.RAW_STOCK, clean, { skipIdbWrite: true });
    void enqueueDurableStockCommit(STORAGE_KEYS.RAW_STOCK, clean);
    return clean;
  },

  async saveStockDurable<T = IStockItem>(
    list: ReadonlyArray<T> = []
  ): Promise<DurableRepoResult<T>> {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.RAW_STOCK, clean, { skipIdbWrite: true });
    return enqueueDurableStockCommit(STORAGE_KEYS.RAW_STOCK, clean);
  },

  saveStockTypes<T = IType>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.STOCK_TYPES, clean);
    return clean;
  },

  savePdrGroups<T = PdrGroup>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.PDR_GROUPS, clean);
    return clean;
  },

  loadPdrGroups(): PdrGroup[] {
    const data = storageService.getItem(STORAGE_KEYS.PDR_GROUPS);
    return Array.isArray(data) ? (data as PdrGroup[]) : [];
  },

  saveDesignations<T = IPartDesignation>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.DESIGNATIONS, clean);
    return clean;
  },

  saveMouvements<T extends MovementRefLike = IMouvement>(
    list: ReadonlyArray<T> = [],
    options: { stock?: ReadonlyArray<StockRefLike> | null; strict?: boolean } = {}
  ): T[] {
    const clean = sanitizeMovementList(list, options);
    storageService.setItem(STORAGE_KEYS.MOUVEMENTS, clean, { skipIdbWrite: true });
    void enqueueDurableStockCommit(STORAGE_KEYS.MOUVEMENTS, clean);
    return clean;
  },

  async saveMouvementsDurable<T extends MovementRefLike = IMouvement>(
    list: ReadonlyArray<T> = [],
    options: { stock?: ReadonlyArray<StockRefLike> | null; strict?: boolean } = {}
  ): Promise<DurableRepoResult<T>> {
    const clean = sanitizeMovementList(list, options);
    storageService.setItem(STORAGE_KEYS.MOUVEMENTS, clean, { skipIdbWrite: true });
    return enqueueDurableStockCommit(STORAGE_KEYS.MOUVEMENTS, clean);
  },

  saveMovements<T extends MovementRefLike = IMouvement>(
    list: ReadonlyArray<T> = [],
    options: { stock?: ReadonlyArray<StockRefLike> | null; strict?: boolean } = {}
  ): T[] {
    return this.saveMouvements(list, options);
  },

  saveSortieDemands<T = ISortieDemand>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.SORTIE_DEMANDS, clean);
    return clean;
  },

  saveReplenishmentOrders<T = IReplenishmentOrder>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.REPLENISHMENT_ORDERS, clean);
    return clean;
  },

  saveSortiesExterne<T = SortieExterneItem>(list: ReadonlyArray<T> = []): T[] {
    const clean = Array.isArray(list) ? [...list] : [];
    storageService.setItem(STORAGE_KEYS.SORTIE_EXTERNE, clean);
    return clean;
  },
};
