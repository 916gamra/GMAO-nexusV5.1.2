/**
 * Wave 3 Pillar 3B — Stock MRP, Days-of-Cover & Dynamic Reorder Point (ROP) Forecaster
 *
 * Pure deterministic engine operating strictly over SSOT stock & movement records:
 *  - Reads live `stockActuel` exclusively via `StockCalculationService.calculateStockActuel`
 *    (zero alteration to the Stock Math Invariant: `stockInitial + entrées - sorties`)
 *  - Accounts for soft-reserved stock (`computeReservedStockMap`) & open POs (`replenishmentOrders`)
 *  - Computes historical daily consumption velocity (`ADC`) and demand std-dev (`σ`) over a
 *    configurable lookback window (`30 | 90 | 180 | 365` days)
 *  - Derives ABC-weighted service-level safety stock: `SS = ceil(z × σ × √leadTimeDays)`
 *  - Derives dynamic Reorder Point (`ROP = ceil(ADC × leadTimeDays + SS)`), Days of Cover (`DoC`),
 *    projected stockout date, and net MRP suggested replenishment quantity.
 */

import { StockCalculationService } from '../pdr/services/StockCalculationService';
import { normalizeType } from '../../application/IncrementalStockIndex';
import { computeReservedStockMap } from '../../core/security/validationReconciliation';
import type { IMouvement, ISortieDemand, IStockItem } from '../../types/domain';
import type { IReplenishmentOrder } from '../../types/replenishment';
import type { INeedRequest } from '../corrective/needRequestService';

export type MrpLookbackDays = 30 | 90 | 180 | 365;
export type MrpAbcClass = 'A' | 'B' | 'C';
export type MrpForecastRiskTier =
  | 'RUPTURE_IMMINENTE'
  | 'SOUS_ROP'
  | 'SURSTOCK_EXCES'
  | 'SAIN'
  | 'SANS_CONSOMMATION';

export interface StockMrpItemForecast {
  ref: string;
  designation: string;
  type: string;
  emplacement: string;
  fournisseur: string;
  unite: string;
  abcClass: MrpAbcClass;
  serviceLevelZ: number;
  unitPrice: number;
  stockActuel: number;
  reservedQty: number;
  netAvailable: number;
  incomingPoQty: number;
  projectedAvailable: number;
  currentSeuilMin: number;
  lookbackDays: number;
  totalConsumedQty: number;
  averageDailyConsumption: number;
  dailyStdDev: number;
  leadTimeDays: number;
  reviewCycleDays: number;
  safetyStock: number;
  dynamicRop: number;
  ropDelta: number;
  daysOfCover: number | null;
  projectedStockoutDate: string | null;
  mrpSuggestedOrderQty: number;
  estimatedOrderValue: number;
  riskTier: MrpForecastRiskTier;
}

export interface StockMrpForecastReport {
  lookbackDays: MrpLookbackDays;
  defaultLeadTimeDays: number;
  reviewCycleDays: number;
  referenceDateYmd: string;
  items: StockMrpItemForecast[];
  summary: {
    activeSkusCount: number;
    imminentStockoutCount: number;
    belowRopCount: number;
    overstockCount: number;
    healthyCount: number;
    noConsumptionCount: number;
    recommendedOrdersCount: number;
    totalSuggestedOrderValue: number;
    ropUpdatesRecommendedCount: number;
  };
}

const DAY_MS = 86_400_000;
const OPEN_PO_STATUSES = new Set([
  'BROUILLON',
  'COMMANDE',
  'RECEPTION_PARTIELLE',
  'DRAFT',
  'SENT',
  'PARTIAL_RECEIVED',
]);

const ABC_Z_SCORE: Record<MrpAbcClass, number> = {
  A: 1.96, // 97.5% service level
  B: 1.65, // 95.0% service level
  C: 1.28, // 90.0% service level
};

