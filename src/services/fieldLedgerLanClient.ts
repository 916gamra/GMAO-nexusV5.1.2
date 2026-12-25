import { networkConfigService } from './networkConfigService';
import { getClientServerSessionToken } from '../core/security/serverSession';
import { ensureFreshServerSession } from '../core/security/serverSessionClient';
import {
  SOLO_BRIDGE_CHANNEL_NAME,
  SOLO_BRIDGE_STORAGE_KEY,
  SOLO_FIELD_LEDGER_LAUNCH_URL,
  publishSoloBridgeSnapshotFromNexus,
  type BuildSoloBridgeInput,
  type FieldLedgerReturnPayloadV1,
  type SoloNexusBridgePayloadV1,
} from '../core/workspace/soloFieldLedgerBridge';

export interface FieldLedgerLanRequestOptions {
  /** Optional explicit LAN host base URL (defaults to networkConfigService.resolveApiUrl). */
  baseUrl?: string;
  /** Optional explicit API token for non-browser / headless LAN callers. */
  apiToken?: string;
  /** Optional extra headers (e.g. Authorization override in tests or headless callers). */
  headers?: Record<string, string>;
  /** Optional request timeout in milliseconds (defaults to 4000ms for interactive fallback helpers). */
  timeoutMs?: number;
  /** Skip automatic client session refresh (useful when caller passes explicit Authorization header). */
  skipSessionRefresh?: boolean;
}

export interface FieldLedgerLanSnapshotResponse {
  success: boolean;
  version: number;
  updatedAt: string;
  data: SoloNexusBridgePayloadV1 & {
    fieldRoster: Array<{
      id: string;
      name: string;
      specialite?: string;
      zone?: string;
    }>;
  };
}

export interface FieldLedgerLanReturnResponse {
  success: boolean;
  alreadyIngested?: boolean;
  duplicate?: boolean;
  envelopeId: string;
  governanceMode?: 'COORDINATOR_DIRECT' | 'MAKER_CHECKER_PENDING';
  version: number;
  updatedAt: string;
  summary: {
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
  };
  error?: string;
  code?: string;
  message?: string;
}

export interface FieldLedgerEnvelopeHistoryItem {
  envelopeId: string;
  ingestedAt: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  governanceMode: string;
  summary: Record<string, unknown> | null;
}

export class FieldLedgerLanHttpError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'FieldLedgerLanHttpError';
    this.status = status;
    this.code = code;
  }
}

export function resolveFieldLedgerApiUrl(apiPath: string, baseUrl?: string): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (cleanBase) {
    return `${cleanBase}${cleanPath}`;
  }
  return networkConfigService.resolveApiUrl(cleanPath);
}

export function buildFieldLedgerLanAuthHeaders(
  options?: FieldLedgerLanRequestOptions
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'x-gmao-client-origin': 'gmao-web-client',
  };
  const explicitToken = String(options?.apiToken || '').trim();
  if (explicitToken) {
    headers['X-GMAO-API-TOKEN'] = explicitToken;
  }
  const sessionToken = getClientServerSessionToken();
  if (sessionToken) {
    headers.Authorization = `Bearer ${sessionToken}`;
    headers['X-GMAO-SESSION'] = sessionToken;
  }
  if (options?.headers) {
    for (const [k, v] of Object.entries(options.headers)) {
      if (typeof v === 'string' && v.trim()) {
        headers[k] = v;
      }
    }
  }
  return headers;
}

