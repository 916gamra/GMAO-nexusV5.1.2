/**
 * @module cycleCountService
 * @description
 * Pure domain service for Wave 2 Pillar 2C — Cycle Counting & Stock Audit Reconciliation
 * (`Inventaire Tournant ABC & Rapprochement IRA`).
 *
 * Architectural Invariants (`AGENTS.md` §1.3):
 * 1. Read-only theoretical stock computation strictly via `StockCalculationService.calculateStockActuel`.
 * 2. Zero direct stock mutation: outputs `BatchInventoryEntry[]` to be executed exclusively through
 *    RBAC-guarded `handleBatchPhysicalInventory` (`stockSlice.ts`), emitting standard `INVENTAIRE`
 *    `'Entrée'`/`'Sortie'` movements.
 * 3. Excludes archived stock articles from count campaigns.
 * 4. Computes Inventory Record Accuracy (`IRA %`), out-of-tolerance flags, and financial variances.
 */

import { StockCalculationService } from '../../core/domain/services/StockCalculationService';
import { randomBytesHex } from '../../core/security/nativeCrypto';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import type { IMouvement, IStockItem } from '../../types/domain';
import type { BatchInventoryEntry } from '../../types/store';

export type CycleCountScope =
  | 'CLASS_A_CRITICAL'
  | 'RUPTURE_AND_ALERT'
  | 'EMPLACEMENT'
  | 'DORMANT_HIGH_VALUE'
  | 'ALL_ACTIVE';

export interface CycleCountLine {
  ref: string;
  designation: string;
  emplacement: string;
  criticite: string;
  unitPrice: number;
  theoreticalQty: number;
  countedQty: number | null;
  note?: string;
}

export interface CycleCountLineEvaluation {
  ref: string;
  theoreticalQty: number;
  countedQty: number | null;
  isCounted: boolean;
  varianceUnits: number;
  varianceValueMad: number;
  variancePct: number;
  isMatched: boolean;
  isOutOfTolerance: boolean;
}

export interface CycleCountSummaryMetrics {
  totalLines: number;
  countedLines: number;
  matchedLines: number;
  discrepancyLines: number;
  outOfToleranceLines: number;
  accuracyPct: number;
  netVarianceUnits: number;
  netVarianceValueMad: number;
  grossAbsVarianceValueMad: number;
}

export interface CycleCountEvaluation extends CycleCountSummaryMetrics {
  lineEvaluations: Record<string, CycleCountLineEvaluation>;
  batchEntries: BatchInventoryEntry[];
}

export interface CycleCountSession {
  id: string;
  createdAt: string;
  reconciledAt?: string;
  status: 'DRAFT' | 'RECONCILED';
  scope: CycleCountScope;
  emplacement?: string;
  tolerancePct: number;
  actorName: string;
  reason?: string;
  lines: CycleCountLine[];
  summary?: CycleCountSummaryMetrics & { adjustedCount?: number };
}

export const CYCLE_COUNT_SCOPE_LABELS: Record<CycleCountScope, string> = {
  CLASS_A_CRITICAL: 'Classe A & Articles Critiques',
  RUPTURE_AND_ALERT: 'Alertes & Ruptures de Stock',
  EMPLACEMENT: 'Par Emplacement / Rayon',
  DORMANT_HIGH_VALUE: 'Forte Valeur Immobilisée (Top Valorisation)',
  ALL_ACTIVE: 'Tout le Stock Actif',
};

export function isArchivedStockItem(item: IStockItem | Record<string, unknown> | null | undefined): boolean {
  if (!item || typeof item !== 'object') return true;
  const rec = item as Record<string, unknown>;
  if (rec.is_active === false || rec.actif === false) return true;
  const st = String(rec.statut || rec.status || '')
    .trim()
    .toUpperCase();
  return st.startsWith('ARCHIV') || st === 'OBSOLETE' || st === 'INACTIF';
}

function getUnitPrice(item: IStockItem): number {
  const rec = item as unknown as Record<string, unknown>;
  const raw = Number(rec.prix_unitaire ?? rec.prixUnitaire ?? rec.unitPrice ?? rec.prix ?? 0);
  return Number.isFinite(raw) && raw >= 0 ? raw : 0;
}

