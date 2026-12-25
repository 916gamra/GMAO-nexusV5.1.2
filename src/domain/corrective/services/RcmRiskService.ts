/**
 * RCM Dynamic Risk Matrix & Criticality Scoring Service (GMAO / EAM)
 *
 * Pure domain service (strict TypeScript, zero UI dependencies):
 * - Computes Dynamic Priority Score (RPN):
 *     Dynamic Priority Score = (Safety * 2 + Production) * Probability
 *   where each rating is strictly validated/clamped to integer [1..5] (score range [3..75]).
 * - Safety carries a 2x multiplier so energy/mechanical safety hazards never slip behind routine work.
 * - Sorts corrective DI/BT queues deterministically by risk score descending.
 * - Generates structured `RCM_PRIORITY_OVERRIDDEN` audit trail payloads for manual priority overrides.
 */

import type { IMachine } from '../../../types/domain';
import type { CorrectiveInterventionItem } from '../../../types/store';

export type RcmScaleRating = 1 | 2 | 3 | 4 | 5;

export type RcmRiskBand = 'CRITICAL_RPN' | 'HIGH_RPN' | 'MEDIUM_RPN' | 'LOW_RPN';

export interface RcmRiskInput {
  safetyImpact?: number | string | null;
  productionImpact?: number | string | null;
  failureProbability?: number | string | null;
}

export interface RcmRiskAssessment {
  safetyImpact: RcmScaleRating;
  productionImpact: RcmScaleRating;
  failureProbability: RcmScaleRating;
  /** (Safety * 2 + Production) * Probability — integer range [3..75] */
  dynamicPriorityScore: number;
  band: RcmRiskBand;
  isCriticalRpn: boolean;
  recommendedPriorite: 'HAUTE' | 'MOYENNE' | 'BASSE';
  /** True when at least one explicit 1..5 RCM factor was set on the DI/BT or Machine */
  isExplicit: boolean;
  badgeLabelFr: string;
  formulaSummary: string;
}

export interface RcmRankedCorrectiveItem<
  T extends CorrectiveInterventionItem = CorrectiveInterventionItem
> {
  item: T;
  assessment: RcmRiskAssessment;
}

export interface RcmSortOptions {
  /** Threshold at or above which an item receives CRITICAL_RPN badge (default: 45) */
  criticalThreshold?: number;
  /** Keep closed BTs ('CLOTURE') after open/in-progress items (default: true) */
  keepClosedLast?: boolean;
}

export interface RcmPriorityOverrideAuditInput {
  interventionId: string;
  numBt?: string;
  machineCode?: string;
  previousPriorite?: string;
  nextPriorite: string;
  previousAssessment: RcmRiskAssessment;
  nextAssessment: RcmRiskAssessment;
  reason: string;
  actorId: string;
  actorName: string;
  actorRole: string;
}

export const DEFAULT_RCM_CRITICAL_THRESHOLD = 45;
export const DEFAULT_RCM_HIGH_THRESHOLD = 28;
export const DEFAULT_RCM_MEDIUM_THRESHOLD = 15;

export const RCM_SCALE_LABELS: Record<RcmScaleRating, string> = {
  1: '1 — Négligeable',
  2: '2 — Mineur',
  3: '3 — Modéré',
  4: '4 — Majeur',
  5: '5 — Critique / Grave',
};

/**
 * Clamps any numeric input to a valid RCM integer rating in [1..5].
 * Returns `null` when input is empty/undefined/NaN so callers can fall back explicitly.
 */
export function parseRcmScaleRating(raw: unknown): RcmScaleRating | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded <= 1) return 1;
  if (rounded === 2) return 2;
  if (rounded === 3) return 3;
  if (rounded === 4) return 4;
  return 5;
}

function normalizeKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

function isClosedIntervention(item: CorrectiveInterventionItem): boolean {
  const statut = normalizeKey(item.statut || item.status);
  return statut === 'CLOTURE' || statut === 'CLOTUREE' || normalizeKey(item.action_fermee) === 'OUI';
}

