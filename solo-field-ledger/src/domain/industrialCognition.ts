import {
  CriticalityClass,
  EngineeringRecord,
  Machine,
  RecordStatus,
  SparePartCatalogueItem,
} from './types';
import {
  computeMachineDossierSummary,
  formatMinutesToDuration,
  parseDurationToMinutes,
} from './ledgerLogic';
import {
  collectFleetPmSchedule,
  diffDaysBetweenIso,
  EvaluatedPmScheduleItem,
} from './preventiveCalendarLogic';
import { computeFleetEn13306Summary } from './en13306HoldLogic';

export type AssetHealthBand = 'OPTIMAL' | 'WATCH' | 'DEGRADED' | 'CRITICAL';

export interface HealthPenaltyFactor {
  code: string;
  label: string;
  delta: number; // Negative integer penalty
  severity: 'critical' | 'warning' | 'info';
}

export interface MachineHealthReport {
  machineId: string;
  machineCode: string;
  machineName: string;
  score: number; // 0..100
  band: AssetHealthBand;
  latestStatus: RecordStatus;
  overduePmCount: number;
  dueTodayPmCount: number;
  openHoldsCount: number;
  recentCorrectiveCount: number;
  meterMaxWearPercent: number | null;
  reasons: HealthPenaltyFactor[];
}

export interface PmStockConflictAlert {
  id: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  pmPlanId: string;
  pmTaskCode: string;
  pmTitle: string;
  dueDateIso: string;
  daysUntilDue: number;
  sku: string;
  partName: string;
  warehouseBin: string;
  stockQty: number;
  reorderPoint: number;
  requiredQty: number;
  severity: 'RUPTURE' | 'LOW_BUFFER';
}

export interface BadActorComponentReport {
  id: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  bomNodeTag: string;
  bomNodeName: string;
  criticality: CriticalityClass;
  failureCount: number;
  cumulativeDowntimeMinutes: number;
  cumulativeDowntimeFormatted: string;
  mtbfDays: number | null;
  isAccelerating: boolean;
  recommendedIntervalDays: number;
  recommendedStrategy: 'CBM' | 'SYSTEMATIC';
  summary: string;
}

export interface HistoricalSpareStockCheck {
  sku: string;
  name: string;
  stockQty: number;
  reorderPoint: number;
  warehouseBin: string;
  inStock: boolean;
}

export interface HistoricalDiagnosticMatch {
  recordId: string;
  refNumber: string;
  date: string;
  machineId: string;
  machineCode: string;
  machineFamily: string;
  title: string;
  matchScore: number;
  matchReasons: string[];
  bomNodeTag?: string;
  failureModeCode?: string;
  failureCauseCode?: string;
  maintenanceActionCode?: string;
  constat: string;
  actions: string;
  recommendations: string;
  spareStockChecks: HistoricalSpareStockCheck[];
}

export type ShiftPriorityTarget =
  | { kind: 'preventive' }
  | { kind: 'spares' }
  | { kind: 'machine'; machineId: string }
  | { kind: 'record'; recordId: string };

export interface ShiftTopPriority {
  severity: 'critical' | 'warning' | 'nominal';
  badge: string;
  title: string;
  detail: string;
  actionLabel: string;
  target: ShiftPriorityTarget;
}

export interface FleetCognitionSummary {
  fleetHealthScore: number;
  fleetBand: AssetHealthBand;
  healthByMachineId: ReadonlyMap<string, MachineHealthReport>;
  healthList: MachineHealthReport[];
  lowestHealthMachine: MachineHealthReport | null;
  pmStockConflicts: PmStockConflictAlert[];
  badActors: BadActorComponentReport[];
  topPriority: ShiftTopPriority;
  openHoldsCount: number;
  logisticDelayMinutes: number;
  logisticDelayFormatted: string;
  logisticDelaySharePercent: number;
}

const STATUS_HEALTH_PENALTY: Partial<
  Record<RecordStatus, { delta: number; label: string; severity: 'critical' | 'warning' }>
