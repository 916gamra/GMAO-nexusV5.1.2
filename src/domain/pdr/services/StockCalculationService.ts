/**
 * @module StockCalculationService
 * @description
 * Canonical Spare Parts (`PDR`) Stock Calculation Engine for CIOB GMAO Nexus v5.0.2.
 *
 * ### Core Mathematical Invariant (`AGENTS.md` §1.3):
 * - `stockActuel = Math.max(0, stockInitial + entrées − sorties)`
 * - Never combine direct `stockInitial` mutation with a `SORTIE` movement (prevents double deduction).
 * - Maker-Checker unapproved demands (`PENDING_VALIDATION` in `sortieDemands`) remain excluded from `movements`
 *   until explicitly approved by a supervisor.
 */

import { Logger } from '../../../core/logger/LoggerService';
import { safeNum, calculateStockStatus } from '../../../utils/formulaEngine';
import { multiLevelCacheManager } from '../../../core/cache/MultiLevelCacheManager';
import { normalizeType } from '../../../application/IncrementalStockIndex';

/**
 * Computed stock snapshot for a single spare part reference (`PDR`).
 */
export interface StockCalculationResult {
  ref: string;
  designation: string;
  stockInitial: number;
  entrees: number;
  sorties: number;
  stockActuel: number;
  alerte: 'OK' | 'ALERTE' | 'RUPTURE';
  seuil: number;
  unitPrice?: number;
  totalValue?: number;
  lastUpdated: Date;
}

export interface StockArticleLike {
  ref?: string;
  Ref?: string;
  designation?: string;
  name?: string;
  stockInitial?: number | string;
  stock_initial?: number | string;
  initialStock?: number | string;
  stockActuel?: number;
  alerte?: 'OK' | 'ALERTE' | 'RUPTURE' | string;
  seuil?: number | string;
  minThreshold?: number | string;
  isAchatUnique?: boolean;
  prixUnitaire?: number | string;
  unitPrice?: number | string;
  prix_unitaire?: number | string;
  prix?: number | string;
  [key: string]: unknown;
}

export interface StockMovementLike {
  id?: string | number;
  code_bon?: string;
  ref?: string;
  Ref?: string;
  type?: string;
  quantite?: number | string;
  quantity?: number | string;
  [key: string]: unknown;
}

interface StockCacheEntry {
  value: number;
  timestamp: number;
}

export interface StockReportItem {
  ref: string;
  designation: string;
  stockInitial: number;
  stockActuel: number;
  unitPrice: number;
  totalValue: number;
  status: 'OK' | 'ALERTE' | 'RUPTURE';
}

export interface StockVerificationMismatch {
  ref: string;
  field: 'stockActuel' | 'alerte';
  expected: number | string;
  calculated: number | string;
  difference?: number;
}

/**
 * Canonical Stock Calculation Service for CIOB GMAO Nexus v5.0.2.
 *
 * ### Capabilities & Performance Guarantees:
 * - **Multi-Level Caching:** L1 in-memory TTL map (`5000ms`) synchronized with `multiLevelCacheManager` (`stock` & `formula` tags).
 * - **Single-Pass Batch Aggregation:** `calculateAllStocks` and `generateStockReport` execute in `O(A + M)` linear time (`A` = articles, `M` = movements).
 * - **Pre-Dispatch Availability Guard:** `checkAvailability` validates requested quantities and computes exact shortages prior to movement creation.
 * - **Per-Reference Serial Concurrency Queue:** `queueConcurrentMovement` serializes concurrent async mutations targeting the same `ref` key to eliminate race conditions.
 */
export class StockCalculationService {
  static cache = new Map<string, StockCacheEntry>();
  static cacheTtlMs = 5000; // 5s cache TTL
  static movementQueue = new Map<string, Promise<unknown>>(); // Key: ref -> Promise chain for concurrency control
  static normalizeType = normalizeType;

