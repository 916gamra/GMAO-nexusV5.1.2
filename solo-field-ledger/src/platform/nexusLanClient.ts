import {
  isSoloNexusBridgePayload,
  type FieldLedgerReturnPayloadV1,
  type SoloNexusBridgePayload,
} from '../domain/soloNexusBridge';
import {
  normalizeNexusHostUrl,
  type NexusLanSession,
  type NexusPushOutcome,
  type NexusReturnIngestionSummary,
} from '../domain/nexusLanSyncLogic';

export interface NexusFieldRosterEntry {
  id: string;
  name: string;
  specialite?: string;
  zone?: string;
}

export interface NexusLanSnapshotResponse {
  version: number;
  updatedAt: string;
  payload: SoloNexusBridgePayload;
  fieldRoster: NexusFieldRosterEntry[];
}

export interface NexusLanClientResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  code?: string;
  error?: string;
}

type FetchLike = typeof fetch;

const DEFAULT_TIMEOUT_MS = 12_000;

function getDefaultFetch(fetchImpl?: FetchLike): FetchLike {
  if (fetchImpl) return fetchImpl;
  if (typeof fetch !== 'undefined') return fetch.bind(globalThis);
  throw new Error('API fetch indisponible dans cet environnement.');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  fetchImpl?: FetchLike,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const fn = getDefaultFetch(fetchImpl);
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => controller.abort(), timeoutMs)
      : null;

  try {
    return await fn(url, {
      ...init,
      signal: controller ? controller.signal : init.signal,
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function safeParseJson(res: Response): Promise<Record<string, unknown>> {
  try {
    const parsed = await res.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function buildAuthHeaders(token: string, extra?: Record<string, string>): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
    'X-GMAO-SESSION': token,
    ...(extra || {}),
  };
}

/**
 * Authenticates against the Nexus LAN Host (`POST /api/gmao/auth/login`).
 * Returns a server-signed Bearer session held strictly in memory by the caller.
 */
export async function loginToNexusHost(params: {
  hostUrl: string;
  identifier: string;
  password: string;
  fetchImpl?: FetchLike;
}): Promise<NexusLanClientResult<NexusLanSession>> {
  const host = normalizeNexusHostUrl(params.hostUrl);
  if (!host.ok) {
    return { ok: false, status: 0, code: 'INVALID_HOST_URL', error: host.error };
  }

  const cleanIdentifier = String(params.identifier || '').trim();
  const cleanPassword = String(params.password || '');
  if (!cleanIdentifier || !cleanPassword) {
    return {
      ok: false,
      status: 0,
      code: 'CREDENTIALS_REQUIRED',
      error: 'Identifiant et mot de passe requis.',
    };
  }

  try {
    const res = await fetchWithTimeout(
      `${host.origin}/api/gmao/auth/login`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          identifier: cleanIdentifier,
          password: cleanPassword,
        }),
      },
      params.fetchImpl
    );

    const body = await safeParseJson(res);
    if (!res.ok || body.success !== true || typeof body.token !== 'string' || !body.token) {
      return {
        ok: false,
        status: res.status,
        code: typeof body.code === 'string' ? body.code : 'LOGIN_FAILED',
        error:
          typeof body.message === 'string' && body.message
            ? body.message
            : res.status === 401
            ? 'Identifiant ou mot de passe incorrect.'
            : res.status === 429
            ? 'Trop de tentatives. Patientez avant de réessayer.'
            : `Connexion refusée par le serveur Nexus (HTTP ${res.status}).`,
      };
    }

    const actorRaw =
      body.actor && typeof body.actor === 'object'
        ? (body.actor as Record<string, unknown>)
        : {};
    const session: NexusLanSession = {
      token: body.token,
      expiresAtIso:
        typeof body.expiresAt === 'string' && body.expiresAt
          ? body.expiresAt
          : new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString(),
      expiresInSec:
        typeof body.expiresIn === 'number' && Number.isFinite(body.expiresIn)
          ? body.expiresIn
          : 8 * 60 * 60,
      mustChangePassword: Boolean(body.mustChangePassword),
      actor: {
        sub: String(actorRaw.sub || cleanIdentifier),
        role: String(actorRaw.role || 'TECHNICIEN').toUpperCase(),
        name: String(actorRaw.name || actorRaw.sub || cleanIdentifier),
      },
    };

    return { ok: true, status: res.status, data: session };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_UNREACHABLE',
      error: isAbort
        ? 'Délai dépassé : serveur Nexus LAN injoignable.'
        : 'Impossible de joindre le serveur Nexus LAN. Vérifiez le Wi-Fi atelier.',
    };
  }
}