> = {
  'Réparation externe': {
    delta: -22,
    label: 'Organe en réparation externe (ISO 55000)',
    severity: 'critical',
  },
  'En attente pièce': {
    delta: -20,
    label: 'Arrêt prolongé — En attente pièce (MLD)',
    severity: 'critical',
  },
  'Attente atelier interne': {
    delta: -18,
    label: 'En attente usinage / atelier interne',
    severity: 'warning',
  },
  'Sous surveillance': {
    delta: -14,
    label: 'Équipement classé Sous surveillance',
    severity: 'warning',
  },
};

export function classifyHealthBand(score: number): AssetHealthBand {
  if (score >= 85) return 'OPTIMAL';
  if (score >= 65) return 'WATCH';
  if (score >= 40) return 'DEGRADED';
  return 'CRITICAL';
}

export const HEALTH_BAND_META: Record<
  AssetHealthBand,
  {
    label: string;
    shortLabel: string;
    badgeClass: string;
    textClass: string;
    barClass: string;
  }
> = {
  OPTIMAL: {
    label: 'Nominal',
    shortLabel: 'Nominal',
    badgeClass: 'bg-emerald-50 text-[#047857] border-emerald-200',
    textClass: 'text-[#047857]',
    barClass: 'bg-[#047857]',
  },
  WATCH: {
    label: 'À surveiller',
    shortLabel: 'Vigilance',
    badgeClass: 'bg-sky-50 text-[#0369A1] border-sky-200',
    textClass: 'text-[#0369A1]',
    barClass: 'bg-[#0369A1]',
  },
  DEGRADED: {
    label: 'Dégradé',
    shortLabel: 'Dégradé',
    badgeClass: 'bg-amber-50 text-[#B45309] border-amber-200',
    textClass: 'text-[#B45309]',
    barClass: 'bg-[#B45309]',
  },
  CRITICAL: {
    label: 'Critique',
    shortLabel: 'Critique',
    badgeClass: 'bg-rose-50 text-[#BE123C] border-rose-200',
    textClass: 'text-[#BE123C]',
    barClass: 'bg-[#BE123C]',
  },
};

/**
 * PILLAR 1 — Live Asset Health Index (0–100)
 * 100% transparent, deterministic weighted scoring with explainable penalty factors.
 */
