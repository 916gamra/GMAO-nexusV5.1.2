import type { IMachine } from '../../types/domain';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';

// ============================================================================
// PART A — EN 13306 RESPONSE TIME (MWT) VS ACTIVE REPAIR TIME (MTTR) & MDT
// ============================================================================

export type MwtDiagnosisCode =
  | 'REACTIVE_BOTTLENECK'
  | 'REPAIR_COMPLEXITY'
  | 'BALANCED'
  | 'INSUFFICIENT_DATA';

export interface MwtPriorityBreakdown {
  priority: string;
  count: number;
  avgMwtMinutes: number | null;
  avgMttrMinutes: number | null;
  avgMdtMinutes: number | null;
}

export interface MwtMachineBreakdown {
  machineCode: string;
  count: number;
  avgMwtMinutes: number | null;
  avgMttrMinutes: number | null;
  avgMdtMinutes: number | null;
  waitingSharePct: number | null;
}

export interface MwtVsMttrReport {
  totalAnalyzed: number;
  mwtSampleCount: number;
  mttrSampleCount: number;
  mdtSampleCount: number;
  avgMwtMinutes: number | null;
  avgMttrMinutes: number | null;
  avgMdtMinutes: number | null;
  avgLogisticDelayMinutes: number | null;
  waitingSharePct: number | null;
  repairSharePct: number | null;
  diagnosis: MwtDiagnosisCode;
  byPriority: MwtPriorityBreakdown[];
  slowestMachines: MwtMachineBreakdown[];
}

/**
 * Parses an intervention date + optional HH:mm time string into epoch milliseconds.
 * Supports YYYY-MM-DD, DD/MM/YYYY, and full ISO-8601 strings.
 */
export function parseInterventionTimestampMs(
  dateStr?: string | null,
  timeStr?: string | null
): number | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const raw = dateStr.trim();
  if (!raw) return null;

  // Full ISO timestamp with time component (e.g. 2026-03-10T08:15:00Z)
  if (raw.includes('T') && !timeStr) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  const frMatch = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(raw);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else if (frMatch) {
    day = Number(frMatch[1]);
    month = Number(frMatch[2]);
    year = Number(frMatch[3]);
  } else {
    const fallback = Date.parse(raw);
    return Number.isFinite(fallback) ? fallback : null;
  }

  let hours = 0;
  let minutes = 0;
  if (timeStr && typeof timeStr === 'string') {
    const tMatch = /^(\d{1,2})[:hH](\d{2})/.exec(timeStr.trim());
    if (tMatch) {
      hours = Math.min(23, Math.max(0, Number(tMatch[1])));
      minutes = Math.min(59, Math.max(0, Number(tMatch[2])));
    }
  } else if (raw.includes('T')) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }

  const ms = Date.UTC(year, month - 1, day, hours, minutes, 0);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Parses human-readable duration strings ("1h 30m", "90 min", "01:30", "1.5h", 45) into minutes.
 */
export function parseDurationToMinutes(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value !== 'string') return null;
  const raw = value.trim().toLowerCase();
  if (!raw) return null;

  // HH:MM format
  const colonMatch = /^(\d{1,3}):(\d{1,2})$/.exec(raw);
  if (colonMatch) {
    return Number(colonMatch[1]) * 60 + Number(colonMatch[2]);
  }

  // "1h 30m" / "2h30" / "1.5h"
  const hmMatch = /^(\d+(?:[.,]\d+)?)\s*h(?:eures?)?\s*(?:(\d+)\s*(?:m|min|mn)?)?$/.exec(raw);
  if (hmMatch) {
    const h = Number(hmMatch[1].replace(',', '.'));
    const m = hmMatch[2] ? Number(hmMatch[2]) : 0;
    return Math.round(h * 60 + m);
  }

  // "45 min" / "45m" / "45"
  const minMatch = /^(\d+(?:[.,]\d+)?)\s*(?:m|min|mn|minutes?)?$/.exec(raw);
  if (minMatch) {
    return Math.round(Number(minMatch[1].replace(',', '.')));
  }

  return null;
}

