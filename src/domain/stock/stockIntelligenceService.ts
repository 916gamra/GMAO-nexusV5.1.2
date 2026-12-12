/**
 * Pure Stock Intelligence Engine (Batch 1 — Operational Excellence)
 *
 * Computes without mutating the Stock Math Invariant (`stockActuel = stockInitial + entrées - sorties`):
 * 1. Dormant Stock Detection (`Dernier mouvement`, days idle, tiers: ACTIVE | SLOW_180D | DORMANT_365D | NEVER_MOVED)
 * 2. 5-State Smart Replenishment Status (`RUPTURE | RUPTURE_EN_CDE | A_COMMANDER | CDE_EN_COURS | OK`)
 *    accounting for open POs (`replenishmentOrders` in DRAFT/SENT/PARTIAL_RECEIVED) to prevent double-ordering.
 * 3. Visual Storage Zone / Rack Map aggregation (`Plan des Zones & Rayonnages`) grouped by `emplacement`.
 */

import { StockCalculationService } from '../pdr/services/StockCalculationService';

export type DormantStockTier = 'ACTIVE' | 'SLOW_180D' | 'DORMANT_365D' | 'NEVER_MOVED';

export type SmartReplenishmentStatus =
  | 'RUPTURE'
  | 'RUPTURE_EN_CDE'
  | 'A_COMMANDER'
  | 'CDE_EN_COURS'
  | 'OK';

export interface StockItemIntelligence {
  reference: string;
  emplacementKey: string;
  emplacementLabel: string;
  stockActuel: number;
  stockMin: number;
  stockMax: number;
  prixUnitaire: number;
  stockValue: number;
  inTransitQty: number;
  effectiveStock: number;
  netSuggestedOrderQty: number;
  smartStatus: SmartReplenishmentStatus;
  lastMovementDate: string | null;
  daysSinceLastMovement: number | null;
  dormantTier: DormantStockTier;
}

export interface StorageZoneSummary {
  zoneKey: string;
  zoneLabel: string;
  skuCount: number;
  totalUnits: number;
  totalValue: number;
  ruptureCount: number;
  alertCount: number;
  inTransitCount: number;
  dormantCount: number; // SLOW_180D + DORMANT_365D + NEVER_MOVED (with stock > 0)
  healthStatus: 'CRITICAL' | 'WARNING' | 'NOMINAL';
}

