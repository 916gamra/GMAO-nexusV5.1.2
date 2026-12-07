import { EngineeringRecord, LotoVerification, Machine } from './types';

export type LotoCheckKey = 'energyIsolated' | 'padlocked' | 'vatZeroChecked';

export interface LotoGateEvaluation {
  required: boolean;
  passed: boolean;
  allowed: boolean;
  missingChecks: LotoCheckKey[];
  error?: string;
  reason?: string;
}

const LOTO_KEYWORD_PATTERN = /\b(loto|vat|consign|380v|400v|48v|disjonct|hydraul|pression)\b/i;

export interface LotoInspectableRecord {
  type: EngineeringRecord['type'];
  title?: string;
  safetyNote?: string;
  lotoVerification?: LotoVerification;
}

/**
 * Determines whether a record requires physical LOTO (Lockout / Tagout & VAT 0V)
 * verification before official approval/lockout.
 */
export function isLotoRequiredForRecord(
  record: LotoInspectableRecord,
  machine?: Machine
): boolean {
  if (record.lotoVerification?.required === true) {
    return true;
  }
  if (record.type === 'corrective') {
    return true;
  }
  if (record.type === 'preventive') {
    const titleUpper = (record.title || '').toUpperCase();
    const hasShutdownPm = (machine?.pmPlans || []).some(
      (pm) =>
        pm.machineCondition === 'SHUTDOWN' &&
        (titleUpper.includes(pm.taskCode.toUpperCase()) ||
          titleUpper.includes(pm.title.toUpperCase()))
    );
    if (hasShutdownPm) return true;
  }
  if (record.safetyNote && LOTO_KEYWORD_PATTERN.test(record.safetyNote)) {
    return true;
  }
  return false;
}

export function createDefaultLotoVerification(initialChecked = false): LotoVerification {
  return {
    required: true,
    energyIsolated: initialChecked,
    padlocked: initialChecked,
    padlockApplied: initialChecked,
    vatZeroChecked: initialChecked,
    vatZeroVerified: initialChecked,
  };
}

/**
 * Pure safety gate: blocks transitioning an intervention record into approved/locked
 * state if LOTO consignation checks (isolation, padlock, VAT 0V) are incomplete.
 */
export function evaluateLotoGate(
  record: LotoInspectableRecord,
  machine?: Machine
): LotoGateEvaluation {
  const required = isLotoRequiredForRecord(record, machine);
  if (!required) {
    return { required: false, passed: true, allowed: true, missingChecks: [] };
  }

  const loto = record.lotoVerification;
  const missingChecks: LotoCheckKey[] = [];
  if (!loto?.energyIsolated) missingChecks.push('energyIsolated');
  if (!(loto?.padlocked || loto?.padlockApplied)) missingChecks.push('padlocked');
  if (!(loto?.vatZeroChecked || loto?.vatZeroVerified)) missingChecks.push('vatZeroChecked');

  if (missingChecks.length > 0) {
    const labels: Record<LotoCheckKey, string> = {
      energyIsolated: 'Isolation énergies',
      padlocked: 'Cadenassage nominatif',
      vatZeroChecked: 'Vérification Absence Tension (VAT 0V)',
    };
    const msg = `Consignation LOTO requise avant approbation : ${missingChecks
      .map((k) => labels[k])
      .join(', ')}.`;
    return {
      required: true,
      passed: false,
      allowed: false,
      missingChecks,
      error: msg,
      reason: msg,
    };
  }

  return { required: true, passed: true, allowed: true, missingChecks: [] };
}
