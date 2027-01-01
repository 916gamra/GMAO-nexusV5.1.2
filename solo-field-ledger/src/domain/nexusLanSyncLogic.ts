import type { FieldLedgerReturnPayloadV1 } from './soloNexusBridge';

export type NexusOutboxStatus =
  | 'pending'
  | 'sending'
  | 'acked'
  | 'conflict'
  | 'auth_required'
  | 'failed';

export interface NexusReturnIngestionSummary {
  zonesAdded: number;
  metersUpdated: number;
  correctiveAdded: number;
  correctiveUpdated: number;
  preventiveAdded: number;
  movementsAdded: number;
  pendingSortieDemandsCreated: number;
  makerCheckerClampedCount: number;
  skippedUnauthorizedMovements: number;
  totalApplied: number;
}

export interface NexusStockViolation {
  ref: string;
  projectedStock?: number;
  available?: number;
}

export interface NexusOutboxEntry {
  envelopeId: string;
  payload: FieldLedgerReturnPayloadV1;
  status: NexusOutboxStatus;
  attempts: number;
  createdAtIso: string;
  nextRetryAtIso: string;
  lastAttemptAtIso?: string;
  ackedAtIso?: string;
  lastHttpStatus?: number;
  lastErrorCode?: string;
  lastError?: string;
  stockViolations?: NexusStockViolation[];
  governanceMode?: 'COORDINATOR_DIRECT' | 'MAKER_CHECKER_PENDING' | string;
  alreadyIngested?: boolean;
  serverVersion?: number;
  serverSummary?: NexusReturnIngestionSummary;
}

export type NexusPushOutcome =
  | {
      kind: 'acked';
      httpStatus: number;
      envelopeId: string;
      alreadyIngested: boolean;
      governanceMode?: string;
      version?: number;
      summary?: NexusReturnIngestionSummary;
    }
  | {
      kind: 'auth_required';
      httpStatus: number;
      code?: string;
      message: string;
    }
  | {
      kind: 'conflict';
      httpStatus: number;
      code?: string;
      message: string;
      violations?: NexusStockViolation[];
    }
  | {
      kind: 'invalid';
      httpStatus: number;
      code?: string;
      message: string;
    }
  | {
      kind: 'network_error';
      httpStatus?: number;
      code?: string;
      message: string;
    };

export interface NexusLanActor {
  sub: string;
  role: string;
  name: string;
}

export interface NexusLanSession {
  /** Held strictly in JS/React memory — never persisted to localStorage/sessionStorage/IndexedDB. */
  token: string;
  expiresAtIso: string;
  expiresInSec: number;
  mustChangePassword: boolean;
  actor: NexusLanActor;
}

export interface NormalizedHostUrlResult {
  ok: boolean;
  origin: string;
  error?: string;
}

const BACKOFF_BASE_MS = 2_000;
const BACKOFF_MAX_MS = 60_000;
const MAX_BACKOFF_EXPONENT = 6;

/**
 * Validates and normalizes a Nexus LAN Host URL.
 * Strictly allows only http: and https: protocols and strips paths, queries, hashes, and credentials.
 */
export function normalizeNexusHostUrl(
  rawInput: string,
  fallbackOrigin?: string
): NormalizedHostUrlResult {
  const trimmed = String(rawInput || '').trim();
  const candidate = trimmed || String(fallbackOrigin || '').trim();
  if (!candidate) {
    return {
      ok: false,
      origin: '',
      error: 'Adresse du serveur Nexus LAN requise (ex: http://192.168.1.50:3000).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      origin: '',
      error: 'URL invalide. Utilisez le format http://IP:3000 ou https://hote.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      origin: '',
      error: 'Protocole non autorisé : seuls http:// et https:// sont acceptés.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      origin: '',
      error: 'Les identifiants dans l’URL sont interdits ; connectez-vous via le formulaire.',
    };
  }

  if (!parsed.hostname) {
    return {
      ok: false,
      origin: '',
      error: 'Nom d’hôte ou adresse IP manquant.',
    };
  }

  return {
    ok: true,
    origin: parsed.origin,
  };
}

export type NexusHostUrlSource = 'saved' | 'origin_auto' | 'unconfigured';

/**
 * Classifies where the active LAN Host URL came from so the operator UI
 * can clearly distinguish a custom saved host URL from automatic same-origin detection.
 */