function normalizePriorityLabel(raw?: string | null): string {
  const v = String(raw || '')
    .trim()
    .toUpperCase();
  if (v.includes('CRIT') || v.includes('URG') || v === 'P1') return 'Critique';
  if (v.includes('HAUT') || v.includes('HIGH') || v === 'P2') return 'Haute';
  if (v.includes('BASS') || v.includes('LOW') || v === 'P4') return 'Basse';
  return 'Moyenne';
}

export function computeMwtVsMttrReport(
  interventions: CorrectiveInterventionItem[]
): MwtVsMttrReport {
  const list = (Array.isArray(interventions) ? interventions : []).filter((wo) => {
    if (!wo) return false;
    const valStatus = String(wo.validation_status || '').toUpperCase();
    return valStatus !== 'REJECTED';
  });

  const mwtSamples: number[] = [];
  const mttrSamples: number[] = [];
  const mdtSamples: number[] = [];

  const priorityMap = new Map<
    string,
    { count: number; mwt: number[]; mttr: number[]; mdt: number[] }
  >();
  const machineMap = new Map<
    string,
    { count: number; mwt: number[]; mttr: number[]; mdt: number[] }
  >();

  for (const wo of list) {
    const reqDate = wo.demande_date || wo.date_demande || wo.date || wo.created_at;
    const reqTime = wo.demande_heure || wo.heure_demande;
    const hasExplicitReqTime = Boolean(reqTime || (typeof reqDate === 'string' && reqDate.includes('T')));

    const startDate = wo.date_debut;
    const startTime = wo.heure_debut;
    const hasExplicitStartTime = Boolean(
      startTime || (typeof startDate === 'string' && startDate.includes('T'))
    );

    const endDate = wo.date_fin || wo.date_cloture;
    const endTime = wo.heure_fin;

    const reqMs = parseInterventionTimestampMs(reqDate, reqTime);
    const startMs = parseInterventionTimestampMs(startDate, startTime);
    const endMs = parseInterventionTimestampMs(endDate, endTime);

    // 1. MWT (Response / Waiting Time)
    let mwtMins: number | null = null;
    if (
      reqMs !== null &&
      startMs !== null &&
      startMs >= reqMs &&
      (hasExplicitReqTime || hasExplicitStartTime || startMs > reqMs)
    ) {
      const diffMins = Math.round((startMs - reqMs) / 60000);
      // Guard against obviously uninitialized 0-minute day-only matches only when neither had time
      if (diffMins >= 0 && diffMins <= 60 * 24 * 60) {
        mwtMins = diffMins;
      }
    }

    // 2. MTTR (Active Repair Time)
    let mttrMins: number | null = null;
    if (typeof wo.temps_intervention_mins === 'number' && wo.temps_intervention_mins > 0) {
      mttrMins = wo.temps_intervention_mins;
    } else if (startMs !== null && endMs !== null && endMs > startMs) {
      const diffMins = Math.round((endMs - startMs) / 60000);
      if (diffMins > 0 && diffMins <= 60 * 24 * 60) {
        mttrMins = diffMins;
      }
    } else {
      const parsed =
        parseDurationToMinutes(wo.temps_intervention_calc) ??
        parseDurationToMinutes(wo.temps_intervention);
      if (parsed !== null && parsed > 0) {
        mttrMins = parsed;
      }
    }

    // 3. MDT (Mean Down Time)
    let mdtMins: number | null = null;
    const downtimeDirect =
      typeof wo.temps_arret_minutes === 'number' && wo.temps_arret_minutes > 0
        ? wo.temps_arret_minutes
        : parseDurationToMinutes(wo.temps_arret);
    if (downtimeDirect !== null && downtimeDirect > 0) {
      mdtMins = downtimeDirect;
    } else if (mwtMins !== null && mttrMins !== null) {
      mdtMins = mwtMins + mttrMins;
    } else if (mttrMins !== null) {
      mdtMins = mttrMins;
    }

    if (mwtMins !== null) mwtSamples.push(mwtMins);
    if (mttrMins !== null) mttrSamples.push(mttrMins);
    if (mdtMins !== null) mdtSamples.push(mdtMins);

    const prio = normalizePriorityLabel(wo.priorite);
    const pBucket = priorityMap.get(prio) || { count: 0, mwt: [], mttr: [], mdt: [] };
    pBucket.count += 1;
    if (mwtMins !== null) pBucket.mwt.push(mwtMins);
    if (mttrMins !== null) pBucket.mttr.push(mttrMins);
    if (mdtMins !== null) pBucket.mdt.push(mdtMins);
    priorityMap.set(prio, pBucket);

    const machineCode = String(
      wo.code_machine || wo.id_machine_registered || wo.id_machine || wo.machine || ''
    ).trim();
    if (machineCode) {
      const mBucket = machineMap.get(machineCode) || { count: 0, mwt: [], mttr: [], mdt: [] };
      mBucket.count += 1;
      if (mwtMins !== null) mBucket.mwt.push(mwtMins);
      if (mttrMins !== null) mBucket.mttr.push(mttrMins);
      if (mdtMins !== null) mBucket.mdt.push(mdtMins);
      machineMap.set(machineCode, mBucket);
    }
  }

  const avg = (arr: number[]): number | null =>
    arr.length > 0 ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null;

  const avgMwtMinutes = avg(mwtSamples);
  const avgMttrMinutes = avg(mttrSamples);
  const avgMdtMinutes = avg(mdtSamples);

  const avgLogisticDelayMinutes =
    avgMdtMinutes !== null && avgMwtMinutes !== null && avgMttrMinutes !== null
      ? Math.max(0, avgMdtMinutes - avgMwtMinutes - avgMttrMinutes)
      : null;

  let waitingSharePct: number | null = null;
  let repairSharePct: number | null = null;
  if (avgMwtMinutes !== null && avgMttrMinutes !== null && avgMwtMinutes + avgMttrMinutes > 0) {
    const sum = avgMwtMinutes + avgMttrMinutes;
    waitingSharePct = Math.round((avgMwtMinutes / sum) * 100);
    repairSharePct = 100 - waitingSharePct;
  }

  let diagnosis: MwtDiagnosisCode = 'INSUFFICIENT_DATA';
  if (waitingSharePct !== null && avgMttrMinutes !== null) {
    if (waitingSharePct >= 45) diagnosis = 'REACTIVE_BOTTLENECK';
    else if (avgMttrMinutes >= 120) diagnosis = 'REPAIR_COMPLEXITY';
    else diagnosis = 'BALANCED';
  }

  const prioOrder = ['Critique', 'Haute', 'Moyenne', 'Basse'];
  const byPriority: MwtPriorityBreakdown[] = prioOrder
    .filter((p) => priorityMap.has(p))
    .map((p) => {
      const b = priorityMap.get(p)!;
      return {
        priority: p,
        count: b.count,
        avgMwtMinutes: avg(b.mwt),
        avgMttrMinutes: avg(b.mttr),
        avgMdtMinutes: avg(b.mdt),
      };
    });

  const slowestMachines: MwtMachineBreakdown[] = Array.from(machineMap.entries())
    .map(([machineCode, b]) => {
      const mwt = avg(b.mwt);
      const mttr = avg(b.mttr);
      const mdt = avg(b.mdt);
      const wShare =
        mwt !== null && mttr !== null && mwt + mttr > 0
          ? Math.round((mwt / (mwt + mttr)) * 100)
          : null;
      return {
        machineCode,
        count: b.count,
        avgMwtMinutes: mwt,
        avgMttrMinutes: mttr,
        avgMdtMinutes: mdt,
        waitingSharePct: wShare,
      };
    })
    .filter((m) => m.avgMwtMinutes !== null || m.avgMttrMinutes !== null)
    .sort((a, b) => (b.avgMwtMinutes ?? b.avgMdtMinutes ?? 0) - (a.avgMwtMinutes ?? a.avgMdtMinutes ?? 0))
    .slice(0, 6);

  return {
    totalAnalyzed: list.length,
    mwtSampleCount: mwtSamples.length,
    mttrSampleCount: mttrSamples.length,
    mdtSampleCount: mdtSamples.length,
    avgMwtMinutes,
    avgMttrMinutes,
    avgMdtMinutes,
    avgLogisticDelayMinutes,
    waitingSharePct,
    repairSharePct,
    diagnosis,
    byPriority,
    slowestMachines,
  };
}

