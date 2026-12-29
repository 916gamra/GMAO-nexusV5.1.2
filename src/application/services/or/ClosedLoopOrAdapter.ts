/**
 * @module ClosedLoopOrAdapter
 * @description
 * Pure read-only SSOT adapter bridging GMAO/EAM Nexus live collections into the
 * Closed-Loop Operations Research & Formal Systems engines without mutating
 * stock indices or injecting synthetic demo records in Empty Factory mode.
 */

import type {
  DiagnosticCheckMetadata,
  FaultCauseProfile,
} from '../../../domain/diagnostic/BayesianFaultDiagnosticEngine';
import {
  OpportunisticPmGroupingEngine,
  type CandidatePmTask,
  type OpportunisticGroupingPlan,
} from '../../../domain/preventive/OpportunisticPmGroupingEngine';
import {
  ClosedLoopVendorTopsisEngine,
  type RankedVendorScorecard,
  type TopsisCriterionWeights,
  type VendorReliabilityMetrics,
} from '../../../domain/procurement/ClosedLoopVendorTopsisEngine';
import type { VendorPerformanceRecord } from '../../../domain/compliance/vendorScorecardService';
import type { IReplenishmentOrder } from '../../../types/replenishment';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../../types/store';
import type { IMachine, IStockItem } from '../../../types/domain';
import { Units } from '../../../core/types/PhysicalUnits';

export type SearchEntityCategory = 'MACHINE' | 'STOCK_PDR' | 'WORK_ORDER';

export interface UnifiedSearchableItem {
  readonly id: string;
  readonly category: SearchEntityCategory;
  readonly code: string;
  readonly title: string;
  readonly subtitle: string;
  readonly keywords?: string;
  readonly targetTab: 'machines' | 'stock' | 'corrective';
}

export interface SearchCatalogInput {
  readonly machines: readonly IMachine[];
  readonly stockItems: readonly IStockItem[];
  readonly interventions: readonly CorrectiveInterventionItem[];
}

function asStr(val: unknown, fallback = ''): string {
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return fallback;
}

export function buildUnifiedSearchCatalog(input: SearchCatalogInput): readonly UnifiedSearchableItem[] {
  const out: UnifiedSearchableItem[] = [];

  for (const m of input.machines) {
    const rec = m as unknown as Record<string, unknown>;
    const code = (asStr(m.code_machine) || asStr(m.id)).trim();
    if (!code) continue;
    const title = (asStr(rec.designation) || asStr(m.nom) || code).trim();
    const zone = (asStr(m.id_zone_default) || asStr(rec.zone)).trim();
    const status = asStr(m.status, 'ACTIF').trim() || 'ACTIF';
    out.push({
      id: `machine:${code}`,
      category: 'MACHINE',
      code,
      title,
      subtitle: zone ? `Zone: ${zone} · ${status}` : status,
      keywords: [rec.reference, m.famille, m.marque, m.modele, rec.numero_serie]
        .map((v) => asStr(v))
        .filter(Boolean)
        .join(' '),
      targetTab: 'machines',
    });
  }

  for (const s of input.stockItems) {
    const rec = s as unknown as Record<string, unknown>;
    const code = (asStr(s.ref) || asStr(s.id)).trim();
    if (!code) continue;
    const title = asStr(s.designation, code).trim() || code;
    const qty = Number(rec.stock_actuel ?? rec.qte ?? s.stock_initial ?? 0);
    const unit = (asStr(rec.unite) || asStr(s.unite_mesure) || 'u').trim();
    const empl = (asStr(rec.emplacement) || asStr(rec.zone)).trim();
    const emplSuffix = empl ? ` · ${empl}` : '';
    out.push({
      id: `stock:${code}`,
      category: 'STOCK_PDR',
      code,
      title,
      subtitle: `${qty} ${unit}${emplSuffix}`,
      keywords: [rec.categorie, rec.fournisseur, rec.famille, rec.reference_fabricant]
        .map((v) => asStr(v))
        .filter(Boolean)
        .join(' '),
      targetTab: 'stock',
    });
  }

  for (const wo of input.interventions) {
    const rawId = (asStr(wo.num_bt) || asStr(wo.id)).trim();
    if (!rawId) continue;
    const machine = (asStr(wo.code_machine) || asStr(wo.machine)).trim();
    const status = (asStr(wo.statut) || asStr(wo.etat) || 'DEMANDE').trim();
    const title = (asStr(wo.anomalie) || asStr(wo.travail_a_faire) || asStr(wo.type_panne) || rawId).trim();
    out.push({
      id: `wo:${asStr(wo.id, rawId)}`,
      category: 'WORK_ORDER',
      code: rawId,
      title,
      subtitle: machine ? `${machine} · ${status}` : status,
      keywords: [wo.type_panne, wo.cause_racine, wo.failure_cause_code, wo.intervenant]
        .map((v) => asStr(v))
        .filter(Boolean)
        .join(' '),
      targetTab: 'corrective',
    });
  }

  return out;
}

