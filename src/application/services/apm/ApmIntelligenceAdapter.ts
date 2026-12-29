/**
 * @file ApmIntelligenceAdapter.ts
 * @module application/services/apm/ApmIntelligenceAdapter
 * @description
 * Pure domain-to-application adapter wiring live GMAO/EAM Nexus SSOT collections
 * (`machines`, `correctiveInterventions`, `preventiveTasks`, `technicians`, `stockItems`,
 * `FiscalBudgetConfig`) into the 5 Next-Gen APM Engineering Engines.
 * Zero side effects, zero synthetic seed injection in empty factory mode, TypeScript Strict Tier-3.
 */

import {
  WeibullReliabilityEngine,
  type WeibullAnalysisResult,
} from '../../../domain/reliability/WeibullReliabilityEngine';
import {
  ConstraintMaintenanceScheduler,
  type SchedulableWorkOrder,
  type ScheduleOptimizationResult,
  type ShutdownWindow,
  type SkillCode,
  type TechnicianShift,
} from '../../../domain/scheduling/ConstraintMaintenanceScheduler';
import {
  AssetDependencyGraphEngine,
  type BlastRadiusReport,
  type DependencyEdge,
  type UtilityMedium,
} from '../../../domain/graph/AssetDependencyGraphEngine';
import {
  MonteCarloLifecycleSimulator,
  type AssetLifecycleSimulationParams,
  type LifecycleDecisionReport,
} from '../../../domain/finance/MonteCarloLifecycleSimulator';
import type { FiscalBudgetConfig } from '../../../domain/finance/entities/FinancialBudget';

export type GmaoRawRecord = Record<string, unknown>;

export interface MachineWeibullProfile {
  readonly machineCode: string;
  readonly machineName: string;
  readonly zone: string;
  readonly currentAgeHours: number;
  readonly closedFailureCount: number;
  readonly ttfIntervalsHours: readonly number[];
  readonly sufficientData: boolean;
  readonly analysis: WeibullAnalysisResult | null;
  readonly nextHorizonFailureProb: number | null;
  readonly meanRepairCost: number;
  readonly meanDowntimeHours: number;
}

export interface EnrichedDeferredWorkOrder {
  readonly workOrderId: string;
  readonly label: string;
  readonly machineCode: string;
  readonly requiredSkill: SkillCode;
  readonly durationMinutes: number;
  readonly rpnScore: number;
  readonly reason: 'KIT_NOT_READY' | 'NO_SHUTDOWN_WINDOW' | 'CAPACITY_OR_SKILL_LIMIT';
}

export interface EnrichedScheduledAssignment {
  readonly workOrderId: string;
  readonly label: string;
  readonly machineCode: string;
  readonly source: 'PREVENTIVE' | 'CORRECTIVE';
  readonly technicianId: string;
  readonly technicianName: string;
  readonly requiredSkill: SkillCode;
  readonly durationMinutes: number;
  readonly rpnScore: number;
  readonly shutdownWindowId: string | null;
}

export interface StoreScheduleOptimizationReport {
  readonly result: ScheduleOptimizationResult;
  readonly enrichedAssignments: readonly EnrichedScheduledAssignment[];
  readonly enrichedDeferred: readonly EnrichedDeferredWorkOrder[];
  readonly totalCandidateCount: number;
  readonly totalRiskAvailable: number;
  readonly riskCoveragePercent: number;
  readonly technicianShifts: readonly (TechnicianShift & { readonly name: string })[];
}

export interface PlantDependencyGraphSnapshot {
  readonly engine: AssetDependencyGraphEngine;
  readonly edges: readonly DependencyEdge[];
  readonly providerTags: readonly string[];
  readonly allNodeTags: readonly string[];
  readonly nodeLabels: Readonly<Record<string, { readonly name: string; readonly zone: string; readonly assetClass: string }>>;
  readonly currentlyFailingTags: readonly string[];
}

function str(val: unknown): string {
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number') return String(val);
  return '';
}