// ============================================================================
// PART B — ANNUAL PREVENTIVE WORKLOAD & FTE (ETP) CAPACITY SIZING
// ============================================================================

export interface FrequencyWorkloadBucket {
  label: string;
  taskCount: number;
  annualExecutions: number;
  annualHours: number;
  sharePct: number;
}

export interface ZoneWorkloadBucket {
  zone: string;
  taskCount: number;
  annualHours: number;
  sharePct: number;
}

export interface MachineWorkloadBucket {
  machineCode: string;
  machineName: string;
  taskCount: number;
  annualExecutions: number;
  annualHours: number;
}

export interface AnnualPreventiveWorkloadReport {
  activeTasksCount: number;
  calendarTasksCount: number;
  meterOnlyTasksCount: number;
  annualExecutions: number;
  annualHours: number;
  monthlyHours: number;
  weeklyHours: number;
  estimatedFte: number;
  hoursPerFteYear: number;
  defaultedDurationCount: number;
  byFrequency: FrequencyWorkloadBucket[];
  byZone: ZoneWorkloadBucket[];
  topMachines: MachineWorkloadBucket[];
}

export interface ResolvedFrequencyInfo {
  canonicalLabel: string;
  annualOccurrences: number;
}

/**
 * Resolves standard industrial preventive frequencies to annual execution counts.
 * Covers French/English/abbreviated GMAO codes including Bimestriel (2M).
 */
