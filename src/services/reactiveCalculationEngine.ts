/**
 * 🏛️ GMAO Reactive Calculation Engine (HyperFormula)
 * Conforme à la Constitution GMAO : Moteur de calcul réactif en mémoire (In-Memory DAG Calculation Engine).
 * Fournit une compatibilité mathématique 100% identique à Excel (SUMIFS, COUNTIFS, IF, VLOOKUP)
 * pour le recalcul instantané des stocks, des alertes et des indicateurs de supervision.
 */
import { HyperFormula } from 'hyperformula';
import { Logger } from '../core/logger/LoggerService';
import { safeNum, calculateStockStatus } from '../utils/formulaEngine';
import { stockIndexStore } from '../application/StockIndexStore';
import { normalizeType } from '../application/IncrementalStockIndex';

export interface ReactiveStockInput {
  ref?: string;
  Ref?: string;
  stockInitial?: number | string | null;
  seuil?: number | string | null;
  statut?: string;
  status?: string;
  is_active?: boolean;
  actif?: boolean;
  archived?: boolean;
  entrees?: number;
  sorties?: number;
  commandes?: number;
  stockActuel?: number;
  alerte?: string;
  [key: string]: any;
}

export interface ReactiveMovementInput {
  ref?: string;
  Ref?: string;
  code_article?: string;
  Référence?: string;
  quantite?: number | string | null;
  Quantité?: number | string | null;
  type?: string;
  'Type (Entrée/Sortie)'?: string;
  [key: string]: any;
}

export interface ReactiveComputedStockItem extends ReactiveStockInput {
  ref: string;
  stockInitial: number;
  entrees: number;
  sorties: number;
  commandes: number;
  stockActuel: number;
  alerte: string;
}

export interface StockKpiSummary {
  total: number;
  totalArticles: number;
  archivedCount: number;
  totalEntrees: number;
  totalSorties: number;
  totalStockActuel: number;
  ruptures: number;
  alertes: number;
  ok: number;
}

export interface ExecutiveKpiInput {
  stockItems?: Array<Partial<ReactiveComputedStockItem>>;
  mouvements?: ReactiveMovementInput[];
  machines?: any[];
  bonsTravail?: any[];
}

class ReactiveCalculationEngine {
  hf: ReturnType<typeof HyperFormula.buildEmpty> | null;
  stockSheetId: number | null;
  _lastRawStock: ReactiveStockInput[] | null;
  _lastMouvements: ReactiveMovementInput[] | null;
  _lastGlobalVersion: number;
  _lastComputedItems: ReactiveComputedStockItem[] | null;
  _dirtyHyperFormula: boolean;
  _latestComputedStock: ReactiveComputedStockItem[];
  _kpiCache: WeakMap<object, StockKpiSummary>;

  constructor() {
    this.hf = null;
    this.stockSheetId = null;
    this._lastRawStock = null;
    this._lastMouvements = null;
    this._lastGlobalVersion = -1;
    this._lastComputedItems = null;
    this._dirtyHyperFormula = false;
    this._latestComputedStock = [];
    this._kpiCache = new WeakMap();
  }

  /**
   * Initialise l'instance HyperFormula avec la configuration industrielle
   */
  initEngine() {
    try {
      this.hf = HyperFormula.buildEmpty({
        licenseKey: 'gpl-v3',
        useColumnIndex: true,
        useStats: false,
        evaluateNullToZero: true,
        precisionRounding: 6,
      });
      Logger.info('[ReactiveEngine] HyperFormula instance initialized successfully', 'reactiveCalculationEngine');
    } catch (err) {
      Logger.error('[ReactiveEngine] Failed to initialize HyperFormula:', err, 'reactiveCalculationEngine');
      this.hf = null;
    }
  }