export function resolveHostUrlSource(
  currentHostUrl: string,
  defaultOrigin: string
): NexusHostUrlSource {
  const normalizedCurrent = normalizeNexusHostUrl(currentHostUrl);
  if (!normalizedCurrent.ok) {
    return 'unconfigured';
  }
  const normalizedDefault = normalizeNexusHostUrl(defaultOrigin);
  if (normalizedDefault.ok && normalizedCurrent.origin === normalizedDefault.origin) {
    return 'origin_auto';
  }
  return 'saved';
}

/**
 * Determines whether an HTTP 401/403 error means the in-memory session token itself
 * is expired/missing (clear session and require re-login) vs a pure 403 permission/PIN refusal
 * where the authenticated identity remains valid.
 */
export function shouldInvalidateSessionOnAuthError(
  httpStatus: number,
  code?: string
): boolean {
  if (httpStatus === 401) return true;
  if (httpStatus !== 403) return false;
  const upperCode = String(code || '').trim().toUpperCase();
  return (
    upperCode.includes('SESSION') ||
    upperCode.includes('TOKEN_EXPIRED') ||
    upperCode.includes('TOKEN_INVALID') ||
    upperCode === 'ACTOR_ARCHIVED' ||
    upperCode === 'UNAUTHORIZED'
  );
}

/**
 * Deterministic exponential backoff with bounded jitter (±20% around base delay).
 * Passing jitterRatio in [0, 1] makes retry scheduling fully unit-testable.
 */
export function computeBackoffDelayMs(attempts: number, jitterRatio = 0.5): number {
  const safeAttempts = Math.max(0, Math.floor(attempts));
  const exponent = Math.min(safeAttempts, MAX_BACKOFF_EXPONENT);
  const rawDelay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, exponent));
  const clampedJitter = Math.min(1, Math.max(0, Number.isFinite(jitterRatio) ? jitterRatio : 0.5));
  const factor = 0.8 + clampedJitter * 0.4; // [0.8, 1.2]
  return Math.min(BACKOFF_MAX_MS, Math.round(rawDelay * factor));
}

export function createOutboxEntry(
  payload: FieldLedgerReturnPayloadV1,
  nowIso: string = new Date().toISOString()
): NexusOutboxEntry {
  return {
    envelopeId: payload.envelopeId,
    payload,
    status: 'pending',
    attempts: 0,
    createdAtIso: nowIso,
    nextRetryAtIso: nowIso,
  };
}

export function transitionOutboxEntryOnResult(
  entry: NexusOutboxEntry,
  outcome: NexusPushOutcome,
  nowMs: number = Date.now(),
  jitterRatio = 0.5
): NexusOutboxEntry {
  const nowIso = new Date(nowMs).toISOString();
  const nextAttempts = entry.attempts + 1;

  switch (outcome.kind) {
    case 'acked':
      return {
        ...entry,
        status: 'acked',
        attempts: nextAttempts,
        lastAttemptAtIso: nowIso,
        ackedAtIso: nowIso,
        lastHttpStatus: outcome.httpStatus,
        lastErrorCode: undefined,
        lastError: undefined,
        stockViolations: undefined,
        governanceMode: outcome.governanceMode ?? entry.governanceMode,
        alreadyIngested: outcome.alreadyIngested,
        serverVersion: outcome.version ?? entry.serverVersion,
        serverSummary: outcome.summary ?? entry.serverSummary,
      };

    case 'auth_required':
      return {
        ...entry,
        status: 'auth_required',
        attempts: nextAttempts,
        lastAttemptAtIso: nowIso,
        nextRetryAtIso: nowIso,
        lastHttpStatus: outcome.httpStatus,
        lastErrorCode: outcome.code || 'SERVER_SESSION_REQUIRED',
        lastError: outcome.message,
      };

    case 'conflict': {
      const normalizedViolations: NexusStockViolation[] = Array.isArray(outcome.violations)
        ? outcome.violations
            .map((v): NexusStockViolation | null => {
              if (!v || typeof v !== 'object') return null;
              const ref = String(v.ref || '').trim();
              if (!ref) return null;
              const projectedStock =
                typeof v.projectedStock === 'number' && Number.isFinite(v.projectedStock)
                  ? v.projectedStock
                  : undefined;
              const available =
                typeof v.available === 'number' && Number.isFinite(v.available)
                  ? v.available
                  : undefined;
              return { ref, projectedStock, available };
            })
            .filter((v): v is NexusStockViolation => v !== null)
        : [];
      return {
        ...entry,
        status: 'conflict',
        attempts: nextAttempts,
        lastAttemptAtIso: nowIso,
        nextRetryAtIso: nowIso,
        lastHttpStatus: outcome.httpStatus,
        lastErrorCode: outcome.code || 'STOCK_NEGATIVE_PREVENTED',
        lastError: outcome.message,
        stockViolations: normalizedViolations.length > 0 ? normalizedViolations : undefined,
      };
    }

    case 'invalid':
      return {
        ...entry,
        status: 'failed',
        attempts: nextAttempts,
        lastAttemptAtIso: nowIso,
        nextRetryAtIso: nowIso,
        lastHttpStatus: outcome.httpStatus,
        lastErrorCode: outcome.code || 'INVALID_FIELD_LEDGER_PAYLOAD',
        lastError: outcome.message,
      };

    case 'network_error': {
      const delayMs = computeBackoffDelayMs(entry.attempts, jitterRatio);
      return {
        ...entry,
        status: 'pending',
        attempts: nextAttempts,
        lastAttemptAtIso: nowIso,
        nextRetryAtIso: new Date(nowMs + delayMs).toISOString(),
        lastHttpStatus: outcome.httpStatus,
        lastErrorCode: outcome.code || 'NETWORK_RETRY',
        lastError: outcome.message,
      };
    }
  }
}