function isClassACritical(item: IStockItem): boolean {
  const rec = item as unknown as Record<string, unknown>;
  const crit = String(rec.criticite || rec.classe_abc || rec.abcClass || '')
    .trim()
    .toUpperCase();
  return (
    crit === 'A' ||
    crit === 'CLASSE A' ||
    crit === 'CRITIQUE' ||
    crit === 'HAUTE' ||
    crit === 'HIGH' ||
    crit === 'VITAL'
  );
}

/**
 * Generates a new draft Cycle Count session scoped to active articles using read-only
 * `StockCalculationService.calculateStockActuel` math.
 */
export function generateCycleCountSession(params: {
  stockItems: IStockItem[];
  mouvements: IMouvement[];
  scope: CycleCountScope;
  emplacement?: string;
  maxItems?: number;
  tolerancePct?: number;
  actorName?: string;
  nowIso?: string;
}): CycleCountSession {
  const nowIso = params.nowIso || new Date().toISOString();
  const maxItems = Math.max(1, Math.min(500, Number(params.maxItems) || 50));
  const tolerancePct = Math.max(0, Math.min(100, Number(params.tolerancePct ?? 2)));
  const targetEmpl = String(params.emplacement || '').trim().toUpperCase();

  const activeEnriched = (params.stockItems || [])
    .filter((item) => item && String(item.ref || '').trim() !== '' && !isArchivedStockItem(item))
    .map((item) => {
      const theoreticalQty = StockCalculationService.calculateStockActuel(item, params.mouvements || []);
      const unitPrice = getUnitPrice(item);
      const seuil = Math.max(0, Number((item as any).seuil ?? (item as any).minThreshold ?? 0) || 0);
      const emplacement = String((item as any).emplacement || 'Magasin').trim();
      const criticite = String((item as any).criticite || (item as any).classe_abc || 'B')
        .trim()
        .toUpperCase();

      return {
        item,
        ref: String(item.ref).trim(),
        designation: String(item.designation || item.ref).trim(),
        emplacement,
        criticite,
        unitPrice,
        theoreticalQty,
        seuil,
        stockValue: theoreticalQty * unitPrice,
      };
    });

  let filtered = activeEnriched;

  if (params.scope === 'CLASS_A_CRITICAL') {
    const explicitA = activeEnriched.filter((e) => isClassACritical(e.item));
    if (explicitA.length > 0) {
      filtered = explicitA.sort((a, b) => b.stockValue - a.stockValue);
    } else {
      // Pareto fallback: top 25% highest value active items
      const sortedByVal = [...activeEnriched].sort((a, b) => b.stockValue - a.stockValue);
      filtered = sortedByVal.slice(0, Math.max(1, Math.ceil(sortedByVal.length * 0.25)));
    }
  } else if (params.scope === 'RUPTURE_AND_ALERT') {
    filtered = activeEnriched
      .filter((e) => e.theoreticalQty <= e.seuil)
      .sort((a, b) => a.theoreticalQty - b.theoreticalQty);
  } else if (params.scope === 'EMPLACEMENT') {
    filtered = activeEnriched
      .filter((e) => !targetEmpl || e.emplacement.toUpperCase() === targetEmpl)
      .sort((a, b) => a.ref.localeCompare(b.ref, 'fr'));
  } else if (params.scope === 'DORMANT_HIGH_VALUE') {
    filtered = activeEnriched
      .filter((e) => e.theoreticalQty > 0)
      .sort((a, b) => b.stockValue - a.stockValue);
  } else {
    filtered = [...activeEnriched].sort((a, b) => a.ref.localeCompare(b.ref, 'fr'));
  }

  const lines: CycleCountLine[] = filtered.slice(0, maxItems).map((e) => ({
    ref: e.ref,
    designation: e.designation,
    emplacement: e.emplacement,
    criticite: e.criticite,
    unitPrice: e.unitPrice,
    theoreticalQty: e.theoreticalQty,
    countedQty: null,
    note: '',
  }));

  return {
    id: `CYC-${nowIso.slice(0, 10).replace(/-/g, '')}-${randomBytesHex(3).toUpperCase()}`,
    createdAt: nowIso,
    status: 'DRAFT',
    scope: params.scope,
    ...(params.scope === 'EMPLACEMENT' && targetEmpl ? { emplacement: targetEmpl } : {}),
    tolerancePct,
    actorName: String(params.actorName || 'Magasinier').trim(),
    lines,
  };
}

/**
 * Evaluates a Cycle Count session to compute Inventory Record Accuracy (`IRA %`),
 * out-of-tolerance flags, financial variances, and `BatchInventoryEntry[]` for reconciliation.
 */
