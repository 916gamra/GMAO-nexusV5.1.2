import { networkConfigService } from './networkConfigService';
import { getClientServerSessionToken } from '../core/security/serverSession';
import { ensureFreshServerSession } from '../core/security/serverSessionClient';
import type {
  FieldLedgerReturnPayloadV1,
  SoloNexusBridgePayloadV1,
} from '../core/workspace/soloFieldLedgerBridge';

export interface FieldLedgerLanRequestOptions {
  /** Optional explicit API token for non-browser / headless LAN callers. */
  apiToken?: string;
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

function buildLanAuthHeaders(options?: FieldLedgerLanRequestOptions): Record<string, string> {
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
  return headers;
}

/**
 * Fetches a live canonical Field-Ledger snapshot (+ active Field Roster) from the LAN host server.
 */
export async function fetchLanFieldLedgerSnapshot(
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerLanSnapshotResponse> {
  await ensureFreshServerSession();
  const res = await fetch(networkConfigService.resolveApiUrl('/api/gmao/field-ledger/snapshot'), {
    method: 'GET',
    headers: buildLanAuthHeaders(options),
  });
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || `Field-Ledger snapshot failed (HTTP ${res.status})`);
  }
  return json as FieldLedgerLanSnapshotResponse;
}

/**
 * Submits a `GMAO_FIELD_LEDGER_RETURN_V1` return envelope to the LAN host server.
 * Strictly idempotent by `envelopeId` and enforced server-side with RBAC + Stock Conservation.
 */
export async function submitLanFieldLedgerReturn(
  payload: FieldLedgerReturnPayloadV1,
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerLanReturnResponse> {
  await ensureFreshServerSession();
  const res = await fetch(networkConfigService.resolveApiUrl('/api/gmao/field-ledger/return'), {
    method: 'POST',
    headers: buildLanAuthHeaders(options),
    body: JSON.stringify(payload),
  });
  const json = (await res.json()) as FieldLedgerLanReturnResponse;
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || `Field-Ledger return rejected (HTTP ${res.status})`);
  }
  return json;
}

/**
 * Lists recently ingested Field-Ledger return envelopes (ADMIN & RESPONSABLE_MAINTENANCE only).
 */
export async function fetchLanFieldLedgerEnvelopes(
  limit = 50,
  options?: FieldLedgerLanRequestOptions
): Promise<FieldLedgerEnvelopeHistoryItem[]> {
  await ensureFreshServerSession();
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
  const res = await fetch(
    networkConfigService.resolveApiUrl(`/api/gmao/field-ledger/envelopes?limit=${safeLimit}`),
    {
      method: 'GET',
      headers: buildLanAuthHeaders(options),
    }
  );
  const json = await res.json();
  if (!res.ok || !json?.success) {
    throw new Error(json?.message || `Field-Ledger envelopes query failed (HTTP ${res.status})`);
  }
  return Array.isArray(json.data) ? (json.data as FieldLedgerEnvelopeHistoryItem[]) : [];
}
