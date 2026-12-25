/**
 * Lightweight Predictive Analytics — CBM Linear Regression Trend Engine (GMAO / EAM)
 *
 * Pure domain service (strict TypeScript, zero UI dependencies):
 * - Runs Ordinary Least Squares (OLS) simple linear regression over the last N readings
 *   of a Condition-Based Monitoring (CBM) checkpoint (temperature, vibration, current, pressure, airflow).
 * - Uses relative elapsed days (x_i = (t_i - t_0) / 86_400_000) to avoid floating-point cancellation.
 * - Computes daily slope beta1 (unit / day), intercept beta0, R^2 goodness-of-fit,
 *   and estimated Days to Threshold:
 *     HIGH_BAD: Days to Threshold = (Max Limit - Current Value) / beta1
 *     LOW_BAD:  Days to Threshold = (Current Value - Min Limit) / |beta1|
 * - Emits `EARLY_WARNING` when deteriorating drift crosses `slopeThreshold` AND predicted
 *   time to critical threshold is <= `warningHorizonDays` (default: 14 days).
 */

import type { CorrectiveInterventionItem } from '../../../types/store';
import {
  CBM_PARAMETER_PRESETS,
  type ICbmHistoryPoint,
  type ICbmSensorRule,
} from '../cbmTelemetryService';

export type CbmTrendDirection = 'HIGH_BAD' | 'LOW_BAD';

export type CbmTrendStatus =
  | 'INSUFFICIENT_DATA'
  | 'STABLE'
  | 'DRIFTING'
  | 'EARLY_WARNING'
  | 'ALREADY_BREACHED';

export type CbmTrendConfidence = 'HIGH' | 'MODERATE' | 'LOW';

export interface CbmTrendReadingPoint {
  /** ISO timestamp or YYYY-MM-DD date string */
  timestamp: string;
  /** Physical measured value in sensor unit */
  value: number;
}

export interface CbmTrendAnalysisOptions {
  /** Critical limit ("red threshold"): max_limit for HIGH_BAD, min_limit for LOW_BAD */
  criticalLimit: number;
  /** Degradation direction (default: 'HIGH_BAD') */
  direction?: CbmTrendDirection;
  /** Maximum number of most recent points to include in OLS window (default: 12) */
  windowSize?: number;
  /** Minimum absolute slope (unit/day) considered meaningful deterioration (default: 0.01) */
  slopeThreshold?: number;
  /** Horizon in days at or below which EARLY_WARNING fires (default: 14) */
  warningHorizonDays?: number;
  /** Optional physical unit label for human-readable diagnostics */
  unit?: string;
}

export interface CbmTrendAnalysisResult {
  status: CbmTrendStatus;
  sampleCount: number;
  spanDays: number;
  currentValue: number | null;
  criticalLimit: number;
  direction: CbmTrendDirection;
  /** Daily linear regression slope beta1 (unit per 24h day) */
  dailySlope: number;
  /** Intercept beta0 at t_0 */
  intercept: number;
  /** Coefficient of determination R^2 in [0..1] */
  rSquared: number;
  confidence: CbmTrendConfidence;
  /** Estimated remaining days to hit criticalLimit, or null if stable / non-deteriorating */
  daysToThreshold: number | null;
  /** Projected ISO YYYY-MM-DD date of threshold crossing, or null */
  projectedBreachDateYmd: string | null;
  shouldProposePreventiveDi: boolean;
  diagnosticFr: string;
}

const MS_PER_DAY = 86_400_000;

