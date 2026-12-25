/**
 * Energy & Consumption Efficiency Analytics Engine (SEC — Specific Energy Consumption)
 *
 * Pure domain service (strict TypeScript, zero UI dependencies):
 * - Computes Specific Energy Consumption between consecutive valid operating-hour & energy readings:
 *     SEC = Delta_Energy (kWh | L | Nm3) / Delta_Operating_Hours (h)
 * - Enforces physical & dimensional hygiene:
 *     - Rejects counter-reset intervals (`isMeterReset === true`)
 *     - Rejects non-positive operating deltas (Delta_Hours <= 0)
 *     - Rejects negative energy deltas (Delta_Energy < 0, e.g. sub-meter swap)
 * - Resolves machine Baseline SEC in priority order:
 *     1. Explicit machine `baseline_sec` (> 0)
 *     2. Linked `CompTemplate` `baseline_sec` (> 0)
 *     3. Empirical baseline = mean SEC of the first 3 valid post-maintenance / earliest intervals
 * - Detects hidden mechanical degradation when current SEC exceeds Baseline SEC by > 15%
 *   (configurable `alertThresholdPct`), generating actionable mechanical inspection recommendations
 *   (filter clogging, lubrication drift, bearing friction, misalignment).
 */

import type { ICompTemplate, IMachine } from '../../types/domain';
import type { EnergyReadingUnit, IMeterReading } from '../../types/meter';
import type { CorrectiveInterventionItem } from '../../types/store';

export type EnergyEfficiencyStatus =
  | 'INSUFFICIENT_DATA'
  | 'NOMINAL'
  | 'WATCH'
  | 'EFFICIENCY_ALERT';

export type BaselineSecSource = 'MACHINE_CONFIG' | 'COMP_TEMPLATE' | 'FIRST_3_INTERVALS' | 'NONE';

export interface EnergySecInterval {
  fromReadingId: string;
  toReadingId: string;
  fromDate: string;
  toDate: string;
  deltaHours: number;
  deltaEnergy: number;
  /** Specific Energy Consumption (energyUnit / hour) */
  sec: number;
  energyUnit: EnergyReadingUnit;
}

export interface MachineEnergyEfficiencyReport {
  machineCode: string;
  machineDesignation: string;
  energyUnit: EnergyReadingUnit;
  secUnitLabel: string;
  status: EnergyEfficiencyStatus;
  intervalCount: number;
  intervals: EnergySecInterval[];
  currentSec: number | null;
  baselineSec: number | null;
  baselineSource: BaselineSecSource;
  /** Signed percentage drift: ((currentSec - baselineSec) / baselineSec) * 100 */
  driftPct: number | null;
  alertThresholdPct: number;
  latestEnergyReading: number | null;
  latestOperatingHours: number | null;
  latestReadingDate: string | null;
  mechanicalRecommendations: string[];
  diagnosticFr: string;
}

export interface FleetEnergyEfficiencySummary {
  trackedMachinesCount: number;
  alertCount: number;
  watchCount: number;
  nominalCount: number;
  machines: MachineEnergyEfficiencyReport[];
}

export interface EvaluateMachineEnergyOptions {
  machineCode: string;
  machine?: IMachine | null;
  compTemplates?: readonly ICompTemplate[];
  readings: readonly IMeterReading[];
  /** Explicit override baseline SEC (> 0) */
  explicitBaselineSec?: number;
  /** Alert threshold percentage above baseline (default: 15%) */
  alertThresholdPct?: number;
  /** Watch threshold percentage above baseline (default: 8%) */
  watchThresholdPct?: number;
}

function normalizeKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function formatSecUnit(unit: EnergyReadingUnit): string {
  if (unit === 'L') return 'L/h';
  if (unit === 'Nm3') return 'Nm³/h';
  return 'kWh/h';
}

function resolveReadingTimestampMs(reading: IMeterReading): number {
  const createdMs = Date.parse(String(reading.createdAt || ''));
  if (Number.isFinite(createdMs)) return createdMs;
  const dateMs = Date.parse(String(reading.date_releve || ''));
  return Number.isFinite(dateMs) ? dateMs : 0;
}