function inferDefaultsFromContext(
  intervention: CorrectiveInterventionItem,
  machine?: IMachine | null
): {
  safety: RcmScaleRating;
  production: RcmScaleRating;
  probability: RcmScaleRating;
} {
  const prio = normalizeKey(intervention.priorite);
  const isStopped =
    intervention.arret_machine === true ||
    normalizeKey(intervention.arret_machine) === 'OUI' ||
    Number(intervention.temps_arret_minutes || 0) > 0;
  const isSafetyPanne =
    Boolean(intervention.requires_loto) ||
    normalizeKey(intervention.type_panne).includes('SECUR') ||
    normalizeKey(intervention.type_panne).includes('ELEC') ||
    normalizeKey(intervention.anomalie).includes('SECURIT') ||
    normalizeKey(intervention.anomalie).includes('INCEND') ||
    normalizeKey(intervention.anomalie).includes('FUITE');

  const machineCrit = normalizeKey(
    (machine as Record<string, unknown> | null | undefined)?.criticite ??
      (machine as Record<string, unknown> | null | undefined)?.criticalite
  );

  let safety: RcmScaleRating = 2;
  if (isSafetyPanne) {
    safety = prio === 'HAUTE' || prio === 'URGENTE' || prio === 'CRITIQUE' ? 5 : 4;
  } else if (prio === 'CRITIQUE' || prio === 'URGENTE') {
    safety = 4;
  } else if (prio === 'HAUTE') {
    safety = 3;
  } else if (prio === 'BASSE' || prio === 'FAIBLE') {
    safety = 1;
  }

  let production: RcmScaleRating = 2;
  if (isStopped && (machineCrit === 'A' || prio === 'HAUTE' || prio === 'CRITIQUE' || prio === 'URGENTE')) {
    production = 5;
  } else if (isStopped || machineCrit === 'A') {
    production = 4;
  } else if (prio === 'HAUTE' || machineCrit === 'B') {
    production = 3;
  } else if (prio === 'BASSE' || prio === 'FAIBLE') {
    production = 1;
  }

  let probability: RcmScaleRating = 2;
  if (prio === 'CRITIQUE' || prio === 'URGENTE') {
    probability = 4;
  } else if (prio === 'HAUTE') {
    probability = 3;
  } else if (prio === 'BASSE' || prio === 'FAIBLE') {
    probability = 1;
  }

  return { safety, production, probability };
}

/**
 * Pure RCM Dynamic Priority Score calculation:
 *   Dynamic Priority Score = (Safety * 2 + Production) * Probability
 */
export function computeRcmDynamicPriorityScore(
  safetyImpact: RcmScaleRating,
  productionImpact: RcmScaleRating,
  failureProbability: RcmScaleRating
): number {
  return (safetyImpact * 2 + productionImpact) * failureProbability;
}

/**
 * Classifies a dynamic priority score into an RCM Risk Band.
 * Severe safety exposure (Safety = 5 with Probability >= 3) is escalated to CRITICAL_RPN
 * even if production impact is low, preventing safety hazards from being deprioritized.
 */
export function classifyRcmRiskBand(
  score: number,
  safetyImpact: RcmScaleRating,
  failureProbability: RcmScaleRating,
  criticalThreshold: number = DEFAULT_RCM_CRITICAL_THRESHOLD
): RcmRiskBand {
  const safeThreshold = Math.max(15, Math.min(75, Math.round(criticalThreshold)));
  if (score >= safeThreshold || (safetyImpact === 5 && failureProbability >= 3)) {
    return 'CRITICAL_RPN';
  }
  if (score >= DEFAULT_RCM_HIGH_THRESHOLD) return 'HIGH_RPN';
  if (score >= DEFAULT_RCM_MEDIUM_THRESHOLD) return 'MEDIUM_RPN';
  return 'LOW_RPN';
}

/**
 * Computes a complete RCM Risk Assessment for a direct 1..5 input triplet.
 */