export function computeMachineHealthIndex(
  machine: Machine,
  records: ReadonlyArray<EngineeringRecord>,
  evaluatedPmItems: ReadonlyArray<EvaluatedPmScheduleItem>,
  todayIso: string
): MachineHealthReport {
  const dossier = computeMachineDossierSummary(machine.id, records);
  const latestRecord = dossier.machineRecords[0];
  const latestStatus: RecordStatus = latestRecord?.status || 'Opérationnel';

  const machinePms = evaluatedPmItems.filter((item) => item.machine.id === machine.id);
  const overduePmCount = machinePms.filter(
    (p) => !p.completedToday && p.status === 'OVERDUE'
  ).length;
  const dueTodayPmCount = machinePms.filter(
    (p) => !p.completedToday && p.status === 'DUE_TODAY'
  ).length;

  let meterMaxWearPercent: number | null = null;
  let highMeterCount = 0;
  for (const pm of machinePms) {
    if (pm.isMeterBased && pm.meterUsagePercent !== null) {
      if (meterMaxWearPercent === null || pm.meterUsagePercent > meterMaxWearPercent) {
        meterMaxWearPercent = pm.meterUsagePercent;
      }
      if (!pm.completedToday && pm.meterUsagePercent >= 85 && pm.meterUsagePercent < 100) {
        highMeterCount++;
      }
    }
  }

  let openHoldsCount = 0;
  let recentCorrectiveCount = 0;
  for (const rec of dossier.machineRecords) {
    for (const sub of rec.subOrders || []) {
      if (sub.status !== 'CLOSED_OK' && sub.status !== 'REJECTED') {
        openHoldsCount++;
      }
    }
    if (rec.type === 'corrective') {
      const ageDays = Math.abs(diffDaysBetweenIso(rec.date, todayIso));
      if (ageDays <= 180) {
        recentCorrectiveCount++;
      }
    }
  }

  let score = 100;
  const reasons: HealthPenaltyFactor[] = [];

  // 1. Operational status
  const statusPenalty = STATUS_HEALTH_PENALTY[latestStatus];
  if (statusPenalty) {
    score += statusPenalty.delta;
    reasons.push({
      code: 'STATUS',
      label: statusPenalty.label,
      delta: statusPenalty.delta,
      severity: statusPenalty.severity,
    });
  }

  // 2. Overdue preventive tasks
  if (overduePmCount > 0) {
    const delta = -Math.min(30, overduePmCount * 12);
    score += delta;
    reasons.push({
      code: 'PM_OVERDUE',
      label: `${overduePmCount} gamme(s) PM en retard`,
      delta,
      severity: 'critical',
    });
  }

  // 3. Due today preventive tasks
  if (dueTodayPmCount > 0) {
    const delta = -Math.min(12, dueTodayPmCount * 6);
    score += delta;
    reasons.push({
      code: 'PM_TODAY',
      label: `${dueTodayPmCount} gamme(s) PM due(s) aujourd’hui`,
      delta,
      severity: 'warning',
    });
  }

  // 4. Meter wear approaching threshold (85–99%)
  if (highMeterCount > 0 && meterMaxWearPercent !== null) {
    const delta = -Math.min(10, highMeterCount * 5);
    score += delta;
    reasons.push({
      code: 'METER_WEAR',
      label: `Compteur proche seuil (${meterMaxWearPercent}%)`,
      delta,
      severity: 'warning',
    });
  }

  // 5. Active EN 13306 holds / open sub-orders
  if (openHoldsCount > 0) {
    const delta = -Math.min(16, openHoldsCount * 8);
    score += delta;
    reasons.push({
      code: 'OPEN_HOLD',
      label: `${openHoldsCount} ordre(s) suspendu(s) EN 13306`,
      delta,
      severity: 'warning',
    });
  }

  // 6. Recent corrective breakdowns
  if (recentCorrectiveCount > 0) {
    const delta = -Math.min(24, recentCorrectiveCount * 8);
    score += delta;
    reasons.push({
      code: 'RECENT_CM',
      label: `${recentCorrectiveCount} panne(s) corrective(s) récente(s)`,
      delta,
      severity: recentCorrectiveCount >= 2 ? 'critical' : 'info',
    });
  }

  // 7. Chronic Class A BOM organ failures
  const chronicClassANodes = (machine.bomNodes || []).filter(
    (n) => n.criticality === 'A' && n.failureCount >= 2
  );
  if (chronicClassANodes.length > 0) {
    const delta = -10;
    score += delta;
    reasons.push({
      code: 'CLASS_A_CHRONIC',
      label: `Organe Classe A récurrent (${chronicClassANodes[0].tag})`,
      delta,
      severity: 'critical',
    });
  }

  const boundedScore = Math.max(0, Math.min(100, Math.round(score)));
  reasons.sort((a, b) => a.delta - b.delta);

  return {
    machineId: machine.id,
    machineCode: machine.code,
    machineName: machine.name,
    score: boundedScore,
    band: classifyHealthBand(boundedScore),
    latestStatus,
    overduePmCount,
    dueTodayPmCount,
    openHoldsCount,
    recentCorrectiveCount,
    meterMaxWearPercent,
    reasons,
  };
}

/**
 * PILLAR 3 — Proactive 14-Day PM-to-Stock Conflict Lookahead
 * Cross-checks every upcoming preventive task (calendar OR meter-projected)
 * referencing a spare part SKU against live eCl@ss warehouse quantities.
 */