/**
 * Pure scalar Specific Energy Consumption helper:
 *   SEC = deltaEnergy / deltaOperatingHours
 * Returns null if physical dimensions are invalid (non-positive hours or negative energy).
 */
export function computeSpecificEnergyConsumption(
  deltaEnergy: number,
  deltaOperatingHours: number
): number | null {
  if (!Number.isFinite(deltaEnergy) || !Number.isFinite(deltaOperatingHours)) return null;
  if (deltaOperatingHours <= 0 || deltaEnergy < 0) return null;
  return round2(deltaEnergy / deltaOperatingHours);
}

/**
 * Resolves the baseline SEC from explicit config, linked CompTemplate, or the first 3 valid intervals.
 */
function resolveBaselineSec(params: {
  explicitBaselineSec?: number;
  machine?: IMachine | null;
  compTemplates?: readonly ICompTemplate[];
  intervals: readonly EnergySecInterval[];
}): { baselineSec: number | null; source: BaselineSecSource } {
  const explicit = Number(params.explicitBaselineSec);
  if (Number.isFinite(explicit) && explicit > 0) {
    return { baselineSec: round2(explicit), source: 'MACHINE_CONFIG' };
  }

  const machineBaseline = Number(params.machine?.baseline_sec);
  if (Number.isFinite(machineBaseline) && machineBaseline > 0) {
    return { baselineSec: round2(machineBaseline), source: 'MACHINE_CONFIG' };
  }

  // Match CompTemplate by id_templates / id_template / linked component template IDs
  const templateKeys = new Set<string>();
  const m = params.machine;
  if (m) {
    const rawTpl = normalizeKey(m.id_templates);
    if (rawTpl) templateKeys.add(rawTpl);
    if (Array.isArray(m.components_reels)) {
      for (const comp of m.components_reels) {
        const compRec = comp as unknown as Record<string, unknown>;
        const cKey = normalizeKey(compRec.id_template ?? compRec.id_templates);
        if (cKey) templateKeys.add(cKey);
      }
    }
  }

  if (templateKeys.size > 0 && Array.isArray(params.compTemplates)) {
    for (const tpl of params.compTemplates) {
      const ids = [tpl.id, tpl.id_template, tpl.id_templates, tpl.code, tpl.ref].map(normalizeKey);
      const matches = ids.some((id) => id && templateKeys.has(id));
      const tplBaseline = Number(tpl.baseline_sec);
      if (matches && Number.isFinite(tplBaseline) && tplBaseline > 0) {
        return { baselineSec: round2(tplBaseline), source: 'COMP_TEMPLATE' };
      }
    }
  }

  // Fallback: average of the first 3 valid SEC intervals (post-commissioning / post-maintenance baseline)
  if (params.intervals.length > 0) {
    const sample = params.intervals.slice(0, Math.min(3, params.intervals.length));
    const mean = sample.reduce((sum, item) => sum + item.sec, 0) / sample.length;
    if (Number.isFinite(mean) && mean > 0) {
      return { baselineSec: round2(mean), source: 'FIRST_3_INTERVALS' };
    }
  }

  return { baselineSec: null, source: 'NONE' };
}

/**
 * Computes the complete SEC efficiency report for a single registered machine.
 */
