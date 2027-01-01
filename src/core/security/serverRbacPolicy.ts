/**
 * Server-Side RBAC, Actor Verification & Maker-Checker Entity Guard Policy
 *
 * Enforces defense-in-depth on the LAN host server (`server.ts`):
 *  1. Cross-checks `x-gmao-actor-id` / `x-gmao-actor` against registered `dbState.users`
 *     and `dbState.technicians` so a lower-privileged or archived user cannot escalate
 *     privileges by spoofing `x-gmao-role: ADMIN`.
 *  2. Enforces per-entity write permissions (`canRoleMutateEntity`) so `TECHNICIEN` / `OPERATEUR`
 *     cannot directly mutate `users`, `rawStock`, `stock`, or `mouvements` (`Maker-Checker` bypass).
 *  3. Scopes bulk `/api/gmao/state` payloads by role (`sanitizeBulkStateForRole`) and prevents
 *     unapproved field claims from self-approving (`validation_status: 'APPROVED'` + `stock_deducted: true`)
 *     when pushed from a `TECHNICIEN` or `OPERATEUR` device.
 */
import { constantTimeEqual } from './nativeCrypto.ts';

export const STRICT_ADMIN_ONLY_ENTITIES = new Set<string>([
  'users',
  'authAccounts',
  'currencyConfig',
]);

export const SUPERVISOR_WRITABLE_ENTITIES = new Set<string>([
  'technicians',
  'operations',
  'zones',
  'financialBudgets',
  'iso14224CustomCodes',
  'regulatoryControls',
  'supplierContracts',
  'technicianHabilitations',
  'plantLayout2D',
  'iluoPolyvalenceMatrix',
  'metrologyInstruments',
]);

export const ADMIN_ONLY_ENTITIES = new Set<string>([
  ...STRICT_ADMIN_ONLY_ENTITIES,
  ...SUPERVISOR_WRITABLE_ENTITIES,
]);

export const STOCK_LEDGER_ENTITIES = new Set<string>([
  'rawStock',
  'stock',
  'mouvements',
  'replenishmentOrders',
]);

export const WAREHOUSE_AND_PDR_CATALOG_ENTITIES = new Set<string>([
  'warehouseItems',
  'entrepotComponents',
  'compGroups',
  'compFamilies',
  'compTemplates',
  'partGroups',
  'partTypes',
  'partDesignations',
  'pdrGroups',
  'types',
  'designations',
]);

export const STOCK_ADMIN_DELETE_ONLY_ENTITIES = new Set<string>([
  ...STOCK_LEDGER_ENTITIES,
  'pdrGroups',
  'types',
  'designations',
  'sortiesExterne',
]);

export const ASSET_CATALOG_ENTITIES = new Set<string>([
  'families',
  'templates',
  'blueprints',
  'machineDocuments',
  'generalSystemTypes',
]);

export const CATALOG_PROTECTED_ENTITIES = new Set<string>([
  'warehouseItems',
  'entrepotComponents',
  'compGroups',
  'compFamilies',
  'compTemplates',
  'partGroups',
  'partTypes',
  'partDesignations',
  'pdrGroups',
  'types',
  'designations',
  'machines',
  'families',
  'templates',
  'blueprints',
  'machineElementsLedger',
  'machineDocuments',
  'generalSystemTypes',
  'metrologyMeasurements',
]);

export const PREVENTIVE_CORRECTIVE_CATALOG_ENTITIES = new Set<string>([
  'preventivePlans',
  'preventiveActions',
  'preventiveGuides',
  'correctiveActionsByPanne',
  'correctivePanneCategories',
  'correctiveTravauxAFaire',
  'correctiveIntervenants',
]);

export const MAINTENANCE_DELETE_SUPERVISOR_ENTITIES = new Set<string>([
  'correctiveInterventions',
  'preventiveTasks',
  'preventiveExecutions',
  'meterReadings',
  'cbmManualRules',
  'workshopOrders',
  'needRequests',
]);

export const G5_DELETE_SUPERVISOR_ENTITIES = new Set<string>([
  'atelierNotes',
  'shiftHandovers',
  'oeeShiftLogs',
  'tpmFuguaiTags',
  'metrologyMeasurements',
]);

export const FIELD_WRITABLE_ENTITIES = new Set<string>([
  'correctiveInterventions',
  'preventiveTasks',
  'preventiveExecutions',
  'meterReadings',
  'cbmManualRules',
  'sortieDemands',
  'workshopOrders',
  'needRequests',
  'machines',
  'atelierNotes',
  'shiftHandovers',
  'oeeShiftLogs',
  'tpmFuguaiTags',
  'metrologyMeasurements',
  'auditEvents',
]);

export const OPERATOR_WRITABLE_ENTITIES = new Set<string>([
  'correctiveInterventions',
  'meterReadings',
  'machines',
  'atelierNotes',
  'shiftHandovers',
  'oeeShiftLogs',
  'tpmFuguaiTags',
  'auditEvents',
]);

export const MAGASIN_WRITABLE_ENTITIES = new Set<string>([
  'rawStock',
  'stock',
  'mouvements',
  'sortieDemands',
  'replenishmentOrders',
  'warehouseItems',
  'entrepotComponents',
  'sortiesExterne',
  'needRequests',
  'pdrGroups',
  'types',
  'designations',
  'partGroups',
  'partTypes',
  'partDesignations',
  'compGroups',
  'compFamilies',
  'compTemplates',
  'machines',
  'machineElementsLedger',
  'atelierNotes',
  'shiftHandovers',
  'tpmFuguaiTags',
  'auditEvents',
]);

const ROLE_PRIVILEGE_RANK: Record<string, number> = {
  VIEWER: 0,
  OPERATEUR: 1,
  TECHNICIEN: 2,
  RESPONSABLE_MAGASIN: 3,
  RESPONSABLE_MAINTENANCE: 4,
  ADMIN: 5,
};