export function resolveAnnualOccurrences(
  frequence?: string | null,
  periodicite?: string | null
): ResolvedFrequencyInfo | null {
  const raw = String(frequence || periodicite || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!raw) return null;

  if (raw.includes('quotid') || raw.includes('journal') || raw === '1j' || raw === 'j' || raw === 'daily') {
    return { canonicalLabel: 'Quotidien (5j/7)', annualOccurrences: 260 };
  }
  if (raw.includes('bimens') || raw.includes('quinz') || raw === '2s' || raw === '15j' || raw === '14j') {
    return { canonicalLabel: 'Bimensuel (2S)', annualOccurrences: 26 };
  }
  if (raw.includes('hebdo') || raw === '1s' || raw === 's' || raw === '7j' || raw === 'weekly') {
    return { canonicalLabel: 'Hebdomadaire (1S)', annualOccurrences: 52 };
  }
  if (raw.includes('bimest') || raw === '2m' || raw === '60j' || raw === '2 mois') {
    return { canonicalLabel: 'Bimestriel (2M)', annualOccurrences: 6 };
  }
  if (raw.includes('mensu') || raw === '1m' || raw === 'm' || raw === '30j' || raw === 'monthly') {
    return { canonicalLabel: 'Mensuel (1M)', annualOccurrences: 12 };
  }
  if (raw.includes('trimest') || raw === '3m' || raw === '90j' || raw === '3 mois' || raw === 'quarterly') {
    return { canonicalLabel: 'Trimestriel (3M)', annualOccurrences: 4 };
  }
  if (raw.includes('quadrimest') || raw === '4m' || raw === '4 mois') {
    return { canonicalLabel: 'Quadrimestriel (4M)', annualOccurrences: 3 };
  }
  if (raw.includes('semest') || raw === '6m' || raw === '180j' || raw === '6 mois') {
    return { canonicalLabel: 'Semestriel (6M)', annualOccurrences: 2 };
  }
  if (raw.includes('bisann') || raw === '2a' || raw === '24m' || raw === '2 ans') {
    return { canonicalLabel: 'Bisannuel (2A)', annualOccurrences: 0.5 };
  }
  if (raw.includes('annu') || raw === '1a' || raw === '12m' || raw === '365j' || raw === 'yearly') {
    return { canonicalLabel: 'Annuel (1A)', annualOccurrences: 1 };
  }

  // Generic numeric patterns: "10j", "3s", "4m"
  const dayNum = /^(\d+)\s*(?:j|jours?|d|days?)$/.exec(raw);
  if (dayNum && Number(dayNum[1]) > 0) {
    return {
      canonicalLabel: `Tous les ${dayNum[1]}j`,
      annualOccurrences: Math.round((365 / Number(dayNum[1])) * 10) / 10,
    };
  }
  const weekNum = /^(\d+)\s*(?:s|semaines?|w|weeks?)$/.exec(raw);
  if (weekNum && Number(weekNum[1]) > 0) {
    return {
      canonicalLabel: `Toutes les ${weekNum[1]}S`,
      annualOccurrences: Math.round((52 / Number(weekNum[1])) * 10) / 10,
    };
  }
  const monthNum = /^(\d+)\s*(?:m|mois)$/.exec(raw);
  if (monthNum && Number(monthNum[1]) > 0) {
    return {
      canonicalLabel: `Tous les ${monthNum[1]}M`,
      annualOccurrences: Math.round((12 / Number(monthNum[1])) * 10) / 10,
    };
  }

  return null;
}