export function detectPmStockConflicts(
  machines: ReadonlyArray<Machine>,
  spareParts: ReadonlyArray<SparePartCatalogueItem>,
  todayIso: string,
  lookaheadDays = 14
): PmStockConflictAlert[] {
  const schedule = collectFleetPmSchedule(machines, todayIso);
  const spareMap = new Map<string, SparePartCatalogueItem>();
  for (const part of spareParts) {
    spareMap.set(part.sku, part);
  }

  const upcomingWithSku = schedule.items.filter(
    (item) =>
      !item.completedToday &&
      item.daysUntilDue <= lookaheadDays &&
      Boolean(item.pmPlan.linkedSparePartSku)
  );

  // Aggregate total 14-day demand per SKU to detect multi-machine stock collisions
  const skuDemandCount = new Map<string, number>();
  for (const item of upcomingWithSku) {
    const sku = item.pmPlan.linkedSparePartSku!;
    skuDemandCount.set(sku, (skuDemandCount.get(sku) || 0) + 1);
  }

  const conflicts: PmStockConflictAlert[] = [];
  for (const item of upcomingWithSku) {
    const sku = item.pmPlan.linkedSparePartSku!;
    const part = spareMap.get(sku);
    if (!part) continue;

    const requiredQty = skuDemandCount.get(sku) || 1;
    const isRupture = part.stockQty <= 0 || part.stockQty < requiredQty;
    const isLowBuffer =
      !isRupture &&
      (part.stockQty <= part.reorderPoint ||
        part.stockQty - requiredQty < part.reorderPoint);

    if (!isRupture && !isLowBuffer) continue;

    conflicts.push({
      id: `pm_stock_${item.pmPlan.id}_${sku}_${item.dueDateIso}`,
      machineId: item.machine.id,
      machineCode: item.machine.code,
      machineName: item.machine.name,
      pmPlanId: item.pmPlan.id,
      pmTaskCode: item.pmPlan.taskCode,
      pmTitle: item.pmPlan.title,
      dueDateIso: item.dueDateIso,
      daysUntilDue: item.daysUntilDue,
      sku: part.sku,
      partName: `${part.groupNoun} ${part.typeModifier}`.trim(),
      warehouseBin: part.warehouseBin,
      stockQty: part.stockQty,
      reorderPoint: part.reorderPoint,
      requiredQty,
      severity: isRupture ? 'RUPTURE' : 'LOW_BUFFER',
    });
  }

  return conflicts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'RUPTURE' ? -1 : 1;
    }
    return a.daysUntilDue - b.daysUntilDue;
  });
}

/**
 * PILLAR 4A — Chronic "Bad Actor" Component Detector (ISO 14224 / Crow-AMSAA trend)
 * Flags BOM nodes exhibiting repeat breakdowns, accelerating inter-failure intervals,
 * or severe Class A downtime, and recommends tightened PM periodicity.
 */