/**
 * Revokes the active session on the Nexus LAN Host (`POST /api/gmao/auth/logout`).
 */
export async function logoutFromNexusHost(params: {
  hostUrl: string;
  token: string;
  fetchImpl?: FetchLike;
}): Promise<{ ok: boolean }> {
  const host = normalizeNexusHostUrl(params.hostUrl);
  if (!host.ok || !params.token) return { ok: false };

  try {
    const res = await fetchWithTimeout(
      `${host.origin}/api/gmao/auth/logout`,
      {
        method: 'POST',
        headers: buildAuthHeaders(params.token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      },
      params.fetchImpl,
      5_000
    );
    return { ok: res.ok };
  } catch {
    return { ok: false };
  }
}

/**
 * Pulls the live operational snapshot (`GET /api/gmao/field-ledger/snapshot`) from the Nexus LAN Host.
 */
export async function fetchNexusFieldSnapshot(params: {
  hostUrl: string;
  token: string;
  fetchImpl?: FetchLike;
}): Promise<NexusLanClientResult<NexusLanSnapshotResponse>> {
  const host = normalizeNexusHostUrl(params.hostUrl);
  if (!host.ok) {
    return { ok: false, status: 0, code: 'INVALID_HOST_URL', error: host.error };
  }
  if (!params.token) {
    return {
      ok: false,
      status: 403,
      code: 'SERVER_SESSION_REQUIRED',
      error: 'Session Nexus requise pour télécharger le snapshot.',
    };
  }

  try {
    const res = await fetchWithTimeout(
      `${host.origin}/api/gmao/field-ledger/snapshot`,
      {
        method: 'GET',
        headers: buildAuthHeaders(params.token),
      },
      params.fetchImpl
    );

    const body = await safeParseJson(res);
    if (!res.ok || body.success !== true) {
      const defaultMsg =
        res.status === 401
          ? 'Session Nexus expirée (401). Veuillez vous reconnecter.'
          : res.status === 403
            ? 'Accès refusé (403) : rôle insuffisant ou autorisation requise sur l’hôte Nexus.'
            : `Échec récupération snapshot Nexus (HTTP ${res.status}).`;
      return {
        ok: false,
        status: res.status,
        code:
          typeof body.code === 'string'
            ? body.code
            : res.status === 401
              ? 'SESSION_EXPIRED'
              : res.status === 403
                ? 'FORBIDDEN'
                : `HTTP_${res.status}`,
        error: typeof body.message === 'string' && body.message ? body.message : defaultMsg,
      };
    }

    const rawData = body.data;
    if (!isSoloNexusBridgePayload(rawData)) {
      return {
        ok: false,
        status: res.status,
        code: 'INVALID_SNAPSHOT_SCHEMA',
        error: 'Format de snapshot Nexus invalide (schéma GMAO_NEXUS_SOLO_BRIDGE_V1 attendu).',
      };
    }

    const rawRoster = (rawData as unknown as Record<string, unknown>).fieldRoster;
    const fieldRoster: NexusFieldRosterEntry[] = Array.isArray(rawRoster)
      ? rawRoster
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            id: String(item.id || '').trim(),
            name: String(item.name || '').trim(),
            specialite: typeof item.specialite === 'string' ? item.specialite : undefined,
            zone: typeof item.zone === 'string' ? item.zone : undefined,
          }))
          .filter((entry) => Boolean(entry.id && entry.name))
      : [];

    return {
      ok: true,
      status: res.status,
      data: {
        version: typeof body.version === 'number' ? body.version : 0,
        updatedAt:
          typeof body.updatedAt === 'string' ? body.updatedAt : rawData.exportedAt,
        payload: rawData,
        fieldRoster,
      },
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_UNREACHABLE',
      error: isAbort
        ? 'Délai dépassé lors du téléchargement du snapshot Nexus.'
        : 'Serveur Nexus LAN hors-ligne ou injoignable.',
    };
  }
}

/**
 * Pushes an idempotent Field-Ledger return envelope (`POST /api/gmao/field-ledger/return`).
 * Maps HTTP 200/201 (including duplicate alreadyIngested), 401/403, 409 stock conflict,
 * 400 schema rejection, and transient network/5xx errors into explicit NexusPushOutcome states.
 */