function num(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(',', '.').replace(/[^0-9.-]/g, '');
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

const HOUR_TOKEN_RE = /(\d{1,6}(?:[.,]\d{1,4})?) {0,4}h/;
const MIN_TOKEN_RE = /(\d{1,6}(?:[.,]\d{1,4})?) {0,4}(?:min|m\b)/;

function parseDurationMinutes(raw: unknown, fallbackMinutes = 45): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return Math.round(raw);
  }
  const s = str(raw).toLowerCase();
  if (!s) return fallbackMinutes;
  const hourMatch = HOUR_TOKEN_RE.exec(s);
  const minMatch = MIN_TOKEN_RE.exec(s);
  let total = 0;
  if (hourMatch?.[1]) total += Number.parseFloat(hourMatch[1].replace(',', '.')) * 60;
  if (minMatch?.[1]) total += Number.parseFloat(minMatch[1].replace(',', '.'));
  if (total > 0) return Math.max(10, Math.round(total));
  const plain = Number.parseFloat(s.replace(',', '.'));
  if (Number.isFinite(plain) && plain > 0) {
    return Math.max(10, Math.round(plain <= 12 ? plain * 60 : plain));
  }
  return fallbackMinutes;
}

function getMachineCode(m: GmaoRawRecord): string {
  return str(m.id_machine_registered ?? m.id_machine ?? m.code ?? m.id).toUpperCase();
}

function isMachineArchived(m: GmaoRawRecord): boolean {
  const status = str(m.status ?? m.statut).toUpperCase();
  return status === 'ARCHIVEE' || status === 'ARCHIVED' || m.is_active === false;
}