export function detectBadActors(
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>
): BadActorComponentReport[] {
  const machineMap = new Map<string, Machine>();
  for (const m of machines) machineMap.set(m.id, m);

  // Index corrective dates and downtime per (machineId::bomNodeTag)
  const historyByTag = new Map<
    string,
    { dates: string[]; downtimeMinutes: number; count: number }
  >();

  for (const rec of records) {
    if (rec.type !== 'corrective') continue;
    const recDowntime = parseDurationToMinutes(rec.downtime);
    const taggedRows = (rec.rca || []).filter((r) => Boolean(r.bomNodeTag));
    const uniqueTags = Array.from(new Set(taggedRows.map((r) => r.bomNodeTag!)));

    for (const tag of uniqueTags) {
      const key = `${rec.machineId}::${tag}`;
      const bucket = historyByTag.get(key) || { dates: [], downtimeMinutes: 0, count: 0 };
      bucket.count += 1;
      bucket.dates.push(rec.date);
      bucket.downtimeMinutes += Math.round(recDowntime / Math.max(1, uniqueTags.length));
      historyByTag.set(key, bucket);
    }
  }

  const badActors: BadActorComponentReport[] = [];

  for (const machine of machines) {
    for (const node of machine.bomNodes || []) {
      const key = `${machine.id}::${node.tag}`;
      const hist = historyByTag.get(key);

      const failureCount = Math.max(node.failureCount || 0, hist?.count || 0);
      const cumulativeDowntimeMinutes = Math.max(
        node.cumulativeDowntimeMinutes || 0,
        hist?.downtimeMinutes || 0
      );

      const isBadActor =
        failureCount >= 2 ||
        (node.criticality === 'A' && failureCount >= 1 && cumulativeDowntimeMinutes >= 120);

      if (!isBadActor) continue;

      const sortedDates = (hist?.dates || []).slice().sort((a, b) => a.localeCompare(b));
      let mtbfDays: number | null = null;
      let isAccelerating = false;

      if (sortedDates.length >= 2) {
        const intervals: number[] = [];
        for (let i = 1; i < sortedDates.length; i++) {
          intervals.push(Math.max(1, diffDaysBetweenIso(sortedDates[i - 1], sortedDates[i])));
        }
        const sumIntervals = intervals.reduce((acc, v) => acc + v, 0);
        mtbfDays = Math.max(1, Math.round(sumIntervals / intervals.length));
        if (intervals.length >= 2) {
          const latestGap = intervals[intervals.length - 1];
          const prevGap = intervals[intervals.length - 2];
          if (latestGap < prevGap * 0.85) {
            isAccelerating = true;
          }
        }
      }

      const recommendedStrategy: 'CBM' | 'SYSTEMATIC' =
        node.criticality === 'A' || isAccelerating ? 'CBM' : 'SYSTEMATIC';
      const recommendedIntervalDays =
        mtbfDays !== null
          ? Math.max(7, Math.min(90, Math.round(mtbfDays * 0.75)))
          : node.criticality === 'A'
          ? 30
          : 60;

      const cumulativeDowntimeFormatted = formatMinutesToDuration(
        cumulativeDowntimeMinutes
      );

      const summary = isAccelerating
        ? `Dégradation accélérée (${failureCount} pannes, MTBF ${mtbfDays}j) — passer en suivi CBM tous les ${recommendedIntervalDays}j.`
        : failureCount >= 2
        ? `${failureCount} pannes cumulées (${cumulativeDowntimeFormatted} d’arrêt) — resserrer le PM à ${recommendedIntervalDays}j (${recommendedStrategy}).`
        : `Organe Classe A à fort arrêt (${cumulativeDowntimeFormatted}) — renforcer le contrôle ${recommendedStrategy} tous les ${recommendedIntervalDays}j.`;

      badActors.push({
        id: `bad_actor_${machine.id}_${node.tag}`,
        machineId: machine.id,
        machineCode: machine.code,
        machineName: machine.name,
        bomNodeTag: node.tag,
        bomNodeName: node.name,
        criticality: node.criticality,
        failureCount,
        cumulativeDowntimeMinutes,
        cumulativeDowntimeFormatted,
        mtbfDays,
        isAccelerating,
        recommendedIntervalDays,
        recommendedStrategy,
        summary,
      });
    }
  }

  return badActors.sort((a, b) => {
    if (a.isAccelerating !== b.isAccelerating) return a.isAccelerating ? -1 : 1;
    if (a.criticality !== b.criticality) return a.criticality.localeCompare(b.criticality);
    if (b.failureCount !== a.failureCount) return b.failureCount - a.failureCount;
    return b.cumulativeDowntimeMinutes - a.cumulativeDowntimeMinutes;
  });
}

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const FRENCH_STOP_WORDS = new Set([
  'les',
  'des',
  'une',
  'pour',
  'avec',
  'sans',
  'sur',
  'dans',
  'par',
  'aux',
  'est',
  'sont',
  'plus',
  'tres',
  'suite',
  'apres',
  'avant',
  'machine',
  'panne',
  'arret',
  'defaut',
  'remplacement',
  'controle',
]);