/**
 * ISO 14224 baseline diagnostic fault profiles (AR/FR) calibrated for general
 * industrial assets. Priors are dynamically updated from real plant history
 * when closed corrective interventions carry matching `failure_cause_code`.
 */
const BASE_ISO14224_CAUSES: readonly FaultCauseProfile[] = [
  {
    causeCodeIso14224: '5.1',
    labelFr: 'Usure / Grippage Roulement',
    labelAr: 'تآكل أو تصلب محامل الدوران (رولمان)',
    priorProbability: 0.28,
    symptomLikelihoods: {
      HIGH_VIB: 0.9,
      TEMP_HIGH: 0.82,
      METAL_NOISE: 0.88,
      OIL_LEAK: 0.15,
      CURR_SPIKE: 0.55,
      SENSOR_ERR: 0.05,
    },
  },
  {
    causeCodeIso14224: '5.2',
    labelFr: 'Désalignement / Balourd Arbre',
    labelAr: 'عدم محاذاة أو اختلال توازن العمود',
    priorProbability: 0.22,
    symptomLikelihoods: {
      HIGH_VIB: 0.94,
      TEMP_HIGH: 0.45,
      METAL_NOISE: 0.35,
      OIL_LEAK: 0.2,
      CURR_SPIKE: 0.42,
      SENSOR_ERR: 0.08,
    },
  },
  {
    causeCodeIso14224: '3.4',
    labelFr: 'Fuite / Cavitation Hydraulique',
    labelAr: 'تسرب أو تكهف في الدائرة الهيدروليكية',
    priorProbability: 0.2,
    symptomLikelihoods: {
      HIGH_VIB: 0.62,
      TEMP_HIGH: 0.5,
      METAL_NOISE: 0.4,
      OIL_LEAK: 0.93,
      CURR_SPIKE: 0.3,
      SENSOR_ERR: 0.12,
    },
  },
  {
    causeCodeIso14224: '2.1',
    labelFr: 'Surcharge / Défaut Électrique Moteur',
    labelAr: 'حمل زائد أو عطل كهربائي بالمحرك',
    priorProbability: 0.18,
    symptomLikelihoods: {
      HIGH_VIB: 0.25,
      TEMP_HIGH: 0.85,
      METAL_NOISE: 0.12,
      OIL_LEAK: 0.04,
      CURR_SPIKE: 0.95,
      SENSOR_ERR: 0.1,
    },
  },
  {
    causeCodeIso14224: '4.3',
    labelFr: 'Dérive / Panne Capteur Instrumentation',
    labelAr: 'انحراف معايرة أو عطل حساس القياس',
    priorProbability: 0.12,
    symptomLikelihoods: {
      HIGH_VIB: 0.08,
      TEMP_HIGH: 0.08,
      METAL_NOISE: 0.03,
      OIL_LEAK: 0.04,
      CURR_SPIKE: 0.06,
      SENSOR_ERR: 0.96,
    },
  },
];