export function evaluateRcmRiskInput(
  input: RcmRiskInput,
  criticalThreshold: number = DEFAULT_RCM_CRITICAL_THRESHOLD
): RcmRiskAssessment {
  const parsedSafety = parseRcmScaleRating(input.safetyImpact);
  const parsedProduction = parseRcmScaleRating(input.productionImpact);
  const parsedProb = parseRcmScaleRating(input.failureProbability);

  const safetyImpact: RcmScaleRating = parsedSafety ?? 2;
  const productionImpact: RcmScaleRating = parsedProduction ?? 2;
  const failureProbability: RcmScaleRating = parsedProb ?? 2;
  const isExplicit = parsedSafety !== null || parsedProduction !== null || parsedProb !== null;

  const dynamicPriorityScore = computeRcmDynamicPriorityScore(
    safetyImpact,
    productionImpact,
    failureProbability
  );
  const band = classifyRcmRiskBand(
    dynamicPriorityScore,
    safetyImpact,
    failureProbability,
    criticalThreshold
  );
  const isCriticalRpn = band === 'CRITICAL_RPN';
  const recommendedPriorite: 'HAUTE' | 'MOYENNE' | 'BASSE' =
    band === 'CRITICAL_RPN' || band === 'HIGH_RPN'
      ? 'HAUTE'
      : band === 'MEDIUM_RPN'
      ? 'MOYENNE'
      : 'BASSE';

  const badgeLabelFr =
    band === 'CRITICAL_RPN'
      ? 'CRITICAL RPN'
      : band === 'HIGH_RPN'
      ? 'RISQUE ÉLEVÉ'
      : band === 'MEDIUM_RPN'
      ? 'RISQUE MODÉRÉ'
      : 'RISQUE FAIBLE';

  return {
    safetyImpact,
    productionImpact,
    failureProbability,
    dynamicPriorityScore,
    band,
    isCriticalRpn,
    recommendedPriorite,
    isExplicit,
    badgeLabelFr,
    formulaSummary: `(${safetyImpact}×2 + ${productionImpact}) × ${failureProbability} = ${dynamicPriorityScore}`,
  };
}

/**
 * Evaluates a corrective DI/BT using explicit intervention ratings first,
 * falling back to its parent registered machine's RCM ratings, then contextual inference.
 */
export function evaluateCorrectiveRcmRisk(
  intervention: CorrectiveInterventionItem,
  machine?: IMachine | null,
  criticalThreshold: number = DEFAULT_RCM_CRITICAL_THRESHOLD
): RcmRiskAssessment {
  const inferred = inferDefaultsFromContext(intervention, machine);

  const explicitSafety =
    parseRcmScaleRating(intervention.safety_impact) ??
    parseRcmScaleRating(machine?.safety_impact);
  const explicitProduction =
    parseRcmScaleRating(intervention.production_impact) ??
    parseRcmScaleRating(machine?.production_impact);
  const explicitProb =
    parseRcmScaleRating(intervention.failure_probability) ??
    parseRcmScaleRating(machine?.failure_probability);

  const safetyImpact: RcmScaleRating = explicitSafety ?? inferred.safety;
  const productionImpact: RcmScaleRating = explicitProduction ?? inferred.production;
  const failureProbability: RcmScaleRating = explicitProb ?? inferred.probability;
  const isExplicit =
    explicitSafety !== null || explicitProduction !== null || explicitProb !== null;

  const base = evaluateRcmRiskInput(
    {
      safetyImpact,
      productionImpact,
      failureProbability,
    },
    criticalThreshold
  );

  return {
    ...base,
    isExplicit,
  };
}

function buildMachineIndex(machines: readonly IMachine[]): Map<string, IMachine> {
  const map = new Map<string, IMachine>();
  for (const m of machines) {
    if (!m) continue;
    const keys = [m.id_machine_registered, m.id_machine, m.code, m.id];
    for (const k of keys) {
      const norm = normalizeKey(k);
      if (norm && !map.has(norm)) {
        map.set(norm, m);
      }
    }
  }
  return map;
}

function resolveInterventionTimestampMs(item: CorrectiveInterventionItem): number {
  const raw =
    item.created_at ||
    item.date_demande ||
    item.demande_date ||
    item.date_debut ||
    item.date ||
    '';
  if (!raw) return Number.MAX_SAFE_INTEGER;
  const ms = Date.parse(String(raw));
  return Number.isFinite(ms) ? ms : Number.MAX_SAFE_INTEGER;
}