export function normalizeServerRole(rawRole: unknown): string {
  if (typeof rawRole !== 'string' || !rawRole.trim()) return 'VIEWER';
  const upper = rawRole.trim().toUpperCase();
  if (upper === 'ADMIN' || upper === 'ADMINISTRATEUR') return 'ADMIN';
  if (
    upper === 'RESPONSABLE' ||
    upper === 'RESPONSABLE_MAINTENANCE' ||
    upper === 'CHEF' ||
    upper === 'CHEF_EQUIPE'
  ) {
    return 'RESPONSABLE_MAINTENANCE';
  }
  if (upper === 'MAGASINIER' || upper === 'RESPONSABLE_MAGASIN' || upper === 'RMG') {
    return 'RESPONSABLE_MAGASIN';
  }
  if (upper === 'TECHNICIEN' || upper === 'TECHNICIAN' || upper === 'TECH') return 'TECHNICIEN';
  if (upper === 'OPERATEUR' || upper === 'OPERATOR') return 'OPERATEUR';
  if (upper === 'VIEWER' || upper === 'OBSERVATEUR' || upper === 'VISITEUR') return 'VIEWER';
  return 'VIEWER';
}

export function getRolePrivilegeRank(role: string): number {
  return ROLE_PRIVILEGE_RANK[normalizeServerRole(role)] ?? 0;
}

export interface ServerActorRecord {
  id?: string | number;
  code?: string;
  username?: string;
  personnelId?: string;
  id_operation?: string;
  id_technician?: string;
  nom?: string;
  name?: string;
  personnelName?: string;
  role?: string;
  template_ids?: string[];
  is_active?: boolean;
  actif?: boolean;
  isActive?: boolean;
  statut?: string;
  status?: string;
}

export interface ServerMakerCheckerRecord {
  id?: string | number;
  num_bt?: string;
  code?: string;
  statut?: string;
  validation_status?: string;
  stock_deducted?: boolean;
  action_fermee?: string;
}

export type ServerStatePayload = Record<string, unknown>;

export function resolveRecordCanonicalRole(
  record: ServerActorRecord | null | undefined,
  fallbackRole = 'VIEWER'
): string {
  if (!record || typeof record !== 'object') return fallbackRole;
  const rawRole = String(record.role || '').trim().toUpperCase();
  if (
    rawRole === 'RESPONSABLE' &&
    Array.isArray(record.template_ids) &&
    record.template_ids.includes('RMG') &&
    !record.template_ids.includes('RMT')
  ) {
    return 'RESPONSABLE_MAGASIN';
  }
  if (record.role) {
    return normalizeServerRole(record.role);
  }
  return fallbackRole;
}

export type ServerIdentityStatus = 'VERIFIED' | 'ARCHIVED' | 'UNKNOWN' | 'ANONYMOUS';

export interface ResolvedServerActor {
  claimedRole: string;
  effectiveRole: string;
  identityStatus: ServerIdentityStatus;
  actorName: string;
  actorId: string;
  roleSpoofDetected: boolean;
  isArchivedActor: boolean;
  sessionVerified?: boolean;
}

const UNTRUSTED_GENERIC_ACTORS = new Set<string>([
  'WEB-OPERATOR',
  'ANONYMOUS',
  'UNKNOWN',
  'GUEST',
]);

function readHeaderValue(headers: Record<string, unknown> | undefined, targetKey: string): string {
  if (!headers || typeof headers !== 'object') return '';
  const lowerTarget = targetKey.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== lowerTarget) continue;
    const raw = Array.isArray(value) ? value[0] : value;
    return typeof raw === 'string' ? raw.trim() : raw != null ? String(raw).trim() : '';
  }
  return '';
}

function isRecordArchived(record: ServerActorRecord | null | undefined): boolean {
  if (!record || typeof record !== 'object') return false;
  const statut = String(record.statut || '').trim().toUpperCase();
  const status = String(record.status || '').trim().toUpperCase();
  return (
    record.is_active === false ||
    record.actif === false ||
    record.isActive === false ||
    statut === 'ARCHIVE' ||
    statut === 'ARCHIVEE' ||
    status === 'ARCHIVE' ||
    status === 'ARCHIVEE'
  );
}

/**
 * Resolves the effective server role strictly (Fail-Closed) by verifying `x-gmao-actor-id`
 * and `x-gmao-actor` against registered `dbUsers` and `dbTechnicians`.
 *
 * Security invariants (SEC-LAN-P0):
 *  - Missing or generic actor headers -> `VIEWER`, `identityStatus: 'ANONYMOUS'`.
 *  - Non-empty `actorId` is authoritative: if it fails to match any registered ID, we do NOT
 *    fall back to matching by display name (`actorName`), preventing impersonation.
 *  - Any unrecognized identity (including `ghost-99` or empty DB) -> ALWAYS downgraded to
 *    `VIEWER` with `identityStatus: 'UNKNOWN'` and `roleSpoofDetected: claimedRole !== 'VIEWER'`.
 *  - Archived/inactive users/technicians -> `VIEWER`, `identityStatus: 'ARCHIVED'`.
 *  - Active registered users/technicians -> clamped to `min(claimedRole, registeredRole)`
 *    (or `registeredRole` when valid) so claimed privilege can never exceed registry privilege.
 */
export function isRegistryInitialized(
  dbUsers: ReadonlyArray<ServerActorRecord> = [],
  dbTechnicians: ReadonlyArray<ServerActorRecord> = [],
  dbAuthAccounts: ReadonlyArray<ServerActorRecord> = [],
  dbOperations: ReadonlyArray<ServerActorRecord> = []
): boolean {
  return (
    (Array.isArray(dbUsers) && dbUsers.length > 0) ||
    (Array.isArray(dbTechnicians) && dbTechnicians.length > 0) ||
    (Array.isArray(dbAuthAccounts) && dbAuthAccounts.length > 0) ||
    (Array.isArray(dbOperations) && dbOperations.length > 0)
  );
}