/**
 * Selects the oldest due pending envelope for FIFO delivery.
 * Entries in 'acked', 'conflict', 'failed', 'sending', or 'auth_required' are never auto-retried
 * until explicitly requeued or re-authenticated.
 */
export function selectNextFlushableEntry(
  entries: ReadonlyArray<NexusOutboxEntry>,
  nowMs: number = Date.now(),
  ignoreBackoff = false
): NexusOutboxEntry | null {
  const candidates = entries
    .filter((e) => {
      if (e.status !== 'pending') return false;
      if (ignoreBackoff) return true;
      const retryMs = Date.parse(e.nextRetryAtIso);
      return !Number.isFinite(retryMs) || retryMs <= nowMs;
    })
    .sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));

  return candidates[0] || null;
}

export function requeueAuthBlockedEntries(
  entries: ReadonlyArray<NexusOutboxEntry>,
  nowIso: string = new Date().toISOString()
): NexusOutboxEntry[] {
  return entries.map((entry) =>
    entry.status === 'auth_required'
      ? {
          ...entry,
          status: 'pending',
          nextRetryAtIso: nowIso,
        }
      : entry
  );
}

export interface OutboxCountsSummary {
  total: number;
  pending: number;
  sending: number;
  authRequired: number;
  conflict: number;
  failed: number;
  acked: number;
  actionableCount: number;
}

export function summarizeOutboxCounts(
  entries: ReadonlyArray<NexusOutboxEntry>
): OutboxCountsSummary {
  let pending = 0;
  let sending = 0;
  let authRequired = 0;
  let conflict = 0;
  let failed = 0;
  let acked = 0;

  for (const e of entries) {
    if (e.status === 'pending') pending += 1;
    else if (e.status === 'sending') sending += 1;
    else if (e.status === 'auth_required') authRequired += 1;
    else if (e.status === 'conflict') conflict += 1;
    else if (e.status === 'failed') failed += 1;
    else if (e.status === 'acked') acked += 1;
  }

  return {
    total: entries.length,
    pending,
    sending,
    authRequired,
    conflict,
    failed,
    acked,
    actionableCount: pending + sending + authRequired + conflict + failed,
  };
}

export function isSessionExpired(
  session: NexusLanSession | null,
  nowMs: number = Date.now(),
  skewMs = 15_000
): boolean {
  if (!session || !session.token) return true;
  const expMs = Date.parse(session.expiresAtIso);
  if (!Number.isFinite(expMs)) return false;
  return nowMs + skewMs >= expMs;
}

export function isCoordinatorRole(role?: string): boolean {
  const norm = String(role || '').trim().toUpperCase();
  return norm === 'ADMIN' || norm === 'RESPONSABLE_MAINTENANCE';
}