async function fetchWithOptionalTimeout(
  url: string,
  init: RequestInit,
  timeoutMs?: number
): Promise<Response> {
  if (!timeoutMs || timeoutMs <= 0 || typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Checks whether the LAN host server is reachable AND a verified session header is available.
 * Never throws; returns `false` silently when offline or unauthenticated.
 */
export async function isFieldLedgerLanOnline(
  options?: FieldLedgerLanRequestOptions
): Promise<boolean> {
  const hasAuthHeader = Boolean(
    getClientServerSessionToken() ||
      options?.headers?.Authorization ||
      options?.headers?.authorization
  );
  if (!hasAuthHeader) return false;
  try {
    const rev = await networkConfigService.fetchServerRevision();
    return Boolean(rev.online && rev.version > 0);
  } catch {
    return false;
  }
}

/**
 * Fetches a live canonical Field-Ledger snapshot (`GMAO_NEXUS_SOLO_BRIDGE_V1` + active `fieldRoster`)
 * from the LAN host server (`GET /api/gmao/field-ledger/snapshot`).
 */
export async function fetchFieldLedgerSnapshot(
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerLanSnapshotResponse> {
  if (!options?.skipSessionRefresh && !options?.headers?.Authorization) {
    await ensureFreshServerSession();
  }
  const url = resolveFieldLedgerApiUrl('/api/gmao/field-ledger/snapshot', options?.baseUrl);
  const res = await fetchWithOptionalTimeout(
    url,
    {
      method: 'GET',
      headers: buildFieldLedgerLanAuthHeaders(options),
    },
    options?.timeoutMs
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success) {
    throw new FieldLedgerLanHttpError(
      json?.message || `Field-Ledger snapshot failed (HTTP ${res.status})`,
      res.status,
      typeof json?.code === 'string' ? json.code : undefined
    );
  }
  return json as FieldLedgerLanSnapshotResponse;
}

/**
 * Alias preserved for compatibility with earlier Phase 5 consumers.
 */
export const fetchLanFieldLedgerSnapshot = fetchFieldLedgerSnapshot;

/**
 * Submits a `GMAO_FIELD_LEDGER_RETURN_V1` return envelope to the LAN host server
 * (`POST /api/gmao/field-ledger/return`).
 * Strictly idempotent by `envelopeId` and enforced server-side with RBAC + Stock Conservation.
 */
export async function postFieldLedgerReturn(
  payload: FieldLedgerReturnPayloadV1,
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerLanReturnResponse> {
  if (!options?.skipSessionRefresh && !options?.headers?.Authorization) {
    await ensureFreshServerSession();
  }
  const url = resolveFieldLedgerApiUrl('/api/gmao/field-ledger/return', options?.baseUrl);
  const res = await fetchWithOptionalTimeout(
    url,
    {
      method: 'POST',
      headers: buildFieldLedgerLanAuthHeaders(options),
      body: JSON.stringify(payload),
    },
    options?.timeoutMs
  );
  const json = (await res.json().catch(() => ({}))) as FieldLedgerLanReturnResponse;
  if (!res.ok || !json?.success) {
    throw new FieldLedgerLanHttpError(
      json?.message || `Field-Ledger return rejected (HTTP ${res.status})`,
      res.status,
      typeof json?.code === 'string' ? json.code : undefined
    );
  }
  return json;
}

/**
 * Alias preserved for compatibility with earlier Phase 5 consumers.
 */
export const submitLanFieldLedgerReturn = postFieldLedgerReturn;

/**
 * Lists recently ingested Field-Ledger return envelopes (ADMIN & RESPONSABLE_MAINTENANCE only).
 */
export async function fetchLanFieldLedgerEnvelopes(
  limit = 50,
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerEnvelopeHistoryItem[]> {
  if (!options?.skipSessionRefresh && !options?.headers?.Authorization) {
    await ensureFreshServerSession();
  }
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
  const url = resolveFieldLedgerApiUrl(
    `/api/gmao/field-ledger/envelopes?limit=${safeLimit}`,
    options?.baseUrl
  );
  const res = await fetchWithOptionalTimeout(
    url,
    {
      method: 'GET',
      headers: buildFieldLedgerLanAuthHeaders(options),
    },
    options?.timeoutMs
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json?.success) {
    throw new FieldLedgerLanHttpError(
      json?.message || `Field-Ledger envelopes query failed (HTTP ${res.status})`,
      res.status,
      typeof json?.code === 'string' ? json.code : undefined
    );
  }
  return Array.isArray(json.data) ? (json.data as FieldLedgerEnvelopeHistoryItem[]) : [];
}

export interface TryFetchLanSnapshotResult {
  ok: boolean;
  response?: FieldLedgerLanSnapshotResponse;
  reason?: string;
  status?: number;
}

export interface TryPostLanReturnResult {
  ok: boolean;
  response?: FieldLedgerLanReturnResponse;
  fallbackToLocal?: boolean;
  reason?: string;
  code?: string;
  status?: number;
}

/**
 * Non-throwing snapshot fetcher: returns LAN snapshot when host is reachable and authenticated,
 * or `{ ok: false }` silently so callers can fall back to the local same-browser bridge.
 */
export async function tryFetchLanFieldLedgerSnapshot(
  options?: FieldLedgerLanRequestOptions
): Promise<TryFetchLanSnapshotResult> {
  const hasAuth = Boolean(
    getClientServerSessionToken() ||
      options?.headers?.Authorization ||
      options?.headers?.authorization
  );
  if (!hasAuth) {
    return { ok: false, reason: 'NO_SERVER_SESSION' };
  }
  try {
    const response = await fetchFieldLedgerSnapshot({
      timeoutMs: 1500,
      ...options,
    });
    return { ok: true, response };
  } catch (err) {
    if (err instanceof FieldLedgerLanHttpError) {
      return { ok: false, reason: err.code || err.message, status: err.status };
    }
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'LAN_OFFLINE',
    };
  }
}

/**
 * Non-throwing return poster with strict security separation:
 * - On LAN success (`200`/`201`): `{ ok: true, response }`
 * - On server business/security rejection (`400`/`403`/`409`): `{ ok: false, fallbackToLocal: false }`
 *   (NEVER bypasses server RBAC or stock invariant via local fallback!)
 * - On offline/network failure or no server session: `{ ok: false, fallbackToLocal: true }`
 */
export async function tryPostLanFieldLedgerReturn(
  payload: FieldLedgerReturnPayloadV1,
  options?: FieldLedgerLanRequestOptions
): Promise<TryPostLanReturnResult> {
  const hasAuth = Boolean(
    getClientServerSessionToken() ||
      options?.headers?.Authorization ||
      options?.headers?.authorization
  );
  if (!hasAuth) {
    return { ok: false, fallbackToLocal: true, reason: 'NO_SERVER_SESSION' };
  }
  try {
    const response = await postFieldLedgerReturn(payload, {
      timeoutMs: 3500,
      ...options,
    });
    return { ok: true, response };
  } catch (err) {
    if (err instanceof FieldLedgerLanHttpError) {
      // Do NOT fall back to local mutation when the server explicitly rejected the payload
      // for policy (403), validation (400), or stock deficit (409).
      const isPolicyOrDomainRejection =
        err.status === 400 || err.status === 403 || err.status === 409;
      return {
        ok: false,
        fallbackToLocal: !isPolicyOrDomainRejection,
        reason: err.message,
        code: err.code,
        status: err.status,
      };
    }
    return {
      ok: false,
      fallbackToLocal: true,
      reason: err instanceof Error ? err.message : 'LAN_OFFLINE',
    };
  }
}

function publishBridgePayloadToBrowserChannels(payload: SoloNexusBridgePayloadV1): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOLO_BRIDGE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // ignore BroadcastChannel errors
    }
  }
}

/**
 * Launches Solo Field Ledger preferring a live canonical LAN snapshot when the host is reachable,
 * while immediately seeding & falling back cleanly to the local same-browser bridge when offline.
 */
export async function launchFieldLedgerPreferLan(
  input: BuildSoloBridgeInput,
  options?: FieldLedgerLanRequestOptions & { navigate?: (url: string) => void }
): Promise<{ payload: SoloNexusBridgePayloadV1; transport: 'LAN' | 'LOCAL' }> {
  // Always seed local snapshot first so offline / aborted fetch never leaves Field Ledger empty
  let effectivePayload = publishSoloBridgeSnapshotFromNexus(input);
  let transport: 'LAN' | 'LOCAL' = 'LOCAL';

  const lanAttempt = await tryFetchLanFieldLedgerSnapshot({
    timeoutMs: 1200,
    ...options,
  });
  if (lanAttempt.ok && lanAttempt.response?.data?.schema === 'GMAO_NEXUS_SOLO_BRIDGE_V1') {
    effectivePayload = lanAttempt.response.data;
    publishBridgePayloadToBrowserChannels(effectivePayload);
    transport = 'LAN';
  }

  if (options?.navigate) {
    options.navigate(SOLO_FIELD_LEDGER_LAUNCH_URL);
  } else if (typeof window !== 'undefined') {
    window.location.assign(SOLO_FIELD_LEDGER_LAUNCH_URL);
  }

  return { payload: effectivePayload, transport };
}
