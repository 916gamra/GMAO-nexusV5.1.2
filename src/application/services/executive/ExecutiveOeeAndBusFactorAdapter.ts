import { Units } from '../../../core/types/PhysicalUnits';
import {
  OeeSixBigLossesEngine,
  type OeeExecutiveReport,
  type OeeShiftInput,
} from '../../../domain/executive/OeeSixBigLossesEngine';
import {
  PolyvalenceBusFactorEngine,
  type CriticalMachineSkillRequirement,
  type IluoProficiencyLevel,
  type PlantPolyvalenceReport,
  type TechnicianCompetencyRow,
} from '../../../domain/hr/PolyvalenceBusFactorEngine';
import { AvailabilityCalculationService } from '../../../domain/services/AvailabilityCalculationService';
import { indexedDBService } from '../../../infrastructure/database/IndexedDBService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import type { ITechnicianHabilitation } from '../../../types/complianceGovernance';
import type { IMachine, ITechnician } from '../../../types/domain';
import type { PreventiveExecutionRecord } from '../../../types/preventive';
import { filterActiveMachines, filterProductionMachines } from '../../../utils/activeMachines';
import { normalizeDateToYMD } from '../../../utils/datePeriodUtils';
import { safeId } from '../../../utils/safeId';
import { storageService } from '../../../utils/storageService';
import { serverSyncService } from '../../../services/serverSyncService';
import { PermissionError } from '../../../core/errors/ApplicationError';
import { resolveAuthoritativeActorRole } from '../../../store/slices/storeBootstrapSlice';
import {
  isUnapprovedFieldClaim,
  type ReportCorrectiveLike,
} from '../MonthlyReportCalculationService';

function assertExecutiveAdapterRole(
  requirement: 'SUPERVISOR' | 'OEE_LOG_WRITER',
  actionLabel: string
): void {
  const role = resolveAuthoritativeActorRole();
  if (!role) return; // Headless unit test without active signed session
  const upper = role.toUpperCase();
  const isSupervisor =
    upper === 'ADMIN' ||
    upper === 'ADMINISTRATEUR' ||
    upper === 'RESPONSABLE' ||
    upper === 'RESPONSABLE_MAINTENANCE' ||
    upper === 'CHEF' ||
    upper === 'CHEF_EQUIPE';

  if (requirement === 'SUPERVISOR') {
    if (!isSupervisor) {
      throw new PermissionError(
        `Accès refusé : le rôle '${upper}' ne peut pas exécuter '${actionLabel}'.`
      );
    }
    return;
  }

  const isFieldOeeWriter =
    isSupervisor ||
    upper === 'TECHNICIEN' ||
    upper === 'TECHNICIAN' ||
    upper === 'TECH' ||
    upper === 'OPERATEUR' ||
    upper === 'OPERATOR';
  if (!isFieldOeeWriter) {
    throw new PermissionError(
      `Accès refusé : le rôle '${upper}' ne peut pas enregistrer de relevé TRS/OEE.`
    );
  }
}

