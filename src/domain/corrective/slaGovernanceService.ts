/**
 * Wave 3 Pillar 3A — Corrective SLA Watchdog & Escalation Governance Engine
 *
 * Pure deterministic service evaluating response/resolution SLAs for industrial
 * corrective work orders (DI / BT):
 *  - Priority-driven resolution targets (HAUTE / MOYENNE / BASSE)
 *  - Asset criticality multiplier (Criticality A / Critique tightens target SLA)
 *  - Optional SLA pause when work order is blocked on EN_ATTENTE_PDR
 *  - Live production-loss financial exposure (`elapsedHours × cout_arret_horaire`)
 *  - Compliance rate (% Respect SLA) & ranked escalation queue
 */

import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import type { IMachine } from '../../types/domain';
import type { CorrectiveInterventionItem } from '../../types/store';

export type CanonicalSlaPriority = 'HAUTE' | 'MOYENNE' | 'BASSE';

export type WorkOrderSlaStatus =
  | 'BREACHED'
  | 'AT_RISK'
  | 'ON_TRACK'
  | 'PAUSED_PDR'
  | 'MET'
  | 'BREACHED_CLOSED';

export interface ISlaPriorityTarget {
  responseHours: number;
  resolutionHours: number;
}

export interface ISlaPolicyConfig {
  targets: Record<CanonicalSlaPriority, ISlaPriorityTarget>;
  /** Multiplier applied when asset criticality is Class A / Critique (e.g. 0.75 = 25% tighter). */
  criticalAssetMultiplier: number;
  /** Fraction of target hours after which an active WO enters AT_RISK (default 0.75 = 75%). */
  atRiskThresholdRatio: number;
  /** When true, WOs in EN_ATTENTE_PDR are flagged PAUSED_PDR rather than breaching maintenance SLA. */
  pauseDuringPdrWait: boolean;
  updatedAt?: string;
}

export interface WorkOrderSlaEvaluation {
  woId: string;
  numBt: string;
  machineCode: string;
  machineDesignation: string;
  anomalie: string;
  statut: string;
  priority: CanonicalSlaPriority;
  isClosed: boolean;
  isCriticalAsset: boolean;
  isEscalated: boolean;
  escalationCount: number;
  startedAtIso: string;
  targetHours: number;
  elapsedHours: number;
  remainingMinutes: number; // negative when overdue
  progressPct: number;
  slaStatus: WorkOrderSlaStatus;
  hourlyDowntimeCost: number;
  productionLossExposure: number;
  intervenant: string;
  rawSource: CorrectiveInterventionItem;
}

export interface CorrectiveSlaPortfolioSummary {
  policy: ISlaPolicyConfig;
  referenceTimeIso: string;
  evaluations: WorkOrderSlaEvaluation[];
  byId: Record<string, WorkOrderSlaEvaluation>;
  openCount: number;
  breachedCount: number;
  atRiskCount: number;
  pausedPdrCount: number;
  onTrackCount: number;
  closedEvaluatedCount: number;
  closedMetCount: number;
  complianceRatePct: number;
  totalProductionLossExposure: number;
  escalationQueue: WorkOrderSlaEvaluation[];
}

export const DEFAULT_SLA_POLICY_CONFIG: ISlaPolicyConfig = {
  targets: {
    HAUTE: { responseHours: 1, resolutionHours: 4 },
    MOYENNE: { responseHours: 4, resolutionHours: 24 },
    BASSE: { responseHours: 24, resolutionHours: 72 },
  },
  criticalAssetMultiplier: 0.75,
  atRiskThresholdRatio: 0.75,
  pauseDuringPdrWait: true,
};

const HOUR_MS = 3_600_000;

function clampPositiveNumber(val: unknown, fallback: number, min = 0.25, max = 720): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n < min) return fallback;
  return Math.min(max, Math.round(n * 100) / 100);
}