export const DEFAULT_ISO14224_BAYESIAN_CHECKS: readonly DiagnosticCheckMetadata[] = [
  {
    symptomCode: 'HIGH_VIB',
    questionFr: 'Vibrations anormales mesurées sur palier / carter ?',
    questionAr: 'هل يوجد اهتزاز مرتفع على كرسي المحمل أو الهيكل؟',
    checkDurationMinutes: 2,
  },
  {
    symptomCode: 'CURR_SPIKE',
    questionFr: 'Surintensité / pic de courant détecté au variateur ?',
    questionAr: 'هل يوجد ارتفاع مفاجئ في التيار الكهربائي؟',
    checkDurationMinutes: 1.5,
  },
  {
    symptomCode: 'TEMP_HIGH',
    questionFr: 'Échauffement excessif (> 75°C) au thermomètre IR ?',
    questionAr: 'هل درجة الحرارة مرتفعة عن الطبيعي (> 75°C)؟',
    checkDurationMinutes: 1,
  },
  {
    symptomCode: 'OIL_LEAK',
    questionFr: 'Trace de fuite huile / baisse pression hydraulique ?',
    questionAr: 'هل يوجد تسرب زيت أو هبوط في الضغط الهيدروليكي؟',
    checkDurationMinutes: 3,
  },
  {
    symptomCode: 'METAL_NOISE',
    questionFr: 'Bruit métallique / grincement mécanique anormal ?',
    questionAr: 'هل يُسمع صوت احتكاك معدني غير طبيعي؟',
    checkDurationMinutes: 1,
  },
  {
    symptomCode: 'SENSOR_ERR',
    questionFr: 'Signal capteur instable ou lecture automate incohérente ?',
    questionAr: 'هل إشارة الحساس غير مستقرة أو غير منطقية على PLC؟',
    checkDurationMinutes: 2.5,
  },
];

/**
 * Refines baseline priors with empirical Laplace-smoothed ISO 14224 failure
 * cause frequencies observed in real plant corrective interventions.
 */
export function buildEmpiricalBayesianCauses(
  interventions: readonly CorrectiveInterventionItem[]
): readonly FaultCauseProfile[] {
  const counts = new Map<string, number>();
  let totalMatched = 0;

  for (const wo of interventions) {
    const code = String(wo.failure_cause_code || '').trim().toUpperCase();
    if (!code) continue;
    for (const base of BASE_ISO14224_CAUSES) {
      if (code === base.causeCodeIso14224 || code.startsWith(base.causeCodeIso14224)) {
        counts.set(base.causeCodeIso14224, (counts.get(base.causeCodeIso14224) ?? 0) + 1);
        totalMatched++;
        break;
      }
    }
  }

  if (totalMatched === 0) {
    return BASE_ISO14224_CAUSES;
  }

  // Empirical Bayes blend: prior weight = 5 pseudo-observations for small-sample stability
  const priorStrength = 5;
  return BASE_ISO14224_CAUSES.map((base) => {
    const observed = counts.get(base.causeCodeIso14224) ?? 0;
    const updatedPrior =
      (base.priorProbability * priorStrength + observed) / (priorStrength + totalMatched);
    return {
      ...base,
      priorProbability: Number(updatedPrior.toFixed(4)),
    };
  });
}

function parseDateMs(raw?: unknown): number | null {
  const s = asStr(raw).trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? ms : null;
}

export interface OpportunisticPlanParams {
  readonly machineCode: string;
  readonly preventiveTasks: readonly PreventiveTaskItem[];
  readonly breakdownExpectedRepairMinutes: number;
  readonly spareParallelTechnicianMinutes: number;
  readonly lineDowntimeCostPerHourMad: number;
  readonly lookaheadHorizonDays?: number;
  readonly referenceDateYmd?: string;
}

const COMPLETED_PM_STATUSES = new Set(['TERMINE', 'CLOTURE', 'ARCHIVEE', 'DONE']);