  /**
   * Recalcule réactivement l'ensemble des stocks et alertes à partir du stock brut et des mouvements.
   * Utilise le moteur réactif en miroir strict des formules Excel :
   * - Entrées: =SUMIFS(Mouvements!C:C, Mouvements!B:B, ref, Mouvements!D:D, "Entrée")
   * - Sorties: =SUMIFS(Mouvements!C:C, Mouvements!B:B, ref, Mouvements!D:D, "Sortie")
   * - Stock Actuel: =StockInitial + Entrées - Sorties
   * - Alerte: =IF(StockActuel <= 0, "RUPTURE", IF(StockActuel <= Seuil, "ALERTE", "OK"))
   */
  recalculateStockReactive<T extends ReactiveStockInput = ReactiveComputedStockItem>(
    rawStock: T[] = [],
    mouvements: ReactiveMovementInput[] = []
  ): Array<T & ReactiveComputedStockItem> {
    if (!Array.isArray(rawStock) || rawStock.length === 0) {
      return [];
    }

    try {
      const hasHydratedStore =
        stockIndexStore &&
        typeof stockIndexStore.isHydrated === 'function' &&
        stockIndexStore.isHydrated();

      const currentVersion =
        hasHydratedStore && typeof stockIndexStore.getGlobalVersion === 'function'
          ? stockIndexStore.getGlobalVersion()
          : -1;

      // Return cached result in O(1) if input references and index version are identical
      if (
        this._lastComputedItems !== null &&
        this._lastRawStock === rawStock &&
        this._lastMouvements === mouvements &&
        this._lastGlobalVersion === currentVersion
      ) {
        return this._lastComputedItems as Array<T & ReactiveComputedStockItem>;
      }

      const computedItems = rawStock
        .map((item, idx): (T & ReactiveComputedStockItem) | null => {
          if (!item) return null;
          const itemRef = String(item.ref || item.Ref || `ART-${idx + 1}`).trim();
          const itemRefKey = itemRef.toLowerCase();

          // Direct O(1) indexed lookups
          let totals = { entrees: 0, sorties: 0, commandes: 0 };
          if (hasHydratedStore) {
            totals = stockIndexStore.index.getTotals(itemRef);
          } else if (Array.isArray(mouvements)) {
            let ent = 0;
            let sor = 0;
            let cmd = 0;
            for (let i = 0; i < mouvements.length; i++) {
              const m = mouvements[i];
              if (!m) continue;
              const mRef = String(m.ref || m.Ref || m.code_article || m['Référence'] || '').trim().toLowerCase();
              if (mRef === itemRefKey) {
                const qte = safeNum(m.quantite != null ? m.quantite : m['Quantité'], 0);
                const canonicalType = normalizeType(String(m.type || m['Type (Entrée/Sortie)'] || ''));
                if (canonicalType === 'ENTREE') {
                  ent += qte;
                } else if (canonicalType === 'SORTIE') {
                  sor += qte;
                } else if (canonicalType === 'COMMANDE') {
                  cmd += qte;
                }
              }
            }
            totals = { entrees: ent, sorties: sor, commandes: cmd };
          }

          let stockInitial = 0;
          const rawInitial =
            item.stockInitial !== undefined && item.stockInitial !== null && item.stockInitial !== ''
              ? item.stockInitial
              : item.stock_initial;
          if (
            rawInitial !== undefined &&
            rawInitial !== null &&
            rawInitial !== '' &&
            !isNaN(Number(rawInitial))
          ) {
            stockInitial = Number(rawInitial);
          }

          const rawSeuil =
            item.seuil ?? item.seuil_min ?? item.stock_min ?? item.minThreshold;
          const seuil = safeNum(rawSeuil, 3);
          const { stockActuel, alerte } = calculateStockStatus(
            stockInitial,
            totals.entrees,
            totals.sorties,
            seuil,
            Boolean(item.isAchatUnique)
          );

          return {
            ...item,
            ref: itemRef,
            stockInitial,
            seuil,
            entrees: totals.entrees,
            sorties: totals.sorties,
            commandes: totals.commandes,
            stockActuel,
            alerte,
          };
        })
        .filter((item): item is T & ReactiveComputedStockItem => item !== null);

      // Cache computed items and mark HyperFormula workbook for lazy on-demand sync
      this._lastRawStock = rawStock;
      this._lastMouvements = mouvements;
      this._lastGlobalVersion = currentVersion;
      this._lastComputedItems = computedItems;
      this._latestComputedStock = computedItems;
      this._dirtyHyperFormula = true;

      return computedItems;
    } catch (err) {
      Logger.error('[ReactiveEngine] Calculation error, fallback to safe conversion:', err, 'reactiveCalculationEngine');
      return rawStock as Array<T & ReactiveComputedStockItem>;
    }
  }

  /**
   * Synchronise l'instance HyperFormula avec le modèle réactif
   */
  syncHyperFormulaStock(stockItems: Array<Partial<ReactiveComputedStockItem>> = []) {
    if (!this.hf) {
      this.initEngine();
    }
    if (!this.hf) return;
    try {
      const sheetName = 'Stock_Reactive';
      if (this.hf.doesSheetExist(sheetName)) {
        this.stockSheetId = this.hf.getSheetId(sheetName) ?? null;
        if (this.stockSheetId !== null) {
          this.hf.clearSheet(this.stockSheetId);
        }
      } else {
        this.hf.addSheet(sheetName);
        this.stockSheetId = this.hf.getSheetId(sheetName) ?? null;
      }
      if (this.stockSheetId === null) return;

      // Construit la table miroir avec les formules Excel
      const headers: Array<string | number | boolean | null> = [
        'Ref',
        'StockInitial',
        'Entrees',
        'Sorties',
        'StockActuel',
        'Seuil',
        'Alerte',
      ];
      const rows: Array<Array<string | number | boolean | null>> = [headers];

      stockItems.slice(0, 500).forEach((s, idx) => {
        const rowNum = idx + 2;
        rows.push([
          s.ref ?? '',
          s.stockInitial ?? 0,
          s.entrees ?? 0,
          s.sorties ?? 0,
          `=B${rowNum}+C${rowNum}-D${rowNum}`,
          s.seuil ?? s.seuil_min ?? s.stock_min ?? 0,
          s.isAchatUnique
            ? 'OK'
            : `=IF(E${rowNum}<=0, "RUPTURE", IF(E${rowNum}<=F${rowNum}, "ALERTE", "OK"))`,
        ]);
      });

      this.hf.setCellContents({ sheet: this.stockSheetId, col: 0, row: 0 }, rows);
      this._dirtyHyperFormula = false;
    } catch (syncErr) {
      Logger.warn('[ReactiveEngine] HyperFormula sheet sync warning:', syncErr, 'reactiveCalculationEngine');
    }
  }