function finiteNonNeg(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function isCancelledStatus(record: { statut?: unknown; etat?: unknown; status?: unknown }): boolean {
  const st = String(record.statut || record.etat || record.status || '')
    .trim()
    .toUpperCase();
  return (
    st === 'ANNULE' ||
    st === 'ANNULÉ' ||
    st === 'CANCELLED' ||
    st === 'REJECTED' ||
    st === 'REJETEE' ||
    st === 'SKIPPED'
  );
}

export interface IndustrialSkillDef {
  readonly code: string;
  readonly label: string;
  readonly shortLabel: string;
}

export const STANDARD_INDUSTRIAL_SKILLS: readonly IndustrialSkillDef[] = [
  { code: 'MECA', label: 'Mécanique & Transmission', shortLabel: 'Méca' },
  { code: 'ELEC', label: 'Électrotechnique & Armoires', shortLabel: 'Élec' },
  { code: 'HYDR', label: 'Hydraulique & Presses', shortLabel: 'Hydr' },
  { code: 'AUTO', label: 'Automatisme & Capteurs', shortLabel: 'Auto' },
  { code: 'PNEU', label: 'Pneumatique & Utilités', shortLabel: 'Pneu' },
  { code: 'HSE', label: 'Consignation LOTO & Sécurité', shortLabel: 'HSE' },
];

export const ILUO_LEVEL_META: Readonly<
  Record<IluoProficiencyLevel, { readonly letter: string; readonly label: string }>
> = {
  0: { letter: '—', label: 'Non formé' },
  1: { letter: 'I', label: 'Initié (Observation)' },
  2: { letter: 'L', label: 'Assisté (Sous tutorat)' },
  3: { letter: 'U', label: 'Autonome (Bus Factor OK)' },
  4: { letter: 'O', label: 'Formateur Expert (Mentor)' },
};

export interface ProductionMachineOption {
  readonly code: string;
  readonly designation: string;
  readonly hourlyDowntimeCostMad: number;
}

export interface MonthlyAvailabilityTelemetry {
  readonly selectedMonth: string;
  readonly machineScope: string;
  readonly activeProductionMachinesCount: number;
  readonly machineOptions: readonly ProductionMachineOption[];
  readonly breakdownMinutesFromBt: number;
  readonly breakdownCountFromBt: number;
  readonly preventiveStopMinutesFromPm: number;
  readonly preventiveCountFromPm: number;
  readonly defaultPlannedMinutes: number;
  readonly measuredAvailabilityRatio: number;
  readonly averageHourlyDowntimeCostMad: number;
}

export interface IOeeShiftLogRecord {
  readonly id: string;
  readonly month: string;
  readonly machineScope: string;
  readonly shiftLabel: string;
  readonly plannedProductionMinutes: number;
  readonly unplannedBreakdownMinutes: number;
  readonly setupAndChangeoverMinutes: number;
  readonly minorStopsMinutes: number;
  readonly idealCycleTimeMinutesPerUnit: number;
  readonly totalProducedUnits: number;
  readonly startupRejectUnits: number;
  readonly inProcessDefectUnits: number;
  readonly grossMarginPerGoodUnitMad: number;
  readonly report: OeeExecutiveReport;
  readonly createdAt: string;
}

export interface IluoPolyvalenceMatrixState {
  readonly levelsByTech: Readonly<Record<string, Readonly<Record<string, IluoProficiencyLevel>>>>;
  readonly requiredSkillsByMachine: Readonly<Record<string, readonly string[]>>;
  readonly criticalityByMachine: Readonly<Record<string, 'A' | 'B' | 'C'>>;
}

export interface EnrichedTechnicianCompetency extends TechnicianCompetencyRow {
  readonly zone: string;
  readonly specialite: string;
  readonly validHabilitationsCount: number;
  readonly hasExplicitIluo: boolean;
}

export interface EnrichedMachineSkillCard {
  readonly machineId: string;
  readonly machineName: string;
  readonly zone: string;
  readonly criticality: 'A' | 'B' | 'C';
  readonly requiredSkillCodes: readonly string[];
  readonly report: PlantPolyvalenceReport;
}

export interface PlantPolyvalenceSummary {
  readonly skillCatalog: readonly IndustrialSkillDef[];
  readonly technicians: readonly EnrichedTechnicianCompetency[];
  readonly machineCards: readonly EnrichedMachineSkillCard[];
  readonly atRiskMachinesCount: number;
  readonly zeroCoverageAlertsCount: number;
  readonly spofAlertsCount: number;
  readonly readyToPairCount: number;
  readonly plantMinimumBusFactor: number;
}

const MINUTES_PER_STANDARD_SHIFT_MONTH = 22 * 8 * 60; // 10 560 min (22 jours × 8 h)

function normalizeCode(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase();
}

function resolveMachineCode(machine: IMachine): string {
  return String(
    machine.id_machine_registered || machine.code_machine || machine.code || machine.id || ''
  ).trim();
}

function resolveCorrectiveMachineCode(ci: ReportCorrectiveLike): string {
  return normalizeCode(ci.code_machine || ci.id_machine_registered || ci.machine || ci.id_machine);
}

function resolveCorrectiveDateYmd(ci: ReportCorrectiveLike): string {
  return (
    normalizeDateToYMD(
      String(ci.date_cloture || ci.date_fin || ci.date_debut || ci.date_demande || ci.date || '')
    ) ?? ''
  );
}

function resolveCorrectiveDowntimeMinutes(ci: ReportCorrectiveLike): number {
  if (Number(ci.downtimeHours) > 0) return Number(ci.downtimeHours) * 60;
  if (Number(ci.temps_arret_minutes) > 0) return Number(ci.temps_arret_minutes);
  if (Number(ci.duree_arret) > 0) return Number(ci.duree_arret) * 60;
  const parsed = AvailabilityCalculationService.getDowntimeMinutes(ci);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function inferDefaultSkillsForMachine(machine: IMachine): readonly string[] {
  const corpus = `${machine.designation || ''} ${machine.famille || ''} ${machine.id_family || ''} ${machine.modele || ''}`.toLowerCase();
  const skills: string[] = [];

  if (/(presse|hydraul|verin|vérin|embout|inject)/.test(corpus)) {
    skills.push('MECA', 'HYDR', 'ELEC');
  } else if (/(compresseur|pneumat|air|souffl)/.test(corpus)) {
    skills.push('PNEU', 'ELEC');
  } else if (/(autom|robot|cnc|laser|armoire|variateur)/.test(corpus)) {
    skills.push('ELEC', 'AUTO', 'MECA');
  } else {
    skills.push('MECA', 'ELEC');
  }
  return skills;
}

function resolveDefaultCriticality(machine: IMachine): 'A' | 'B' | 'C' {
  const raw = String((machine as Record<string, unknown>).criticite || '')
    .trim()
    .toUpperCase();
  if (raw === 'A' || raw === 'CRITIQUE') return 'A';
  if (raw === 'C' || raw === 'FAIBLE') return 'C';
  return 'B';
}

function clampIluoLevel(raw: unknown): IluoProficiencyLevel {
  const num = Math.round(Number(raw) || 0);
  if (num <= 0) return 0;
  if (num === 1) return 1;
  if (num === 2) return 2;
  if (num === 3) return 3;
  return 4;
}

function isTechnicianActive(tech: ITechnician): boolean {
  const rec = tech as Record<string, unknown>;
  const statusUpper = String(rec.statut || rec.status || '').trim().toUpperCase();
  return (
    rec.is_active !== false &&
    rec.actif !== false &&
    rec.active !== false &&
    statusUpper !== 'ARCHIVE' &&
    statusUpper !== 'ARCHIVEE'
  );
}

function countValidHabilitationsForTech(
  techId: string,
  techName: string,
  habilitations: readonly ITechnicianHabilitation[],
  todayYmdStr: string
): number {
  const normId = normalizeCode(techId);
  const normName = normalizeCode(techName);
  let count = 0;

  for (const hab of habilitations) {
    if (!hab) continue;
    const matchId = normalizeCode(hab.technicianId) === normId;
    const matchName = normName.length > 0 && normalizeCode(hab.technicianName) === normName;
    if (!matchId && !matchName) continue;
    if (!hab.expiryDate || hab.expiryDate >= todayYmdStr) {
      count += 1;
    }
  }
  return count;
}

function persistClientValue<T>(storageKey: string, value: T): T {
  storageService.setItem(storageKey, value);
  indexedDBService.setItem(storageKey, value).catch(() => {});
  serverSyncService.markLocalModified();
  serverSyncService.scheduleAutoPush();
  return value;
}

export class ExecutiveOeeAndBusFactorAdapter {
  public static loadOeeShiftLogs(): IOeeShiftLogRecord[] {
    const raw = storageService.getItem(STORAGE_KEYS.OEE_SHIFT_LOGS, []);
    return Array.isArray(raw) ? (raw as IOeeShiftLogRecord[]) : [];
  }

  public static saveOeeShiftLog(params: {
    readonly month: string;
    readonly machineScope: string;
    readonly shiftLabel: string;
    readonly plannedProductionMinutes: number;
    readonly unplannedBreakdownMinutes: number;
    readonly setupAndChangeoverMinutes: number;
    readonly minorStopsMinutes: number;
    readonly idealCycleTimeMinutesPerUnit: number;
    readonly totalProducedUnits: number;
    readonly startupRejectUnits: number;
    readonly inProcessDefectUnits: number;
    readonly grossMarginPerGoodUnitMad: number;
  }): { readonly record: IOeeShiftLogRecord; readonly logs: IOeeShiftLogRecord[] } {
    assertExecutiveAdapterRole('OEE_LOG_WRITER', 'saveOeeShiftLog');
    const shiftInput: OeeShiftInput = {
      plannedProductionMinutes: Units.minutes(Math.max(1, finiteNonNeg(params.plannedProductionMinutes, 1))),
      unplannedBreakdownMinutes: Units.minutes(finiteNonNeg(params.unplannedBreakdownMinutes, 0)),
      setupAndChangeoverMinutes: Units.minutes(finiteNonNeg(params.setupAndChangeoverMinutes, 0)),
      minorStopsMinutes: Units.minutes(finiteNonNeg(params.minorStopsMinutes, 0)),
      idealCycleTimeMinutesPerUnit: Math.max(0.01, finiteNonNeg(params.idealCycleTimeMinutesPerUnit, 0.01)),
      totalProducedUnits: Math.round(finiteNonNeg(params.totalProducedUnits, 0)),
      startupRejectUnits: Math.round(finiteNonNeg(params.startupRejectUnits, 0)),
      inProcessDefectUnits: Math.round(finiteNonNeg(params.inProcessDefectUnits, 0)),
      grossMarginPerGoodUnitMad: Units.mad(finiteNonNeg(params.grossMarginPerGoodUnitMad, 0)),
    };

    const report = OeeSixBigLossesEngine.compute(shiftInput);
    const record: IOeeShiftLogRecord = {
      id: safeId('OEE'),
      month: params.month,
      machineScope: params.machineScope || 'ALL',
      shiftLabel: params.shiftLabel.trim() || `Relevé ${params.month}`,
      plannedProductionMinutes: Number(shiftInput.plannedProductionMinutes),
      unplannedBreakdownMinutes: Number(shiftInput.unplannedBreakdownMinutes),
      setupAndChangeoverMinutes: Number(shiftInput.setupAndChangeoverMinutes),
      minorStopsMinutes: Number(shiftInput.minorStopsMinutes),
      idealCycleTimeMinutesPerUnit: shiftInput.idealCycleTimeMinutesPerUnit,
      totalProducedUnits: shiftInput.totalProducedUnits,
      startupRejectUnits: shiftInput.startupRejectUnits,
      inProcessDefectUnits: shiftInput.inProcessDefectUnits,
      grossMarginPerGoodUnitMad: Number(shiftInput.grossMarginPerGoodUnitMad),
      report,
      createdAt: new Date().toISOString(),
    };

    const existing = this.loadOeeShiftLogs();
    const logs = persistClientValue(STORAGE_KEYS.OEE_SHIFT_LOGS, [record, ...existing]);
    return { record, logs };
  }

  public static deleteOeeShiftLog(id: string): IOeeShiftLogRecord[] {
    assertExecutiveAdapterRole('SUPERVISOR', 'deleteOeeShiftLog');
    const existing = this.loadOeeShiftLogs();
    const next = existing.filter((entry) => entry.id !== id);
    serverSyncService.recordDeletedEntityId('oeeShiftLogs', id);
    return persistClientValue(STORAGE_KEYS.OEE_SHIFT_LOGS, next);
  }

  public static loadIluoMatrixState(): IluoPolyvalenceMatrixState {
    const raw = storageService.getItem(STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX, null);
    if (!raw || typeof raw !== 'object') {
      return { levelsByTech: {}, requiredSkillsByMachine: {}, criticalityByMachine: {} };
    }
    const rec = raw as Partial<IluoPolyvalenceMatrixState>;
    return {
      levelsByTech: rec.levelsByTech && typeof rec.levelsByTech === 'object' ? rec.levelsByTech : {},
      requiredSkillsByMachine:
        rec.requiredSkillsByMachine && typeof rec.requiredSkillsByMachine === 'object'
          ? rec.requiredSkillsByMachine
          : {},
      criticalityByMachine:
        rec.criticalityByMachine && typeof rec.criticalityByMachine === 'object'
          ? rec.criticalityByMachine
          : {},
    };
  }

  public static saveIluoMatrixState(state: IluoPolyvalenceMatrixState): IluoPolyvalenceMatrixState {
    assertExecutiveAdapterRole('SUPERVISOR', 'saveIluoMatrixState');
    return persistClientValue(STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX, state);
  }

  public static extractMonthlyAvailabilityTelemetry(params: {
    readonly selectedMonth: string;
    readonly machineScope?: string;
    readonly machines?: readonly IMachine[];
    readonly correctiveInterventions?: readonly ReportCorrectiveLike[];
    readonly preventiveExecutions?: readonly PreventiveExecutionRecord[];
  }): MonthlyAvailabilityTelemetry {
    const scope = normalizeCode(params.machineScope || 'ALL') || 'ALL';
    const prodMachines = filterProductionMachines(
      filterActiveMachines([...(params.machines || [])])
    ).filter((m) => String((m as Record<string, unknown>).asset_level || '').toUpperCase() !== 'LINE');

    const machineOptions: ProductionMachineOption[] = prodMachines
      .map((m) => {
        const code = resolveMachineCode(m);
        const rec = m as Record<string, unknown>;
        return {
          code,
          designation: String(m.designation || m.nom || code),
          hourlyDowntimeCostMad: Math.max(0, Number(rec.cout_arret_horaire ?? 0) || 0),
        };
      })
      .filter((m) => Boolean(m.code));

    const prodCodeSet = new Set(machineOptions.map((m) => normalizeCode(m.code)));
    const scopedMachines =
      scope === 'ALL'
        ? machineOptions
        : machineOptions.filter((m) => normalizeCode(m.code) === scope);

    let breakdownMinutesFromBt = 0;
    let breakdownCountFromBt = 0;
    for (const ci of params.correctiveInterventions || []) {
      if (!ci || isUnapprovedFieldClaim(ci) || isCancelledStatus(ci)) continue;
      const ymd = resolveCorrectiveDateYmd(ci);
      if (!ymd || ymd.slice(0, 7) !== params.selectedMonth) continue;
      const code = resolveCorrectiveMachineCode(ci);
      if (scope === 'ALL' ? prodCodeSet.size > 0 && !prodCodeSet.has(code) : code !== scope) {
        continue;
      }
      breakdownMinutesFromBt += resolveCorrectiveDowntimeMinutes(ci);
      breakdownCountFromBt += 1;
    }

    let preventiveStopMinutesFromPm = 0;
    let preventiveCountFromPm = 0;
    for (const exec of params.preventiveExecutions || []) {
      if (
        !exec ||
        isUnapprovedFieldClaim(exec as unknown as ReportCorrectiveLike) ||
        isCancelledStatus(exec as unknown as { status?: unknown })
      ) {
        continue;
      }
      const execMonth =
        String(exec.periodMonth || '').trim() ||
        (normalizeDateToYMD(String(exec.executedAt || '')) ?? '').slice(0, 7);
      if (execMonth !== params.selectedMonth) continue;
      const code = normalizeCode(exec.machineCode);
      if (scope === 'ALL' ? prodCodeSet.size > 0 && !prodCodeSet.has(code) : code !== scope) {
        continue;
      }
      preventiveStopMinutesFromPm += Math.max(0, Number(exec.durationMinutes) || 0);
      preventiveCountFromPm += 1;
    }

    const machineCount = Math.max(1, scopedMachines.length);
    const defaultPlannedMinutes =
      scopedMachines.length > 0 ? machineCount * MINUTES_PER_STANDARD_SHIFT_MONTH : 0;

    const totalAvailLoss = breakdownMinutesFromBt + preventiveStopMinutesFromPm;
    const measuredAvailabilityRatio =
      defaultPlannedMinutes > 0
        ? Number((Math.max(0, defaultPlannedMinutes - totalAvailLoss) / defaultPlannedMinutes).toFixed(4))
        : 0;

    const machinesWithHourlyCost = scopedMachines.filter((m) => m.hourlyDowntimeCostMad > 0);
    const averageHourlyDowntimeCostMad =
      machinesWithHourlyCost.length > 0
        ? Number(
            (
              machinesWithHourlyCost.reduce((sum, m) => sum + m.hourlyDowntimeCostMad, 0) /
              machinesWithHourlyCost.length
            ).toFixed(2)
          )
        : 0;

    return {
      selectedMonth: params.selectedMonth,
      machineScope: scope,
      activeProductionMachinesCount: machineOptions.length,
      machineOptions,
      breakdownMinutesFromBt: Number(breakdownMinutesFromBt.toFixed(1)),
      breakdownCountFromBt,
      preventiveStopMinutesFromPm: Number(preventiveStopMinutesFromPm.toFixed(1)),
      preventiveCountFromPm,
      defaultPlannedMinutes,
      measuredAvailabilityRatio,
      averageHourlyDowntimeCostMad,
    };
  }

  public static buildPlantPolyvalenceAnalysis(params: {
    readonly technicians?: readonly ITechnician[];
    readonly machines?: readonly IMachine[];
    readonly habilitations?: readonly ITechnicianHabilitation[];
    readonly matrixState?: IluoPolyvalenceMatrixState;
    readonly todayYmdStr?: string;
  }): PlantPolyvalenceSummary {
    const todayStr = params.todayYmdStr || new Date().toISOString().slice(0, 10);
    const matrixState = params.matrixState ?? this.loadIluoMatrixState();
    const activeTechs = (params.technicians || []).filter(isTechnicianActive);
    const activeMachines = filterActiveMachines([...(params.machines || [])]).filter(
      (m) => String((m as Record<string, unknown>).asset_level || '').toUpperCase() !== 'LINE'
    );

    const enrichedTechs: EnrichedTechnicianCompetency[] = activeTechs.map((tech) => {
      const technicianId = String(tech.id_technician || tech.id || tech.nom || '').trim();
      const technicianName = String(tech.nom || tech.name || technicianId).trim();
      const savedLevels = matrixState.levelsByTech[technicianId] || {};
      const cleanLevels: Record<string, IluoProficiencyLevel> = {};
      for (const skill of STANDARD_INDUSTRIAL_SKILLS) {
        cleanLevels[skill.code] = clampIluoLevel(savedLevels[skill.code] ?? 0);
      }

      return {
        technicianId,
        technicianName,
        activeInPlant: true,
        levelsBySkillCode: cleanLevels,
        zone: String(tech.id_zone || tech.zone || 'Atelier').trim(),
        specialite: String(tech.specialite || tech.role || 'Maintenance').trim(),
        validHabilitationsCount: countValidHabilitationsForTech(
          technicianId,
          technicianName,
          params.habilitations || [],
          todayStr
        ),
        hasExplicitIluo: Object.keys(savedLevels).length > 0,
      };
    });

    const machineMetaById = new Map<
      string,
      {
        readonly machineName: string;
        readonly zone: string;
        readonly criticality: 'A' | 'B' | 'C';
        readonly requiredSkillCodes: readonly string[];
      }
    >();

    const requirements: CriticalMachineSkillRequirement[] = [];
    for (const machine of activeMachines) {
      const machineId = resolveMachineCode(machine);
      if (!machineId) continue;
      const machineName = String(machine.designation || machine.nom || machineId).trim();
      const criticality =
        matrixState.criticalityByMachine[machineId] ?? resolveDefaultCriticality(machine);
      const savedSkills = matrixState.requiredSkillsByMachine[machineId];
      const requiredSkillCodes =
        Array.isArray(savedSkills) && savedSkills.length > 0
          ? savedSkills
          : inferDefaultSkillsForMachine(machine);

      requirements.push({
        machineId: Units.machineId(machineId),
        machineName,
        criticality,
        requiredSkillCodes,
      });

      machineMetaById.set(machineId, {
        machineName,
        zone: String(machine.id_zone_default || machine.code_zone || machine.zone || '—').trim(),
        criticality,
        requiredSkillCodes,
      });
    }

    const reports = PolyvalenceBusFactorEngine.analyzePlantRisks(enrichedTechs, requirements);

    let atRiskMachinesCount = 0;
    let zeroCoverageAlertsCount = 0;
    let spofAlertsCount = 0;
    let readyToPairCount = 0;
    let plantMinBusFactor = reports.length > 0 ? Number.POSITIVE_INFINITY : 0;

    const machineCards: EnrichedMachineSkillCard[] = reports.map((report) => {
      if (report.isAtHumanRisk) atRiskMachinesCount += 1;
      if (report.minimumBusFactor < plantMinBusFactor) {
        plantMinBusFactor = report.minimumBusFactor;
      }
      for (const rec of report.trainingRecommendations) {
        if (rec.severity === 'ZERO_COVERAGE_EMERGENCY') zeroCoverageAlertsCount += 1;
        else spofAlertsCount += 1;
        if (rec.mentorTechnicianId && rec.traineeTechnicianId) readyToPairCount += 1;
      }

      const meta = machineMetaById.get(report.machineId)!;
      return {
        machineId: report.machineId,
        machineName: meta.machineName,
        zone: meta.zone,
        criticality: meta.criticality,
        requiredSkillCodes: meta.requiredSkillCodes,
        report,
      };
    });

    if (!Number.isFinite(plantMinBusFactor)) {
      plantMinBusFactor = 0;
    }

    return {
      skillCatalog: STANDARD_INDUSTRIAL_SKILLS,
      technicians: enrichedTechs,
      machineCards,
      atRiskMachinesCount,
      zeroCoverageAlertsCount,
      spofAlertsCount,
      readyToPairCount,
      plantMinimumBusFactor: plantMinBusFactor,
    };
  }
}