/**
 * Deterministically ranks a corrective DI/BT queue by RCM Dynamic Priority Score descending.
 * Tie-breakers: Safety Impact desc -> Production Impact desc -> Oldest request first (FIFO).
 */
export function rankCorrectiveQueueByRcmRisk<T extends CorrectiveInterventionItem>(
  interventions: readonly T[],
  machines: readonly IMachine[] = [],
  options: RcmSortOptions = {}
): RcmRankedCorrectiveItem<T>[] {
  const criticalThreshold = options.criticalThreshold ?? DEFAULT_RCM_CRITICAL_THRESHOLD;
  const keepClosedLast = options.keepClosedLast !== false;
  const machineIndex = buildMachineIndex(machines);

  const ranked = (interventions || []).map((item) => {
    const machKey = normalizeKey(
      item.code_machine || item.id_machine_registered || item.id_machine
    );
    const machine = machKey ? machineIndex.get(machKey) ?? null : null;
    const assessment = evaluateCorrectiveRcmRisk(item, machine, criticalThreshold);
    return { item, assessment };
  });

  ranked.sort((a, b) => {
    if (keepClosedLast) {
      const aClosed = isClosedIntervention(a.item) ? 1 : 0;
      const bClosed = isClosedIntervention(b.item) ? 1 : 0;
      if (aClosed !== bClosed) return aClosed - bClosed;
    }

    if (b.assessment.dynamicPriorityScore !== a.assessment.dynamicPriorityScore) {
      return b.assessment.dynamicPriorityScore - a.assessment.dynamicPriorityScore;
    }
    if (b.assessment.safetyImpact !== a.assessment.safetyImpact) {
      return b.assessment.safetyImpact - a.assessment.safetyImpact;
    }
    if (b.assessment.productionImpact !== a.assessment.productionImpact) {
      return b.assessment.productionImpact - a.assessment.productionImpact;
    }
    return resolveInterventionTimestampMs(a.item) - resolveInterventionTimestampMs(b.item);
  });

  return ranked;
}

/**
 * Builds a canonical `AUDIT_EVENTS` payload whenever a supervisor manually overrides
 * priority or RCM risk factors on a corrective DI/BT.
 */
export function buildRcmPriorityOverrideAuditPayload(input: RcmPriorityOverrideAuditInput): {
  actorId: string;
  actorName: string;
  actorRole: string;
  actionType: 'RCM_PRIORITY_OVERRIDDEN';
  entityType: 'CORRECTIVE_BT';
  entityId: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  meta: { summary: string };
} {
  const label = input.numBt || input.interventionId;
  const cleanReason = String(input.reason || 'Ajustement manuel priorité RCM').trim();
  return {
    actorId: input.actorId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    actionType: 'RCM_PRIORITY_OVERRIDDEN',
    entityType: 'CORRECTIVE_BT',
    entityId: input.interventionId,
    before: {
      priorite: input.previousPriorite || 'MOYENNE',
      rpn: input.previousAssessment.dynamicPriorityScore,
      band: input.previousAssessment.band,
      safety_impact: input.previousAssessment.safetyImpact,
      production_impact: input.previousAssessment.productionImpact,
      failure_probability: input.previousAssessment.failureProbability,
    },
    after: {
      priorite: input.nextPriorite,
      rpn: input.nextAssessment.dynamicPriorityScore,
      band: input.nextAssessment.band,
      safety_impact: input.nextAssessment.safetyImpact,
      production_impact: input.nextAssessment.productionImpact,
      failure_probability: input.nextAssessment.failureProbability,
      rcm_priority_override: true,
      rcm_override_reason: cleanReason,
      machineCode: input.machineCode || '',
    },
    meta: {
      summary: `Surcharge priorité RCM sur ${label} : RPN ${input.previousAssessment.dynamicPriorityScore} → ${input.nextAssessment.dynamicPriorityScore} (Priorité ${input.previousPriorite || 'MOYENNE'} → ${input.nextPriorite}) — ${cleanReason}`,
    },
  };
}