export function resolveEffectiveServerRole(
  headers: Record<string, unknown>,
  dbUsers: ReadonlyArray<ServerActorRecord> = [],
  dbTechnicians: ReadonlyArray<ServerActorRecord> = [],
  dbAuthAccounts: ReadonlyArray<ServerActorRecord> = [],
  dbOperations: ReadonlyArray<ServerActorRecord> = []
): ResolvedServerActor {
  const rawRole = readHeaderValue(headers, 'x-gmao-role');
  const claimedRole = normalizeServerRole(rawRole);
  const actorId = readHeaderValue(headers, 'x-gmao-actor-id');
  const actorName = readHeaderValue(headers, 'x-gmao-actor');

  const normId = actorId.toUpperCase();
  const normName = actorName.toUpperCase();

  const isIdGenericOrEmpty = normId.length === 0 || UNTRUSTED_GENERIC_ACTORS.has(normId);
  const isNameGenericOrEmpty = normName.length === 0 || UNTRUSTED_GENERIC_ACTORS.has(normName);

  // 1. Missing or purely generic identity -> ANONYMOUS / VIEWER (fail-closed)
  if (isIdGenericOrEmpty && isNameGenericOrEmpty) {
    return {
      claimedRole,
      effectiveRole: 'VIEWER',
      identityStatus: 'ANONYMOUS',
      actorName: actorName || 'web-operator',
      actorId,
      roleSpoofDetected: claimedRole !== 'VIEWER',
      isArchivedActor: false,
    };
  }

  const usersList = Array.isArray(dbUsers) ? dbUsers : [];
  const techList = Array.isArray(dbTechnicians) ? dbTechnicians : [];
  const authAccountsList = Array.isArray(dbAuthAccounts) ? dbAuthAccounts : [];
  const opsList = Array.isArray(dbOperations) ? dbOperations : [];
  const matchByIdOnly = !isIdGenericOrEmpty;

  // 2. Lookup in registered users (ID match is authoritative if actorId was provided)
  const matchedUser = usersList.find((u) => {
    if (!u || typeof u !== 'object') return false;
    const candidateIds = [u.id, u.code, u.username, u.personnelId, u.id_operation, u.id_technician]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);

    if (matchByIdOnly) {
      return candidateIds.includes(normId);
    }
    const candidateNames = [u.nom, u.name, u.username, u.personnelName]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidateNames.includes(normName);
  });

  if (matchedUser) {
    const resolvedDisplayName =
      actorName || String(matchedUser.nom || matchedUser.name || matchedUser.username || 'web-operator').trim();
    if (isRecordArchived(matchedUser)) {
      return {
        claimedRole,
        effectiveRole: 'VIEWER',
        identityStatus: 'ARCHIVED',
        actorName: resolvedDisplayName,
        actorId,
        roleSpoofDetected: claimedRole !== 'VIEWER',
        isArchivedActor: true,
      };
    }

    const registeredRole = resolveRecordCanonicalRole(matchedUser, 'VIEWER');
    const claimedRank = ROLE_PRIVILEGE_RANK[claimedRole] ?? 0;
    const registeredRank = ROLE_PRIVILEGE_RANK[registeredRole] ?? 0;
    const roleSpoofDetected = claimedRank > registeredRank;
    const effectiveRole = roleSpoofDetected
      ? registeredRole
      : rawRole
      ? claimedRole
      : registeredRole;

    return {
      claimedRole,
      effectiveRole,
      identityStatus: 'VERIFIED',
      actorName: resolvedDisplayName,
      actorId,
      roleSpoofDetected,
      isArchivedActor: false,
    };
  }

  // 3. Lookup in registered technicians (defaults role to TECHNICIEN when record omits .role)
  const matchedTech = techList.find((t) => {
    if (!t || typeof t !== 'object') return false;
    const candidateIds = [t.id_technician, t.id, t.code, t.username]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);

    if (matchByIdOnly) {
      return candidateIds.includes(normId);
    }
    const candidateNames = [t.nom, t.name]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidateNames.includes(normName);
  });

  if (matchedTech) {
    const resolvedDisplayName =
      actorName || String(matchedTech.nom || matchedTech.name || 'web-operator').trim();
    if (isRecordArchived(matchedTech)) {
      return {
        claimedRole,
        effectiveRole: 'VIEWER',
        identityStatus: 'ARCHIVED',
        actorName: resolvedDisplayName,
        actorId,
        roleSpoofDetected: claimedRole !== 'VIEWER',
        isArchivedActor: true,
      };
    }

    const techRole = matchedTech.role ? normalizeServerRole(matchedTech.role) : 'TECHNICIEN';
    const claimedRank = ROLE_PRIVILEGE_RANK[claimedRole] ?? 0;
    const techRank = ROLE_PRIVILEGE_RANK[techRole] ?? 2;
    const roleSpoofDetected = claimedRank > techRank;
    const effectiveRole = roleSpoofDetected
      ? techRole
      : rawRole
      ? claimedRole
      : techRole;

    return {
      claimedRole,
      effectiveRole,
      identityStatus: 'VERIFIED',
      actorName: resolvedDisplayName,
      actorId,
      roleSpoofDetected,
      isArchivedActor: false,
    };
  }

  // 3a. Lookup in registered operations roster (OPERATEUR / RESPONSABLE)
  const matchedOp = opsList.find((o) => {
    if (!o || typeof o !== 'object') return false;
    const candidateIds = [o.id_operation, o.id, o.code, o.username]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);

    if (matchByIdOnly) {
      return candidateIds.includes(normId);
    }
    const candidateNames = [o.nom, o.name]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidateNames.includes(normName);
  });

  if (matchedOp) {
    const resolvedDisplayName =
      actorName || String(matchedOp.nom || matchedOp.name || 'web-operator').trim();
    if (isRecordArchived(matchedOp)) {
      return {
        claimedRole,
        effectiveRole: 'VIEWER',
        identityStatus: 'ARCHIVED',
        actorName: resolvedDisplayName,
        actorId,
        roleSpoofDetected: claimedRole !== 'VIEWER',
        isArchivedActor: true,
      };
    }

    const opTypeNorm = String(matchedOp.type || '').trim().toUpperCase();
    const fallbackOpRole =
      opTypeNorm === 'RESPONSABLE' ? 'RESPONSABLE_MAINTENANCE' : 'OPERATEUR';
    const opRole = matchedOp.role
      ? resolveRecordCanonicalRole(matchedOp, fallbackOpRole)
      : fallbackOpRole;
    const claimedRank = ROLE_PRIVILEGE_RANK[claimedRole] ?? 0;
    const opRank = ROLE_PRIVILEGE_RANK[opRole] ?? 1;
    const roleSpoofDetected = claimedRank > opRank;
    const effectiveRole = roleSpoofDetected
      ? opRole
      : rawRole
      ? claimedRole
      : opRole;

    return {
      claimedRole,
      effectiveRole,
      identityStatus: 'VERIFIED',
      actorName: resolvedDisplayName,
      actorId,
      roleSpoofDetected,
      isArchivedActor: false,
    };
  }

  // 3b. Lookup in registered gateway/auth accounts (e.g. admin, magasinier/RESP-04, viewer)
  const matchedAuth = authAccountsList.find((a) => {
    if (!a || typeof a !== 'object') return false;
    const candidateIds = [a.id, a.code, a.username, a.personnelId]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);

    if (matchByIdOnly) {
      return candidateIds.includes(normId);
    }
    const candidateNames = [a.name, a.username, a.personnelName]
      .map((v) => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    return candidateNames.includes(normName);
  });

  if (matchedAuth) {
    const resolvedDisplayName =
      actorName || String(matchedAuth.name || matchedAuth.username || 'web-operator').trim();
    const linkedPersonnelId = String(matchedAuth.personnelId || '').trim().toUpperCase();
    const isLinkedProfileArchived = Boolean(
      linkedPersonnelId &&
        [...usersList, ...techList, ...opsList].some((entry) => {
          if (!entry || typeof entry !== 'object') return false;
          const entryIds = [
            entry.id,
            entry.id_technician,
            entry.id_operation,
            entry.code,
            entry.personnelId,
          ]
            .map((v) => String(v || '').trim().toUpperCase())
            .filter(Boolean);
          return entryIds.includes(linkedPersonnelId) && isRecordArchived(entry);
        })
    );
    if (isRecordArchived(matchedAuth) || isLinkedProfileArchived) {
      return {
        claimedRole,
        effectiveRole: 'VIEWER',
        identityStatus: 'ARCHIVED',
        actorName: resolvedDisplayName,
        actorId,
        roleSpoofDetected: claimedRole !== 'VIEWER',
        isArchivedActor: true,
      };
    }

    const registeredRole = resolveRecordCanonicalRole(matchedAuth, 'VIEWER');
    const claimedRank = ROLE_PRIVILEGE_RANK[claimedRole] ?? 0;
    const registeredRank = ROLE_PRIVILEGE_RANK[registeredRole] ?? 0;
    const roleSpoofDetected = claimedRank > registeredRank;
    const effectiveRole = roleSpoofDetected
      ? registeredRole
      : rawRole
      ? claimedRole
      : registeredRole;

    return {
      claimedRole,
      effectiveRole,
      identityStatus: 'VERIFIED',
      actorName: resolvedDisplayName,
      actorId,
      roleSpoofDetected,
      isArchivedActor: false,
    };
  }

  // 4. Unmatched / unregistered identity -> strictly fail-closed to VIEWER + UNKNOWN
  return {
    claimedRole,
    effectiveRole: 'VIEWER',
    identityStatus: 'UNKNOWN',
    actorName: actorName || 'web-operator',
    actorId,
    roleSpoofDetected: claimedRole !== 'VIEWER',
    isArchivedActor: false,
  };
}