  /**
   * Computes a collision-resistant deterministic 32-bit FNV-1a fingerprint hash across all
   * movements (`id/code_bon`, `ref`, `type`, `quantite`) so any edit at any index invalidates L1 cache.
   *
   * @param movements - Array of stock movement records (`IMouvement[]`).
   * @returns Deterministic string fingerprint used as part of the L1 cache key.
   */
  static getMovementHash(movements: StockMovementLike[] | null | undefined): string {
    if (!Array.isArray(movements) || movements.length === 0) return 'mvt_0';
    const len = movements.length;
    let h = 2166136261 >>> 0;
    for (let i = 0; i < len; i++) {
      const m = movements[i];
      if (!m) continue;
      const idStr = String(m.id || m.code_bon || i);
      const refStr = String(m.ref || m.Ref || '');
      const typeStr = String(m.type || '');
      const qtyStr = String(m.quantite ?? m.quantity ?? 0);
      const token = `${idStr}|${refStr}|${typeStr}|${qtyStr}`;
      for (let j = 0; j < token.length; j++) {
        h ^= token.charCodeAt(j);
        h = Math.imul(h, 16777619) >>> 0;
      }
    }
    return `mvt_${len}_${h.toString(36)}`;
  }

  /**
   * Clears the L1 calculation cache and invalidates the `'stock'` and `'formula'` tags
   * in the global `multiLevelCacheManager`.
   */
  static clearCache(): void {
    this.cache.clear();
    void multiLevelCacheManager.invalidateByTag('stock');
    void multiLevelCacheManager.invalidateByTag('formula');
  }