export function resolveTaskDurationMinutes(
  task: PreventiveTaskItem,
  defaultMinutes = 30
): { minutes: number; isDefaulted: boolean } {
  const candidates = [
    task.duree_estimee_minutes,
    task.duree_minutes,
    task.duree_estimee,
    task.duree_standard,
    task.temps_estime,
  ];
  for (const c of candidates) {
    const parsed = parseDurationToMinutes(c);
    if (parsed !== null && parsed > 0) {
      return { minutes: parsed, isDefaulted: false };
    }
  }
  return { minutes: defaultMinutes, isDefaulted: true };
}

export function computeAnnualPreventiveWorkload(
  tasks: PreventiveTaskItem[],
  machines: IMachine[] = [],
  options?: { hoursPerFteYear?: number; defaultTaskMinutes?: number }
): AnnualPreventiveWorkloadReport {
  const hoursPerFteYear = Math.max(100, Number(options?.hoursPerFteYear) || 1600);
  const defaultTaskMinutes = Math.max(5, Number(options?.defaultTaskMinutes) || 30);

  const machineMap = new Map<string, IMachine>();
  for (const m of Array.isArray(machines) ? machines : []) {
    const code = String(m.id_machine_registered || m.id_machine || m.code || '').trim();
    if (code) machineMap.set(code, m);
  }

  const activeTasks = (Array.isArray(tasks) ? tasks : []).filter((t) => {
    if (!t) return false;
    if (t.is_active === false) return false;
    const status = String(t.statut || '').toUpperCase();
    return status !== 'INACTIVE' && status !== 'ARCHIVEE';
  });

  let calendarTasksCount = 0;
  let meterOnlyTasksCount = 0;
  let annualExecutions = 0;
  let totalAnnualMinutes = 0;
  let defaultedDurationCount = 0;

  const freqBuckets = new Map<string, { taskCount: number; annualExecutions: number; annualMinutes: number }>();
  const zoneBuckets = new Map<string, { taskCount: number; annualMinutes: number }>();
  const machineBuckets = new Map<
    string,
    { machineName: string; taskCount: number; annualExecutions: number; annualMinutes: number }
  >();

  for (const task of activeTasks) {
    const triggerType = String(task.type_declencheur || 'CALENDRIER').toUpperCase();
    const freqInfo = resolveAnnualOccurrences(task.frequence, task.periodicite);

    if (triggerType === 'COMPTEUR' && !freqInfo) {
      meterOnlyTasksCount += 1;
      continue;
    }

    const effectiveFreq = freqInfo || { canonicalLabel: 'Mensuel (défaut)', annualOccurrences: 12 };
    calendarTasksCount += 1;

    const { minutes, isDefaulted } = resolveTaskDurationMinutes(task, defaultTaskMinutes);
    if (isDefaulted) defaultedDurationCount += 1;

    const taskExecs = effectiveFreq.annualOccurrences;
    const taskAnnualMinutes = taskExecs * minutes;

    annualExecutions += taskExecs;
    totalAnnualMinutes += taskAnnualMinutes;

    const fb = freqBuckets.get(effectiveFreq.canonicalLabel) || {
      taskCount: 0,
      annualExecutions: 0,
      annualMinutes: 0,
    };
    fb.taskCount += 1;
    fb.annualExecutions += taskExecs;
    fb.annualMinutes += taskAnnualMinutes;
    freqBuckets.set(effectiveFreq.canonicalLabel, fb);

    const machineCode = String(
      task.id_machine_registered || task.id_machine || task.machine_id || ''
    ).trim();
    const matchedMachine = machineCode ? machineMap.get(machineCode) : undefined;
    const zoneLabel = String(
      task.id_zone ||
        task.zone ||
        matchedMachine?.id_zone_default ||
        matchedMachine?.id_zone ||
        'Non affectée'
    ).trim();

    const zb = zoneBuckets.get(zoneLabel) || { taskCount: 0, annualMinutes: 0 };
    zb.taskCount += 1;
    zb.annualMinutes += taskAnnualMinutes;
    zoneBuckets.set(zoneLabel, zb);

    if (machineCode) {
      const mb = machineBuckets.get(machineCode) || {
        machineName: String(
          task.machine_nom || matchedMachine?.designation || matchedMachine?.nom || machineCode
        ).trim(),
        taskCount: 0,
        annualExecutions: 0,
        annualMinutes: 0,
      };
      mb.taskCount += 1;
      mb.annualExecutions += taskExecs;
      mb.annualMinutes += taskAnnualMinutes;
      machineBuckets.set(machineCode, mb);
    }
  }

  const annualHours = Math.round((totalAnnualMinutes / 60) * 10) / 10;
  const monthlyHours = Math.round((annualHours / 12) * 10) / 10;
  const weeklyHours = Math.round((annualHours / 52) * 10) / 10;
  const estimatedFte = Math.round((annualHours / hoursPerFteYear) * 100) / 100;

  const byFrequency: FrequencyWorkloadBucket[] = Array.from(freqBuckets.entries())
    .map(([label, b]) => {
      const hours = Math.round((b.annualMinutes / 60) * 10) / 10;
      return {
        label,
        taskCount: b.taskCount,
        annualExecutions: Math.round(b.annualExecutions),
        annualHours: hours,
        sharePct: annualHours > 0 ? Math.round((hours / annualHours) * 100) : 0,
      };
    })
    .sort((a, b) => b.annualHours - a.annualHours);

  const byZone: ZoneWorkloadBucket[] = Array.from(zoneBuckets.entries())
    .map(([zone, b]) => {
      const hours = Math.round((b.annualMinutes / 60) * 10) / 10;
      return {
        zone,
        taskCount: b.taskCount,
        annualHours: hours,
        sharePct: annualHours > 0 ? Math.round((hours / annualHours) * 100) : 0,
      };
    })
    .sort((a, b) => b.annualHours - a.annualHours);

  const topMachines: MachineWorkloadBucket[] = Array.from(machineBuckets.entries())
    .map(([machineCode, b]) => ({
      machineCode,
      machineName: b.machineName,
      taskCount: b.taskCount,
      annualExecutions: Math.round(b.annualExecutions),
      annualHours: Math.round((b.annualMinutes / 60) * 10) / 10,
    }))
    .sort((a, b) => b.annualHours - a.annualHours)
    .slice(0, 6);

  return {
    activeTasksCount: activeTasks.length,
    calendarTasksCount,
    meterOnlyTasksCount,
    annualExecutions: Math.round(annualExecutions),
    annualHours,
    monthlyHours,
    weeklyHours,
    estimatedFte,
    hoursPerFteYear,
    defaultedDurationCount,
    byFrequency,
    byZone,
    topMachines,
  };
}