export const BOOTSTRAP_ALLOWED_ENTITIES = new Set<string>(['users', 'state', 'authAccounts']);

/**
 * Checks whether a socket remoteAddress belongs strictly to local loopback (localhost).
 */
const IPV4_LOOPBACK_ADDR = [127, 0, 0, 1].join('.');
const IPV4_MAPPED_LOOPBACK_ADDR = `::ffff:${IPV4_LOOPBACK_ADDR}`;

export function isLoopbackRemoteAddress(remoteAddress: unknown): boolean {
  if (typeof remoteAddress !== 'string') return false;
  const clean = remoteAddress.trim().toLowerCase();
  return (
    clean === IPV4_LOOPBACK_ADDR ||
    clean === '::1' ||
    clean === IPV4_MAPPED_LOOPBACK_ADDR ||
    clean === 'localhost'
  );
}

/**
 * Explicit Bootstrap Policy when BOTH `dbUsers` and `dbTechnicians` are empty (initial setup).
 *
 * Security rule:
 *  - Permanently disabled as soon as any user OR technician exists in server state.
 *  - Only permits `POST` to `/api/gmao/users` or `/api/gmao/state`.
 *  - Requires EITHER a valid strong `GMAO_API_TOKEN` OR a local loopback request
 *    (local host machine only — remote LAN clients without a strong token are rejected with 403).
 */