export async function pushNexusFieldReturn(params: {
  hostUrl: string;
  token: string;
  payload: FieldLedgerReturnPayloadV1;
  fetchImpl?: FetchLike;
}): Promise<NexusPushOutcome> {
  const host = normalizeNexusHostUrl(params.hostUrl);
  if (!host.ok) {
    return {
      kind: 'network_error',
      code: 'INVALID_HOST_URL',
      message: host.error || 'Adresse hôte Nexus invalide.',
    };
  }

  if (!params.token) {
    return {
      kind: 'auth_required',
      httpStatus: 403,
      code: 'SERVER_SESSION_REQUIRED',
      message: 'Connectez-vous au routeur Nexus pour transmettre la file d’attente.',
    };
  }

  try {
    const res = await fetchWithTimeout(
      `${host.origin}/api/gmao/field-ledger/return`,
      {
        method: 'POST',
        headers: buildAuthHeaders(params.token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify(params.payload),
      },
      params.fetchImpl
    );

    const body = await safeParseJson(res);

    if (res.ok && body.success === true) {
      return {
        kind: 'acked',
        httpStatus: res.status,
        envelopeId: String(body.envelopeId || params.payload.envelopeId),
        alreadyIngested: Boolean(body.alreadyIngested || body.duplicate),
        governanceMode:
          typeof body.governanceMode === 'string' ? body.governanceMode : undefined,
        version: typeof body.version === 'number' ? body.version : undefined,
        summary:
          body.summary && typeof body.summary === 'object'
            ? (body.summary as NexusReturnIngestionSummary)
            : undefined,
      };
    }

    if (res.status === 401 || res.status === 403) {
      const defaultCode = res.status === 401 ? 'SESSION_EXPIRED' : 'FORBIDDEN';
      const defaultMsg =
        res.status === 401
          ? 'Session Nexus expirée (401). Reconnectez-vous pour transmettre la file.'
          : 'Accès refusé (403) : droits insuffisants ou PIN Sync requis sur l’hôte Nexus.';
      return {
        kind: 'auth_required',
        httpStatus: res.status,
        code: typeof body.code === 'string' ? body.code : defaultCode,
        message: typeof body.message === 'string' && body.message ? body.message : defaultMsg,
      };
    }

    if (res.status === 409) {
      const rawViolations = Array.isArray(body.violations) ? body.violations : [];
      const violations = rawViolations
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const ref = String(rec.ref ?? rec.sku ?? '').trim();
          if (!ref) return null;
          const rawProjected = Number(rec.projectedStock);
          const rawAvailable = Number(rec.available ?? rec.availableStock ?? rec.stockActuel);
          return {
            ref,
            projectedStock: Number.isFinite(rawProjected) ? rawProjected : undefined,
            available: Number.isFinite(rawAvailable) ? rawAvailable : undefined,
          };
        })
        .filter(
          (v): v is { ref: string; projectedStock: number | undefined; available: number | undefined } =>
            v !== null
        );
      return {
        kind: 'conflict',
        httpStatus: 409,
        code: typeof body.code === 'string' ? body.code : 'STOCK_NEGATIVE_PREVENTED',
        message:
          typeof body.message === 'string' && body.message
            ? body.message
            : 'Conflit serveur (409) : solde stock négatif bloqué par le routeur Nexus.',
        violations: violations.length > 0 ? violations : undefined,
      };
    }

    if (res.status === 400 || res.status === 422) {
      return {
        kind: 'invalid',
        httpStatus: res.status,
        code: typeof body.code === 'string' ? body.code : 'INVALID_FIELD_LEDGER_PAYLOAD',
        message:
          typeof body.message === 'string' && body.message
            ? body.message
            : 'Enveloppe rejetée par le serveur (format invalide).',
      };
    }

    return {
      kind: 'network_error',
      httpStatus: res.status,
      code: typeof body.code === 'string' ? body.code : `HTTP_${res.status}`,
      message:
        typeof body.message === 'string' && body.message
          ? body.message
          : `Erreur temporaire du serveur Nexus (HTTP ${res.status}). Nouvelle tentative planifiée.`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      kind: 'network_error',
      code: isAbort ? 'TIMEOUT' : 'NETWORK_OFFLINE',
      message: isAbort
        ? 'Délai dépassé : enveloppe conservée en file locale pour réessai.'
        : 'Hors-ligne : enveloppe conservée en file IndexedDB pour envoi automatique.',
    };
  }
}