export function sanitizeSlaPolicyConfig(
  raw?: Partial<ISlaPolicyConfig> | null
): ISlaPolicyConfig {
  const src = raw || {};
  const srcTargets = src.targets || ({} as Partial<Record<CanonicalSlaPriority, ISlaPriorityTarget>>);
  const multRaw = Number(src.criticalAssetMultiplier);
  const ratioRaw = Number(src.atRiskThresholdRatio);

  return {
    targets: {
      HAUTE: {
        responseHours: clampPositiveNumber(
          srcTargets.HAUTE?.responseHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.HAUTE.responseHours
        ),
        resolutionHours: clampPositiveNumber(
          srcTargets.HAUTE?.resolutionHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.HAUTE.resolutionHours
        ),
      },
      MOYENNE: {
        responseHours: clampPositiveNumber(
          srcTargets.MOYENNE?.responseHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.MOYENNE.responseHours
        ),
        resolutionHours: clampPositiveNumber(
          srcTargets.MOYENNE?.resolutionHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.MOYENNE.resolutionHours
        ),
      },
      BASSE: {
        responseHours: clampPositiveNumber(
          srcTargets.BASSE?.responseHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.BASSE.responseHours
        ),
        resolutionHours: clampPositiveNumber(
          srcTargets.BASSE?.resolutionHours,
          DEFAULT_SLA_POLICY_CONFIG.targets.BASSE.resolutionHours
        ),
      },
    },
    criticalAssetMultiplier:
      Number.isFinite(multRaw) && multRaw >= 0.4 && multRaw <= 1
        ? Math.round(multRaw * 100) / 100
        : DEFAULT_SLA_POLICY_CONFIG.criticalAssetMultiplier,
    atRiskThresholdRatio:
      Number.isFinite(ratioRaw) && ratioRaw >= 0.5 && ratioRaw <= 0.95
        ? Math.round(ratioRaw * 100) / 100
        : DEFAULT_SLA_POLICY_CONFIG.atRiskThresholdRatio,
    pauseDuringPdrWait:
      typeof src.pauseDuringPdrWait === 'boolean'
        ? src.pauseDuringPdrWait
        : DEFAULT_SLA_POLICY_CONFIG.pauseDuringPdrWait,
    updatedAt: typeof src.updatedAt === 'string' ? src.updatedAt : undefined,
  };
}

/**
 * @storagePolicy device-local-only (`docs/STORAGE_CONTRACT.md`, Section 4)
 * Persisted locally in browser `storageService` (`STORAGE_KEYS.SLA_POLICY_CONFIG`), intentionally
 * excluded from the 58-entity LAN SQLite sync (`ALLOWED_ENTITIES`).
 */
export function loadSlaPolicyConfig(): ISlaPolicyConfig {
  try {
    const raw = storageService.getItem(STORAGE_KEYS.SLA_POLICY_CONFIG);
    if (raw && typeof raw === 'object') {
      return sanitizeSlaPolicyConfig(raw as Partial<ISlaPolicyConfig>);
    }
  } catch {
    // Fallback safely to defaults
  }
  return { ...DEFAULT_SLA_POLICY_CONFIG, targets: { ...DEFAULT_SLA_POLICY_CONFIG.targets } };
}

export function saveSlaPolicyConfig(config: Partial<ISlaPolicyConfig>): ISlaPolicyConfig {
  const clean = sanitizeSlaPolicyConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  try {
    storageService.setItem(STORAGE_KEYS.SLA_POLICY_CONFIG, clean);
  } catch {
    // Ignore storage quota errors cleanly
  }
  return clean;
}

export function normalizeSlaPriority(raw: unknown): CanonicalSlaPriority {
  const upper = String(raw || '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  if (
    upper.includes('CRITIQUE') ||
    upper.includes('URGENT') ||
    upper === 'HAUTE' ||
    upper === 'HIGH' ||
    upper === 'P1'
  ) {
    return 'HAUTE';
  }
  if (upper.includes('BASSE') || upper.includes('MINEUR') || upper === 'LOW' || upper === 'P3') {
    return 'BASSE';
  }
  return 'MOYENNE';
}

function isMachineCritical(machine?: IMachine | null): boolean {
  if (!machine) return false;
  const crit = String(
    (machine as Record<string, unknown>).criticite ||
      (machine as Record<string, unknown>).criticality ||
      (machine as Record<string, unknown>).classe_criticite ||
      ''
  )
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  return crit === 'A' || crit === '1' || crit.includes('CRITIQUE') || crit.includes('HAUTE');
}

function parseTimestampMs(rawDate?: unknown, rawTime?: unknown): number | null {
  const dateStr = String(rawDate || '').trim();
  if (!dateStr) return null;
  // Already full ISO timestamp
  if (dateStr.includes('T') && dateStr.length >= 16) {
    const parsed = Date.parse(dateStr);
    if (Number.isFinite(parsed)) return parsed;
  }
  const ymdMatch = /^(\d{4}-\d{2}-\d{2})/.exec(dateStr);
  if (ymdMatch) {
    const timeStr = String(rawTime || '').trim();
    const hmMatch = /^(\d{1,2}):(\d{2})/.exec(timeStr);
    const hh = hmMatch ? hmMatch[1].padStart(2, '0') : '08';
    const mm = hmMatch ? hmMatch[2] : '00';
    const parsed = Date.parse(`${ymdMatch[1]}T${hh}:${mm}:00.000Z`);
    if (Number.isFinite(parsed)) return parsed;
  }
  const fallback = Date.parse(dateStr);
  return Number.isFinite(fallback) ? fallback : null;
}

