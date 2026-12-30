import {
  canCloseWorkOrderWithLoto,
  canStartWorkWithLoto,
  isLotoRequired,
  resolveEffectiveLotoStatus,
  type LotoInterventionLike,
  type LotoStatus,
} from '../domain/corrective/lotoService.ts';

export type LotoViolationRule =
  | 'LOTO_CLOSURE_BLOCKED'
  | 'LOTO_START_BLOCKED'
  | 'LOTO_ACTIVE_LOCK_BYPASS';

export interface LotoSafetyViolation {
  id: string;
  numBt: string;
  targetStatus: string;
  lotoStatus: LotoStatus;
  rule: LotoViolationRule;
  reason: string;
}

export interface LotoInvariantValidationResult {
  valid: boolean;
  violations: LotoSafetyViolation[];
}

const CLOSURE_STATUS_SET = new Set([
  'CLOTURE',
  'CLOTUREE',
  'CLOTURER',
  'FERME',
  'FERMEE',
  'TERMINE',
  'TERMINEE',
  'CLOSED',
  'CLOSE',
  'DONE',
]);

const IN_PROGRESS_STATUS_SET = new Set(['EN_COURS', 'IN_PROGRESS', 'LIVE']);

function normalizeLotoStatusToken(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getCorrectiveIdentityKeys(rec: Record<string, unknown>): string[] {
  const keys: string[] = [];
  const rawId = rec.id !== undefined && rec.id !== null ? String(rec.id).trim() : '';
  const rawBt = rec.num_bt !== undefined && rec.num_bt !== null ? String(rec.num_bt).trim() : '';
  if (rawId) keys.push(`id:${rawId}`);
  if (rawBt) keys.push(`bt:${rawBt.toUpperCase()}`);
  return keys;
}

function getNormalizedTargetStatus(rec: Record<string, unknown>): 'CLOTURE' | 'EN_COURS' | 'OTHER' {
  const rawStatus = normalizeLotoStatusToken(rec.statut ?? rec.status ?? rec.etat ?? '');
  const actionFermee = normalizeLotoStatusToken(rec.action_fermee ?? '');

  if (CLOSURE_STATUS_SET.has(rawStatus) || actionFermee === 'OUI') {
    return 'CLOTURE';
  }
  if (IN_PROGRESS_STATUS_SET.has(rawStatus)) {
    return 'EN_COURS';
  }
  return 'OTHER';
}

function asLotoLike(rec: Record<string, unknown> | null): LotoInterventionLike | null {
  if (!rec) return null;
  return rec as unknown as LotoInterventionLike;
}

/**
 * Server-side life-safety guard enforcing industrial Lockout/Tagout (LOTO) invariants
 * across all LAN sync, entity CRUD, and Field-Ledger ingestion paths.
 *
 * Enforced invariants:
 * 1. `LOTO_ACTIVE_LOCK_BYPASS`: A work order currently holding an active padlock (`CONSIGNE`)
 *    cannot silently disable `requires_loto` without explicit de-consignation (`DECONSIGNE`).
 * 2. `LOTO_CLOSURE_BLOCKED`: A LOTO-required work order cannot transition to `CLOTURE`
 *    (or `action_fermee = 'OUI'`) while its permit is not `DECONSIGNE`.
 * 3. `LOTO_START_BLOCKED`: A LOTO-required work order cannot transition to `EN_COURS`
 *    while its permit is not `CONSIGNE`.
 *
 * Only rejects new or worsened violations relative to `previousCorrective` so unrelated edits
 * on legacy records do not brick synchronization, and only allows full bypass on explicit
 * administrative `replaceAll` restores/factory wipes.
 */
export function validateProjectedLotoInvariant(params: {
  previousCorrective: unknown[];
  nextCorrective: unknown[];
  bypassForReplaceAll?: boolean;
}): LotoInvariantValidationResult {
  if (params.bypassForReplaceAll) {
    return { valid: true, violations: [] };
  }

  const prevArr = Array.isArray(params.previousCorrective) ? params.previousCorrective : [];
  const nextArr = Array.isArray(params.nextCorrective) ? params.nextCorrective : [];

  if (nextArr.length === 0) {
    return { valid: true, violations: [] };
  }

  const prevByKey = new Map<string, Record<string, unknown>>();
  for (const item of prevArr) {
    if (!isRecord(item)) continue;
    for (const key of getCorrectiveIdentityKeys(item)) {
      prevByKey.set(key, item);
    }
  }

  const violations: LotoSafetyViolation[] = [];

  for (const item of nextArr) {
    if (!isRecord(item)) continue;
    const keys = getCorrectiveIdentityKeys(item);
    let prevRec: Record<string, unknown> | null = null;
    for (const key of keys) {
      const found = prevByKey.get(key);
      if (found) {
        prevRec = found;
        break;
      }
    }

    const id = String(item.id ?? item.num_bt ?? 'unknown');
    const numBt = String(item.num_bt ?? item.id ?? 'BT');
    const prevLotoLike = asLotoLike(prevRec);
    const nextLotoLike = asLotoLike(item);

    // Guard 1: Prevent stripping requires_loto while an active padlock (CONSIGNE) is still mounted
    if (prevLotoLike && isLotoRequired(prevLotoLike)) {
      const prevLotoStatus = resolveEffectiveLotoStatus(prevLotoLike);
      const nextRequired = isLotoRequired(prevLotoLike, nextLotoLike);
      const nextLotoStatus = resolveEffectiveLotoStatus(prevLotoLike, nextLotoLike);

      if (prevLotoStatus === 'CONSIGNE' && !nextRequired && nextLotoStatus !== 'DECONSIGNE') {
        violations.push({
          id,
          numBt,
          targetStatus: String(item.statut ?? item.etat ?? ''),
          lotoStatus: prevLotoStatus,
          rule: 'LOTO_ACTIVE_LOCK_BYPASS',
          reason:
            'Sécurité LOTO : impossible de désactiver la consignation sur un BT ayant un cadenas actif (CONSIGNE). Effectuez d’abord la déconsignation.',
        });
        continue;
      }
    }

    const targetStatus = getNormalizedTargetStatus(item);
    const prevTargetStatus = prevRec ? getNormalizedTargetStatus(prevRec) : 'OTHER';

    // Guard 2: Block CLOTURE while LOTO is required and not DECONSIGNE
    if (targetStatus === 'CLOTURE') {
      const closeCheck = canCloseWorkOrderWithLoto(prevLotoLike, nextLotoLike);
      if (!closeCheck.valid) {
        const prevAlreadyViolated =
          prevRec !== null &&
          prevTargetStatus === 'CLOTURE' &&
          !canCloseWorkOrderWithLoto(prevLotoLike).valid;
        if (!prevAlreadyViolated) {
          violations.push({
            id,
            numBt,
            targetStatus: 'CLOTURE',
            lotoStatus: closeCheck.status,
            rule: 'LOTO_CLOSURE_BLOCKED',
            reason:
              closeCheck.reason ||
              'Clôture refusée : le cadenas/permis de consignation LOTO est encore actif (DECONSIGNE requis).',
          });
        }
      }
      continue;
    }

    // Guard 3: Block EN_COURS while LOTO is required and not CONSIGNE
    if (targetStatus === 'EN_COURS') {
      const startCheck = canStartWorkWithLoto(prevLotoLike, nextLotoLike);
      if (!startCheck.valid) {
        const prevAlreadyViolated =
          prevRec !== null &&
          prevTargetStatus === 'EN_COURS' &&
          !canStartWorkWithLoto(prevLotoLike).valid;
        if (!prevAlreadyViolated) {
          violations.push({
            id,
            numBt,
            targetStatus: 'EN_COURS',
            lotoStatus: startCheck.status,
            rule: 'LOTO_START_BLOCKED',
            reason:
              startCheck.reason ||
              'Intervention refusée : consignation énergétique (LOTO) obligatoire avant démarrage (CONSIGNE requis).',
          });
        }
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