  /**
   * Calculates cumulative stock entries (`ENTREE`) for a given spare part reference (`ref`)
   * with L1 TTL caching (`5s`). Equivalent to Excel `SUMIFS` on normalized `ENTREE` movements.
   *
   * @param ref - Spare part reference code (case-insensitive).
   * @param movements - Array of stock movement records.
   * @returns Total quantity entered (`>= 0`). Returns `0` on empty ref or error.
   */
  static calculateEntrees(
    ref: string | null | undefined,
    movements: StockMovementLike[] = []
  ): number {
    try {
      if (!ref) return 0;
      const refKey = String(ref).toUpperCase().trim();
      const hash = `${refKey}_entrees_${this.getMovementHash(movements)}`;

      const cached = this.cache.get(hash);
      if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) {
        return cached.value;
      }

      const entrees = movements.reduce((sum, m) => {
        if (!m) return sum;
        const mRef = String(m.ref || m.Ref || '').toUpperCase().trim();
        const normalized = normalizeType(m.type || '');
        if (mRef === refKey && normalized === 'ENTREE') {
          return sum + safeNum(m.quantite ?? m.quantity, 0);
        }
        return sum;
      }, 0);

      this.cache.set(hash, { value: entrees, timestamp: Date.now() });
      return entrees;
    } catch (error) {
      Logger.error('❌ Entrees calculation failed', error, 'StockCalc');
      return 0;
    }
  }

  /**
   * Calculates cumulative stock withdrawals (`SORTIE`) for a given spare part reference (`ref`)
   * with L1 TTL caching (`5s`). Equivalent to Excel `SUMIFS` on normalized `SORTIE` movements.
   *
   * @param ref - Spare part reference code (case-insensitive).
   * @param movements - Array of stock movement records.
   * @returns Total quantity withdrawn (`>= 0`). Returns `0` on empty ref or error.
   */
  static calculateSorties(
    ref: string | null | undefined,
    movements: StockMovementLike[] = []
  ): number {
    try {
      if (!ref) return 0;
      const refKey = String(ref).toUpperCase().trim();
      const hash = `${refKey}_sorties_${this.getMovementHash(movements)}`;

      const cached = this.cache.get(hash);
      if (cached && Date.now() - cached.timestamp < this.cacheTtlMs) {
        return cached.value;
      }

      const sorties = movements.reduce((sum, m) => {
        if (!m) return sum;
        const mRef = String(m.ref || m.Ref || '').toUpperCase().trim();
        const normalized = normalizeType(m.type || '');
        if (mRef === refKey && normalized === 'SORTIE') {
          return sum + safeNum(m.quantite ?? m.quantity, 0);
        }
        return sum;
      }, 0);

      this.cache.set(hash, { value: sorties, timestamp: Date.now() });
      return sorties;
    } catch (error) {
      Logger.error('❌ Sorties calculation failed', error, 'StockCalc');
      return 0;
    }
  }

  /**
   * Computes current stock balance (`stockActuel`) for a single article according to the
   * canonical invariant: `stockInitial + entrées - sorties` via `calculateStockStatus`.
   *
   * @param article - Stock item entity (`IStockItem`) containing `ref`, `stockInitial`, and `seuil`.
   * @param movements - Array of stock movement records (`IMouvement[]`).
   * @returns Current stock balance. Falls back to `stockInitial` if an unexpected error occurs.
   */
  static calculateStockActuel(
    article: StockArticleLike | null | undefined,
    movements: StockMovementLike[] = []
  ): number {
    try {
      if (!article) return 0;
      const ref = article.ref || article.Ref || '';
      const stockInitial = safeNum(
        article.stockInitial ?? article.stock_initial ?? article.initialStock,
        0
      );
      const entrees = this.calculateEntrees(ref, movements);
      const sorties = this.calculateSorties(ref, movements);

      const status = calculateStockStatus(
        stockInitial,
        entrees,
        sorties,
        article.seuil ?? article.minThreshold ?? 0,
        Boolean(article.isAchatUnique)
      );

      return status.stockActuelRaw !== undefined ? status.stockActuelRaw : status.stockActuel;
    } catch (error) {
      Logger.error('❌ Stock calculation failed', error, 'StockCalc');
      return safeNum(
        article?.stockInitial ?? article?.stock_initial ?? article?.initialStock,
        0
      );
    }
  }

  /**
   * Evaluates the stock alert threshold state for a given article and its current stock level.
   * - One-off purchase items (`isAchatUnique === true`) always return `'OK'`.
   * - `currentStock <= 0` -> `'RUPTURE'`
   * - `currentStock <= seuil` -> `'ALERTE'`
   * - Otherwise -> `'OK'`
   *
   * @param article - Stock item entity (`IStockItem`).
   * @param currentStock - Computed current stock balance.
   * @returns Alert level: `'OK' | 'ALERTE' | 'RUPTURE'`.
   */
  static getAlertStatus(
    article: StockArticleLike | null | undefined,
    currentStock: number
  ): 'OK' | 'ALERTE' | 'RUPTURE' {
    try {
      const seuil = safeNum(article?.seuil ?? article?.minThreshold, 0);
      if (article?.isAchatUnique) return 'OK';
      if (currentStock <= 0) return 'RUPTURE';
      if (currentStock <= seuil) return 'ALERTE';
      return 'OK';
    } catch (error) {
      Logger.error('❌ Alert status calculation failed', error, 'StockCalc');
      return 'OK';
    }
  }

  /**
   * Pre-dispatch availability validator executed before recording a `SORTIE` movement.
   * Verifies that `requestedQty > 0` and `currentStock >= requestedQty`, returning exact shortage metrics.
   *
   * @param ref - Spare part reference code.
   * @param requestedQty - Quantity requested for withdrawal.
   * @param article - Target stock article record (`IStockItem`).
   * @param movements - Movement history used to compute live availability.
   * @returns Availability check object (`available`, `currentStock`, `requestedQty`, `shortage`, `message`).
   */
  static checkAvailability(
    ref: string,
    requestedQty: unknown,
    article: StockArticleLike | null | undefined,
    movements: StockMovementLike[] = []
  ) {
    try {
      const qty = safeNum(requestedQty, 0);
      if (qty <= 0) {
        return {
          available: false,
          currentStock: 0,
          requestedQty: qty,
          shortage: 0,
          message: 'La quantité demandée doit être supérieure à 0.',
        };
      }

      const currentStock = this.calculateStockActuel(article, movements);

      if (currentStock < qty) {
        const shortage = qty - currentStock;
        return {
          available: false,
          currentStock,
          requestedQty: qty,
          shortage,
          message: `Stock insuffisant pour la référence "${ref}". Stock disponible: ${currentStock}, Demandé: ${qty}, Manquant: ${shortage}.`,
        };
      }

      return {
        available: true,
        currentStock,
        requestedQty: qty,
        shortage: 0,
        message: 'Stock disponible suffisant.',
      };
    } catch (error) {
      Logger.error('❌ Stock availability check error', error, 'StockCalc');
      return {
        available: false,
        currentStock: 0,
        requestedQty: safeNum(requestedQty, 0),
        shortage: safeNum(requestedQty, 0),
        message: 'Erreur lors de la vérification du stock.',
      };
    }
  }

  /**
   * Soft-lock availability check subtracting active virtual reservations (`reservedQty`)
   * from physical `stockActuel`. When editing/approving an existing claim, callers may pass
   * `excludeClaimReservedQty` so the claim does not double-count against its own lock.
   */
  static checkNetAvailability(
    ref: string,
    requestedQty: number,
    article: StockArticleLike | null | undefined,
    movements: StockMovementLike[] = [],
    reservedQty = 0,
    excludeClaimReservedQty = 0
  ) {
    const qty = safeNum(requestedQty, 0);
    const base = this.checkAvailability(ref, qty, article, movements);
    const totalReserved = Math.max(0, safeNum(reservedQty, 0));
    const selfReserved = Math.max(0, safeNum(excludeClaimReservedQty, 0));
    const effectiveReserved = Math.max(0, totalReserved - selfReserved);
    const netAvailable = base.currentStock - effectiveReserved;

    if (qty <= 0) {
      return {
        ...base,
        reservedQty: effectiveReserved,
        netAvailable,
      };
    }

    if (netAvailable < qty) {
      const shortage = qty - Math.max(0, netAvailable);
      return {
        available: false,
        currentStock: base.currentStock,
        reservedQty: effectiveReserved,
        netAvailable,
        requestedQty: qty,
        shortage,
        message:
          effectiveReserved > 0
            ? `Stock net insuffisant pour [${ref}] : Physique ${base.currentStock}, Réservé ${effectiveReserved}, Net disponible ${netAvailable}, Demandé ${qty}.`
            : base.message,
      };
    }

    return {
      available: true,
      currentStock: base.currentStock,
      reservedQty: effectiveReserved,
      netAvailable,
      requestedQty: qty,
      shortage: 0,
      message: 'Stock net disponible suffisant.',
    };
  }

  /**
   * Serializes concurrent asynchronous stock movement mutations targeting the same `ref` key
   * via a per-reference Promise chain. Invalidates calculation caches prior to each task execution
   * so subsequent tasks in the queue always observe the latest committed balance.
   *
   * @param ref - Spare part reference code (or `'global'` fallback) acting as the mutex key.
   * @param movementTaskFn - Async callback performing the stock check and movement persistence.
   * @returns Promise resolving with the result of `movementTaskFn()`.
   */
  static async queueConcurrentMovement<T>(
    ref: string | null | undefined,
    movementTaskFn: () => Promise<T> | T
  ): Promise<T> {
    const key = String(ref || 'global').toLowerCase().trim();
    const currentQueue = this.movementQueue.get(key) ?? Promise.resolve();

    const nextTask: Promise<T> = currentQueue
      .then(async () => {
        this.clearCache();
        return await movementTaskFn();
      })
      .catch((err: unknown) => {
        Logger.error(`Concurrent movement queue error for [${key}]:`, err, 'StockCalc');
        throw err;
      });

    // Keep queue alive even if task rejects
    this.movementQueue.set(key, nextTask.catch(() => undefined));
    return nextTask;
  }

  /**
   * Generates a complete financial and operational stock valuation report in `O(A + M)` linear time.
   * Indexes all movements in a single `O(M)` pass, then computes valuation and alert buckets in `O(A)`.
   *
   * @param articles - Array of stock articles (`IStockItem[]`).
   * @param movements - Array of stock movements (`IMouvement[]`).
   * @returns Aggregated valuation report (`totalArticles`, `totalQuantity`, `totalValue`, `summary`, `ruptureItems`, `alerteItems`).
   */
  static generateStockReport(
    articles: StockArticleLike[] = [],
    movements: StockMovementLike[] = []
  ) {
    try {
      let totalValue = 0;
      let totalQuantity = 0;
      let countRupture = 0;
      let countAlerte = 0;
      let countOK = 0;
      const ruptureItems: StockReportItem[] = [];
      const alerteItems: StockReportItem[] = [];

      // Single-pass O(M) index
      const mvtIndex = new Map<string, { entrees: number; sorties: number }>();
      movements.forEach((m) => {
        if (!m) return;
        const r = String(m.ref || m.Ref || '').toUpperCase().trim();
        if (!r) return;
        let entry = mvtIndex.get(r);
        if (!entry) {
          entry = { entrees: 0, sorties: 0 };
          mvtIndex.set(r, entry);
        }
        const normalized = normalizeType(m.type || '');
        const qty = safeNum(m.quantite ?? m.quantity, 0);
        if (normalized === 'ENTREE') {
          entry.entrees += qty;
        } else if (normalized === 'SORTIE') {
          entry.sorties += qty;
        }
      });

      // Single-pass O(A) calculations
      articles.forEach((art) => {
        if (!art) return;
        const rawRef = String(art.ref || art.Ref || '').trim();
        const refKey = rawRef.toUpperCase();
        const mTotals = mvtIndex.get(refKey) || { entrees: 0, sorties: 0 };
        const init = safeNum(art.stockInitial ?? art.stock_initial ?? art.initialStock, 0);
        const currentStock = Math.max(0, init + mTotals.entrees - mTotals.sorties);
        const status = this.getAlertStatus(art, currentStock);
        const unitPrice = safeNum(
          art.prixUnitaire ?? art.unitPrice ?? art.prix_unitaire ?? art.prix,
          0
        );
        const itemVal = currentStock * unitPrice;

        totalValue += itemVal;
        totalQuantity += currentStock;

        const reportItem: StockReportItem = {
          ref: rawRef,
          designation: String(art.designation || art.name || ''),
          stockInitial: init,
          stockActuel: currentStock,
          unitPrice,
          totalValue: itemVal,
          status,
        };

        if (status === 'RUPTURE') {
          countRupture++;
          ruptureItems.push(reportItem);
        } else if (status === 'ALERTE') {
          countAlerte++;
          alerteItems.push(reportItem);
        } else {
          countOK++;
        }
      });

      return {
        generatedAt: new Date().toISOString(),
        totalArticles: articles.length,
        totalQuantity,
        totalValue: Number(totalValue.toFixed(2)),
        summary: {
          rupture: countRupture,
          alerte: countAlerte,
          ok: countOK,
        },
        ruptureItems,
        alerteItems,
      };
    } catch (error) {
      Logger.error('❌ Error generating stock report', error, 'StockCalc');
      return {
        totalArticles: articles.length,
        totalQuantity: 0,
        totalValue: 0,
        summary: { rupture: 0, alerte: 0, ok: 0 },
        ruptureItems: [] as StockReportItem[],
        alerteItems: [] as StockReportItem[],
      };
    }
  }

  /**
   * Batch-calculates `StockCalculationResult` for all articles in `O(A + M)` linear time
   * using normalized reference keys and movement types (`ENTREE` / `SORTIE`).
   *
   * @param articles - Collection of stock items (`IStockItem[]`).
   * @param movements - Collection of stock movements (`IMouvement[]`).
   * @returns Array of {@link StockCalculationResult} in the same order as `articles`.
   */
  static calculateAllStocks(
    articles: StockArticleLike[] = [],
    movements: StockMovementLike[] = []
  ): StockCalculationResult[] {
    const index = new Map<string, { entreesSum: number; sortiesSum: number }>();

    if (Array.isArray(movements)) {
      for (let i = 0; i < movements.length; i++) {
        const m = movements[i];
        if (!m) continue;
        const key = String(m.ref || m.Ref || '').trim().toUpperCase();
        if (!key) continue;
        let item = index.get(key);
        if (!item) {
          item = { entreesSum: 0, sortiesSum: 0 };
          index.set(key, item);
        }
        const qty = safeNum(m.quantite ?? m.quantity, 0);
        const norm = normalizeType(m.type || '');
        if (norm === 'ENTREE') item.entreesSum += qty;
        else if (norm === 'SORTIE') item.sortiesSum += qty;
      }
    }

    const now = new Date();
    return (Array.isArray(articles) ? articles : []).map((article) => {
      const ref = String(article?.ref || article?.Ref || '').trim();
      const key = ref.toUpperCase();
      const stockInitial = safeNum(
        article?.stockInitial ?? article?.stock_initial ?? article?.initialStock,
        0
      );
      const seuil = safeNum(article?.seuil ?? article?.minThreshold, 0);
      const unitPrice = safeNum(
        article?.prix_unitaire ?? article?.prixUnitaire ?? article?.unitPrice ?? article?.prix,
        0
      );
      const mvt = index.get(key);
      const entrees = mvt ? mvt.entreesSum : 0;
      const sorties = mvt ? mvt.sortiesSum : 0;
      const rawActuel = stockInitial + entrees - sorties;
      const stockActuel = Math.max(0, rawActuel);
      const totalValue = Number((stockActuel * unitPrice).toFixed(2));
      const alerte: 'OK' | 'ALERTE' | 'RUPTURE' = article?.isAchatUnique
        ? 'OK'
        : rawActuel <= 0
        ? 'RUPTURE'
        : rawActuel <= seuil
        ? 'ALERTE'
        : 'OK';

      return {
        ref,
        designation: String(article?.designation || article?.name || ''),
        stockInitial,
        entrees,
        sorties,
        stockActuel,
        alerte,
        seuil,
        unitPrice,
        totalValue,
        lastUpdated: now,
      };
    });
  }

  /**
   * Computes {@link StockCalculationResult} for a single article against the movement ledger.
   *
   * @param article - Single stock item (`IStockItem`).
   * @param movements - Movement ledger (`IMouvement[]`).
   * @returns Computed {@link StockCalculationResult}.
   */
  static calculateStockByRef(
    article: StockArticleLike,
    movements: StockMovementLike[] = []
  ): StockCalculationResult {
    const [res] = this.calculateAllStocks([article], movements);
    return res;
  }

  /**
   * Pure threshold comparator mapping `(stockActuel, seuil)` to `'OK' | 'ALERTE' | 'RUPTURE'`.
   *
   * @param stockActuel - Computed current stock balance.
   * @param seuil - Minimum alert threshold.
   * @returns `'RUPTURE'` when `<= 0`, `'ALERTE'` when `<= seuil`, otherwise `'OK'`.
   */
  static getStockStatus(stockActuel: number, seuil: number): 'OK' | 'ALERTE' | 'RUPTURE' {
    if (stockActuel <= 0) return 'RUPTURE';
    if (stockActuel <= seuil) return 'ALERTE';
    return 'OK';
  }

  /**
   * Partitions an array of {@link StockCalculationResult} into `rupture`, `alerte`, and `ok` buckets.
   *
   * @param stocks - Array of computed stock results.
   * @returns Partitioned buckets `{ rupture, alerte, ok }`.
   */
  static getStockAlerts(stocks: StockCalculationResult[] = []) {
    return {
      rupture: stocks.filter((s) => s.alerte === 'RUPTURE'),
      alerte: stocks.filter((s) => s.alerte === 'ALERTE'),
      ok: stocks.filter((s) => s.alerte === 'OK'),
    };
  }

  /**
   * Computes summary KPIs across an array of {@link StockCalculationResult}.
   *
   * @param stocks - Array of computed stock results.
   * @returns Summary metrics (`totalArticles`, `totalValue`, `articlesInRupture`, `articlesInAlerte`, `articlesOK`, `averageStock`).
   */
  static getStockStatistics(stocks: StockCalculationResult[] = []) {
    const rawValue = stocks.reduce((sum: number, s) => {
      const item = s as StockCalculationResult & Record<string, unknown>;
      if (typeof item?.totalValue === 'number' && Number.isFinite(item.totalValue)) {
        return sum + item.totalValue;
      }
      const price = safeNum(
        item?.unitPrice ?? item?.prix_unitaire ?? item?.prixUnitaire ?? item?.prix,
        0
      );
      return sum + safeNum(item?.stockActuel, 0) * price;
    }, 0);

    return {
      totalArticles: stocks.length,
      totalValue: Number(rawValue.toFixed(2)),
      articlesInRupture: stocks.filter((s) => s.alerte === 'RUPTURE').length,
      articlesInAlerte: stocks.filter((s) => s.alerte === 'ALERTE').length,
      articlesOK: stocks.filter((s) => s.alerte === 'OK').length,
      averageStock:
        stocks.length > 0
          ? stocks.reduce((sum, s) => sum + s.stockActuel, 0) / stocks.length
          : 0,
    };
  }

  /**
   * Audits pre-stored `stockActuel` and `alerte` fields on `articles` against fresh
   * recalculations from `movements`, returning any discrepancies exceeding `0.01`.
   *
   * @param articles - Array of stock articles containing cached/expected `stockActuel` and `alerte`.
   * @param movements - Authoritative movement ledger.
   * @returns Audit result `{ isValid, mismatches }`.
   */
  static async verifyCalculations(
    articles: StockArticleLike[] = [],
    movements: StockMovementLike[] = []
  ) {
    try {
      const mismatches: StockVerificationMismatch[] = [];

      for (const article of articles) {
        const calculatedStock = this.calculateStockActuel(article, movements);
        const calculatedAlert = this.getAlertStatus(article, calculatedStock);
        const ref = String(article.ref || article.Ref || '');

        if (article.stockActuel !== undefined && Math.abs(article.stockActuel - calculatedStock) > 0.01) {
          mismatches.push({
            ref,
            field: 'stockActuel',
            expected: article.stockActuel,
            calculated: calculatedStock,
            difference: article.stockActuel - calculatedStock,
          });
        }

        if (article.alerte && article.alerte !== calculatedAlert) {
          mismatches.push({
            ref,
            field: 'alerte',
            expected: article.alerte,
            calculated: calculatedAlert,
          });
        }
      }

      return {
        isValid: mismatches.length === 0,
        mismatches,
      };
    } catch (error: unknown) {
      Logger.error('❌ Verification failed', error, 'StockCalc');
      return {
        isValid: false,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }
}

export default StockCalculationService;