function toCandidatePmTask(
  task: PreventiveTaskItem,
  targetMachine: string,
  refMs: number,
  fallbackIdx: number
): CandidatePmTask | null {
  const taskStatus = (asStr(task.statut) || asStr(task.status)).trim().toUpperCase();
  if (COMPLETED_PM_STATUSES.has(taskStatus)) {
    return null;
  }

  const assetTag = (asStr(task.code_machine) || asStr(task.machine)).trim().toUpperCase();
  if (targetMachine && assetTag && assetTag !== targetMachine) {
    return null;
  }

  const dueMs = parseDateMs(task.prochaine_echeance || task.date_echeance || task.next_due_date);
  const dueInDays = dueMs === null ? 7 : Math.max(0, Math.round((dueMs - refMs) / 86_400_000));

  const fallbackMin = task.duree_h === undefined ? 45 : Number(task.duree_h) * 60;
  const rawDuration = Number(task.duree_estimee_min ?? task.duration_minutes ?? fallbackMin);
  const durationMinutes = Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 45;

  const rawCycle = Number(task.frequence_jours ?? task.interval_days ?? 30);
  const cycleIntervalDays = Number.isFinite(rawCycle) && rawCycle > 0 ? rawCycle : 30;

  const rawCost = Number(task.cout_pieces_estime ?? task.parts_cost ?? 0);
  const partsCostMad = Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : 0;

  const requiresLineShutdown =
    task.arret_machine_requis === true ||
    task.requires_shutdown === true ||
    asStr(task.condition).toUpperCase().includes('ARRET') ||
    Boolean(targetMachine && assetTag === targetMachine);

  const taskTitle = (
    asStr(task.tache) ||
    asStr(task.titre) ||
    asStr(task.description) ||
    asStr(task.id)
  ).trim();

  return {
    pmTaskId: asStr(task.id) || asStr(task.code_tache) || `PM-${fallbackIdx}`,
    assetTag: assetTag || targetMachine || 'ASSET',
    taskTitle: taskTitle || undefined,
    durationMinutes,
    dueInDays,
    cycleIntervalDays,
    partsCostMad,
    requiresLineShutdown,
    kitAvailableInStock: task.kit_disponible !== false,
  };
}

/**
 * Evaluates real upcoming preventive tasks against an emergency breakdown window
 * using exact 0/1 Knapsack DP. Returns an empty plan if no eligible tasks exist.
 */
export function computeOpportunisticShutdownPlan(
  params: OpportunisticPlanParams
): OpportunisticGroupingPlan {
  const horizonDays = params.lookaheadHorizonDays ?? 14;
  const refMs =
    parseDateMs(params.referenceDateYmd) ??
    Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  const targetMachine = params.machineCode.trim().toUpperCase();

  // Type-safe unit normalization check via PhysicalUnits
  const repairMin = Units.minutes(Math.max(0, params.breakdownExpectedRepairMinutes));
  const spareMin = Units.minutes(Math.max(0, params.spareParallelTechnicianMinutes));
  const downtimeRate = Units.mad(Math.max(0, params.lineDowntimeCostPerHourMad));

  const candidates: CandidatePmTask[] = [];
  for (const task of params.preventiveTasks) {
    const candidate = toCandidatePmTask(task, targetMachine, refMs, candidates.length + 1);
    if (candidate) {
      candidates.push(candidate);
    }
  }

  return OpportunisticPmGroupingEngine.optimizeWindow(candidates, {
    breakdownExpectedRepairMinutes: repairMin,
    spareParallelTechnicianMinutes: spareMin,
    lineDowntimeCostPerHourMad: downtimeRate,
    lookaheadHorizonDays: horizonDays,
  });
}

