/**
 * Pure Dashboard 6-Month Sparkline Service (Batch 1 — Operational Excellence)
 *
 * Deterministically computes real 6-month historical series from SSOT records
 * (zero synthetic/fake data):
 * - Monthly stock consumption (Sorties count / value)
 * - Monthly corrective interventions count
 * - Monthly preventive executions count
 * - Monthly preventive compliance ratio (%)
 */

export interface DashboardSparklinesResult {
  months: string[]; // 6 YYYY-MM keys ascending
  sortiesCountSeries: number[];
  correctiveCountSeries: number[];
  preventiveCountSeries: number[];
  preventiveShareSeries: number[];
  hasAnyHistory: boolean;
}

function getLastNMonthKeys(referenceDate: Date, count: number): string[] {
  const keys: string[] = [];
  const baseYear = referenceDate.getFullYear();
  const baseMonth = referenceDate.getMonth();
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(baseYear, baseMonth - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${y}-${m}`);
  }
  return keys;
}

function extractMonthKey(raw: unknown): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  const isoMatch = s.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  const frMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (frMatch) return `${frMatch[3]}-${frMatch[2]}`;
  const parsed = Date.parse(s);
  if (Number.isFinite(parsed)) {
    const dt = new Date(parsed);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
  }
  return null;
}

export interface ComputeDashboardSparklinesInput {
  mouvements: ReadonlyArray<Record<string, any>>;
  correctiveInterventions: ReadonlyArray<Record<string, any>>;
  preventiveExecutions: ReadonlyArray<Record<string, any>>;
  monthsCount?: number;
  referenceDate?: Date;
}

export function computeDashboardSparklines({
  mouvements = [],
  correctiveInterventions = [],
  preventiveExecutions = [],
  monthsCount = 6,
  referenceDate = new Date(),
}: ComputeDashboardSparklinesInput): DashboardSparklinesResult {
  const n = Math.max(2, Math.min(12, Math.floor(monthsCount)));
  const months = getLastNMonthKeys(referenceDate, n);
  const indexByMonth = new Map<string, number>();
  months.forEach((m, idx) => indexByMonth.set(m, idx));

  const sortiesCountSeries = new Array<number>(n).fill(0);
  const correctiveCountSeries = new Array<number>(n).fill(0);
  const preventiveCountSeries = new Array<number>(n).fill(0);

  for (const mv of mouvements || []) {
    if (!mv || typeof mv !== 'object') continue;
    const type = String(mv.type || '').trim().toUpperCase();
    if (!type.includes('SORTIE')) continue;
    const mk = extractMonthKey(mv.date ?? mv.createdAt);
    if (!mk) continue;
    const idx = indexByMonth.get(mk);
    if (idx !== undefined) sortiesCountSeries[idx] += 1;
  }

  for (const ci of correctiveInterventions || []) {
    if (!ci || typeof ci !== 'object') continue;
    const mk = extractMonthKey(ci.date_demande ?? ci.date_intervention ?? ci.date ?? ci.createdAt);
    if (!mk) continue;
    const idx = indexByMonth.get(mk);
    if (idx !== undefined) correctiveCountSeries[idx] += 1;
  }

  for (const pe of preventiveExecutions || []) {
    if (!pe || typeof pe !== 'object') continue;
    const mk = extractMonthKey(pe.periodMonth ?? pe.completedAt ?? pe.dateExecution ?? pe.date);
    if (!mk) continue;
    const idx = indexByMonth.get(mk);
    if (idx !== undefined) preventiveCountSeries[idx] += 1;
  }

  const preventiveShareSeries = months.map((_, idx) => {
    const p = preventiveCountSeries[idx];
    const c = correctiveCountSeries[idx];
    const total = p + c;
    return total > 0 ? Math.round((p / total) * 100) : 0;
  });

  const hasAnyHistory =
    sortiesCountSeries.some((v) => v > 0) ||
    correctiveCountSeries.some((v) => v > 0) ||
    preventiveCountSeries.some((v) => v > 0);

  return {
    months,
    sortiesCountSeries,
    correctiveCountSeries,
    preventiveCountSeries,
    preventiveShareSeries,
    hasAnyHistory,
  };
}