function extractKeywords(raw: string): string[] {
  if (!raw) return [];
  const tokens = normalizeForMatch(raw).split(' ');
  const out = new Set<string>();
  for (const tok of tokens) {
    if (tok.length >= 3 && !FRENCH_STOP_WORDS.has(tok)) {
      out.add(tok);
    }
  }
  return Array.from(out);
}

export interface RecallDiagnosticsParams {
  machineId: string;
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  bomNodeTag?: string;
  failureModeCode?: string;
  componentQuery?: string;
  titleQuery?: string;
  excludeRecordId?: string;
  limit?: number;
}

/**
 * PILLAR 2 — Contextual Diagnostic Memory ("Mémoire Terrain")
 * Deterministic ISO 14224 graph & keyword matcher over the plant's own past interventions.
 * Surfaces proven fixes and checks LIVE warehouse stock for spare parts consumed previously.
 */
export function recallHistoricalDiagnostics(
  params: RecallDiagnosticsParams
): HistoricalDiagnosticMatch[] {
  const {
    machineId,
    machines,
    records,
    spareParts,
    bomNodeTag,
    failureModeCode,
    componentQuery = '',
    titleQuery = '',
    excludeRecordId,
    limit = 3,
  } = params;

  const machineMap = new Map<string, Machine>();
  for (const m of machines) machineMap.set(m.id, m);

  const spareMap = new Map<string, SparePartCatalogueItem>();
  for (const sp of spareParts) spareMap.set(sp.sku, sp);

  const targetMachine = machineMap.get(machineId);
  const queryKeywords = extractKeywords(`${componentQuery} ${titleQuery}`);

  const matches: HistoricalDiagnosticMatch[] = [];

  for (const rec of records) {
    if (excludeRecordId && rec.id === excludeRecordId) continue;
    if (rec.type === 'preventive') continue;

    const recMachine = machineMap.get(rec.machineId);
    const sameMachine = rec.machineId === machineId;
    const sameFamily =
      !sameMachine &&
      Boolean(targetMachine?.family && recMachine?.family === targetMachine.family);

    let score = 0;
    const matchReasons: string[] = [];

    if (sameMachine) {
      score += 36;
      matchReasons.push(`Même équipement (${recMachine?.code || 'N/A'})`);
    } else if (sameFamily) {
      score += 18;
      matchReasons.push(`Même famille (${recMachine?.family})`);
    }

    const rcaRows = rec.rca || [];
    const matchedBomRow = bomNodeTag
      ? rcaRows.find((r) => r.bomNodeTag === bomNodeTag)
      : undefined;
    if (matchedBomRow) {
      score += 32;
      matchReasons.push(`Organe ${bomNodeTag}`);
    }

    const matchedModeRow = failureModeCode
      ? rcaRows.find((r) => r.failureModeCode === failureModeCode)
      : undefined;
    if (matchedModeRow) {
      score += 26;
      matchReasons.push(`Mode ISO ${failureModeCode}`);
    }

    // Keyword overlap against title, summary, and RCA narrative
    const haystackText = [
      rec.title,
      rec.summary,
      ...rcaRows.map((r) => `${r.comp} ${r.constat} ${r.impact}`),
    ].join(' ');
    const haystackTokens = new Set(extractKeywords(haystackText));

    let keywordHits = 0;
    for (const kw of queryKeywords) {
      if (haystackTokens.has(kw)) {
        keywordHits++;
      }
    }
    if (keywordHits > 0) {
      const kwScore = Math.min(24, keywordHits * 8);
      score += kwScore;
      matchReasons.push(
        `${keywordHits} mot${keywordHits > 1 ? 's' : ''}-clé${keywordHits > 1 ? 's' : ''} commun${keywordHits > 1 ? 's' : ''}`
      );
    }

    if (score < 26) continue;

    const primaryRow = matchedBomRow || matchedModeRow || rcaRows[0];

    // Collect SKUs consumed in RCA or sub-orders for live warehouse check
    const skuSet = new Set<string>();
    for (const row of rcaRows) {
      if (row.sparePartSku) skuSet.add(row.sparePartSku);
    }
    for (const sub of rec.subOrders || []) {
      if (sub.sparePartSku) skuSet.add(sub.sparePartSku);
    }

    const spareStockChecks: HistoricalSpareStockCheck[] = [];
    for (const sku of skuSet) {
      const part = spareMap.get(sku);
      if (part) {
        spareStockChecks.push({
          sku: part.sku,
          name: `${part.groupNoun} ${part.typeModifier}`.trim(),
          stockQty: part.stockQty,
          reorderPoint: part.reorderPoint,
          warehouseBin: part.warehouseBin,
          inStock: part.stockQty > 0,
        });
      }
    }

    matches.push({
      recordId: rec.id,
      refNumber: rec.refNumber,
      date: rec.date,
      machineId: rec.machineId,
      machineCode: recMachine?.code || 'N/A',
      machineFamily: recMachine?.family || '',
      title: rec.title,
      matchScore: Math.min(100, score),
      matchReasons,
      bomNodeTag: primaryRow?.bomNodeTag,
      failureModeCode: primaryRow?.failureModeCode,
      failureCauseCode: primaryRow?.failureCauseCode,
      maintenanceActionCode: primaryRow?.maintenanceActionCode,
      constat: primaryRow?.constat || rec.summary || rec.title,
      actions: rec.actions || '',
      recommendations: rec.recommendations || '',
      spareStockChecks,
    });
  }

  return matches
    .sort((a, b) => {
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return b.date.localeCompare(a.date);
    })
    .slice(0, limit);
}