function round4(val: number): number {
  return Math.round(val * 10_000) / 10_000;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function addDaysToIsoDate(baseMs: number, days: number): string {
  const projectedMs = baseMs + Math.max(0, days) * MS_PER_DAY;
  return new Date(projectedMs).toISOString().slice(0, 10);
}

/**
 * Runs Ordinary Least Squares (OLS) regression over an ordered time series of CBM readings
 * and predicts days remaining until critical threshold breach.
 */
export function analyzeCbmTrend(
  rawReadings: readonly CbmTrendReadingPoint[],
  options: CbmTrendAnalysisOptions
): CbmTrendAnalysisResult {
  const direction: CbmTrendDirection = options.direction ?? 'HIGH_BAD';
  const windowSize = Math.max(2, Math.round(options.windowSize ?? 12));
  const slopeThreshold = Math.max(1e-6, Number(options.slopeThreshold ?? 0.01));
  const warningHorizonDays = Math.max(1, Number(options.warningHorizonDays ?? 14));
  const criticalLimit = Number(options.criticalLimit);
  const unitSuffix = options.unit ? ` ${options.unit}` : '';

  const validPoints = (rawReadings || [])
    .map((pt) => {
      const ms = Date.parse(String(pt?.timestamp ?? ''));
      const val = Number(pt?.value);
      return { ms, value: val };
    })
    .filter((pt) => Number.isFinite(pt.ms) && Number.isFinite(pt.value))
    .sort((a, b) => a.ms - b.ms)
    .slice(-windowSize);

  if (!Number.isFinite(criticalLimit) || validPoints.length < 2) {
    const latest = validPoints.length > 0 ? validPoints[validPoints.length - 1].value : null;
    return {
      status: 'INSUFFICIENT_DATA',
      sampleCount: validPoints.length,
      spanDays: 0,
      currentValue: latest,
      criticalLimit: Number.isFinite(criticalLimit) ? criticalLimit : 0,
      direction,
      dailySlope: 0,
      intercept: latest ?? 0,
      rSquared: 0,
      confidence: 'LOW',
      daysToThreshold: null,
      projectedBreachDateYmd: null,
      shouldProposePreventiveDi: false,
      diagnosticFr:
        'Historique insuffisant (minimum 2 relevés horodatés requis pour calculer la tendance OLS).',
    };
  }

  const t0 = validPoints[0].ms;
  const lastPoint = validPoints[validPoints.length - 1];
  const spanDays = (lastPoint.ms - t0) / MS_PER_DAY;
  const n = validPoints.length;

  // Guard against degenerate zero-time-span series (all readings share identical timestamp)
  if (spanDays <= 1e-6) {
    return {
      status: 'INSUFFICIENT_DATA',
      sampleCount: n,
      spanDays: 0,
      currentValue: lastPoint.value,
      criticalLimit,
      direction,
      dailySlope: 0,
      intercept: lastPoint.value,
      rSquared: 0,
      confidence: 'LOW',
      daysToThreshold: null,
      projectedBreachDateYmd: null,
      shouldProposePreventiveDi: false,
      diagnosticFr:
        'Intervalle temporel nul entre les relevés : enregistrez des mesures espacées dans le temps.',
    };
  }

  // Ordinary Least Squares in shifted day coordinates x_i = (t_i - t_0) / MS_PER_DAY
  const xs = validPoints.map((p) => (p.ms - t0) / MS_PER_DAY);
  const ys = validPoints.map((p) => p.value);

  const meanX = xs.reduce((acc, x) => acc + x, 0) / n;
  const meanY = ys.reduce((acc, y) => acc + y, 0) / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  const dailySlope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - dailySlope * meanX;

  let ssRes = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + dailySlope * xs[i];
    const residual = ys[i] - predicted;
    ssRes += residual * residual;
  }

  const rawR2 = syy > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / syy)) : 1;
  const rSquared = round4(rawR2);
  const confidence: CbmTrendConfidence =
    n >= 4 && rSquared >= 0.75 ? 'HIGH' : n >= 3 && rSquared >= 0.45 ? 'MODERATE' : 'LOW';

  const currentValue = lastPoint.value;
  const alreadyBreached =
    direction === 'HIGH_BAD' ? currentValue >= criticalLimit : currentValue <= criticalLimit;

  if (alreadyBreached) {
    return {
      status: 'ALREADY_BREACHED',
      sampleCount: n,
      spanDays: round1(spanDays),
      currentValue,
      criticalLimit,
      direction,
      dailySlope: round4(dailySlope),
      intercept: round4(intercept),
      rSquared,
      confidence,
      daysToThreshold: 0,
      projectedBreachDateYmd: new Date(lastPoint.ms).toISOString().slice(0, 10),
      shouldProposePreventiveDi: true,
      diagnosticFr: `Seuil critique déjà atteint (${currentValue}${unitSuffix} vs limite ${criticalLimit}${unitSuffix}) — pente ${round4(dailySlope)}${unitSuffix}/jour.`,
    };
  }

  const isDeteriorating =
    direction === 'HIGH_BAD' ? dailySlope > slopeThreshold : dailySlope < -slopeThreshold;

  if (!isDeteriorating) {
    return {
      status: 'STABLE',
      sampleCount: n,
      spanDays: round1(spanDays),
      currentValue,
      criticalLimit,
      direction,
      dailySlope: round4(dailySlope),
      intercept: round4(intercept),
      rSquared,
      confidence,
      daysToThreshold: null,
      projectedBreachDateYmd: null,
      shouldProposePreventiveDi: false,
      diagnosticFr: `Tendance stable (${round4(dailySlope)}${unitSuffix}/jour sur ${n} relevés, R²=${rSquared}).`,
    };
  }

  // Exact physics formula: Days to Threshold = (Max Limit - Current Value) / Daily Slope (or symmetric for LOW_BAD)
  const remainingMargin =
    direction === 'HIGH_BAD' ? criticalLimit - currentValue : currentValue - criticalLimit;
  const deteriorationRate = Math.abs(dailySlope);
  const daysToThreshold = round1(Math.max(0, remainingMargin / deteriorationRate));
  const projectedBreachDateYmd = addDaysToIsoDate(lastPoint.ms, daysToThreshold);

  const isEarlyWarning = daysToThreshold <= warningHorizonDays;
  const status: CbmTrendStatus = isEarlyWarning ? 'EARLY_WARNING' : 'DRIFTING';

  const slopeSign = dailySlope >= 0 ? '+' : '';
  const diagnosticFr = isEarlyWarning
    ? `ALERTE PRÉDICTIVE (EARLY_WARNING) : dérive de ${slopeSign}${round4(dailySlope)}${unitSuffix}/jour — seuil critique (${criticalLimit}${unitSuffix}) estimé dans ${daysToThreshold} j (${projectedBreachDateYmd}, R²=${rSquared}). Ouvrir une DI préventive.`
    : `Dérive lente détectée (${slopeSign}${round4(dailySlope)}${unitSuffix}/jour) — seuil critique estimé dans ${daysToThreshold} j (${projectedBreachDateYmd}, R²=${rSquared}).`;

  return {
    status,
    sampleCount: n,
    spanDays: round1(spanDays),
    currentValue,
    criticalLimit,
    direction,
    dailySlope: round4(dailySlope),
    intercept: round4(intercept),
    rSquared,
    confidence,
    daysToThreshold,
    projectedBreachDateYmd,
    shouldProposePreventiveDi: isEarlyWarning,
    diagnosticFr,
  };
}

