/**
 * @module antiGamingKpiEngine
 * @description
 * Anti-Gaming KPI Cross-Validation, True Industrial Backlog (Weeks + Aging + MLD Split),
 * First-Time Fix / Rework Rate, Ghost Failure Detection, PM Yield/Effectiveness, and
 * Multi-Month Rolling Reliability Trend Engine.
 *
 * Industrial Philosophy (Goodhart's Law + EN 13306 + ISO 14224):
 * No single maintenance KPI is trusted in isolation. Every primary KPI is paired with a
 * deterministic counter-metric to expose gaming, patchwork repairs, hidden micro-failures,
 * paper PM ("dusting"), and premature WO closures.
 *
 * Pure domain module — zero React, zero browser storage, zero side-effects.
 */

import { AvailabilityCalculationService } from '../services/AvailabilityCalculationService';
import {
  FACTORY_SHIFT_HOURS_PER_DAY,
  isMachineStoppageFlag,
} from '../corrective/services/CorrectiveCalculationService';
import { filterActiveMachines, getMachineAssetClass, isArchivedMachine } from '../../utils/activeMachines';
import { normalizeDateToYMD } from '../../utils/datePeriodUtils';

export type AnyDomainRecord = Record<string, any>;

export type CrossValidationSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export type CrossValidationAlertCode =
  | 'PATCHWORK_REPAIR_TRAP'
  | 'GHOST_FAILURES_MTBF_INFLATION'
  | 'PAPER_PM_DUSTING_TRAP'
  | 'BACKLOG_OVERLOAD_OR_AGING'
  | 'BACKLOG_MLD_BOTTLENECK'
  | 'BACKLOG_SUSPICIOUS_UNDERFLOW'
  | 'AVAILABILITY_BLIND_SPOT_INFO';

export interface CrossValidationAlert {
  code: CrossValidationAlertCode;
  severity: CrossValidationSeverity;
  primaryKpi: string;
  counterMetric: string;
  titleFr: string;
  evidenceFr: string;
  recommendationFr: string;
  penaltyPoints: number;
}

export interface ReworkIncident {
  machineCode: string;
  organKey: string;
  previousBtRef: string;
  repeatBtRef: string;
  previousDate: string;
  repeatDate: string;
  daysBetween: number;
  failureLabel: string;
}

export interface ReworkAnalytics {
  windowDays: number;
  evaluatedClosuresCount: number;
  reworkCount: number;
  reworkRatePct: number | null;
  firstTimeFixRatePct: number | null;
  incidents: ReworkIncident[];
}

export interface GhostFailureEvent {
  movementId: string;
  codeBon: string;
  date: string;
  machineCode: string;
  ref: string;
  designation: string;
  quantite: number;
  estimatedCost: number;
  technicien: string;
}

export interface GhostFailureAnalytics {
  matchWindowDays: number;
  evaluatedMachineSortiesCount: number;
  ghostFailureCount: number;
  ghostRatePct: number | null;
  ghostEstimatedCost: number;
  events: GhostFailureEvent[];
}

export type PmEffectivenessVerdict =
  | 'EFFECTIVE'
  | 'PAPER_PM_SUSPECTED'
  | 'UNDER_PLANNED'
  | 'INSUFFICIENT_DATA';

export interface PmIntegrityAnalytics {
  pmExecutionsCount: number;
  pmAnomaliesDetectedCount: number;
  pmYieldPct: number | null;
  correctiveCount: number;
  pmToCmRatioPct: number | null;
  verdict: PmEffectivenessVerdict;
}

export interface BacklogAgingBuckets {
  age0to14d: number;
  age15to30d: number;
  age31to60d: number;
  ageOver60d: number;
}

export interface TrueBacklogAnalytics {
  openCorrectiveCount: number;
  duePreventiveCount: number;
  readyCount: number;
  waitingCount: number;
  readyBacklogHours: number;
  waitingBacklogHours: number;
  totalBacklogHours: number;
  activeTechniciansCount: number;
  weeklyCapacityHours: number;
  readyBacklogWeeks: number;
  totalBacklogWeeks: number;
  waitingSharePct: number;
  aging: BacklogAgingBuckets;
  oldestOpenDays: number;
  oldestOpenRef: string | null;
  statusBand: 'OPTIMAL' | 'LOW_UNDERFLOW' | 'HIGH_LOAD' | 'OVERLOADED';
}

export interface RollingMonthReliabilityPoint {
  month: string; // YYYY-MM
  label: string; // e.g. 'Déc 26'
  correctiveCount: number;
  preventiveCount: number;
  downtimeHours: number;
  mtbfHours: number | null;
  mttrHours: number | null;
  availabilityPct: number;
  reworkCount: number;
  ghostFailureCount: number;
  maintenanceCost: number;
}

export type TrendDirection = 'IMPROVING' | 'DEGRADING' | 'STABLE' | 'INSUFFICIENT_DATA';

export interface RollingTrendSummary {
  windowMonths: number;
  points: RollingMonthReliabilityPoint[];
  mtbfTrend: TrendDirection;
  mttrTrend: TrendDirection;
  availabilityTrend: TrendDirection;
  correctiveTrend: TrendDirection;
}

export type IntegrityBand = 'FIABLE' | 'VIGILANCE' | 'BIAIS_DETECTE';

export interface AntiGamingKpiReport {
  scope: 'FACTORY' | 'MACHINE';
  machineCode: string | null;
  referenceDateYmd: string;
  activeMachinesCount: number;
  integrityScore: number; // 0..100 (trustworthiness of the reported KPIs)
  integrityBand: IntegrityBand;
  primarySnapshot: {
    mtbfHours: number | null;
    mttrHours: number;
    availabilityPct: number;
    correctiveCount: number;
    preventiveCount: number;
    totalDowntimeHours: number;
  };
  rework: ReworkAnalytics;
  ghostFailures: GhostFailureAnalytics;
  pmIntegrity: PmIntegrityAnalytics;
  backlog: TrueBacklogAnalytics;
  rollingTrend: RollingTrendSummary;
  alerts: CrossValidationAlert[];
}