function normalizeVendorKey(raw: unknown): string {
  return asStr(raw)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function resolveAvgUnitPrice(
  v: VendorPerformanceRecord,
  priceStats?: { readonly sum: number; readonly count: number }
): number {
  if (priceStats && priceStats.count > 0) {
    return priceStats.sum / priceStats.count;
  }
  if (v.totalPoCount > 0) {
    return v.totalPoSpend / Math.max(1, v.totalPoCount);
  }
  return v.totalCombinedSpend / Math.max(1, v.totalExternalJobsCount);
}

/**
 * Computes closed-loop TOPSIS ranking strictly from real SSOT vendor scorecard
 * records and PO line-level prices / lead-time variance.
 */
export function computeVendorTopsisRanking(
  vendors: readonly VendorPerformanceRecord[],
  replenishmentOrders: readonly IReplenishmentOrder[],
  weights?: TopsisCriterionWeights
): readonly RankedVendorScorecard[] {
  if (vendors.length === 0) return [];

  const priceAccumulator = new Map<string, { sum: number; count: number }>();
  const leadTimeAccumulator = new Map<string, number[]>();

  for (const po of replenishmentOrders) {
    const key = normalizeVendorKey(po.fournisseur);
    if (!key) continue;

    for (const item of po.items || []) {
      const unitPrice = Number(item.prix_unitaire_reel ?? item.prix_unitaire_estime ?? 0);
      if (Number.isFinite(unitPrice) && unitPrice > 0) {
        const prev = priceAccumulator.get(key) ?? { sum: 0, count: 0 };
        priceAccumulator.set(key, { sum: prev.sum + unitPrice, count: prev.count + 1 });
      }
    }

    const orderMs = parseDateMs(po.date_commande || po.date_creation);
    const receiptMs = parseDateMs(po.date_reception_reelle || po.date_reception);
    if (orderMs !== null && receiptMs !== null && receiptMs >= orderMs) {
      const days = (receiptMs - orderMs) / 86_400_000;
      const arr = leadTimeAccumulator.get(key) ?? [];
      arr.push(days);
      leadTimeAccumulator.set(key, arr);
    }
  }

  const metrics: VendorReliabilityMetrics[] = vendors.map((v) => {
    const avgUnitPrice = resolveAvgUnitPrice(v, priceAccumulator.get(v.vendorKey));

    const leadSamples = leadTimeAccumulator.get(v.vendorKey) ?? [];
    const sampleMean =
      leadSamples.length > 0
        ? leadSamples.reduce((a, b) => a + b, 0) / leadSamples.length
        : 14;
    const meanLead = v.avgPoLeadTimeDays ?? sampleMean;

    let stdDevLead = 0;
    if (leadSamples.length >= 2) {
      const avg = leadSamples.reduce((a, b) => a + b, 0) / leadSamples.length;
      const variance =
        leadSamples.reduce((acc, d) => acc + (d - avg) * (d - avg), 0) / leadSamples.length;
      stdDevLead = Math.sqrt(variance);
    }

    // Derive empirical field reliability proxy from rework rate (no rework = stronger field MTBF)
    const reworkRate = (v.reworkRatePct ?? 0) / 100;
    const qualityFactor = Math.max(0.15, 1 - reworkRate * 0.85);
    const otifFactor = v.otifRatePct !== null ? Math.min(1, Math.max(0, v.otifRatePct / 100)) : v.compositeScore / 100;
    const estimatedMtbfHours = Math.round(5000 * qualityFactor * (0.6 + 0.4 * otifFactor));

    return {
      vendorId: v.vendorKey,
      vendorName: v.vendorName,
      unitPriceMad: Math.max(1, Number(avgUnitPrice.toFixed(2))),
      meanLeadTimeDays: Math.max(0.5, Number(meanLead.toFixed(2))),
      leadTimeStdDevDays: Math.max(0, Number(stdDevLead.toFixed(2))),
      realizedFieldMtbfHours: Math.max(200, estimatedMtbfHours),
      onTimeInFullRate: Number(otifFactor.toFixed(4)),
    };
  });

  return ClosedLoopVendorTopsisEngine.rankVendors(metrics, weights);
}