/**
 * Convenience wrapper that evaluates the rolling reading history of an `ICbmSensorRule`.
 */
export function analyzeCbmRuleTrend(
  rule: ICbmSensorRule,
  overrides: {
    history?: readonly ICbmHistoryPoint[];
    windowSize?: number;
    slopeThreshold?: number;
    warningHorizonDays?: number;
  } = {}
): CbmTrendAnalysisResult {
  const sourceHistory = overrides.history ?? rule.history ?? [];
  return analyzeCbmTrend(sourceHistory, {
    criticalLimit: rule.criticalThreshold,
    direction: rule.direction,
    windowSize: overrides.windowSize ?? 12,
    slopeThreshold: overrides.slopeThreshold ?? 0.01,
    warningHorizonDays: overrides.warningHorizonDays ?? 14,
    unit: rule.unit,
  });
}

/**
 * Builds a proactive preventive/predictive DI payload when an `EARLY_WARNING` trend is detected,
 * allowing operators to schedule maintenance before physical failure occurs.
 */
export function buildCbmPredictiveDiPayload(
  rule: ICbmSensorRule,
  trend: CbmTrendAnalysisResult,
  operatorName = 'Moteur Prédictif CBM (OLS)'
): Partial<CorrectiveInterventionItem> {
  const preset = CBM_PARAMETER_PRESETS[rule.parameter];
  const slopeSign = trend.dailySlope >= 0 ? '+' : '';
  const daysLabel = trend.daysToThreshold !== null ? `J-${trend.daysToThreshold}` : 'Imminent';

  return {
    code_machine: rule.machineCode,
    type_panne: preset?.typePanne || 'M',
    anomalie: `[CBM EARLY_WARNING ${daysLabel}] Dérive ${rule.organe} (${trend.currentValue ?? rule.lastValue ?? ''} ${rule.unit}, pente ${slopeSign}${trend.dailySlope} ${rule.unit}/j)`,
    travail_a_faire: `Intervention préventive proactive avant dépassement du seuil critique (${rule.criticalThreshold} ${rule.unit}) estimé le ${trend.projectedBreachDateYmd || 'prochainement'} (R²=${trend.rSquared}). Inspecter ${rule.organe} sur ${rule.machineCode}.`,
    priorite: trend.daysToThreshold !== null && trend.daysToThreshold <= 7 ? 'HAUTE' : 'MOYENNE',
    demandeur: operatorName,
    source: 'CBM_TREND_EARLY_WARNING',
    cbm_sensor_id: rule.id,
    ...(rule.recommendedPdrRef ? { pdr_ref: rule.recommendedPdrRef } : {}),
  };
}