export interface ComputeAntiGamingKpiInput {
  machines?: ReadonlyArray<AnyDomainRecord>;
  correctiveInterventions?: ReadonlyArray<AnyDomainRecord>;
  preventiveTasks?: ReadonlyArray<AnyDomainRecord>;
  preventiveExecutions?: ReadonlyArray<AnyDomainRecord>;
  mouvements?: ReadonlyArray<AnyDomainRecord>;
  stockItems?: ReadonlyArray<AnyDomainRecord>;
  technicians?: ReadonlyArray<AnyDomainRecord>;
  sortiesExterne?: ReadonlyArray<AnyDomainRecord>;
  machineCode?: string | null;
  assetClass?: 'ALL' | 'PRODUCTION' | 'SYSTEM_GENERAL';
  referenceDate?: Date | string;
  rollingMonthsCount?: number; // default 6 (supports 6 or 12)
  reworkWindowDays?: number; // default 14
  ghostMatchWindowDays?: number; // default 2
}

const UNAPPROVED_VALIDATION_STATUSES = new Set([
  'PENDING_VALIDATION',
  'NEEDS_CLARIFICATION',
  'REJECTED',
]);

const SHORT_FR_MONTHS = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Jun',
  'Jul',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
];

const ANOMALY_KEYWORDS = [
  'anomalie',
  'fuite',
  'bruit',
  'vibration',
  'chauffe',
  'surchauffe',
  'jeu ',
  'usure',
  'cassé',
  'casse',
  'défaut',
  'defaut',
  'hs',
  'non conforme',
  'nok',
  'à remplacer',
  'a remplacer',
  'critique',
];

function normUpper(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .toUpperCase();
}

function isOfficialRecord(rec: AnyDomainRecord | null | undefined): boolean {
  if (!rec || typeof rec !== 'object') return false;
  const wf = normUpper(rec.statut || rec.status || rec.etat);
  const val = normUpper(rec.validation_status || rec.validationStatus);
  if (wf === 'ANNULE' || wf === 'CANCELLED' || wf === 'REJECTED' || wf === 'EN_ATTENTE_VALIDATION') {
    return false;
  }
  if (UNAPPROVED_VALIDATION_STATUSES.has(val)) return false;
  return true;
}

function isClosedCorrective(ci: AnyDomainRecord): boolean {
  const wf = normUpper(ci.statut || ci.status || ci.etat);
  return (
    wf === 'CLOTURE' ||
    wf === 'CLÔTURÉ' ||
    wf === 'CLOTUREE' ||
    wf === 'FERME' ||
    wf === 'TERMINE' ||
    wf === 'TERMINEE' ||
    normUpper(ci.action_fermee) === 'OUI'
  );
}

function isWaitingCorrective(ci: AnyDomainRecord): boolean {
  const wf = normUpper(ci.statut || ci.status || ci.etat);
  return (
    wf === 'EN_ATTENTE_PDR' ||
    wf === 'EN_ATTENTE_ATELIER' ||
    wf === 'ON_HOLD' ||
    wf === 'SUSPENDU' ||
    wf === 'EN_ATTENTE' ||
    ci.hasOpenWorkshopOrder === true ||
    ci.hasOpenNeedRequest === true
  );
}

function extractMachineCode(rec: AnyDomainRecord | null | undefined): string {
  if (!rec) return '';
  return normUpper(
    rec.code_machine ||
      rec.id_machine_registered ||
      rec.machineCode ||
      rec.id_machine ||
      rec.machine ||
      ''
  );
}

function extractCorrectiveDateYmd(ci: AnyDomainRecord): string {
  return (
    normalizeDateToYMD(
      ci.date_debut ||
        ci.date_demande ||
        ci.demande_date ||
        ci.date ||
        ci.date_cloture ||
        ci.date_fin ||
        ci.created_at
    ) || ''
  );
}

function extractPreventiveExecDateYmd(ex: AnyDomainRecord): string {
  return (
    normalizeDateToYMD(
      ex.executedAt || ex.date_realisation || ex.validated_at || ex.createdAt || ex.created_at
    ) || ''
  );
}