export function evaluateMachineEnergyEfficiency(
  options: EvaluateMachineEnergyOptions
): MachineEnergyEfficiencyReport {
  const cleanCode = normalizeKey(options.machineCode);
  const alertThresholdPct = Math.max(1, Number(options.alertThresholdPct ?? 15));
  const watchThresholdPct = Math.max(1, Math.min(alertThresholdPct, Number(options.watchThresholdPct ?? 8)));
  const machineDesignation = String(
    options.machine?.designation || options.machine?.nom || cleanCode || 'Machine'
  ).trim();

  // Filter readings for target machine that carry an energy counter reading and operating hours
  const relevantReadings = (options.readings || [])
    .filter((r) => {
      if (!r) return false;
      if (normalizeKey(r.machineId) !== cleanCode) return false;
      if (r.unite && r.unite !== 'Heures') return false;
      const energy = Number(r.energy_reading_kwh);
      const hours = Number(r.valeur);
      return Number.isFinite(energy) && energy >= 0 && Number.isFinite(hours) && hours >= 0;
    })
    .sort((a, b) => resolveReadingTimestampMs(a) - resolveReadingTimestampMs(b));

  const latestReading =
    relevantReadings.length > 0 ? relevantReadings[relevantReadings.length - 1] : null;
  const energyUnit: EnergyReadingUnit = latestReading?.energy_unit ?? 'kWh';
  const secUnitLabel = formatSecUnit(energyUnit);

  const intervals: EnergySecInterval[] = [];
  for (let i = 1; i < relevantReadings.length; i++) {
    const prev = relevantReadings[i - 1];
    const curr = relevantReadings[i];
    if (curr.isMeterReset) continue;

    const deltaHours = Number(curr.valeur) - Number(prev.valeur);
    const deltaEnergy = Number(curr.energy_reading_kwh) - Number(prev.energy_reading_kwh);
    const sec = computeSpecificEnergyConsumption(deltaEnergy, deltaHours);
    if (sec === null) continue;

    intervals.push({
      fromReadingId: prev.id,
      toReadingId: curr.id,
      fromDate: prev.date_releve,
      toDate: curr.date_releve,
      deltaHours: round2(deltaHours),
      deltaEnergy: round2(deltaEnergy),
      sec,
      energyUnit: curr.energy_unit ?? energyUnit,
    });
  }

  if (intervals.length === 0) {
    return {
      machineCode: cleanCode,
      machineDesignation,
      energyUnit,
      secUnitLabel,
      status: 'INSUFFICIENT_DATA',
      intervalCount: 0,
      intervals: [],
      currentSec: null,
      baselineSec: null,
      baselineSource: 'NONE',
      driftPct: null,
      alertThresholdPct,
      latestEnergyReading: latestReading ? Number(latestReading.energy_reading_kwh) : null,
      latestOperatingHours: latestReading ? Number(latestReading.valeur) : null,
      latestReadingDate: latestReading ? latestReading.date_releve : null,
      mechanicalRecommendations: [],
      diagnosticFr:
        'Minimum 2 relevés consécutifs (heures de fonctionnement + énergie) requis pour calculer le SEC.',
    };
  }

  const currentSec = intervals[intervals.length - 1].sec;
  const { baselineSec, source: baselineSource } = resolveBaselineSec({
    explicitBaselineSec: options.explicitBaselineSec,
    machine: options.machine,
    compTemplates: options.compTemplates,
    intervals,
  });

  const driftPct =
    baselineSec !== null && baselineSec > 0
      ? round2(((currentSec - baselineSec) / baselineSec) * 100)
      : null;

  let status: EnergyEfficiencyStatus = 'NOMINAL';
  if (driftPct !== null && driftPct > alertThresholdPct) {
    status = 'EFFICIENCY_ALERT';
  } else if (driftPct !== null && driftPct >= watchThresholdPct) {
    status = 'WATCH';
  }

  const mechanicalRecommendations: string[] =
    status === 'EFFICIENCY_ALERT'
      ? [
          'Contrôler le colmatage des filtres (air, huile, aspiration hydraulique).',
          'Vérifier la lubrification, la tension des courroies et l’alignement des accouplements.',
          'Inspecter les paliers / roulements (frottement mécanique ou échauffement anormal).',
        ]
      : status === 'WATCH'
      ? ['Surveiller le prochain relevé SEC et vérifier le graissage courant.']
      : [];

  const driftSign = driftPct !== null && driftPct > 0 ? '+' : '';
  const diagnosticFr =
    status === 'EFFICIENCY_ALERT'
      ? `Dérive énergétique critique (${driftSign}${driftPct}% > +${alertThresholdPct}%) : SEC actuel ${currentSec} ${secUnitLabel} vs référence ${baselineSec} ${secUnitLabel}. Inspection mécanique recommandée (filtres, lubrification, frottement paliers).`
      : status === 'WATCH'
      ? `Surconsommation modérée (${driftSign}${driftPct}%) : SEC ${currentSec} ${secUnitLabel} vs référence ${baselineSec} ${secUnitLabel}.`
      : `Rendement énergétique nominal : SEC ${currentSec} ${secUnitLabel} (référence ${baselineSec ?? currentSec} ${secUnitLabel}).`;

  return {
    machineCode: cleanCode,
    machineDesignation,
    energyUnit,
    secUnitLabel,
    status,
    intervalCount: intervals.length,
    intervals,
    currentSec,
    baselineSec,
    baselineSource,
    driftPct,
    alertThresholdPct,
    latestEnergyReading: latestReading ? Number(latestReading.energy_reading_kwh) : null,
    latestOperatingHours: latestReading ? Number(latestReading.valeur) : null,
    latestReadingDate: latestReading ? latestReading.date_releve : null,
    mechanicalRecommendations,
    diagnosticFr,
  };
}