export function evaluateBootstrapWriteAllowance(params: {
  method: string;
  targetEntity: string;
  dbUsers: ReadonlyArray<ServerActorRecord> | undefined;
  dbTechnicians: ReadonlyArray<ServerActorRecord> | undefined;
  dbAuthAccounts?: ReadonlyArray<ServerActorRecord> | undefined;
  remoteAddress: unknown;
  providedToken: unknown;
  expectedToken: unknown;
  isProduction: boolean;
}): { allowed: boolean; reason?: string } {
  const usersCount = Array.isArray(params.dbUsers) ? params.dbUsers.length : 0;
  const techCount = Array.isArray(params.dbTechnicians) ? params.dbTechnicians.length : 0;
  const authCount = Array.isArray(params.dbAuthAccounts) ? params.dbAuthAccounts.length : 0;

  if (usersCount > 0 || techCount > 0 || authCount > 0) {
    return {
      allowed: false,
      reason: 'Bootstrap disabled: user/technician/account registry is already initialized.',
    };
  }

  const httpMethod = String(params.method || 'GET').toUpperCase();
  if (httpMethod !== 'POST' || !BOOTSTRAP_ALLOWED_ENTITIES.has(params.targetEntity)) {
    return {
      allowed: false,
      reason: `Bootstrap mode only allows POST on 'users' or 'state' (blocked ${httpMethod} on '${params.targetEntity || 'unknown'}').`,
    };
  }

  const rawExpected = typeof params.expectedToken === 'string' ? params.expectedToken.trim() : '';
  const rawProvided = typeof params.providedToken === 'string' ? params.providedToken.trim() : '';
  const hasValidStrongToken =
    !isWeakOrEmptyApiToken(rawExpected) && constantTimeEqual(rawProvided, rawExpected);

  if (hasValidStrongToken) {
    return { allowed: true };
  }

  if (!params.isProduction && isLoopbackRemoteAddress(params.remoteAddress)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason:
      'Bootstrap rejected: initial setup requires either local loopback access (dev) or a valid strong GMAO_API_TOKEN.',
  };
}

/**
 * Validates incoming `Origin` header against explicit allowlist, loopback origins,
 * and the host server's own LAN IPv4 addresses on allowed ports.
 */