  /**
   * Calcule les métriques globales de stock (KPIs) avec détection des alertes et ruptures
   * Utilise un WeakMap pour retourner la même référence en O(1) si stockItems n'a pas changé
   */
  computeStockKPIs(stockItems: Array<Partial<ReactiveComputedStockItem>> = []): StockKpiSummary {
    if (Array.isArray(stockItems) && this._kpiCache.has(stockItems)) {
      return this._kpiCache.get(stockItems)!;
    }

    let totalArticles = 0;
    let archivedCount = 0;
    let totalEntrees = 0;
    let totalSorties = 0;
    let totalStockActuel = 0;
    let ruptures = 0;
    let alertes = 0;
    let ok = 0;

    for (let i = 0; i < stockItems.length; i++) {
      const s = stockItems[i];
      if (!s) continue;
      const statusUpper = String(s.statut || s.status || '').trim().toUpperCase();
      const isArchived =
        s.is_active === false ||
        s.actif === false ||
        s.archived === true ||
        statusUpper === 'ARCHIVE' ||
        statusUpper === 'ARCHIVEE' ||
        statusUpper === 'ARCHIVED';
      if (isArchived) {
        archivedCount++;
        continue;
      }
      totalArticles++;
      totalEntrees += s.entrees || 0;
      totalSorties += s.sorties || 0;
      totalStockActuel += s.stockActuel || 0;
      if (s.alerte === 'RUPTURE') ruptures++;
      else if (s.alerte === 'ALERTE') alertes++;
      else ok++;
    }

    const result = {
      total: totalArticles,
      totalArticles,
      archivedCount,
      totalEntrees,
      totalSorties,
      totalStockActuel,
      ruptures,
      alertes,
      ok,
    };

    if (Array.isArray(stockItems)) {
      this._kpiCache.set(stockItems, result);
    }

    return result;
  }

  /**
   * Évalue une formule Excel arbitraire via HyperFormula
   * Ex: evaluateFormula("=SUM(10, 20, 30)") -> 60
   */
  evaluateFormula(formulaString: string) {
    if (!this.hf) {
      this.initEngine();
    }
    if (!this.hf) return null;
    try {
      if (this._dirtyHyperFormula && this._latestComputedStock.length > 0) {
        this.syncHyperFormulaStock(this._latestComputedStock);
      }
      const cleanFormula = formulaString.startsWith('=') ? formulaString : `=${formulaString}`;
      const sheetName = 'Eval_Temp';

      let sheetId: number | undefined;
      if (this.hf.doesSheetExist(sheetName)) {
        sheetId = this.hf.getSheetId(sheetName);
        if (sheetId !== undefined) {
          this.hf.clearSheet(sheetId);
        }
      } else {
        this.hf.addSheet(sheetName);
        sheetId = this.hf.getSheetId(sheetName);
      }
      if (sheetId === undefined) return null;

      this.hf.setCellContents({ sheet: sheetId, col: 0, row: 0 }, [[cleanFormula]]);
      const val = this.hf.getCellValue({ sheet: sheetId, col: 0, row: 0 });
      return val;
    } catch (err) {
      Logger.warn('[ReactiveEngine] Formula eval error:', err, 'reactiveCalculationEngine');
      return null;
    }
  }

  /**
   * Calcule les métriques globales de supervision (KPIs) en miroir d'Excel
   */
  computeExecutiveKpis({
    stockItems = [],
    mouvements = [],
    machines = [],
    bonsTravail = [],
  }: ExecutiveKpiInput = {}) {
    const totalArticles = stockItems.length;
    const articlesEnAlerte = stockItems.filter((s) => s.alerte === 'ALERTE' || s.alerte === 'RUPTURE').length;
    const totalQuantiteStock = stockItems.reduce((acc, s) => acc + (Number(s.stockActuel) || 0), 0);
    const totalEntrees = stockItems.reduce((acc, s) => acc + (Number(s.entrees) || 0), 0);
    const totalSorties = stockItems.reduce((acc, s) => acc + (Number(s.sorties) || 0), 0);
    const totalMouvements = mouvements.length;
    const totalMachines = machines.length;
    const totalBt = bonsTravail.length;

    return {
      totalArticles,
      articlesEnAlerte,
      totalQuantiteStock,
      totalEntrees,
      totalSorties,
      totalMouvements,
      totalMachines,
      totalBt,
      tauxDisponibilStock:
        totalArticles > 0 ? Math.round(((totalArticles - articlesEnAlerte) / totalArticles) * 100) : 100,
    };
  }
}

export const reactiveCalculationEngine = new ReactiveCalculationEngine();
export default reactiveCalculationEngine;