function resolveStartMs(wo: CorrectiveInterventionItem, refMs: number): number {
  const candidates: Array<number | null> = [
    parseTimestampMs(wo.created_at),
    parseTimestampMs(wo.demande_date || wo.date_demande, wo.demande_heure || wo.heure_demande),
    parseTimestampMs(wo.date_debut, wo.heure_debut),
    parseTimestampMs(wo.date),
  ];
  for (const ms of candidates) {
    if (ms !== null && Number.isFinite(ms)) return ms;
  }
  return refMs;
}

function resolveCloseMs(wo: CorrectiveInterventionItem, startMs: number, refMs: number): number {
  const candidates: Array<number | null> = [
    parseTimestampMs(wo.date_fin, wo.heure_fin),
    parseTimestampMs(wo.updated_at),
  ];
  for (const ms of candidates) {
    if (ms !== null && Number.isFinite(ms) && ms >= startMs) return ms;
  }
  const reportedMins = Number(wo.temps_arret_mins || wo.temps_intervention_mins || 0);
  if (Number.isFinite(reportedMins) && reportedMins > 0) {
    return startMs + reportedMins * 60_000;
  }
  return Math.max(startMs, refMs);
}

export function formatSlaDurationShort(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h >= 24) {
    const d = Math.floor(h / 24);
    const remH = h % 24;
    return remH > 0 ? `${d}j ${remH}h` : `${d}j`;
  }
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return `${m}m`;
}