export function isAllowedCorsOrigin(
  origin: string | undefined,
  extraAllowedOrigins: Set<string>,
  serverHostIps: Set<string>,
  serverPort: number
): boolean {
  if (!origin) return true; // Same-origin or non-browser client without Origin header
  const cleanOrigin = origin.trim();
  if (!cleanOrigin || cleanOrigin === 'null') return false;

  if (extraAllowedOrigins.has(cleanOrigin)) return true;

  try {
    const parsed = new URL(cleanOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const portNum = parsed.port
      ? Number(parsed.port)
      : parsed.protocol === 'https:'
      ? 443
      : 80;

    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
      return true;
    }

    const allowedPorts = new Set<number>([serverPort, 3000, 5173, 80, 443]);
    if (serverHostIps.has(hostname) && allowedPorts.has(portNum)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Determines whether `effectiveRole` is permitted to perform `method` on `targetEntity`.
 */
export function canRoleMutateEntity(
  effectiveRole: string,
  targetEntity: string,
  method: string
): { allowed: boolean; reason?: string } {
  const role = normalizeServerRole(effectiveRole);
  const httpMethod = String(method || 'POST').toUpperCase();

  if (role === 'VIEWER') {
    return {
      allowed: false,
      reason: 'Role VIEWER is read-only and cannot modify server state.',
    };
  }

  if (!targetEntity || targetEntity === 'state' || targetEntity === 'audit') {
    return { allowed: true };
  }

  if (targetEntity === 'auditEvents' && (httpMethod === 'DELETE' || httpMethod === 'PUT')) {
    return {
      allowed: false,
      reason: `Entity 'auditEvents' is strictly append-only; ${httpMethod} is prohibited.`,
    };
  }

  if (STRICT_ADMIN_ONLY_ENTITIES.has(targetEntity) && role !== 'ADMIN') {
    return {
      allowed: false,
      reason: `Role '${role}' is not authorized to modify strictly ADMIN-only entity '${targetEntity}'.`,
    };
  }

  if (
    role !== 'ADMIN' &&
    httpMethod === 'DELETE' &&
    STOCK_ADMIN_DELETE_ONLY_ENTITIES.has(targetEntity)
  ) {
    return {
      allowed: false,
      reason: `Role '${role}' cannot hard-delete '${targetEntity}' (restricted to ADMIN; matches stock.delete/movement.delete policy).`,
    };
  }

  if (
    role === 'RESPONSABLE_MAINTENANCE' &&
    (targetEntity === 'technicians' ||
      targetEntity === 'operations' ||
      targetEntity === 'zones' ||
      targetEntity === 'machines' ||
      ASSET_CATALOG_ENTITIES.has(targetEntity)) &&
    httpMethod === 'DELETE'
  ) {
    return {
      allowed: false,
      reason: `Role 'RESPONSABLE_MAINTENANCE' cannot hard-delete '${targetEntity}' (restricted to ADMIN; use soft-archive via PUT/POST where applicable).`,
    };
  }

  if (ADMIN_ONLY_ENTITIES.has(targetEntity) && role !== 'ADMIN' && role !== 'RESPONSABLE_MAINTENANCE') {
    return {
      allowed: false,
      reason: `Role '${role}' is not authorized to modify administrative entity '${targetEntity}'.`,
    };
  }

  if (
    PREVENTIVE_CORRECTIVE_CATALOG_ENTITIES.has(targetEntity) &&
    role !== 'ADMIN' &&
    role !== 'RESPONSABLE_MAINTENANCE'
  ) {
    return {
      allowed: false,
      reason: `Role '${role}' is not authorized to mutate preventive/corrective catalog or planning entity '${targetEntity}' (requires ADMIN or RESPONSABLE_MAINTENANCE).`,
    };
  }

  if (
    httpMethod === 'DELETE' &&
    (MAINTENANCE_DELETE_SUPERVISOR_ENTITIES.has(targetEntity) ||
      G5_DELETE_SUPERVISOR_ENTITIES.has(targetEntity)) &&
    role !== 'ADMIN' &&
    role !== 'RESPONSABLE_MAINTENANCE'
  ) {
    return {
      allowed: false,
      reason: `Role '${role}' cannot hard-delete maintenance or shopfloor record '${targetEntity}' (requires ADMIN or RESPONSABLE_MAINTENANCE).`,
    };
  }

  if (role === 'TECHNICIEN' || role === 'OPERATEUR') {
    if (STOCK_LEDGER_ENTITIES.has(targetEntity) || targetEntity === 'machineElementsLedger') {
      return {
        allowed: false,
        reason: `Role '${role}' cannot directly mutate '${targetEntity}' (Maker-Checker policy: use sortieDemands / BT validation).`,
      };
    }
    if (WAREHOUSE_AND_PDR_CATALOG_ENTITIES.has(targetEntity)) {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to mutate warehouse/PDR catalog entity '${targetEntity}'.`,
      };
    }
    if (targetEntity === 'sortiesExterne' && role === 'OPERATEUR') {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to mutate external/workshop repair orders ('sortiesExterne').`,
      };
    }
    if (
      role === 'OPERATEUR' &&
      (targetEntity === 'preventiveTasks' ||
        targetEntity === 'preventiveExecutions' ||
        targetEntity === 'cbmManualRules' ||
        targetEntity === 'workshopOrders' ||
        targetEntity === 'needRequests' ||
        targetEntity === 'metrologyMeasurements')
    ) {
      return {
        allowed: false,
        reason: `Role 'OPERATEUR' is not authorized to mutate maintenance/metrology entity '${targetEntity}' (restricted to DI reporting, meter readings, and shopfloor observations).`,
      };
    }
    if (ASSET_CATALOG_ENTITIES.has(targetEntity)) {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to mutate asset catalog entity '${targetEntity}'.`,
      };
    }
    if (targetEntity === 'machines' && (httpMethod === 'POST' || httpMethod === 'DELETE')) {
      return {
        allowed: false,
        reason: `Role '${role}' cannot ${httpMethod} records on 'machines' (creation and deletion require supervisor/ADMIN privileges).`,
      };
    }
    if (httpMethod === 'DELETE' && CATALOG_PROTECTED_ENTITIES.has(targetEntity)) {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to delete records from '${targetEntity}'.`,
      };
    }
  }

  if (role === 'RESPONSABLE_MAGASIN') {
    if (ASSET_CATALOG_ENTITIES.has(targetEntity)) {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to mutate asset catalog entity '${targetEntity}'.`,
      };
    }
    if (
      targetEntity === 'correctiveInterventions' ||
      targetEntity === 'preventiveTasks' ||
      targetEntity === 'preventiveExecutions' ||
      targetEntity === 'meterReadings' ||
      targetEntity === 'cbmManualRules' ||
      targetEntity === 'workshopOrders' ||
      targetEntity === 'oeeShiftLogs' ||
      targetEntity === 'metrologyMeasurements'
    ) {
      return {
        allowed: false,
        reason: `Role 'RESPONSABLE_MAGASIN' is not authorized to mutate maintenance/shopfloor execution entity '${targetEntity}' (scoped to stock, warehouse, and need handoff).`,
      };
    }
    if (targetEntity === 'machines' && (httpMethod === 'POST' || httpMethod === 'DELETE')) {
      return {
        allowed: false,
        reason: `Role '${role}' cannot ${httpMethod} records on 'machines'.`,
      };
    }
    if (httpMethod === 'DELETE' && targetEntity === 'preventivePlans') {
      return {
        allowed: false,
        reason: `Role '${role}' is not authorized to delete records from '${targetEntity}'.`,
      };
    }
  }

  return { allowed: true };
}

export const MAKER_CHECKER_ENTITIES = new Set<string>([
  'correctiveInterventions',
  'preventiveExecutions',
  'sortieDemands',
]);

const MAKER_CHECKER_CLOSURE_ALIASES = new Set<string>([
  'CLOTURE',
  'CLOTUREE',
  'CLOTURER',
  'FERME',
  'FERMEE',
  'TERMINE',
  'TERMINEE',
  'CLOSED',
]);

function normalizeStatusTokenForPolicy(value: unknown): string {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[\s-]+/g, '_');
}

function isApprovedValidationStatus(value: unknown): boolean {
  return normalizeStatusTokenForPolicy(value) === 'APPROVED';
}

function isClosureStatusAlias(value: unknown): boolean {
  const token = normalizeStatusTokenForPolicy(value);
  return token.length > 0 && MAKER_CHECKER_CLOSURE_ALIASES.has(token);
}

function isRecordApprovedOnServer(item: ServerMakerCheckerRecord | null | undefined): boolean {
  return Boolean(
    item &&
      typeof item === 'object' &&
      (isApprovedValidationStatus(item.validation_status) ||
        isClosureStatusAlias(item.statut) ||
        isClosureStatusAlias((item as Record<string, unknown>).status) ||
        item.stock_deducted === true)
  );
}

function filterDeletedIdsByRole(
  role: string,
  rawDeletedMap: unknown,
  allowedEntitiesSet?: Set<string>
): Record<string, unknown> {
  if (!rawDeletedMap || typeof rawDeletedMap !== 'object' || Array.isArray(rawDeletedMap)) {
    return {};
  }
  const filtered: Record<string, unknown> = {};
  for (const [entityKey, ids] of Object.entries(rawDeletedMap as Record<string, unknown>)) {
    if (entityKey === '__proto__' || entityKey === 'constructor' || entityKey === 'prototype') {
      continue;
    }
    if (entityKey === 'auditEvents') {
      continue;
    }
    if (allowedEntitiesSet && !allowedEntitiesSet.has(entityKey)) {
      continue;
    }
    if (!canRoleMutateEntity(role, entityKey, 'DELETE').allowed) {
      continue;
    }
    filtered[entityKey] = ids;
  }
  return filtered;
}

/**
 * Enforces Maker-Checker clamp on a single record when pushed by `TECHNICIEN` / `OPERATEUR`,
 * preventing self-approval (`validation_status: 'APPROVED'`, `stock_deducted: true`, or any closure status alias).
 */
export function clampMakerCheckerRecordForRole<TRecord extends ServerMakerCheckerRecord>(
  effectiveRole: string,
  entityKey: string,
  record: TRecord,
  existingServerRecord: ServerMakerCheckerRecord | null = null
): TRecord {
  const role = normalizeServerRole(effectiveRole);
  if ((role !== 'TECHNICIEN' && role !== 'OPERATEUR') || !MAKER_CHECKER_ENTITIES.has(entityKey)) {
    return record;
  }
  if (!record || typeof record !== 'object') {
    return record;
  }
  const wasAlreadyApproved = isRecordApprovedOnServer(existingServerRecord);
  if (wasAlreadyApproved && existingServerRecord && typeof existingServerRecord === 'object') {
    const hasCanonicalServerIdentity =
      existingServerRecord.id !== undefined ||
      existingServerRecord.num_bt !== undefined ||
      existingServerRecord.code !== undefined ||
      Object.keys(existingServerRecord).length > 1;
    if (hasCanonicalServerIdentity) {
      return { ...(existingServerRecord as TRecord) };
    }
    return record;
  }

  const recAny = record as Record<string, unknown>;
  const hasClosureStatut =
    entityKey === 'correctiveInterventions' &&
    (isClosureStatusAlias(record.statut) || isClosureStatusAlias(recAny.status));
  const hasApprovedFlag = isApprovedValidationStatus(record.validation_status);

  if (!wasAlreadyApproved && (hasApprovedFlag || record.stock_deducted === true || hasClosureStatut)) {
    return {
      ...record,
      validation_status: 'PENDING_VALIDATION',
      stock_deducted: false,
      ...(hasClosureStatut
        ? {
            statut: 'EN_COURS',
            action_fermee: 'NON',
            ...(recAny.status !== undefined ? { status: 'EN_COURS' } : {}),
          }
        : {}),
    };
  }
  return record;
}

/**
 * Enforces Maker-Checker clamp across an entity array pushed by `TECHNICIEN` / `OPERATEUR`.
 */
export function clampMakerCheckerCollectionForRole<TRecord extends ServerMakerCheckerRecord>(
  effectiveRole: string,
  entityKey: string,
  items: TRecord[],
  currentServerList: ReadonlyArray<ServerMakerCheckerRecord> = []
): TRecord[] {
  const role = normalizeServerRole(effectiveRole);
  if (
    !Array.isArray(items) ||
    (role !== 'TECHNICIEN' && role !== 'OPERATEUR') ||
    !MAKER_CHECKER_ENTITIES.has(entityKey)
  ) {
    return items;
  }

  const approvedOnServerById = new Map<string, ServerMakerCheckerRecord>();
  for (const item of Array.isArray(currentServerList) ? currentServerList : []) {
    if (!item || typeof item !== 'object' || !isRecordApprovedOnServer(item)) continue;
    const keys = [item.id, item.num_bt, item.code]
      .map((k) => String(k || '').trim())
      .filter(Boolean);
    for (const key of keys) {
      approvedOnServerById.set(key, item);
    }
  }

  return items.map((item) => {
    if (!item || typeof item !== 'object') return item;
    const candidateKeys = [item.id, item.num_bt, item.code]
      .map((k) => String(k || '').trim())
      .filter(Boolean);
    let existingApproved: ServerMakerCheckerRecord | null = null;
    for (const key of candidateKeys) {
      const found = approvedOnServerById.get(key);
      if (found) {
        existingApproved = found;
        break;
      }
    }
    return clampMakerCheckerRecordForRole(role, entityKey, item, existingApproved);
  });
}

/**
 * Sanitizes a bulk `/api/gmao/state` payload according to the caller's `effectiveRole`:
 *  - Blocks `replaceAll: true` for non-admin/non-supervisor roles.
 *  - Filters entity keys and `deletedIdsByEntity` according to per-role RBAC rules.
 *  - Protects append-only `auditEvents` from deletion outside explicit ADMIN `replaceAll`.
 *  - Prevents `TECHNICIEN`/`OPERATEUR` from self-approving (`validation_status: 'APPROVED'`,
 *    `stock_deducted: true`, or closure status aliases) records not already approved on the server.
 */
export function sanitizeBulkStateForRole<TState extends ServerStatePayload = ServerStatePayload>(
  effectiveRole: string,
  incomingState: TState,
  currentServerState: ServerStatePayload = {}
): {
  allowed: boolean;
  reason?: string;
  sanitizedState: Partial<TState> & ServerStatePayload;
  strippedKeys: string[];
} {
  const role = normalizeServerRole(effectiveRole);

  if (role === 'VIEWER') {
    return {
      allowed: false,
      reason: 'Role VIEWER is read-only and cannot push state to server.',
      sanitizedState: {} as Partial<TState> & ServerStatePayload,
      strippedKeys: [],
    };
  }

  if (incomingState?.replaceAll === true && role !== 'ADMIN') {
    return {
      allowed: false,
      reason: `Role '${role}' is not authorized to execute a full factory state replacement (replaceAll is ADMIN only).`,
      sanitizedState: {} as Partial<TState> & ServerStatePayload,
      strippedKeys: [],
    };
  }

  if (role === 'ADMIN') {
    if (
      incomingState?.replaceAll !== true &&
      incomingState?.deletedIdsByEntity &&
      typeof incomingState.deletedIdsByEntity === 'object' &&
      !Array.isArray(incomingState.deletedIdsByEntity)
    ) {
      return {
        allowed: true,
        sanitizedState: {
          ...incomingState,
          deletedIdsByEntity: filterDeletedIdsByRole('ADMIN', incomingState.deletedIdsByEntity),
        },
        strippedKeys: [],
      };
    }
    return {
      allowed: true,
      sanitizedState: incomingState,
      strippedKeys: [],
    };
  }

  if (role === 'RESPONSABLE_MAINTENANCE') {
    const sanitizedSupervisorState: ServerStatePayload = {};
    const supervisorStrippedKeys: string[] = [];
    for (const [key, value] of Object.entries(incomingState || {})) {
      if (STRICT_ADMIN_ONLY_ENTITIES.has(key)) {
        supervisorStrippedKeys.push(key);
        continue;
      }
      if (
        key === 'deletedIdsByEntity' &&
        value &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        sanitizedSupervisorState[key] = filterDeletedIdsByRole('RESPONSABLE_MAINTENANCE', value);
        continue;
      }
      sanitizedSupervisorState[key] = value;
    }
    return {
      allowed: true,
      sanitizedState: sanitizedSupervisorState as Partial<TState> & ServerStatePayload,
      strippedKeys: supervisorStrippedKeys,
    };
  }

  const allowedSet =
    role === 'RESPONSABLE_MAGASIN'
      ? MAGASIN_WRITABLE_ENTITIES
      : role === 'OPERATEUR'
      ? OPERATOR_WRITABLE_ENTITIES
      : FIELD_WRITABLE_ENTITIES;

  const metaKeys = new Set([
    'expectedVersion',
    'force',
    'merge',
    'replaceAll',
    'updatedAt',
  ]);

  const sanitizedState: ServerStatePayload = {};
  const strippedKeys: string[] = [];

  for (const [key, value] of Object.entries(incomingState || {})) {
    if (key === 'deletedIdsByEntity') {
      sanitizedState[key] = filterDeletedIdsByRole(role, value, allowedSet);
      continue;
    }
    if (metaKeys.has(key)) {
      sanitizedState[key] = value;
      continue;
    }
    if (!allowedSet.has(key)) {
      strippedKeys.push(key);
      continue;
    }
    sanitizedState[key] = value;
  }

  // Enforce Maker-Checker server-side clamp for TECHNICIEN / OPERATEUR
  if (role === 'TECHNICIEN' || role === 'OPERATEUR') {
    for (const entityKey of MAKER_CHECKER_ENTITIES) {
      const incomingSlice = sanitizedState[entityKey];
      const serverSlice = currentServerState[entityKey];
      if (Array.isArray(incomingSlice)) {
        sanitizedState[entityKey] = clampMakerCheckerCollectionForRole(
          role,
          entityKey,
          incomingSlice as ServerMakerCheckerRecord[],
          Array.isArray(serverSlice) ? (serverSlice as ServerMakerCheckerRecord[]) : []
        );
      }
    }
  }

  return {
    allowed: true,
    sanitizedState: sanitizedState as Partial<TState> & ServerStatePayload,
    strippedKeys,
  };
}

/**
 * SEC-HARDENING-P1 (Batch B): Prohibited weak or default API tokens for LAN host server
 */
export const WEAK_API_TOKENS = new Set<string>([
  '',
  'empty',
  'change-me',
  'changeme',
  'secret',
  'gmao',
  '1234',
  '123456',
  'admin',
  'password',
  'default',
  'token',
]);

/**
 * Returns true if the configured GMAO_API_TOKEN is empty, shorter than 8 characters,
 * or matches a known weak placeholder.
 */
export function isWeakOrEmptyApiToken(token: unknown): boolean {
  if (typeof token !== 'string') return true;
  const clean = token.trim();
  if (clean.length < 8) return true;
  return WEAK_API_TOKENS.has(clean.toLowerCase());
}

/**
 * Evaluates the GMAO_API_TOKEN security guard for incoming API requests.
 * - Production/Host mode: Rejects write requests (POST/PUT/DELETE) and strict API calls
 *   whenever GMAO_API_TOKEN is missing or weak, or when client header does not match.
 * - Development mode: Allows local work without a token (after startup warning),
 *   while still rejecting explicit mismatched tokens.
 */
export function evaluateServerApiTokenGuard(params: {
  method: string;
  providedToken: unknown;
  expectedToken: unknown;
  clientOrigin?: unknown;
  isProduction: boolean;
  strictTokenEnv?: unknown;
}): {
  allowed: boolean;
  statusCode?: number;
  error?: string;
  message?: string;
} {
  const method = String(params.method || 'GET').toUpperCase();
  const isWriteMethod = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method);
  const rawExpected = typeof params.expectedToken === 'string' ? params.expectedToken.trim() : '';
  const rawProvided =
    typeof params.providedToken === 'string' ? params.providedToken.trim() : undefined;
  const isExpectedWeak = isWeakOrEmptyApiToken(rawExpected);

  // 1. In production, refuse write requests (and strict access) if server token is missing or weak
  if (params.isProduction && isExpectedWeak) {
    if (isWriteMethod) {
      return {
        allowed: false,
        statusCode: 401,
        error: 'Unauthorized',
        message:
          'Sécurité Production : GMAO_API_TOKEN est absent ou trop faible sur le serveur. Veuillez configurer un GMAO_API_TOKEN robuste dans l’environnement.',
      };
    }
  }

  // 2. If an expected token is configured and client explicitly sent a mismatched token header, reject immediately
  const tokenMatches = Boolean(rawExpected) && rawProvided !== undefined && constantTimeEqual(rawProvided, rawExpected);
  if (rawExpected && rawProvided !== undefined && !tokenMatches) {
    return {
      allowed: false,
      statusCode: 401,
      error: 'Unauthorized',
      message: 'API Token invalide ou manquant.',
    };
  }

  const strictToken = params.isProduction || params.strictTokenEnv !== 'false';
  const tokenValid =
    (!params.isProduction && !rawExpected) ||
    (tokenMatches && (!params.isProduction || !isExpectedWeak)) ||
    (!strictToken && params.clientOrigin === 'gmao-web-client');

  if (!tokenValid) {
    return {
      allowed: false,
      statusCode: 401,
      error: 'Unauthorized',
      message: 'API Token invalide ou manquant.',
    };
  }

  return { allowed: true };
}