function parseYmdUtcMs(ymd: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return NaN;
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function diffDaysYmd(earlierYmd: string, laterYmd: string): number {
  const a = parseYmdUtcMs(earlierYmd);
  const b = parseYmdUtcMs(laterYmd);
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  return Math.round((b - a) / 86_400_000);
}

function buildMonthListEndingAt(refYmd: string, count: number): string[] {
  const safeCount = Math.max(3, Math.min(12, Math.round(count || 6)));
  const [yStr, mStr] = refYmd.split('-');
  const baseYear = Number(yStr) || new Date().getFullYear();
  const baseMonthIdx = (Number(mStr) || 1) - 1;
  const months: string[] = [];
  for (let offset = safeCount - 1; offset >= 0; offset -= 1) {
    const dt = new Date(Date.UTC(baseYear, baseMonthIdx - offset, 1));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    months.push(`${y}-${m}`);
  }
  return months;
}

function formatMonthLabelFr(ym: string): string {
  const [yStr, mStr] = ym.split('-');
  const mIdx = Math.max(0, Math.min(11, (Number(mStr) || 1) - 1));
  return `${SHORT_FR_MONTHS[mIdx]} ${String(yStr || '').slice(-2)}`;
}

function resolveOrganOrFaultKey(ci: AnyDomainRecord): { key: string; label: string } {
  const organ = String(ci.nom_composant || ci.id_composant || ci.organe || '').trim();
  const sub = normUpper(ci.subsystem_code);
  const mode = normUpper(ci.failure_mode_code);
  if (organ) {
    return {
      key: `ORGAN::${organ.toUpperCase()}`,
      label: organ,
    };
  }
  if (sub && mode) {
    return {
      key: `ISO::${sub}::${mode}`,
      label: `${sub} / ${mode}`,
    };
  }
  if (sub) {
    return {
      key: `SUB::${sub}`,
      label: sub,
    };
  }
  const typePanne = normUpper(ci.type_panne || ci.categorie_panne);
  if (typePanne) {
    return {
      key: `TYPE::${typePanne}`,
      label: String(ci.type_panne || ci.categorie_panne).trim(),
    };
  }
  const rawAnomaly = String(ci.anomalie || ci.panne || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9àâçéèêëîïôûùüÿñæœ\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .split(' ')
    .filter((w) => w.length >= 4)
    .slice(0, 3)
    .sort((a, b) => a.localeCompare(b))
    .join('_');
  if (rawAnomaly) {
    return {
      key: `TXT::${rawAnomaly.toUpperCase()}`,
      label: String(ci.anomalie || ci.panne || 'Anomalie').trim().slice(0, 48),
    };
  }
  return {
    key: 'GENERAL_MACHINE',
    label: 'Défaillance générale',
  };
}

function detectPreventiveExecutionAnomaly(ex: AnyDomainRecord): boolean {
  if (ex.hasAnomaly === true || ex.anomalie_detectee === true) return true;
  if (typeof ex.generated_di_id === 'string' && ex.generated_di_id.trim().length > 0) return true;
  const roundSt = normUpper(ex.roundStatus || ex.etat_ronde || ex.status);
  if (roundSt === 'ANOMALIE' || roundSt === 'NOK' || roundSt === 'NON_CONFORME' || roundSt === 'PARTIAL') {
    return true;
  }
  const text = `${ex.notes || ''} ${ex.observations || ''} ${ex.followUpDiAnomalie || ''}`.toLowerCase();
  if (!text.trim()) return false;
  return ANOMALY_KEYWORDS.some((kw) => text.includes(kw));
}

function estimateOpenCorrectiveHours(ci: AnyDomainRecord): number {
  const estMins = Number(ci.duree_prevue_mins ?? ci.temps_intervention_mins ?? 0);
  if (Number.isFinite(estMins) && estMins >= 15) {
    return Number((estMins / 60).toFixed(2));
  }
  const wf = normUpper(ci.statut || ci.status || ci.etat);
  const prio = normUpper(ci.priorite || ci.urgence);
  if (prio === 'URGENTE' || prio === 'CRITIQUE' || prio === 'HAUTE') return 2.5;
  if (wf === 'DEMANDE' || wf === 'DI') return 1.0;
  return 1.5;
}

function estimatePreventiveTaskHours(task: AnyDomainRecord): number {
  const raw = Number(
    String(task.duree_estimee_min ?? task.duree_estimee ?? '').replace(/[^\d.]/g, '')
  );
  if (Number.isFinite(raw) && raw >= 10) {
    return Number((raw / 60).toFixed(2));
  }
  return 0.75; // 45 min standard PM baseline
}

function computeHalfWindowTrend(
  values: Array<number | null>,
  higherIsBetter: boolean
): TrendDirection {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length < 2) return 'INSUFFICIENT_DATA';
  const split = Math.floor(valid.length / 2);
  const earlier = valid.slice(0, split);
  const recent = valid.slice(split);
  if (earlier.length === 0 || recent.length === 0) return 'INSUFFICIENT_DATA';
  const avgEarlier = earlier.reduce((s, v) => s + v, 0) / earlier.length;
  const avgRecent = recent.reduce((s, v) => s + v, 0) / recent.length;
  const baseline = Math.max(Math.abs(avgEarlier), 0.1);
  const relDiff = (avgRecent - avgEarlier) / baseline;
  if (Math.abs(relDiff) < 0.08) return 'STABLE';
  const wentUp = avgRecent > avgEarlier;
  return (higherIsBetter ? wentUp : !wentUp) ? 'IMPROVING' : 'DEGRADING';
}

function resolveCorrectiveEstimatedCost(
  ci: AnyDomainRecord,
  stockPriceMap: Map<string, number>
): number {
  const explicit = Number(ci.cout_total ?? ci.cout_pdr ?? ci.pdr_cost ?? 0);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  let total = Number(ci.cout_atelier || 0) || 0;
  if (Array.isArray(ci.pieces_utilisees)) {
    for (const p of ci.pieces_utilisees) {
      const ref = normUpper(p?.ref || p?.code_article);
      const qty = Number(p?.quantite ?? p?.qty ?? p?.qte ?? 0) || 0;
      const price = Number(p?.prix_unitaire ?? p?.prix ?? 0) || (ref ? stockPriceMap.get(ref) || 0 : 0);
      if (qty > 0 && price > 0) total += qty * price;
    }
  }
  return Number(total.toFixed(2));
}

/**
 * Computes the complete Anti-Gaming KPI Cross-Validation report for either the factory
 * (or filtered asset class) or a single machine (`machineCode`).
 */
export function computeAntiGamingKpiReport(
  input: ComputeAntiGamingKpiInput
): AntiGamingKpiReport {
  const {
    machines = [],
    correctiveInterventions = [],
    preventiveTasks = [],
    preventiveExecutions = [],
    mouvements = [],
    stockItems = [],
    technicians = [],
    machineCode: rawMachineCode = null,
    assetClass = 'ALL',
    referenceDate = new Date(),
    rollingMonthsCount = 6,
    reworkWindowDays = 14,
    ghostMatchWindowDays = 2,
  } = input || {};

  const refDateObj =
    referenceDate instanceof Date
      ? referenceDate
      : typeof referenceDate === 'string' && referenceDate
        ? new Date(referenceDate)
        : new Date();
  const safeRefDate = Number.isNaN(refDateObj.getTime()) ? new Date() : refDateObj;
  const referenceDateYmd = safeRefDate.toISOString().slice(0, 10);

  const targetMachineUpper = rawMachineCode ? normUpper(rawMachineCode) : null;
  const scope: 'FACTORY' | 'MACHINE' = targetMachineUpper ? 'MACHINE' : 'FACTORY';

  // Active machines in scope
  const activeAllMachines = filterActiveMachines(machines as AnyDomainRecord[]);
  const activeMachinesMap = new Map<string, AnyDomainRecord>();
  const scopedMachines: AnyDomainRecord[] = [];

  for (const m of activeAllMachines) {
    const code = normUpper(m.id_machine_registered || m.code || m.id_machine || m.id);
    if (!code) continue;
    activeMachinesMap.set(code, m);
    if (targetMachineUpper) {
      if (code === targetMachineUpper) scopedMachines.push(m);
    } else if (assetClass === 'ALL' || getMachineAssetClass(m) === assetClass) {
      scopedMachines.push(m);
    }
  }

  const scopedMachineCodes = new Set(
    scopedMachines.map((m) => normUpper(m.id_machine_registered || m.code || m.id_machine || m.id))
  );

  const matchesScopeMachine = (code: string, rec?: AnyDomainRecord): boolean => {
    if (targetMachineUpper) {
      return code === targetMachineUpper;
    }
    if (assetClass === 'ALL') return true;
    if (code && scopedMachineCodes.has(code)) return true;
    if (rec?.asset_class) {
      return normUpper(rec.asset_class) === assetClass;
    }
    return scopedMachineCodes.size === 0;
  };

  // Price lookup map for ghost cost estimation
  const stockPriceMap = new Map<string, number>();
  for (const s of stockItems) {
    const ref = normUpper(s?.ref || s?.code_article || s?.code);
    const price = Number(s?.prixUnitaire ?? s?.prix_unitaire ?? s?.prix ?? s?.unitPrice ?? 0) || 0;
    if (ref && price > 0) stockPriceMap.set(ref, price);
  }

  // Filter official collections in scope
  const officialCorrective = correctiveInterventions.filter((ci) => {
    if (!isOfficialRecord(ci)) return false;
    const code = extractMachineCode(ci);
    return matchesScopeMachine(code, ci);
  });

  const officialPreventiveExecs = preventiveExecutions.filter((ex) => {
    if (!isOfficialRecord(ex)) return false;
    if (normUpper(ex.status) === 'SKIPPED') return false;
    const code = extractMachineCode(ex);
    return matchesScopeMachine(code, ex);
  });

  const scopedPreventiveTasks = preventiveTasks.filter((t) => {
    if (!t || typeof t !== 'object') return false;
    if (t.active === false || t.is_active === false || t.actif === false) return false;
    const st = normUpper(t.statut || t.status);
    if (st === 'SUSPENDUE' || st === 'ARCHIVEE' || st === 'ARCHIVE') return false;
    const code = extractMachineCode(t);
    return matchesScopeMachine(code, t);
  });

  // =========================================================================
  // 1. REWORK / FIRST-TIME FIX RATE (Counter-metric to MTTR)
  // =========================================================================
  const closedCorrectiveSorted = officialCorrective
    .filter((ci) => isClosedCorrective(ci))
    .map((ci) => {
      const code = extractMachineCode(ci) || 'GLOBAL';
      const dateYmd = extractCorrectiveDateYmd(ci);
      const { key, label } = resolveOrganOrFaultKey(ci);
      return {
        ci,
        code,
        dateYmd,
        organKey: key,
        organLabel: label,
        ref: String(ci.num_bt || ci.id || 'BT').trim(),
      };
    })
    .filter((item) => Boolean(item.dateYmd))
    .sort((a, b) => a.dateYmd.localeCompare(b.dateYmd));

  const reworkIncidents: ReworkIncident[] = [];
  const reworkMonthBuckets = new Map<string, number>();
  const lastByMachineOrgan = new Map<
    string,
    { dateYmd: string; ref: string; organLabel: string }
  >();

  for (const item of closedCorrectiveSorted) {
    const groupKey = `${item.code}::${item.organKey}`;
    const prev = lastByMachineOrgan.get(groupKey);
    if (prev) {
      const gap = diffDaysYmd(prev.dateYmd, item.dateYmd);
      if (Number.isFinite(gap) && gap >= 0 && gap <= reworkWindowDays) {
        reworkIncidents.push({
          machineCode: item.code,
          organKey: item.organLabel,
          previousBtRef: prev.ref,
          repeatBtRef: item.ref,
          previousDate: prev.dateYmd,
          repeatDate: item.dateYmd,
          daysBetween: gap,
          failureLabel: String(item.ci.anomalie || item.organLabel).trim(),
        });
        const ym = item.dateYmd.slice(0, 7);
        reworkMonthBuckets.set(ym, (reworkMonthBuckets.get(ym) || 0) + 1);
      }
    }
    lastByMachineOrgan.set(groupKey, {
      dateYmd: item.dateYmd,
      ref: item.ref,
      organLabel: item.organLabel,
    });
  }

  reworkIncidents.sort((a, b) => a.daysBetween - b.daysBetween || b.repeatDate.localeCompare(a.repeatDate));

  const evaluatedClosuresCount = closedCorrectiveSorted.length;
  const reworkCount = reworkIncidents.length;
  const reworkRatePct =
    evaluatedClosuresCount > 0
      ? Number(((reworkCount / evaluatedClosuresCount) * 100).toFixed(1))
      : null;
  const firstTimeFixRatePct =
    reworkRatePct !== null ? Number(Math.max(0, 100 - reworkRatePct).toFixed(1)) : null;

  const rework: ReworkAnalytics = {
    windowDays: reworkWindowDays,
    evaluatedClosuresCount,
    reworkCount,
    reworkRatePct,
    firstTimeFixRatePct,
    incidents: reworkIncidents,
  };

  // =========================================================================
  // 2. GHOST FAILURE DETECTOR (Counter-metric to MTBF)
  // =========================================================================
  // Build index of official maintenance event dates per machine (BT + PM)
  const maintenanceDatesByMachine = new Map<string, string[]>();
  const knownBtRefs = new Set<string>();

  for (const ci of officialCorrective) {
    const code = extractMachineCode(ci);
    const ymd = extractCorrectiveDateYmd(ci);
    if (ci.num_bt) knownBtRefs.add(normUpper(ci.num_bt));
    if (ci.id) knownBtRefs.add(normUpper(ci.id));
    if (code && ymd) {
      const list = maintenanceDatesByMachine.get(code) || [];
      list.push(ymd);
      maintenanceDatesByMachine.set(code, list);
    }
  }
  for (const ex of officialPreventiveExecs) {
    const code = extractMachineCode(ex);
    const ymd = extractPreventiveExecDateYmd(ex);
    if (code && ymd) {
      const list = maintenanceDatesByMachine.get(code) || [];
      list.push(ymd);
      maintenanceDatesByMachine.set(code, list);
    }
  }

  const ghostEvents: GhostFailureEvent[] = [];
  const ghostMonthBuckets = new Map<string, number>();
  let evaluatedMachineSortiesCount = 0;
  let ghostEstimatedCost = 0;

  for (const mov of mouvements) {
    if (!isOfficialRecord(mov)) continue;
    const movType = normUpper(mov.type);
    if (!movType.startsWith('SORTIE') || movType.includes('EXTERNE')) continue;

    const actionId = normUpper(mov.action_id);
    if (
      actionId === 'PREVENTIVE' ||
      actionId === 'REAPPRO' ||
      actionId === 'RETOUR' ||
      actionId === 'INVENTAIRE' ||
      actionId === 'AMELIORATIVE'
    ) {
      continue;
    }

    const code = extractMachineCode(mov);
    if (!code || !matchesScopeMachine(code, mov)) continue;

    const movYmd = normalizeDateToYMD(mov.date || mov.created_at);
    if (!movYmd) continue;

    evaluatedMachineSortiesCount += 1;

    // Check explicit BT reference link in code_bon / commentaire / num_bt
    const linkedRef = normUpper(mov.num_bt || mov.bt_ref || '');
    const commentUpper = normUpper(mov.commentaire || '');
    const hasExplicitBtMatch =
      (linkedRef && knownBtRefs.has(linkedRef)) ||
      Array.from(knownBtRefs).some((btRef) => btRef.length >= 5 && commentUpper.includes(btRef));

    if (hasExplicitBtMatch) continue;

    const machineDates = maintenanceDatesByMachine.get(code) || [];
    const hasDateWindowMatch = machineDates.some((d) => {
      const gap = Math.abs(diffDaysYmd(d, movYmd));
      return Number.isFinite(gap) && gap <= ghostMatchWindowDays;
    });

    if (!hasDateWindowMatch) {
      const ref = String(mov.ref || mov.code_article || 'PDR').trim();
      const qty = Math.max(0, Number(mov.quantite) || 0);
      const unitPrice =
        Number(mov.prix_unitaire ?? mov.prix ?? 0) || stockPriceMap.get(normUpper(ref)) || 0;
      const cost = Number(mov.cout_total || qty * unitPrice || 0);
      ghostEstimatedCost += cost;

      ghostEvents.push({
        movementId: String(mov.id || mov.code_bon || `${code}-${movYmd}`),
        codeBon: String(mov.code_bon || mov.num_bon_saisi_par_tech || 'BS').trim(),
        date: movYmd,
        machineCode: code,
        ref,
        designation: String(mov.designation || ref).trim(),
        quantite: qty,
        estimatedCost: Number(cost.toFixed(2)),
        technicien: String(mov.technicien || mov.intervenant || '—').trim(),
      });

      const ym = movYmd.slice(0, 7);
      ghostMonthBuckets.set(ym, (ghostMonthBuckets.get(ym) || 0) + 1);
    }
  }

  ghostEvents.sort((a, b) => b.date.localeCompare(a.date));

  const ghostFailureCount = ghostEvents.length;
  const ghostRatePct =
    evaluatedMachineSortiesCount > 0
      ? Number(((ghostFailureCount / evaluatedMachineSortiesCount) * 100).toFixed(1))
      : null;

  const ghostFailures: GhostFailureAnalytics = {
    matchWindowDays: ghostMatchWindowDays,
    evaluatedMachineSortiesCount,
    ghostFailureCount,
    ghostRatePct,
    ghostEstimatedCost: Number(ghostEstimatedCost.toFixed(2)),
    events: ghostEvents,
  };

  // =========================================================================
  // 3. PM YIELD & EFFECTIVENESS (Counter-metric to Preventive Rate)
  // =========================================================================
  const pmExecutionsCount = officialPreventiveExecs.length;
  const pmAnomaliesDetectedCount = officialPreventiveExecs.filter(detectPreventiveExecutionAnomaly).length;
  const pmYieldPct =
    pmExecutionsCount > 0
      ? Number(((pmAnomaliesDetectedCount / pmExecutionsCount) * 100).toFixed(1))
      : null;
  const correctiveTotalCount = officialCorrective.length;
  const totalMaintOps = pmExecutionsCount + correctiveTotalCount;
  const pmToCmRatioPct =
    totalMaintOps > 0 ? Number(((pmExecutionsCount / totalMaintOps) * 100).toFixed(1)) : null;

  let pmVerdict: PmEffectivenessVerdict = 'INSUFFICIENT_DATA';
  if (pmExecutionsCount >= 6 && pmAnomaliesDetectedCount === 0 && correctiveTotalCount >= 3) {
    pmVerdict = 'PAPER_PM_SUSPECTED';
  } else if (totalMaintOps >= 4 && (pmToCmRatioPct ?? 0) < 35) {
    pmVerdict = 'UNDER_PLANNED';
  } else if (pmExecutionsCount >= 2) {
    pmVerdict = 'EFFECTIVE';
  }

  const pmIntegrity: PmIntegrityAnalytics = {
    pmExecutionsCount,
    pmAnomaliesDetectedCount,
    pmYieldPct,
    correctiveCount: correctiveTotalCount,
    pmToCmRatioPct,
    verdict: pmVerdict,
  };

  // =========================================================================
  // 4. TRUE INDUSTRIAL BACKLOG (Weeks + Ready vs Waiting + Aging Buckets)
  // =========================================================================
  const openCorrectiveList = officialCorrective.filter((ci) => !isClosedCorrective(ci));
  const duePreventiveList = scopedPreventiveTasks.filter((t) => {
    const etat = normUpper(t.etat);
    if (etat === 'FAIT' || etat === 'EFFECTUE' || etat === 'EFFECTUÉ') return false;
    const due = normalizeDateToYMD(
      t.prochaine_echeance || t.date_echeance || t.nextDueDate || t.date_prevue
    );
    // Include tasks due today or overdue, or within the next 7 days
    if (!due) return true;
    const delta = diffDaysYmd(referenceDateYmd, due);
    return Number.isNaN(delta) || delta <= 7;
  });

  let readyCount = 0;
  let waitingCount = 0;
  let readyBacklogHours = 0;
  let waitingBacklogHours = 0;
  const aging: BacklogAgingBuckets = {
    age0to14d: 0,
    age15to30d: 0,
    age31to60d: 0,
    ageOver60d: 0,
  };
  let oldestOpenDays = 0;
  let oldestOpenRef: string | null = null;

  const recordAging = (ymd: string, refLabel: string) => {
    const age = ymd ? Math.max(0, diffDaysYmd(ymd, referenceDateYmd)) : 0;
    const safeAge = Number.isFinite(age) ? age : 0;
    if (safeAge <= 14) aging.age0to14d += 1;
    else if (safeAge <= 30) aging.age15to30d += 1;
    else if (safeAge <= 60) aging.age31to60d += 1;
    else aging.ageOver60d += 1;

    if (safeAge > oldestOpenDays) {
      oldestOpenDays = safeAge;
      oldestOpenRef = refLabel;
    }
  };

  for (const ci of openCorrectiveList) {
    const hrs = estimateOpenCorrectiveHours(ci);
    const waiting = isWaitingCorrective(ci);
    if (waiting) {
      waitingCount += 1;
      waitingBacklogHours += hrs;
    } else {
      readyCount += 1;
      readyBacklogHours += hrs;
    }
    const createdYmd = extractCorrectiveDateYmd(ci);
    recordAging(createdYmd, String(ci.num_bt || ci.id || 'BT').trim());
  }

  for (const pm of duePreventiveList) {
    const hrs = estimatePreventiveTaskHours(pm);
    readyCount += 1;
    readyBacklogHours += hrs;
    const dueYmd =
      normalizeDateToYMD(
        pm.prochaine_echeance || pm.date_echeance || pm.nextDueDate || pm.date_prevue
      ) || referenceDateYmd;
    recordAging(dueYmd, String(pm.code || pm.code_tache || pm.id || 'PM').trim());
  }

  const activeTechList = technicians.filter((tech) => {
    if (!tech || typeof tech !== 'object') return false;
    if (tech.is_active === false || tech.actif === false || tech.active === false) return false;
    const st = normUpper(tech.statut || tech.status);
    return !st.startsWith('ARCHIV');
  });

  // Standard 5-day weekly capacity (default 40h/tech, minimum 1 solo operator = 40h/week)
  const activeTechniciansCount = Math.max(1, activeTechList.length);
  const weeklyCapacityHours =
    activeTechList.length > 0
      ? Number(
          activeTechList
            .reduce((sum, tech) => {
              const dailyMins = Number(
                tech.capacite_journaliere_min ?? tech.shift_capacity_min ?? 480
              );
              const safeDailyHrs = Number.isFinite(dailyMins) && dailyMins >= 60 ? dailyMins / 60 : 8;
              return sum + safeDailyHrs * 5;
            }, 0)
            .toFixed(1)
        )
      : 40;

  const totalBacklogHours = Number((readyBacklogHours + waitingBacklogHours).toFixed(1));
  const readyBacklogWeeks = Number((readyBacklogHours / Math.max(1, weeklyCapacityHours)).toFixed(2));
  const totalBacklogWeeks = Number((totalBacklogHours / Math.max(1, weeklyCapacityHours)).toFixed(2));
  const waitingSharePct =
    totalBacklogHours > 0 ? Math.round((waitingBacklogHours / totalBacklogHours) * 100) : 0;

  let statusBand: TrueBacklogAnalytics['statusBand'] = 'OPTIMAL';
  if (totalBacklogWeeks > 6 || aging.ageOver60d >= 3) {
    statusBand = 'OVERLOADED';
  } else if (totalBacklogWeeks > 4 || aging.ageOver60d > 0) {
    statusBand = 'HIGH_LOAD';
  } else if (totalBacklogWeeks < 0.25 && (reworkCount > 0 || ghostFailureCount > 0)) {
    statusBand = 'LOW_UNDERFLOW';
  }

  const backlog: TrueBacklogAnalytics = {
    openCorrectiveCount: openCorrectiveList.length,
    duePreventiveCount: duePreventiveList.length,
    readyCount,
    waitingCount,
    readyBacklogHours: Number(readyBacklogHours.toFixed(1)),
    waitingBacklogHours: Number(waitingBacklogHours.toFixed(1)),
    totalBacklogHours,
    activeTechniciansCount,
    weeklyCapacityHours,
    readyBacklogWeeks,
    totalBacklogWeeks,
    waitingSharePct,
    aging,
    oldestOpenDays,
    oldestOpenRef,
    statusBand,
  };

  // =========================================================================
  // 5. MULTI-MONTH ROLLING RELIABILITY TREND (6 or 12 months)
  // =========================================================================
  const monthKeys = buildMonthListEndingAt(referenceDateYmd, rollingMonthsCount);
  const machinesForScheduledBase = Math.max(1, scopedMachines.length);
  const monthlyScheduledBaseHours = Math.round(
    machinesForScheduledBase * 26 * FACTORY_SHIFT_HOURS_PER_DAY
  );

  const rollingPoints: RollingMonthReliabilityPoint[] = monthKeys.map((ym) => {
    const monthCorrective = officialCorrective.filter((ci) =>
      extractCorrectiveDateYmd(ci).startsWith(ym)
    );
    const monthPreventive = officialPreventiveExecs.filter((ex) =>
      extractPreventiveExecDateYmd(ex).startsWith(ym)
    );

    let monthDowntimeMins = 0;
    let monthCost = 0;
    let failureCount = 0;

    for (const ci of monthCorrective) {
      const wf = normUpper(ci.statut || ci.status || ci.etat);
      const isStop =
        isMachineStoppageFlag(ci) ||
        typeof ci.downtimeHours === 'number' ||
        Number(ci.temps_arret_minutes) > 0 ||
        Boolean(ci.temps_arret);
      if (!(wf === 'DEMANDE' && !isStop)) {
        failureCount += 1;
      }
      monthDowntimeMins += AvailabilityCalculationService.getDowntimeMinutes(ci);
      monthCost += resolveCorrectiveEstimatedCost(ci, stockPriceMap);
    }

    for (const ex of monthPreventive) {
      monthCost += Number(ex.totalCost ?? ex.sparesCost ?? 0) || 0;
    }

    const downtimeHours = Number((monthDowntimeMins / 60).toFixed(1));
    const netOperating = Math.max(0, monthlyScheduledBaseHours - downtimeHours);
    const mtbfHours =
      failureCount > 0 ? Number((netOperating / failureCount).toFixed(1)) : null;
    const rawMttr = AvailabilityCalculationService.calculateMTTR(monthCorrective);
    const mttrHours = rawMttr > 0 ? rawMttr : null;
    const availabilityPct = Number(
      Math.max(
        0,
        Math.min(100, ((monthlyScheduledBaseHours - downtimeHours) / Math.max(1, monthlyScheduledBaseHours)) * 100)
      ).toFixed(1)
    );

    return {
      month: ym,
      label: formatMonthLabelFr(ym),
      correctiveCount: monthCorrective.length,
      preventiveCount: monthPreventive.length,
      downtimeHours,
      mtbfHours,
      mttrHours,
      availabilityPct,
      reworkCount: reworkMonthBuckets.get(ym) || 0,
      ghostFailureCount: ghostMonthBuckets.get(ym) || 0,
      maintenanceCost: Number(monthCost.toFixed(0)),
    };
  });

  const rollingTrend: RollingTrendSummary = {
    windowMonths: monthKeys.length,
    points: rollingPoints,
    mtbfTrend: computeHalfWindowTrend(
      rollingPoints.map((p) => p.mtbfHours),
      true
    ),
    mttrTrend: computeHalfWindowTrend(
      rollingPoints.map((p) => p.mttrHours),
      false
    ),
    availabilityTrend: computeHalfWindowTrend(
      rollingPoints.map((p) => p.availabilityPct),
      true
    ),
    correctiveTrend: computeHalfWindowTrend(
      rollingPoints.map((p) => p.correctiveCount),
      false
    ),
  };

  // =========================================================================
  // 6. PRIMARY SNAPSHOT OVER FULL ROLLING WINDOW
  // =========================================================================
  const totalScheduledWindowHours = monthlyScheduledBaseHours * monthKeys.length;
  const totalDowntimeHours = Number(
    (
      officialCorrective.reduce(
        (sum, ci) => sum + AvailabilityCalculationService.getDowntimeMinutes(ci),
        0
      ) / 60
    ).toFixed(1)
  );
  const primaryMttr = AvailabilityCalculationService.calculateMTTR(officialCorrective);
  const primaryMtbfRaw =
    officialCorrective.length > 0
      ? AvailabilityCalculationService.calculateMTBF(officialCorrective, totalScheduledWindowHours)
      : null;
  const primaryAvailability = AvailabilityCalculationService.calculateAvailability(
    officialCorrective,
    totalScheduledWindowHours
  );

  // =========================================================================
  // 7. CROSS-VALIDATION CONTRADICTION ENGINE ("ANTI-GAMING BRAIN")
  // =========================================================================
  const alerts: CrossValidationAlert[] = [];

  // Rule A: Patchwork / "Scotch" Repair Trap (Low MTTR or improving MTTR paired with high Rework / degrading MTBF)
  const patchworkTriggered =
    (reworkRatePct !== null && reworkRatePct >= 20) ||
    (reworkCount >= 2 && primaryMttr > 0 && primaryMttr <= 2.5) ||
    (rollingTrend.mttrTrend === 'IMPROVING' &&
      rollingTrend.mtbfTrend === 'DEGRADING' &&
      reworkCount >= 1);

  if (patchworkTriggered) {
    const severe = (reworkRatePct ?? 0) >= 35 || reworkCount >= 3;
    alerts.push({
      code: 'PATCHWORK_REPAIR_TRAP',
      severity: severe ? 'CRITICAL' : 'WARNING',
      primaryKpi: `MTTR (${primaryMttr.toFixed(1)}h)`,
      counterMetric: `Rework ${reworkRatePct ?? 0}% / FTFR ${firstTimeFixRatePct ?? 100}%`,
      titleFr: 'Suspicion de dépannages rapides superficiels (« effet scotch »)',
      evidenceFr: `${reworkCount} récidive(s) détectée(s) sur un même organe/sous-système en ≤ ${reworkWindowDays} jours (FTFR = ${firstTimeFixRatePct ?? 100}%). Un MTTR court masque des réparations non définitives.`,
      recommendationFr:
        'Exiger une analyse RCA ISO 14224 complète avant clôture sur les organes récurrents et auditer la qualité de remise en état.',
      penaltyPoints: severe ? 28 : 16,
    });
  }

  // Rule B: Ghost Failures / Hidden Micro-Breakdowns inflating MTBF
  if (ghostFailureCount >= 2 || (ghostRatePct !== null && ghostRatePct >= 25 && ghostFailureCount >= 1)) {
    const severe = ghostFailureCount >= 4 || (ghostRatePct ?? 0) >= 40;
    alerts.push({
      code: 'GHOST_FAILURES_MTBF_INFLATION',
      severity: severe ? 'CRITICAL' : 'WARNING',
      primaryKpi: `MTBF (${primaryMtbfRaw !== null ? `${primaryMtbfRaw}h` : '—'})`,
      counterMetric: `${ghostFailureCount} sortie(s) PDR sans BT/PM (${ghostRatePct ?? 0}%)`,
      titleFr: 'Pannes fantômes détectées : risque de MTBF artificiellement gonflé',
      evidenceFr: `${ghostFailureCount} sortie(s) de pièces de rechange sur machine (${ghostRatePct ?? 0}% des sorties machine) n’ont aucun BT correctif ni exécution PM associé dans une fenêtre de ±${ghostMatchWindowDays}j.`,
      recommendationFr:
        'Imposer le lien obligatoire vers un BT ou une gamme PM lors de toute sortie PDR sur équipement afin de révéler les micro-pannes cachées.',
      penaltyPoints: severe ? 25 : 14,
    });
  }

  // Rule C: Paper PM / "Dusting" Trap
  if (pmVerdict === 'PAPER_PM_SUSPECTED') {
    alerts.push({
      code: 'PAPER_PM_DUSTING_TRAP',
      severity: 'WARNING',
      primaryKpi: `Ratio Préventif (${pmToCmRatioPct ?? 0}%)`,
      counterMetric: `PM Yield 0% (${pmExecutionsCount} PM / 0 anomalie vs ${correctiveTotalCount} pannes)`,
      titleFr: 'Préventif potentiellement cosmétique (« effet dépoussiérage »)',
      evidenceFr: `${pmExecutionsCount} exécutions préventives validées avec 0 anomalie détectée (PM Yield = 0%), tandis que ${correctiveTotalCount} pannes correctives persistent sur le même périmètre.`,
      recommendationFr:
        'Auditer le contenu technique des gammes PM : remplacer les contrôles visuels génériques par des mesures conditionnelles (CBM : température, vibration, jeu, isolement).',
      penaltyPoints: 18,
    });
  }

  // Rule D: Backlog Overload, Aging > 60d, or EN 13306 MLD Bottleneck
  if (backlog.statusBand === 'OVERLOADED' || backlog.statusBand === 'HIGH_LOAD') {
    const isCritical = backlog.statusBand === 'OVERLOADED';
    alerts.push({
      code: 'BACKLOG_OVERLOAD_OR_AGING',
      severity: isCritical ? 'CRITICAL' : 'WARNING',
      primaryKpi: `Backlog (${backlog.totalBacklogWeeks} sem.)`,
      counterMetric: `Âge max ${backlog.oldestOpenDays}j (${backlog.aging.ageOver60d} > 60j)`,
      titleFr: isCritical
        ? 'Surcharge critique du Backlog de maintenance'
        : 'Dérive ou vieillissement du Backlog (> 4 sem. ou > 60j)',
      evidenceFr: `${backlog.totalBacklogHours}h de travaux ouverts (${backlog.totalBacklogWeeks} semaines pour ${backlog.weeklyCapacityHours}h/sem. de capacité). Plus ancien dossier : ${backlog.oldestOpenRef || '—'} (${backlog.oldestOpenDays}j).`,
      recommendationFr:
        'Prioriser le carnet par criticité machine (Classe A), arbitrer les travaux obsolètes et renforcer la capacité ou sous-traitance sur les dossiers > 60 jours.',
      penaltyPoints: isCritical ? 20 : 10,
    });
  }

  if (backlog.waitingBacklogHours > 0 && backlog.waitingSharePct >= 50) {
    alerts.push({
      code: 'BACKLOG_MLD_BOTTLENECK',
      severity: 'WARNING',
      primaryKpi: `Backlog en attente (${backlog.waitingSharePct}%)`,
      counterMetric: `Ready ${backlog.readyBacklogHours}h vs Waiting ${backlog.waitingBacklogHours}h`,
      titleFr: 'Goulot logistique EN 13306 (MLD) : le retard n’est pas dû aux techniciens',
      evidenceFr: `${backlog.waitingSharePct}% du Backlog (${backlog.waitingBacklogHours}h / ${backlog.totalBacklogHours}h) est bloqué en attente PDR, atelier ou sous-traitance.`,
      recommendationFr:
        'Accélérer les demandes d’achat (BES/PO) et réceptions atelier : augmenter les effectifs techniciens ne réduira pas ce Backlog.',
      penaltyPoints: 8,
    });
  }

  // Rule E: Suspicious Backlog Underflow paired with Rework/Ghost failures (Premature closure suspicion)
  if (backlog.statusBand === 'LOW_UNDERFLOW') {
    alerts.push({
      code: 'BACKLOG_SUSPICIOUS_UNDERFLOW',
      severity: 'WARNING',
      primaryKpi: `Backlog (${backlog.totalBacklogWeeks} sem.)`,
      counterMetric: `${reworkCount} récidive(s) & ${ghostFailureCount} panne(s) fantôme(s)`,
      titleFr: 'Backlog anormalement bas : risque de clôtures prématurées',
      evidenceFr: `Le carnet ouvert est inférieur à 0.25 semaine alors que le système détecte ${reworkCount} récidive(s) rapide(s) et ${ghostFailureCount} consommation(s) PDR non tracée(s).`,
      recommendationFr:
        'Vérifier les clôtures récentes dans le Centre de Validation (Maker-Checker) avant de conclure à une baisse réelle de la charge.',
      penaltyPoints: 12,
    });
  }

  // Rule F: Transparent EN 13306 Availability vs OEE boundary info
  if (primaryAvailability >= 95 && (officialCorrective.length > 0 || reworkCount > 0)) {
    alerts.push({
      code: 'AVAILABILITY_BLIND_SPOT_INFO',
      severity: 'INFO',
      primaryKpi: `Disponibilité Technique (${primaryAvailability}%)`,
      counterMetric: 'Périmètre EN 13306 ≠ TRS/OEE Production',
      titleFr: 'Rappel de contexte industriel : Disponibilité ≠ Performance/Qualité (TRS)',
      evidenceFr: `Une disponibilité technique de ${primaryAvailability}% valide l’absence d’arrêts longs, mais ne mesure ni les ralentissements cadence ni les rebuts qualité.`,
      recommendationFr:
        'Croiser cette disponibilité avec les micro-arrêts et les coûts d’arrêt machine (TCO/BER) avant toute décision d’investissement.',
      penaltyPoints: 0,
    });
  }

  // Sort alerts by severity (CRITICAL -> WARNING -> INFO)
  const sevOrder: Record<CrossValidationSeverity, number> = {
    CRITICAL: 0,
    WARNING: 1,
    INFO: 2,
  };
  alerts.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity] || b.penaltyPoints - a.penaltyPoints);

  const totalPenalty = alerts.reduce((sum, al) => sum + al.penaltyPoints, 0);
  const integrityScore = Math.max(15, Math.min(100, 100 - totalPenalty));
  const integrityBand: IntegrityBand =
    integrityScore >= 80 ? 'FIABLE' : integrityScore >= 55 ? 'VIGILANCE' : 'BIAIS_DETECTE';

  return {
    scope,
    machineCode: targetMachineUpper,
    referenceDateYmd,
    activeMachinesCount: scopedMachines.filter((m) => !isArchivedMachine(m)).length,
    integrityScore,
    integrityBand,
    primarySnapshot: {
      mtbfHours: primaryMtbfRaw,
      mttrHours: primaryMttr,
      availabilityPct: primaryAvailability,
      correctiveCount: officialCorrective.length,
      preventiveCount: officialPreventiveExecs.length,
      totalDowntimeHours,
    },
    rework,
    ghostFailures,
    pmIntegrity,
    backlog,
    rollingTrend,
    alerts,
  };
}