/**
 * PILLAR 4B — Morning Shift Pulse & Plant Cognition Aggregator
 * Synthesizes Fleet Health Index, Single Top Priority Action, 14-day PM-Stock Conflicts,
 * Bad Actors, and EN 13306 logistic delay waste into one deterministic executive view.
 */
export function computeFleetCognitionSummary(
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>,
  spareParts: ReadonlyArray<SparePartCatalogueItem>,
  todayIso: string
): FleetCognitionSummary {
  const machineMap = new Map<string, Machine>();
  for (const m of machines) machineMap.set(m.id, m);

  const pmSchedule = collectFleetPmSchedule(machines, todayIso);
  const healthByMachineId = new Map<string, MachineHealthReport>();
  const healthList: MachineHealthReport[] = [];

  for (const m of machines) {
    const report = computeMachineHealthIndex(m, records, pmSchedule.items, todayIso);
    healthByMachineId.set(m.id, report);
    healthList.push(report);
  }

  healthList.sort((a, b) => a.score - b.score);

  const fleetHealthScore =
    healthList.length === 0
      ? 100
      : Math.round(
          healthList.reduce((acc, item) => acc + item.score, 0) / healthList.length
        );

  const lowestHealthMachine = healthList[0] || null;
  const pmStockConflicts = detectPmStockConflicts(machines, spareParts, todayIso, 14);
  const badActors = detectBadActors(machines, records);
  const en13306 = computeFleetEn13306Summary(records, machineMap);

  const logisticDelayMinutes =
    en13306.totalLogisticDelayMinutes +
    en13306.totalInternalWorkshopMinutes +
    en13306.totalExternalSubcontractMinutes;
  const logisticDelayFormatted = formatMinutesToDuration(logisticDelayMinutes);
  const logisticDelaySharePercent = en13306.delaySharePercent;

  // Determine the single highest-impact operational priority for this shift
  const topRupture = pmStockConflicts.find((c) => c.severity === 'RUPTURE');
  const firstOverduePm = pmSchedule.items.find(
    (p) => !p.completedToday && p.status === 'OVERDUE'
  );
  const firstQcHold = en13306.activeHolds.find(
    (h) => h.subOrder.status === 'QC_PENDING'
  );
  const firstOpenHold = en13306.activeHolds[0];
  const topBadActor = badActors[0];

  let topPriority: ShiftTopPriority;

  if (topRupture) {
    topPriority = {
      severity: 'critical',
      badge: 'CONFLIT PM ↔ STOCK',
      title: `${topRupture.machineCode} · Rupture ${topRupture.sku}`,
      detail: `Gamme ${topRupture.pmTaskCode} prévue ${
        topRupture.daysUntilDue <= 0
          ? 'immédiatement'
          : `dans ${topRupture.daysUntilDue} j`
      }, mais stock ${topRupture.partName} à ${topRupture.stockQty} (besoin ${topRupture.requiredQty}).`,
      actionLabel: 'Voir Magasin',
      target: { kind: 'spares' },
    };
  } else if (firstOverduePm) {
    topPriority = {
      severity: 'critical',
      badge: 'PRIORITÉ N°1 · PM',
      title: `${firstOverduePm.machine.code} · ${firstOverduePm.pmPlan.title}`,
      detail: firstOverduePm.isMeterBased
        ? `Seuil compteur dépassé (${firstOverduePm.currentMeter}h / ${firstOverduePm.nextDueMeter}h).`
        : `Gamme ${firstOverduePm.pmPlan.taskCode} en retard de ${Math.abs(
            firstOverduePm.daysUntilDue
          )} j.`,
      actionLabel: 'Traiter PM',
      target: { kind: 'preventive' },
    };
  } else if (lowestHealthMachine && lowestHealthMachine.score < 65) {
    const primaryReason =
      lowestHealthMachine.reasons[0]?.label || 'Surveillance rapprochée requise';
    topPriority = {
      severity: lowestHealthMachine.score < 40 ? 'critical' : 'warning',
      badge: `SANTÉ ${lowestHealthMachine.score}/100`,
      title: `${lowestHealthMachine.machineCode} · ${lowestHealthMachine.machineName}`,
      detail: primaryReason,
      actionLabel: 'Ouvrir Dossier',
      target: { kind: 'machine', machineId: lowestHealthMachine.machineId },
    };
  } else if (firstQcHold) {
    topPriority = {
      severity: 'warning',
      badge: 'CONTRÔLE QC REQUIS',
      title: `${firstQcHold.machineCode} · ${firstQcHold.subOrder.code}`,
      detail: `${firstQcHold.subOrder.title} — Valider les essais réception ISO 55000.`,
      actionLabel: 'Valider QC',
      target: { kind: 'record', recordId: firstQcHold.recordId },
    };
  } else if (topBadActor) {
    topPriority = {
      severity: 'warning',
      badge: 'BAD ACTOR ISO 14224',
      title: `${topBadActor.machineCode} · ${topBadActor.bomNodeTag}`,
      detail: topBadActor.summary,
      actionLabel: 'Optimiser PM',
      target: { kind: 'machine', machineId: topBadActor.machineId },
    };
  } else if (firstOpenHold) {
    topPriority = {
      severity: 'warning',
      badge: 'ATTENTE EN 13306',
      title: `${firstOpenHold.machineCode} · ${firstOpenHold.subOrder.code}`,
      detail: `${firstOpenHold.subOrder.title} en suivi logistique.`,
      actionLabel: 'Suivre',
      target: { kind: 'record', recordId: firstOpenHold.recordId },
    };
  } else {
    topPriority = {
      severity: 'nominal',
      badge: 'PARC NOMINAL',
      title: 'Aucune urgence critique détectée',
      detail: `Indice santé parc à ${fleetHealthScore}/100. Poursuivez les rondes préventives programmées.`,
      actionLabel: 'Calendrier PM',
      target: { kind: 'preventive' },
    };
  }

  return {
    fleetHealthScore,
    fleetBand: classifyHealthBand(fleetHealthScore),
    healthByMachineId,
    healthList,
    lowestHealthMachine,
    pmStockConflicts,
    badActors,
    topPriority,
    openHoldsCount: en13306.openHoldsCount,
    logisticDelayMinutes,
    logisticDelayFormatted,
    logisticDelaySharePercent,
  };
}