export interface StockIntelligenceReport {
  byReference: Record<string, StockItemIntelligence>;
  zoneSummaries: StorageZoneSummary[];
  totals: {
    totalSkus: number;
    ruptureCount: number;
    ruptureInTransitCount: number;
    toOrderCount: number;
    inTransitCoveredCount: number;
    dormant180Count: number;
    dormant365Count: number;
    neverMovedWithStockCount: number;
    dormantTotalValue: number;
    zonesCount: number;
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_PO_STATUSES = new Set(['DRAFT', 'SENT', 'PARTIAL_RECEIVED']);

function normalizeRef(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

export function normalizeEmplacementKey(raw: unknown): { key: string; label: string } {
  const cleaned = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned || cleaned === '-' || cleaned.toUpperCase() === 'N/A') {
    return { key: '__UNASSIGNED__', label: 'Non localisé' };
  }
  return { key: cleaned.toUpperCase(), label: cleaned };
}

function parseSafeTimestamp(raw: unknown): number | null {
  if (!raw) return null;
  if (raw instanceof Date) {
    const ms = raw.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  // Handle DD/MM/YYYY if present in legacy rows
  const frMatch = str.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (frMatch) {
    const dt = new Date(Number(frMatch[3]), Number(frMatch[2]) - 1, Number(frMatch[1]));
    const ms = dt.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const ms = Date.parse(str);
  return Number.isFinite(ms) ? ms : null;
}

export interface ComputeStockIntelligenceInput {
  stockItems: ReadonlyArray<Record<string, any>>;
  mouvements: ReadonlyArray<Record<string, any>>;
  replenishmentOrders?: ReadonlyArray<Record<string, any>>;
  referenceDate?: Date;
}

export function computeStockIntelligence({
  stockItems = [],
  mouvements = [],
  replenishmentOrders = [],
  referenceDate = new Date(),
}: ComputeStockIntelligenceInput): StockIntelligenceReport {
  const refMs = referenceDate.getTime();

  // 1. Index latest movement timestamp per reference
  const latestMovementMsByRef = new Map<string, { ms: number; iso: string }>();
  for (const mv of mouvements || []) {
    if (!mv || typeof mv !== 'object') continue;
    const ref = normalizeRef(mv.ref ?? mv.Ref ?? mv.reference ?? mv.code_article);
    if (!ref) continue;
    const ms = parseSafeTimestamp(mv.date ?? mv.createdAt ?? mv.date_mouvement);
    if (ms === null) continue;
    const prev = latestMovementMsByRef.get(ref);
    if (!prev || ms > prev.ms) {
      latestMovementMsByRef.set(ref, { ms, iso: new Date(ms).toISOString().slice(0, 10) });
    }
  }

  // 2. Index open PO in-transit quantity per reference
  const inTransitByRef = new Map<string, number>();
  for (const po of replenishmentOrders || []) {
    if (!po || typeof po !== 'object') continue;
    const status = String(po.status || '').trim().toUpperCase();
    if (!OPEN_PO_STATUSES.has(status)) continue;
    const lines = Array.isArray(po.lines) ? po.lines : [];
    for (const line of lines) {
      const ref = normalizeRef(line?.ref ?? line?.reference);
      if (!ref) continue;
      const ordered = Math.max(0, Number(line?.qtyOrdered ?? line?.orderedQty) || 0);
      const received = Math.max(0, Number(line?.qtyReceived ?? line?.receivedQty) || 0);
      const remaining = Math.max(0, ordered - received);
      if (remaining > 0) {
        inTransitByRef.set(ref, (inTransitByRef.get(ref) || 0) + remaining);
      }
    }
  }

  // 3. Evaluate each SKU and aggregate by storage zone (`emplacement`)
  const byReference: Record<string, StockItemIntelligence> = {};
  const zoneMap = new Map<string, StorageZoneSummary>();

  let ruptureCount = 0;
  let ruptureInTransitCount = 0;
  let toOrderCount = 0;
  let inTransitCoveredCount = 0;
  let dormant180Count = 0;
  let dormant365Count = 0;
  let neverMovedWithStockCount = 0;
  let dormantTotalValue = 0;

  for (const item of stockItems || []) {
    if (!item || typeof item !== 'object') continue;
    const ref = normalizeRef(item.ref ?? item.Ref ?? item.reference);
    if (!ref) continue;

    const stockActuel =
      typeof item.stockActuel === 'number' && Number.isFinite(item.stockActuel)
        ? item.stockActuel
        : StockCalculationService.calculateStockActuel(
            { ...item, ref },
            mouvements as any[]
          );
    const stockMin = Math.max(
      0,
      Number(item.seuil ?? item.minThreshold ?? item.stockMin ?? item.stock_min ?? 0) || 0
    );
    const rawMax = Number(item.stockMax ?? item.stock_max ?? 0) || 0;
    const stockMax = rawMax > stockMin ? rawMax : Math.max(stockMin * 2, stockMin + 1);
    const prixUnitaire = Math.max(
      0,
      Number(item.prixUnitaire ?? item.prix_unitaire ?? item.unitPrice ?? item.prix ?? 0) || 0
    );
    const stockValue = Math.max(0, stockActuel) * prixUnitaire;

    const inTransitQty = inTransitByRef.get(ref) || 0;
    const effectiveStock = stockActuel + inTransitQty;

    // 5-state anti-double-order classification
    let smartStatus: SmartReplenishmentStatus = 'OK';
    if (stockActuel <= 0) {
      smartStatus = inTransitQty > 0 ? 'RUPTURE_EN_CDE' : 'RUPTURE';
    } else if (stockMin > 0 && stockActuel <= stockMin) {
      smartStatus = effectiveStock > stockMin ? 'CDE_EN_COURS' : 'A_COMMANDER';
    }

    const netSuggestedOrderQty =
      smartStatus === 'RUPTURE' ||
      smartStatus === 'A_COMMANDER' ||
      (smartStatus === 'RUPTURE_EN_CDE' && effectiveStock <= stockMin)
        ? Math.max(0, Math.ceil(stockMax - effectiveStock))
        : 0;

    // Dormant analysis
    const lastMove = latestMovementMsByRef.get(ref);
    let daysSinceLastMovement: number | null = null;
    let dormantTier: DormantStockTier = 'NEVER_MOVED';
    if (lastMove) {
      daysSinceLastMovement = Math.max(0, Math.floor((refMs - lastMove.ms) / DAY_MS));
      if (daysSinceLastMovement >= 365) {
        dormantTier = 'DORMANT_365D';
      } else if (daysSinceLastMovement >= 180) {
        dormantTier = 'SLOW_180D';
      } else {
        dormantTier = 'ACTIVE';
      }
    }

    const { key: emplacementKey, label: emplacementLabel } = normalizeEmplacementKey(
      item.emplacement ?? item.localisation ?? item.rayonnage ?? item.zone
    );

    const record: StockItemIntelligence = {
      reference: ref,
      emplacementKey,
      emplacementLabel,
      stockActuel,
      stockMin,
      stockMax,
      prixUnitaire,
      stockValue,
      inTransitQty,
      effectiveStock,
      netSuggestedOrderQty,
      smartStatus,
      lastMovementDate: lastMove ? lastMove.iso : null,
      daysSinceLastMovement,
      dormantTier,
    };

    byReference[ref] = record;

    // Factory totals
    if (smartStatus === 'RUPTURE') ruptureCount += 1;
    else if (smartStatus === 'RUPTURE_EN_CDE') ruptureInTransitCount += 1;
    else if (smartStatus === 'A_COMMANDER') toOrderCount += 1;
    else if (smartStatus === 'CDE_EN_COURS') inTransitCoveredCount += 1;

    const isDormantWithStock = stockActuel > 0 && dormantTier !== 'ACTIVE';
    if (stockActuel > 0) {
      if (dormantTier === 'DORMANT_365D') {
        dormant365Count += 1;
        dormantTotalValue += stockValue;
      } else if (dormantTier === 'SLOW_180D') {
        dormant180Count += 1;
        dormantTotalValue += stockValue;
      } else if (dormantTier === 'NEVER_MOVED') {
        neverMovedWithStockCount += 1;
        dormantTotalValue += stockValue;
      }
    }

    // Zone aggregation
    let zone = zoneMap.get(emplacementKey);
    if (!zone) {
      zone = {
        zoneKey: emplacementKey,
        zoneLabel: emplacementLabel,
        skuCount: 0,
        totalUnits: 0,
        totalValue: 0,
        ruptureCount: 0,
        alertCount: 0,
        inTransitCount: 0,
        dormantCount: 0,
        healthStatus: 'NOMINAL',
      };
      zoneMap.set(emplacementKey, zone);
    }
    zone.skuCount += 1;
    zone.totalUnits += Math.max(0, stockActuel);
    zone.totalValue += stockValue;
    if (smartStatus === 'RUPTURE' || smartStatus === 'RUPTURE_EN_CDE') zone.ruptureCount += 1;
    if (smartStatus === 'A_COMMANDER') zone.alertCount += 1;
    if (inTransitQty > 0) zone.inTransitCount += 1;
    if (isDormantWithStock) zone.dormantCount += 1;
  }

  const zoneSummaries = Array.from(zoneMap.values())
    .map((z) => ({
      ...z,
      totalValue: Math.round(z.totalValue * 100) / 100,
      healthStatus: (z.ruptureCount > 0 ? 'CRITICAL' : z.alertCount > 0 ? 'WARNING' : 'NOMINAL') as
        | 'CRITICAL'
        | 'WARNING'
        | 'NOMINAL',
    }))
    .sort((a, b) => {
      if (a.zoneKey === '__UNASSIGNED__') return 1;
      if (b.zoneKey === '__UNASSIGNED__') return -1;
      if (b.ruptureCount !== a.ruptureCount) return b.ruptureCount - a.ruptureCount;
      if (b.alertCount !== a.alertCount) return b.alertCount - a.alertCount;
      return a.zoneLabel.localeCompare(b.zoneLabel, 'fr', { numeric: true });
    });

  return {
    byReference,
    zoneSummaries,
    totals: {
      totalSkus: Object.keys(byReference).length,
      ruptureCount,
      ruptureInTransitCount,
      toOrderCount,
      inTransitCoveredCount,
      dormant180Count,
      dormant365Count,
      neverMovedWithStockCount,
      dormantTotalValue: Math.round(dormantTotalValue * 100) / 100,
      zonesCount: zoneSummaries.length,
    },
  };
}