export function evaluateCorrectiveSlaPortfolio(params: {
  interventions: CorrectiveInterventionItem[];
  machines?: IMachine[];
  policy?: Partial<ISlaPolicyConfig> | null;
  referenceTimeIso?: string;
}): CorrectiveSlaPortfolioSummary {
  const policy = sanitizeSlaPolicyConfig(params.policy);
  const refMs = params.referenceTimeIso
    ? Date.parse(params.referenceTimeIso) || Date.now()
    : Date.now();
  const referenceTimeIso = new Date(refMs).toISOString();

  const machineMap = new Map<string, IMachine>();
  for (const m of params.machines || []) {
    if (!m) continue;
    const keys = [m.id_machine_registered, m.code, m.id]
      .map((k) => String(k || '').trim().toUpperCase())
      .filter(Boolean);
    for (const k of keys) {
      if (!machineMap.has(k)) machineMap.set(k, m);
    }
  }

  const evaluations: WorkOrderSlaEvaluation[] = [];
  const byId: Record<string, WorkOrderSlaEvaluation> = {};

  let openCount = 0;
  let breachedCount = 0;
  let atRiskCount = 0;
  let pausedPdrCount = 0;
  let onTrackCount = 0;
  let closedEvaluatedCount = 0;
  let closedMetCount = 0;
  let totalProductionLossExposure = 0;

  for (const wo of params.interventions || []) {
    if (!wo) continue;
    const statut = String(wo.statut || wo.status || 'DEMANDE')
      .trim()
      .toUpperCase();
    if (statut === 'ANNULE' || statut === 'CANCELLED') continue;

    const woId = String(wo.id || wo.num_bt || '').trim();
    if (!woId) continue;

    const isClosed =
      statut === 'CLOTURE' ||
      statut === 'CLOSED' ||
      String(wo.action_fermee || '').trim().toUpperCase() === 'OUI';

    const machineCode = String(wo.code_machine || wo.id_machine_registered || wo.machine || '').trim();
    const machine = machineCode ? machineMap.get(machineCode.toUpperCase()) || null : null;
    const criticalAsset = isMachineCritical(machine);
    const priority = normalizeSlaPriority(wo.priorite);

    const baseTargetHours = policy.targets[priority].resolutionHours;
    const targetHours = Math.max(
      0.5,
      Math.round((criticalAsset ? baseTargetHours * policy.criticalAssetMultiplier : baseTargetHours) * 100) /
        100
    );

    const startMs = resolveStartMs(wo, refMs);
    const endMs = isClosed ? resolveCloseMs(wo, startMs, refMs) : refMs;
    const elapsedMs = Math.max(0, endMs - startMs);
    const elapsedHours = Math.round((elapsedMs / HOUR_MS) * 100) / 100;
    const targetMinutes = targetHours * 60;
    const elapsedMinutes = elapsedMs / 60_000;
    const remainingMinutes = Math.round(targetMinutes - elapsedMinutes);
    const progressPct = Math.round((elapsedMinutes / Math.max(1, targetMinutes)) * 100);

    const hourlyDowntimeCost = Math.max(
      0,
      Number((machine as Record<string, unknown> | null)?.cout_arret_horaire ?? 0) || 0
    );
    const isMachineStopped =
      String(wo.arret_machine || '').trim().toUpperCase() === 'OUI' ||
      wo.arret_machine === true ||
      priority === 'HAUTE';
    const productionLossExposure =
      !isClosed && hourlyDowntimeCost > 0 && isMachineStopped
        ? Math.round(elapsedHours * hourlyDowntimeCost * 100) / 100
        : 0;

    let slaStatus: WorkOrderSlaStatus;
    if (isClosed) {
      closedEvaluatedCount += 1;
      if (elapsedHours <= targetHours) {
        slaStatus = 'MET';
        closedMetCount += 1;
      } else {
        slaStatus = 'BREACHED_CLOSED';
      }
    } else {
      openCount += 1;
      totalProductionLossExposure += productionLossExposure;
      if (statut === 'EN_ATTENTE_PDR' && policy.pauseDuringPdrWait) {
        slaStatus = 'PAUSED_PDR';
        pausedPdrCount += 1;
      } else if (elapsedHours > targetHours) {
        slaStatus = 'BREACHED';
        breachedCount += 1;
      } else if (elapsedHours >= targetHours * policy.atRiskThresholdRatio) {
        slaStatus = 'AT_RISK';
        atRiskCount += 1;
      } else {
        slaStatus = 'ON_TRACK';
        onTrackCount += 1;
      }
    }

    const escalationCount = Math.max(0, Number((wo as Record<string, unknown>).sla_escalation_count || 0) || 0);
    const isEscalated = Boolean((wo as Record<string, unknown>).sla_escalated_at || escalationCount > 0);

    const evaluation: WorkOrderSlaEvaluation = {
      woId,
      numBt: String(wo.num_bt || woId),
      machineCode: machineCode || 'N/A',
      machineDesignation: String(machine?.designation || machine?.nom || machineCode || 'Équipement'),
      anomalie: String(wo.anomalie || wo.panne || wo.travail_a_faire || 'Intervention corrective').trim(),
      statut,
      priority,
      isClosed,
      isCriticalAsset: criticalAsset,
      isEscalated,
      escalationCount,
      startedAtIso: new Date(startMs).toISOString(),
      targetHours,
      elapsedHours,
      remainingMinutes,
      progressPct,
      slaStatus,
      hourlyDowntimeCost,
      productionLossExposure,
      intervenant: String(wo.executed_by_name || wo.intervenant || 'Non assigné').trim(),
      rawSource: wo,
    };

    evaluations.push(evaluation);
    byId[woId] = evaluation;
    if (wo.num_bt) {
      byId[String(wo.num_bt)] = evaluation;
    }
  }

  const complianceDenominator = closedEvaluatedCount + openCount - pausedPdrCount;
  const complianceNumerator = closedMetCount + onTrackCount + atRiskCount;
  const complianceRatePct =
    complianceDenominator > 0
      ? Math.round((complianceNumerator / complianceDenominator) * 1000) / 10
      : 100;

  const statusRank: Record<WorkOrderSlaStatus, number> = {
    BREACHED: 0,
    AT_RISK: 1,
    PAUSED_PDR: 2,
    ON_TRACK: 3,
    BREACHED_CLOSED: 4,
    MET: 5,
  };

  const escalationQueue = evaluations
    .filter((ev) => !ev.isClosed && (ev.slaStatus === 'BREACHED' || ev.slaStatus === 'AT_RISK' || ev.slaStatus === 'PAUSED_PDR'))
    .sort((a, b) => {
      const rankDiff = statusRank[a.slaStatus] - statusRank[b.slaStatus];
      if (rankDiff !== 0) return rankDiff;
      if (a.productionLossExposure !== b.productionLossExposure) {
        return b.productionLossExposure - a.productionLossExposure;
      }
      return a.remainingMinutes - b.remainingMinutes;
    });

  return {
    policy,
    referenceTimeIso,
    evaluations,
    byId,
    openCount,
    breachedCount,
    atRiskCount,
    pausedPdrCount,
    onTrackCount,
    closedEvaluatedCount,
    closedMetCount,
    complianceRatePct,
    totalProductionLossExposure: Math.round(totalProductionLossExposure * 100) / 100,
    escalationQueue,
  };
}