function parseInterventionTimestampMs(item: GmaoRawRecord): number | null {
  const candidates = [
    item.date_fin,
    item.cloture_at,
    item.date_debut,
    item.date_demande,
    item.demande_date,
    item.date,
    item.created_at,
  ];
  for (const raw of candidates) {
    const s = str(raw);
    if (!s) continue;
    const ms = Date.parse(s);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function isClosedIntervention(item: GmaoRawRecord): boolean {
  const status = str(item.statut ?? item.status).toUpperCase();
  return status === 'CLOTURE' || status === 'CLÔTURÉ' || status === 'TERMINE' || status === 'TERMINÉ';
}

function extractMachineTtfIntervals(
  records: readonly GmaoRawRecord[],
  dailyHours: number
): number[] {
  const datedRecords = records
    .map((r) => ({ record: r, ts: parseInterventionTimestampMs(r) }))
    .filter((x): x is { record: GmaoRawRecord; ts: number } => x.ts !== null)
    .sort((a, b) => a.ts - b.ts);

  const ttfIntervalsHours: number[] = [];
  for (let i = 1; i < datedRecords.length; i++) {
    const prev = datedRecords[i - 1];
    const curr = datedRecords[i];
    if (!prev || !curr) continue;
    const diffDays = (curr.ts - prev.ts) / (1000 * 60 * 60 * 24);
    const operatingHoursBetween = Math.max(1, Math.round(diffDays * dailyHours));
    if (operatingHoursBetween > 0) {
      ttfIntervalsHours.push(operatingHoursBetween);
    }
  }

  // If counter readings on closed interventions exist and yield more intervals than calendar diffs, prefer them
  const meterValues = records
    .map((r) => num(r.compteur_machine ?? r.heures_machine, -1))
    .filter((v) => v > 0)
    .sort((a, b) => a - b);
  const meterIntervals: number[] = [];
  for (let i = 1; i < meterValues.length; i++) {
    const prev = meterValues[i - 1];
    const curr = meterValues[i];
    if (prev !== undefined && curr !== undefined && curr > prev) {
      meterIntervals.push(curr - prev);
    }
  }

  return meterIntervals.length >= 3 ? meterIntervals : ttfIntervalsHours;
}

function summarizeRecordAverages(records: readonly GmaoRawRecord[]): {
  readonly meanRepairCost: number;
  readonly meanDowntimeHours: number;
} {
  if (records.length === 0) {
    return { meanRepairCost: 0, meanDowntimeHours: 0 };
  }
  let totalCost = 0;
  let totalDowntimeHours = 0;
  for (const r of records) {
    const cost = num(r.cout_total ?? r.cout_pdr ?? r.cout_intervention, 0);
    totalCost += Math.max(0, cost);
    const durationMins = parseDurationMinutes(r.temps_intervention_calc ?? r.temps_intervention, 90);
    totalDowntimeHours += durationMins / 60;
  }
  return {
    meanRepairCost: Math.round(totalCost / records.length),
    meanDowntimeHours: Number((totalDowntimeHours / records.length).toFixed(2)),
  };
}

function buildMachineWeibullProfile(
  m: GmaoRawRecord,
  records: readonly GmaoRawRecord[],
  dailyHours: number,
  horizonHours: number
): MachineWeibullProfile {
  const code = getMachineCode(m);
  const name = str(m.designation ?? m.nom ?? code) || code;
  const zone = str(m.id_zone_default ?? m.id_zone ?? m.zone) || 'Atelier';
  const currentAgeHours = Math.max(0, num(m.compteur_actuel ?? m.heures_fonctionnement, 0));
  const chosenTtfs = extractMachineTtfIntervals(records, dailyHours);
  const analysis = WeibullReliabilityEngine.fit(chosenTtfs);

  let effectiveAge = currentAgeHours;
  if (effectiveAge <= 0 && analysis) {
    effectiveAge = Math.round(analysis.eta * 0.5);
  }

  const nextHorizonFailureProb = analysis
    ? WeibullReliabilityEngine.conditionalFailureProbability(
        analysis.beta,
        analysis.eta,
        effectiveAge,
        horizonHours
      )
    : null;

  const { meanRepairCost, meanDowntimeHours } = summarizeRecordAverages(records);

  return {
    machineCode: code,
    machineName: name,
    zone,
    currentAgeHours,
    closedFailureCount: records.length,
    ttfIntervalsHours: chosenTtfs,
    sufficientData: analysis !== null,
    analysis,
    nextHorizonFailureProb,
    meanRepairCost,
    meanDowntimeHours,
  };
}

/**
 * 1. Extracts Weibull Reliability Profiles per active machine from real closed corrective interventions.
 * Never fabricates synthetic failures when fewer than 3 closed breakdowns exist.
 */
export function analyzeFleetWeibull(
  machines: readonly GmaoRawRecord[],
  interventions: readonly GmaoRawRecord[],
  options: { readonly dailyOperatingHours?: number; readonly forecastHorizonHours?: number } = {}
): readonly MachineWeibullProfile[] {
  const dailyHours = Math.max(1, options.dailyOperatingHours ?? 16);
  const horizonHours = Math.max(1, options.forecastHorizonHours ?? 500);

  const activeMachines = (machines || []).filter((m) => m && !isMachineArchived(m) && getMachineCode(m));
  const closedByMachine = new Map<string, GmaoRawRecord[]>();

  for (const item of interventions || []) {
    if (!item || !isClosedIntervention(item)) continue;
    const code = str(item.code_machine ?? item.id_machine_registered ?? item.id_machine).toUpperCase();
    if (!code) continue;
    let bucket = closedByMachine.get(code);
    if (!bucket) {
      bucket = [];
      closedByMachine.set(code, bucket);
    }
    bucket.push(item);
  }

  const profiles = activeMachines.map((m) =>
    buildMachineWeibullProfile(m, closedByMachine.get(getMachineCode(m)) ?? [], dailyHours, horizonHours)
  );

  return profiles.sort((a, b) => {
    if (a.sufficientData !== b.sufficientData) return a.sufficientData ? -1 : 1;
    return b.closedFailureCount - a.closedFailureCount || a.machineCode.localeCompare(b.machineCode);
  });
}

/**
 * 2. Builds ISO 55000 Monte Carlo Lifecycle parameters from a machine, its Weibull profile,
 * and active FiscalBudgetConfig, allowing optional engineering overrides.
 */
export function buildMonteCarloParamsForMachine(
  machine: GmaoRawRecord | null,
  weibullProfile: MachineWeibullProfile | null,
  budget: FiscalBudgetConfig | null,
  overrides: Partial<AssetLifecycleSimulationParams> = {}
): AssetLifecycleSimulationParams {
  const capexFromMachine = machine ? num(machine.valeur_a_neuf ?? machine.cout_acquisition, 0) : 0;
  const replacementCapex = Math.max(10_000, overrides.replacementCapex ?? (capexFromMachine > 0 ? capexFromMachine : 450_000));
  const salvageValueInitial = Math.max(0, overrides.salvageValueInitial ?? Math.round(replacementCapex * 0.28));
  const downtimeRatePerHour = budget ? Math.max(0, num(budget.productionDowntimeCostPerHour, 1500)) : 1500;
  const meanDowntimeH = weibullProfile && weibullProfile.meanDowntimeHours > 0 ? weibullProfile.meanDowntimeHours : 4;
  const derivedDowntimeCost = Math.round(downtimeRatePerHour * meanDowntimeH);
  const derivedRepairMean =
    weibullProfile && weibullProfile.meanRepairCost > 0 ? weibullProfile.meanRepairCost : 8_500;
  const budgetCeilingFromConfig = budget
    ? Math.max(
        25_000,
        Math.round((num(budget.allocatedCorrective, 0) + num(budget.allocatedPreventive, 0)) * 0.25)
      )
    : 85_000;

  return {
    replacementCapex,
    salvageValueInitial,
    salvageDecayRatePerYear: overrides.salvageDecayRatePerYear ?? 0.18,
    discountRate: overrides.discountRate ?? 0.08,
    annualOperatingHours: overrides.annualOperatingHours ?? 4_000,
    currentAgeHours:
      overrides.currentAgeHours ??
      Math.max(0, weibullProfile?.currentAgeHours ?? num(machine?.compteur_actuel, 8_000)),
    weibullBeta: overrides.weibullBeta ?? weibullProfile?.analysis?.beta ?? 2.4,
    weibullEtaHours: overrides.weibullEtaHours ?? weibullProfile?.analysis?.eta ?? 9_000,
    costPerRepairMean: overrides.costPerRepairMean ?? derivedRepairMean,
    downtimeCostPerFailure: overrides.downtimeCostPerFailure ?? Math.max(2_000, derivedDowntimeCost),
    annualPmFixedCost: overrides.annualPmFixedCost ?? 14_000,
    annualBudgetCeiling: overrides.annualBudgetCeiling ?? Math.max(30_000, budgetCeilingFromConfig),
  };
}

export function simulateMachineLifecycle(
  params: AssetLifecycleSimulationParams,
  horizonYears = 8,
  trials = 1000,
  seed = 916513
): LifecycleDecisionReport {
  return MonteCarloLifecycleSimulator.simulate(params, horizonYears, trials, seed);
}

/**
 * 3. Infers standardized SkillCode from technician specialty or task/breakdown description.
 */
export function inferSkillCode(rawText: unknown): SkillCode {
  const txt = str(rawText).toUpperCase();
  if (/ELEC|ÉLEC|TGBT|VARIATEUR|MOTEUR|CÂBL|CABL|TRANSFO|DISJONCT/.test(txt)) return 'ELEC';
  if (/HYDR|POMPE|VÉRIN|VERIN|HUILE|PRESSION|DISTRIBUTEUR/.test(txt)) return 'HYDR';
  if (/AUTO|PLC|API|CAPTEUR|SONDE|INSTRUM|ROBOT|SCADA/.test(txt)) return 'AUTO';
  if (/HVAC|CLIM|FROID|CHILLER|VENTIL|CTA|THERM|COMP/.test(txt)) return 'HVAC';
  return 'MECH';
}

export function inferTechnicianSkills(tech: GmaoRawRecord): ReadonlySet<SkillCode> {
  const combined = `${str(tech.specialite)} ${str(tech.poste)} ${str(tech.role)} ${str(tech.competences)} ${str(tech.qualification)}`.toUpperCase();
  const skills = new Set<SkillCode>();
  if (/ELEC|ÉLEC/.test(combined)) skills.add('ELEC');
  if (/HYDR/.test(combined)) skills.add('HYDR');
  if (/AUTO|INSTRUM|PLC|API/.test(combined)) skills.add('AUTO');
  if (/HVAC|FROID|CLIM|THERM|UTILIT/.test(combined)) skills.add('HVAC');
  if (/MECA|MÉCA|MECH|POLYVALENT|MAINT/.test(combined) || skills.size === 0) {
    skills.add('MECH');
  }
  if (/POLYVALENT|CHEF|RESPONSABLE|EXPERT|MULTI/.test(combined)) {
    skills.add('MECH');
    skills.add('ELEC');
    skills.add('HYDR');
  }
  return skills;
}

/**
 * Runs deterministic Constraint-Based Maintenance Auto-Scheduler over live Preventive Tasks,
 * Open Corrective Work Orders, Active Technicians, and Stock PDR readiness.
 */
export function optimizeMaintenanceScheduleFromStore(
  preventiveTasks: readonly GmaoRawRecord[],
  correctiveInterventions: readonly GmaoRawRecord[],
  technicians: readonly GmaoRawRecord[],
  stockItems: readonly GmaoRawRecord[],
  options: {
    readonly shiftMinutesPerTech?: number;
    readonly shutdownWindows?: readonly ShutdownWindow[];
    readonly iterations?: number;
    readonly seed?: number;
  } = {}
): StoreScheduleOptimizationReport {
  const shiftMinutes = Math.max(60, options.shiftMinutesPerTech ?? 420);
  const shutdownWindows: readonly ShutdownWindow[] = options.shutdownWindows ?? [
    { windowId: 'ARRET-SAM-AM', durationMinutes: 240 },
    { windowId: 'ARRET-DIM-AM', durationMinutes: 240 },
  ];

  // Build quick PDR availability lookup
  const stockQtyByRef = new Map<string, number>();
  for (const s of stockItems || []) {
    if (!s) continue;
    const ref = str(s.ref ?? s.code_article ?? s.reference ?? s.id).toUpperCase();
    if (!ref) continue;
    const qty = num(s.stockActuel ?? s.quantite ?? s.stock_actuel, 0);
    stockQtyByRef.set(ref, qty);
  }

  // Active technician shifts
  const techShifts: Array<TechnicianShift & { readonly name: string }> = [];
  const techNameMap = new Map<string, string>();
  for (const t of technicians || []) {
    if (!t || t.is_active === false) continue;
    const status = str(t.status ?? t.statut).toUpperCase();
    if (status === 'INACTIF' || status === 'ARCHIVE' || status === 'ARCHIVED') continue;
    const id = str(t.id_technician ?? t.id ?? t.matricule ?? t.nom);
    if (!id) continue;
    const name = str(t.nom ?? t.name ?? id) || id;
    techNameMap.set(id, name);
    techShifts.push({
      technicianId: id,
      name,
      skills: inferTechnicianSkills(t),
      availableMinutes: shiftMinutes,
    });
  }

  interface CandidateMeta {
    readonly wo: SchedulableWorkOrder;
    readonly label: string;
    readonly machineCode: string;
    readonly source: 'PREVENTIVE' | 'CORRECTIVE';
  }

  const candidates: CandidateMeta[] = [];

  // Open corrective BTs / DIs (high RPN priority)
  for (const item of correctiveInterventions || []) {
    if (!item || isClosedIntervention(item)) continue;
    const id = `BT-${str(item.num_bt ?? item.id) || candidates.length + 1}`;
    const machineCode = str(item.code_machine ?? item.id_machine_registered ?? 'MACHINE').toUpperCase();
    const status = str(item.statut ?? item.status).toUpperCase();
    const isStopped = Boolean(item.arret_machine);
    const priorityText = str(item.priorite ?? item.urgence).toUpperCase();
    let baseRpn = 200;
    if (isStopped) {
      baseRpn = 420;
    } else if (/CRIT|URG|HAUTE/.test(priorityText)) {
      baseRpn = 320;
    }
    const requiredSkill = inferSkillCode(`${str(item.type_panne)} ${str(item.anomalie)} ${str(item.travail_a_faire)}`);
    const durationMinutes = parseDurationMinutes(item.temps_estime ?? item.duree_estimee, 90);
    const kitReady = status !== 'EN_ATTENTE_PDR';

    candidates.push({
      wo: {
        id,
        rpnScore: baseRpn,
        durationMinutes,
        requiredSkill,
        requiresShutdown: isStopped || /ARRET|ARRÊT|CONSIGNE/.test(str(item.travail_a_faire).toUpperCase()),
        kitReady,
      },
      label: str(item.anomalie ?? item.titre ?? `Correctif ${machineCode}`) || `Correctif ${machineCode}`,
      machineCode,
      source: 'CORRECTIVE',
    });
  }

  // Active preventive tasks not yet done
  for (const task of preventiveTasks || []) {
    if (!task) continue;
    const etat = str(task.etat ?? task.status).toUpperCase();
    if (etat === 'FAIT' || etat === 'TERMINE' || etat === 'TERMINÉ' || etat === 'DONE') continue;
    const id = `PM-${str(task.id ?? task.code) || candidates.length + 1}`;
    const machineCode = str(task.id_machine ?? task.code_machine ?? 'MACHINE').toUpperCase();
    const isOverdue = etat === 'EN RETARD' || etat === 'OVERDUE';
    const priorityText = str(task.priorite).toUpperCase();
    let rpnScore = 120;
    if (isOverdue) {
      rpnScore = 280;
    } else if (/HAUTE|CRIT/.test(priorityText)) {
      rpnScore = 210;
    }
    const requiredSkill = inferSkillCode(`${str(task.composant)} ${str(task.consigne)} ${str(task.action_code)} ${str(task.type_maintenance)}`);
    const durationMinutes = parseDurationMinutes(task.duree_estimee ?? task.duree, 45);

    // Check PDR kit readiness if task explicitly references PDRs
    let kitReady = true;
    const pdrList = Array.isArray(task.pdr_requises) ? task.pdr_requises : [];
    for (const pdr of pdrList) {
      if (!pdr || typeof pdr !== 'object') continue;
      const rec = pdr as GmaoRawRecord;
      const ref = str(rec.ref ?? rec.reference).toUpperCase();
      const needed = Math.max(1, num(rec.quantite ?? rec.qty, 1));
      if (ref && stockQtyByRef.has(ref) && (stockQtyByRef.get(ref) ?? 0) < needed) {
        kitReady = false;
        break;
      }
    }

    const requiresShutdown =
      Boolean(task.arret_requis) ||
      /VIDANGE|ARRET|ARRÊT|CONSIGNE|DEMONT|DÉMONT/.test(`${str(task.action_code)} ${str(task.consigne)} ${str(task.composant)}`.toUpperCase());

    candidates.push({
      wo: {
        id,
        rpnScore,
        durationMinutes,
        requiredSkill,
        requiresShutdown,
        kitReady,
      },
      label: str(task.composant ?? task.libelle ?? task.consigne ?? `PM ${machineCode}`) || `PM ${machineCode}`,
      machineCode,
      source: 'PREVENTIVE',
    });
  }

  const metaById = new Map(candidates.map((c) => [c.wo.id, c]));
  const result = ConstraintMaintenanceScheduler.optimize(
    candidates.map((c) => c.wo),
    techShifts,
    shutdownWindows,
    options.iterations ?? 300,
    options.seed ?? 20260513
  );

  const totalRiskAvailable = candidates.reduce((acc, c) => acc + c.wo.rpnScore, 0);
  const totalShutdownCapacity = shutdownWindows.reduce((acc, w) => acc + w.durationMinutes, 0);

  const enrichedAssignments: EnrichedScheduledAssignment[] = result.assignments.map((a) => {
    const meta = metaById.get(a.workOrderId);
    return {
      workOrderId: a.workOrderId,
      label: meta?.label ?? a.workOrderId,
      machineCode: meta?.machineCode ?? '—',
      source: meta?.source ?? 'PREVENTIVE',
      technicianId: a.technicianId,
      technicianName: techNameMap.get(a.technicianId) ?? a.technicianId,
      requiredSkill: meta?.wo.requiredSkill ?? 'MECH',
      durationMinutes: meta?.wo.durationMinutes ?? 0,
      rpnScore: meta?.wo.rpnScore ?? 0,
      shutdownWindowId: a.shutdownWindowId,
    };
  });

  const enrichedDeferred: EnrichedDeferredWorkOrder[] = result.deferredWorkOrderIds.map((id) => {
    const meta = metaById.get(id);
    const wo = meta?.wo;
    let reason: EnrichedDeferredWorkOrder['reason'] = 'CAPACITY_OR_SKILL_LIMIT';
    if (wo && !wo.kitReady) {
      reason = 'KIT_NOT_READY';
    } else if (wo && wo.requiresShutdown && wo.durationMinutes > totalShutdownCapacity) {
      reason = 'NO_SHUTDOWN_WINDOW';
    }
    return {
      workOrderId: id,
      label: meta?.label ?? id,
      machineCode: meta?.machineCode ?? '—',
      requiredSkill: wo?.requiredSkill ?? 'MECH',
      durationMinutes: wo?.durationMinutes ?? 0,
      rpnScore: wo?.rpnScore ?? 0,
      reason,
    };
  });

  return {
    result,
    enrichedAssignments,
    enrichedDeferred,
    totalCandidateCount: candidates.length,
    totalRiskAvailable,
    riskCoveragePercent:
      totalRiskAvailable > 0 ? Number(((result.totalRiskMitigated / totalRiskAvailable) * 100).toFixed(1)) : 0,
    technicianShifts: techShifts,
  };
}

/**
 * 4. Builds an IEC 81346 Causal Dependency DAG from registered machines:
 * - Operational parent line links (`parent_id` -> child machine)
 * - Utility feeders (`SYSTEM_GENERAL` / utilities) -> `PRODUCTION` assets in same zone (or plant-wide)
 * Safely guards against cyclic edges so user-authored hierarchies never throw.
 */
function inferUtilityMedium(machine: GmaoRawRecord): UtilityMedium {
  const txt = `${str(machine.designation)} ${str(machine.nom)} ${str(machine.famille)} ${str(machine.id_general_system_type)}`.toUpperCase();
  if (/AIR|COMP|PNEU|SURPRESSEUR/.test(txt)) return 'PNEUMATIC';
  if (/HYDR|CENTRALE HUILE|POMPE HUILE/.test(txt)) return 'HYDRAULIC';
  if (/FROID|CHILLER|EAU GLAC|TOUR|COOLING|CTA|CLIM|REFROID/.test(txt)) return 'COOLING';
  if (/TRANSFO|TGBT|ARM|ELEC|ÉLEC|GROUPE|ONDULEUR|POSTE/.test(txt)) return 'ELECTRICAL';
  return 'MECHANICAL_DRIVE';
}

function isGeneralSystemMachine(machine: GmaoRawRecord): boolean {
  const assetClass = str(machine.asset_class ?? machine.classe_actif).toUpperCase();
  if (assetClass === 'SYSTEM_GENERAL') return true;
  const txt = `${str(machine.designation)} ${str(machine.famille)} ${str(machine.id_general_system_type)}`.toUpperCase();
  return /TRANSFO|TGBT|COMPRESSEUR|CHILLER|GROUPE ÉLECTROGÈNE|GROUPE ELECTROGENE|CENTRALE/.test(txt);
}

function collectUtilityFeederEdges(activeMachines: readonly GmaoRawRecord[]): DependencyEdge[] {
  const utilityFeeders = activeMachines.filter((m) => isGeneralSystemMachine(m));
  const productionAssets = activeMachines.filter((m) => !isGeneralSystemMachine(m));
  const edges: DependencyEdge[] = [];

  for (const feeder of utilityFeeders) {
    const feederCode = getMachineCode(feeder);
    const feederZone = str(feeder.id_zone_default ?? feeder.id_zone ?? feeder.zone).toUpperCase();
    const isPlantWideUtility =
      !feederZone || /UTILIT|GLOBAL|USINE|ENERG|CENTRAL|TECH|GENERAL/.test(feederZone);
    const medium = inferUtilityMedium(feeder);

    for (const prod of productionAssets) {
      const prodCode = getMachineCode(prod);
      if (prodCode === feederCode) continue;
      const prodZone = str(prod.id_zone_default ?? prod.id_zone ?? prod.zone).toUpperCase();
      if (isPlantWideUtility || prodZone === feederZone) {
        edges.push({ providerTag: feederCode, consumerTag: prodCode, medium });
      }
    }
  }
  return edges;
}

function buildCycleSafeDag(candidateEdges: readonly DependencyEdge[]): AssetDependencyGraphEngine {
  const acceptedEdges: DependencyEdge[] = [];
  let engine = new AssetDependencyGraphEngine([]);
  for (const edge of candidateEdges) {
    try {
      const next = new AssetDependencyGraphEngine([...acceptedEdges, edge]);
      acceptedEdges.push(edge);
      engine = next;
    } catch {
      // Skip cyclic or self-loop edge safely
    }
  }
  return engine;
}

function collectFailingAssets(
  interventions: readonly GmaoRawRecord[],
  activeCodes: ReadonlySet<string>,
  engine: AssetDependencyGraphEngine
): string[] {
  const failingSet = new Set<string>();
  const knownNodes = new Set(engine.getAllNodes());
  for (const item of interventions) {
    if (!item || isClosedIntervention(item)) continue;
    const code = str(item.code_machine ?? item.id_machine_registered).toUpperCase();
    if (code && (activeCodes.has(code) || knownNodes.has(code))) {
      failingSet.add(code);
    }
  }
  return [...failingSet];
}

export function buildPlantDependencyGraph(
  machines: readonly GmaoRawRecord[],
  interventions: readonly GmaoRawRecord[] = [],
  customEdges: readonly DependencyEdge[] = []
): PlantDependencyGraphSnapshot {
  const activeMachines = (machines || []).filter((m) => m && !isMachineArchived(m) && getMachineCode(m));
  const nodeLabels: Record<string, { readonly name: string; readonly zone: string; readonly assetClass: string }> = {};

  for (const m of activeMachines) {
    const code = getMachineCode(m);
    nodeLabels[code] = {
      name: str(m.designation ?? m.nom ?? code) || code,
      zone: str(m.id_zone_default ?? m.id_zone ?? m.zone) || 'Atelier',
      assetClass: isGeneralSystemMachine(m) ? 'SYSTEM_GENERAL' : 'PRODUCTION',
    };
  }

  const activeCodes = new Set(Object.keys(nodeLabels));
  const parentLineEdges: DependencyEdge[] = [];
  for (const m of activeMachines) {
    const childCode = getMachineCode(m);
    const parentCode = str(m.parent_id).toUpperCase();
    if (parentCode && parentCode !== childCode && activeCodes.has(parentCode)) {
      parentLineEdges.push({ providerTag: parentCode, consumerTag: childCode, medium: 'MECHANICAL_DRIVE' });
    }
  }

  const candidateEdges: DependencyEdge[] = [
    ...customEdges,
    ...parentLineEdges,
    ...collectUtilityFeederEdges(activeMachines),
  ];

  const engine = buildCycleSafeDag(candidateEdges);

  return {
    engine,
    edges: engine.getEdges(),
    providerTags: engine.getProviderTags(),
    allNodeTags: engine.getAllNodes(),
    nodeLabels,
    currentlyFailingTags: collectFailingAssets(interventions, activeCodes, engine),
  };
}

export function previewLotoIsolation(
  snapshot: PlantDependencyGraphSnapshot,
  isolatedTag: string
): BlastRadiusReport {
  return snapshot.engine.computeLotoBlastRadius(isolatedTag);
}