function normalizeRef(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

function isArchivedItem(item: IStockItem): boolean {
  const rec = item as Record<string, unknown>;
  if (rec.is_active === false || rec.archived === true) return true;
  const st = String(rec.status || rec.statut || '')
    .trim()
    .toUpperCase();
  return st === 'ARCHIVE' || st === 'ARCHIVEE' || st === 'ARCHIVED' || st === 'INACTIF';
}

function isSortieMovement(mvt: IMouvement): boolean {
  const rec = mvt as Record<string, unknown>;
  const rawTypeStr = String(rec.type || rec.type_mouvement || '');
  const rawType = rawTypeStr
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (rawType.includes('INVENTAIRE') || rawType.includes('AJUST') || rawType.includes('ENTR')) {
    return false;
  }
  return normalizeType(rawTypeStr) === 'SORTIE';
}

function parseYmdUtcMs(raw?: unknown): number | null {
  const s = String(raw || '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

function addDaysYmd(refMs: number, days: number): string {
  return new Date(refMs + days * DAY_MS).toISOString().slice(0, 10);
}

function resolveIncomingPoMap(orders: IReplenishmentOrder[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const po of orders || []) {
    if (!po) continue;
    const st = String(po.statut || '')
      .trim()
      .toUpperCase();
    if (!OPEN_PO_STATUSES.has(st)) continue;
    for (const line of po.items || []) {
      const ref = normalizeRef(line?.ref);
      if (!ref) continue;
      const requested = Math.max(0, Number(line.quantite_demandee || 0) || 0);
      const received = Math.max(0, Number(line.quantite_recue || 0) || 0);
      const remaining = Math.max(0, requested - received);
      if (remaining > 0) {
        map.set(ref, (map.get(ref) || 0) + remaining);
      }
    }
  }
  return map;
}

export function computeStockMrpForecast(params: {
  stockItems: IStockItem[];
  mouvements: IMouvement[];
  replenishmentOrders?: IReplenishmentOrder[];
  sortieDemands?: ISortieDemand[];
  needRequests?: INeedRequest[];
  lookbackDays?: MrpLookbackDays;
  defaultLeadTimeDays?: number;
  reviewCycleDays?: number;
  referenceDateYmd?: string;
}): StockMrpForecastReport {
  const lookbackDays: MrpLookbackDays =
    params.lookbackDays === 30 ||
    params.lookbackDays === 90 ||
    params.lookbackDays === 180 ||
    params.lookbackDays === 365
      ? params.lookbackDays
      : 90;
  const defaultLeadTimeDays = Math.max(
    1,
    Math.min(180, Math.round(Number(params.defaultLeadTimeDays) || 14))
  );
  const reviewCycleDays = Math.max(
    1,
    Math.min(180, Math.round(Number(params.reviewCycleDays) || 30))
  );

  const refDateYmd = String(
    params.referenceDateYmd || new Date().toISOString().slice(0, 10)
  ).slice(0, 10);
  const refMs = parseYmdUtcMs(refDateYmd) ?? Date.UTC(2026, 0, 1);
  const windowStartMs = refMs - (lookbackDays - 1) * DAY_MS;

  const activeItems = (params.stockItems || []).filter((it) => it && !isArchivedItem(it));

  // Build per-ref daily consumption buckets within [windowStartMs, refMs]
  const dailyBucketsByRef = new Map<string, Map<number, number>>();
  for (const mvt of params.mouvements || []) {
    if (!mvt || !isSortieMovement(mvt)) continue;
    const rec = mvt as Record<string, unknown>;
    const ref = normalizeRef(rec.ref || rec.reference);
    if (!ref) continue;
    const qty = Math.abs(Number(rec.quantite ?? rec.qte ?? 0) || 0);
    if (qty <= 0) continue;
    const mvtMs = parseYmdUtcMs(rec.date || rec.created_at);
    if (mvtMs === null || mvtMs < windowStartMs || mvtMs > refMs) continue;
    const dayIdx = Math.floor((mvtMs - windowStartMs) / DAY_MS);
    let bucket = dailyBucketsByRef.get(ref);
    if (!bucket) {
      bucket = new Map<number, number>();
      dailyBucketsByRef.set(ref, bucket);
    }
    bucket.set(dayIdx, (bucket.get(dayIdx) || 0) + qty);
  }

  const reservedMap = computeReservedStockMap({
    sortieDemands: (params.sortieDemands || []) as any,
  });
  const incomingPoMap = resolveIncomingPoMap(params.replenishmentOrders || []);

  // First pass: gather stockActuel, annual consumption value for Pareto ABC classification
  const prelim = activeItems.map((item) => {
    const rec = item as Record<string, unknown>;
    const ref = normalizeRef(rec.ref || rec.reference);
    const stockActuel = StockCalculationService.calculateStockActuel(
      item,
      params.mouvements || []
    );
    const unitPrice = Math.max(
      0,
      Number(rec.prix_unitaire ?? rec.prixUnitaire ?? rec.prix ?? 0) || 0
    );
    const bucket = dailyBucketsByRef.get(ref);
    let totalConsumedQty = 0;
    if (bucket) {
      for (const q of bucket.values()) totalConsumedQty += q;
    }
    const consumptionValue = totalConsumedQty * unitPrice;
    const stockValue = Math.max(0, stockActuel) * unitPrice;
    const rankingValue = consumptionValue > 0 ? consumptionValue : stockValue * 0.1;

    return {
      item,
      rec,
      ref,
      stockActuel,
      unitPrice,
      bucket,
      totalConsumedQty,
      rankingValue,
    };
  });

  // Pareto ABC classification (80% / 95% / 100%)
  const sortedForAbc = [...prelim].sort((a, b) => b.rankingValue - a.rankingValue);
  const grandTotalVal = sortedForAbc.reduce((s, r) => s + r.rankingValue, 0);
  const abcByRef = new Map<string, MrpAbcClass>();
  let runningVal = 0;
  for (const row of sortedForAbc) {
    const explicitCrit = String(row.rec.criticite || row.rec.classe_abc || '')
      .trim()
      .toUpperCase();
    if (explicitCrit === 'A' || explicitCrit === 'B' || explicitCrit === 'C') {
      abcByRef.set(row.ref, explicitCrit as MrpAbcClass);
      runningVal += row.rankingValue;
      continue;
    }
    if (grandTotalVal <= 0) {
      abcByRef.set(row.ref, 'C');
      continue;
    }
    const shareBefore = runningVal / grandTotalVal;
    runningVal += row.rankingValue;
    if (shareBefore < 0.8) abcByRef.set(row.ref, 'A');
    else if (shareBefore < 0.95) abcByRef.set(row.ref, 'B');
    else abcByRef.set(row.ref, 'C');
  }

  let imminentStockoutCount = 0;
  let belowRopCount = 0;
  let overstockCount = 0;
  let healthyCount = 0;
  let noConsumptionCount = 0;
  let recommendedOrdersCount = 0;
  let totalSuggestedOrderValue = 0;
  let ropUpdatesRecommendedCount = 0;

  const forecasts: StockMrpItemForecast[] = prelim.map((entry) => {
    const { rec, ref, stockActuel, unitPrice, bucket, totalConsumedQty } = entry;
    const abcClass: MrpAbcClass = abcByRef.get(ref) || 'C';
    const serviceLevelZ = ABC_Z_SCORE[abcClass];

    const itemLeadTimeRaw = Number(
      rec.delai_livraison_jours ?? rec.delai_appro_jours ?? rec.lead_time_days
    );
    const leadTimeDays =
      Number.isFinite(itemLeadTimeRaw) && itemLeadTimeRaw >= 1
        ? Math.min(180, Math.round(itemLeadTimeRaw))
        : defaultLeadTimeDays;

    const currentSeuilMin = Math.max(
      0,
      Math.round(Number(rec.seuil_min ?? rec.stock_min ?? rec.seuil ?? 0) || 0)
    );

    const reservedQty = Math.max(0, reservedMap.get(ref)?.reservedQty || 0);
    const netAvailable = Math.max(0, stockActuel - reservedQty);
    const incomingPoQty = Math.max(0, incomingPoMap.get(ref) || 0);
    const projectedAvailable = netAvailable + incomingPoQty;

    const adc = totalConsumedQty / lookbackDays;
    // Exact population standard deviation across all `lookbackDays` days (including zero-demand days)
    let sumSqDiff = 0;
    const activeDaysCount = bucket ? bucket.size : 0;
    if (bucket) {
      for (const dayQty of bucket.values()) {
        const diff = dayQty - adc;
        sumSqDiff += diff * diff;
      }
    }
    const zeroDaysCount = Math.max(0, lookbackDays - activeDaysCount);
    sumSqDiff += zeroDaysCount * (adc * adc);
    const dailyStdDev = Math.sqrt(sumSqDiff / lookbackDays);

    const safetyStock =
      adc > 0 ? Math.ceil(serviceLevelZ * dailyStdDev * Math.sqrt(leadTimeDays)) : 0;
    const dynamicRop = adc > 0 ? Math.ceil(adc * leadTimeDays + safetyStock) : currentSeuilMin;
    const ropDelta = dynamicRop - currentSeuilMin;

    const daysOfCover = adc > 0 ? Math.floor(netAvailable / adc) : null;
    const projectedStockoutDate =
      daysOfCover !== null ? addDaysYmd(refMs, Math.min(3650, daysOfCover)) : null;

    const targetStockLevel = adc > 0 ? Math.ceil(dynamicRop + adc * reviewCycleDays) : 0;
    const mrpSuggestedOrderQty =
      adc > 0 && projectedAvailable <= dynamicRop
        ? Math.max(1, targetStockLevel - projectedAvailable)
        : 0;
    const estimatedOrderValue = Math.round(mrpSuggestedOrderQty * unitPrice * 100) / 100;

    let riskTier: MrpForecastRiskTier;
    if (adc <= 0) {
      riskTier = 'SANS_CONSOMMATION';
      noConsumptionCount += 1;
    } else if (daysOfCover !== null && daysOfCover <= leadTimeDays) {
      riskTier = 'RUPTURE_IMMINENTE';
      imminentStockoutCount += 1;
    } else if (projectedAvailable <= dynamicRop) {
      riskTier = 'SOUS_ROP';
      belowRopCount += 1;
    } else if (daysOfCover !== null && daysOfCover > 365) {
      riskTier = 'SURSTOCK_EXCES';
      overstockCount += 1;
    } else {
      riskTier = 'SAIN';
      healthyCount += 1;
    }

    if (mrpSuggestedOrderQty > 0) {
      recommendedOrdersCount += 1;
      totalSuggestedOrderValue += estimatedOrderValue;
    }
    if (adc > 0 && dynamicRop !== currentSeuilMin) {
      ropUpdatesRecommendedCount += 1;
    }

    return {
      ref,
      designation: String(rec.designation || rec.nom || ref).trim(),
      type: String(rec.type || rec.categorie || 'PDR').trim(),
      emplacement: String(rec.emplacement || rec.magasin || 'Non localisé').trim(),
      fournisseur: String(rec.fournisseur || 'Fournisseur Standard').trim(),
      unite: String(rec.unite || 'U').trim(),
      abcClass,
      serviceLevelZ,
      unitPrice,
      stockActuel,
      reservedQty,
      netAvailable,
      incomingPoQty,
      projectedAvailable,
      currentSeuilMin,
      lookbackDays,
      totalConsumedQty: Math.round(totalConsumedQty * 100) / 100,
      averageDailyConsumption: Math.round(adc * 1000) / 1000,
      dailyStdDev: Math.round(dailyStdDev * 1000) / 1000,
      leadTimeDays,
      reviewCycleDays,
      safetyStock,
      dynamicRop,
      ropDelta,
      daysOfCover,
      projectedStockoutDate,
      mrpSuggestedOrderQty,
      estimatedOrderValue,
      riskTier,
    };
  });

  const riskOrder: Record<MrpForecastRiskTier, number> = {
    RUPTURE_IMMINENTE: 0,
    SOUS_ROP: 1,
    SURSTOCK_EXCES: 2,
    SAIN: 3,
    SANS_CONSOMMATION: 4,
  };

  forecasts.sort((a, b) => {
    const r = riskOrder[a.riskTier] - riskOrder[b.riskTier];
    if (r !== 0) return r;
    if (a.daysOfCover !== null && b.daysOfCover !== null && a.daysOfCover !== b.daysOfCover) {
      return a.daysOfCover - b.daysOfCover;
    }
    return b.estimatedOrderValue - a.estimatedOrderValue;
  });

  return {
    lookbackDays,
    defaultLeadTimeDays,
    reviewCycleDays,
    referenceDateYmd: refDateYmd,
    items: forecasts,
    summary: {
      activeSkusCount: forecasts.length,
      imminentStockoutCount,
      belowRopCount,
      overstockCount,
      healthyCount,
      noConsumptionCount,
      recommendedOrdersCount,
      totalSuggestedOrderValue: Math.round(totalSuggestedOrderValue * 100) / 100,
      ropUpdatesRecommendedCount,
    },
  };
}