/**
 * Evaluates energy efficiency across all machines that have at least one energy reading.
 */
export function evaluateFleetEnergyEfficiency(params: {
  machines: readonly IMachine[];
  readings: readonly IMeterReading[];
  compTemplates?: readonly ICompTemplate[];
  alertThresholdPct?: number;
}): FleetEnergyEfficiencySummary {
  const machineMap = new Map<string, IMachine>();
  for (const m of params.machines || []) {
    const code = normalizeKey(m.id_machine_registered ?? m.id_machine ?? m.code ?? m.id);
    if (code && !machineMap.has(code)) {
      machineMap.set(code, m);
    }
  }

  const machineCodesWithEnergy = new Set<string>();
  for (const r of params.readings || []) {
    const energy = Number(r?.energy_reading_kwh);
    if (Number.isFinite(energy) && energy >= 0) {
      const code = normalizeKey(r.machineId);
      if (code) machineCodesWithEnergy.add(code);
    }
  }

  const reports: MachineEnergyEfficiencyReport[] = [];
  for (const code of machineCodesWithEnergy) {
    reports.push(
      evaluateMachineEnergyEfficiency({
        machineCode: code,
        machine: machineMap.get(code) ?? null,
        compTemplates: params.compTemplates,
        readings: params.readings,
        alertThresholdPct: params.alertThresholdPct ?? 15,
      })
    );
  }

  const severityOrder: Record<EnergyEfficiencyStatus, number> = {
    EFFICIENCY_ALERT: 0,
    WATCH: 1,
    NOMINAL: 2,
    INSUFFICIENT_DATA: 3,
  };
  reports.sort((a, b) => {
    const diff = severityOrder[a.status] - severityOrder[b.status];
    if (diff !== 0) return diff;
    return (b.driftPct ?? -999) - (a.driftPct ?? -999);
  });

  return {
    trackedMachinesCount: reports.length,
    alertCount: reports.filter((r) => r.status === 'EFFICIENCY_ALERT').length,
    watchCount: reports.filter((r) => r.status === 'WATCH').length,
    nominalCount: reports.filter((r) => r.status === 'NOMINAL').length,
    machines: reports,
  };
}

/**
 * Builds a preventive mechanical inspection DI payload when a machine exhibits > 15% SEC drift.
 */
export function buildEnergyDriftInspectionDiPayload(
  report: MachineEnergyEfficiencyReport,
  operatorName = 'Analyseur Efficacité Énergétique (SEC)'
): Partial<CorrectiveInterventionItem> {
  return {
    code_machine: report.machineCode,
    type_panne: 'M',
    anomalie: `[DÉRIVE SEC +${report.driftPct ?? 0}%] Surconsommation énergétique sur ${report.machineDesignation} (${report.currentSec} ${report.secUnitLabel} vs réf. ${report.baselineSec} ${report.secUnitLabel})`,
    travail_a_faire:
      report.mechanicalRecommendations.join(' ') ||
      'Inspection mécanique préventive : contrôler filtres, lubrification et frottements de paliers.',
    priorite: (report.driftPct ?? 0) >= 25 ? 'HAUTE' : 'MOYENNE',
    demandeur: operatorName,
    source: 'ENERGY_SEC_DRIFT_ALERT',
  };
}