export function evaluateCycleCountSession(session: CycleCountSession): CycleCountEvaluation {
  const tolerancePct = Math.max(0, Number(session.tolerancePct ?? 0));
  const lineEvaluations: Record<string, CycleCountLineEvaluation> = {};
  const batchEntries: BatchInventoryEntry[] = [];

  let countedLines = 0;
  let matchedLines = 0;
  let discrepancyLines = 0;
  let outOfToleranceLines = 0;
  let netVarianceUnits = 0;
  let netVarianceValueMad = 0;
  let grossAbsVarianceValueMad = 0;

  for (const line of session.lines || []) {
    const refKey = String(line.ref || '').trim().toUpperCase();
    if (!refKey) continue;

    const theoretical = Math.max(0, Number(line.theoreticalQty || 0));
    const hasCount =
      line.countedQty !== null &&
      line.countedQty !== undefined &&
      Number.isFinite(Number(line.countedQty)) &&
      Number(line.countedQty) >= 0;

    if (!hasCount) {
      lineEvaluations[refKey] = {
        ref: line.ref,
        theoreticalQty: theoretical,
        countedQty: null,
        isCounted: false,
        varianceUnits: 0,
        varianceValueMad: 0,
        variancePct: 0,
        isMatched: false,
        isOutOfTolerance: false,
      };
      continue;
    }

    const counted = Number(line.countedQty);
    countedLines += 1;

    const varianceUnits = Number((counted - theoretical).toFixed(4));
    const absVariance = Math.abs(varianceUnits);
    const varianceValueMad = Number((varianceUnits * (Number(line.unitPrice) || 0)).toFixed(2));
    const variancePct =
      theoretical > 0
        ? Number(((absVariance / theoretical) * 100).toFixed(2))
        : absVariance > 0
        ? 100
        : 0;

    const isMatched = absVariance === 0;
    const isOutOfTolerance = !isMatched && variancePct > tolerancePct;

    if (isMatched) {
      matchedLines += 1;
    } else {
      discrepancyLines += 1;
      batchEntries.push({ ref: line.ref, countedQty: counted });
    }
    if (isOutOfTolerance) {
      outOfToleranceLines += 1;
    }

    netVarianceUnits = Number((netVarianceUnits + varianceUnits).toFixed(4));
    netVarianceValueMad = Number((netVarianceValueMad + varianceValueMad).toFixed(2));
    grossAbsVarianceValueMad = Number((grossAbsVarianceValueMad + Math.abs(varianceValueMad)).toFixed(2));

    lineEvaluations[refKey] = {
      ref: line.ref,
      theoreticalQty: theoretical,
      countedQty: counted,
      isCounted: true,
      varianceUnits,
      varianceValueMad,
      variancePct,
      isMatched,
      isOutOfTolerance,
    };
  }

  const accuracyPct =
    countedLines > 0 ? Number(((matchedLines / countedLines) * 100).toFixed(1)) : 100;

  return {
    totalLines: (session.lines || []).length,
    countedLines,
    matchedLines,
    discrepancyLines,
    outOfToleranceLines,
    accuracyPct,
    netVarianceUnits,
    netVarianceValueMad,
    grossAbsVarianceValueMad,
    lineEvaluations,
    batchEntries,
  };
}

/**
 * @storagePolicy device-local-only (`docs/STORAGE_CONTRACT.md`, Section 4)
 * Persisted locally in browser `storageService` (`STORAGE_KEYS.CYCLE_COUNT_SESSIONS`), intentionally
 * excluded from the 58-entity LAN SQLite sync (`ALLOWED_ENTITIES`) and purged by `DataGateway.clearAllForRealFactory()`.
 */
export function loadCycleCountSessions(): CycleCountSession[] {
  try {
    const raw = storageService.getItem(STORAGE_KEYS.CYCLE_COUNT_SESSIONS);
    return Array.isArray(raw) ? (raw as CycleCountSession[]) : [];
  } catch {
    return [];
  }
}

export function saveCycleCountSessions(sessions: CycleCountSession[]): CycleCountSession[] {
  const clean = Array.isArray(sessions) ? sessions.slice(0, 100) : [];
  try {
    storageService.setItem(STORAGE_KEYS.CYCLE_COUNT_SESSIONS, clean);
  } catch {
    // ignore storage quota errors
  }
  return clean;
}
