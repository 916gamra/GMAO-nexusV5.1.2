import type { Request } from 'express';
import type { ResolvedServerActor } from '../core/security/serverRbacPolicy.ts';
import type { resolveServerSessionSecret, ServerSessionPayload } from '../core/security/serverSession.ts';
import type { createServerSessionStore } from '../core/security/serverSessionStore.ts';

/**
 * Canonical allowlist of GMAO collections and dictionary entities managed by the LAN API host.
 * Any entity outside this set is rejected fail-closed with HTTP 403.
 */
export const ALLOWED_ENTITIES = [
  'rawStock',
  'stock',
  'types',
  'pdrGroups',
  'designations',
  'machines',
  'generalSystemTypes',
  'families',
  'templates',
  'blueprints',
  'zones',
  'machineElementsLedger',
  'mouvements',
  'preventiveTasks',
  'preventiveActions',
  'preventiveGuides',
  'preventivePlans',
  'preventiveExecutions',
  'correctiveInterventions',
  'correctiveActionsByPanne',
  'correctivePanneCategories',
  'correctiveTravauxAFaire',
  'correctiveIntervenants',
  'iso14224CustomCodes',
  'users',
  'technicians',
  'operations',
  'authAccounts',
  'warehouseItems',
  'entrepotComponents',
  'compGroups',
  'compFamilies',
  'compTemplates',
  'partGroups',
  'partTypes',
  'partDesignations',
  'sortiesExterne',
  'sortieDemands',
  'meterReadings',
  'cbmManualRules',
  'replenishmentOrders',
  'workshopOrders',
  'needRequests',
  'financialBudgets',
  'currencyConfig',
  'auditEvents',
  'atelierNotes',
  'shiftHandovers',
  'plantLayout2D',
  'machineDocuments',
  'regulatoryControls',
  'supplierContracts',
  'technicianHabilitations',
  'oeeShiftLogs',
  'iluoPolyvalenceMatrix',
  'tpmFuguaiTags',
  'metrologyInstruments',
  'metrologyMeasurements',
] as const;

export type AllowedEntityKey = (typeof ALLOWED_ENTITIES)[number];
export type DictionaryEntityKey =
  | 'correctiveActionsByPanne'
  | 'correctivePanneCategories'
  | 'iso14224CustomCodes'
  | 'financialBudgets'
  | 'currencyConfig'
  | 'plantLayout2D'
  | 'iluoPolyvalenceMatrix';
export type ArrayEntityKey = Exclude<AllowedEntityKey, DictionaryEntityKey>;

export const ALLOWED_ENTITY_SET = new Set<string>(ALLOWED_ENTITIES);

export const OBJECT_ENTITY_SET = new Set<string>([
  'correctiveActionsByPanne',
  'correctivePanneCategories',
  'iso14224CustomCodes',
  'financialBudgets',
  'currencyConfig',
  'plantLayout2D',
  'iluoPolyvalenceMatrix',
]);

export const MAX_STATE_PAYLOAD_LIMIT = '10mb';

export type ServerRecord = Record<string, unknown>;

export type GmaoDbState = {
  [K in ArrayEntityKey]: ServerRecord[];
} & {
  [K in DictionaryEntityKey]: Record<string, unknown>;
} & {
  version: number;
  updatedAt: string;
  [key: string]: unknown;
};

export type ServerStorageEngine = 'sqlite' | 'json';
export type SqliteJournalMode = 'WAL' | 'DELETE';

export interface SqliteBackupFileSummary {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
}

export interface AutoBackupSchedulerStatus {
  enabled: boolean;
  running: boolean;
  inProgress: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastSkippedAt: string | null;
  lastBackupFile: string | null;
  lastBackupSizeBytes: number | null;
  lastBackupVersion: number | null;
  nextRunAt: string | null;
  lastError: string | null;
  totalRuns: number;
  totalFailures: number;
}

export interface SqliteStorageInfo {
  engine: ServerStorageEngine;
  dbFile: string;
  journalMode: SqliteJournalMode | 'NONE';
  schemaVersion: number;
  version: number;
  updatedAt: string;
  sizeBytes: number;
  walSizeBytes: number;
  entityCount: number;
  auditCount: number;
  backupsCount: number;
  recentBackups?: SqliteBackupFileSummary[];
  migratedFromJsonAt: string | null;
  isNetworkPath: boolean;
}

export interface SqliteBackupResult {
  backupFile: string;
  fileName: string;
  sizeBytes: number;
  version: number;
  createdAt: string;
  retainedBackups: number;
}

export interface MdnsAdvertiserStatus {
  enabled: boolean;
  active: boolean;
  hostname: string;
  fqdn: string;
  serviceType: string;
  primaryIp: string;
  port: number;
  fallbackMode: 'qr-and-manual-ip';
  reason?: string;
}

export interface MdnsConfigUpdateInput {
  enabled: boolean;
  hostname?: string;
}

export type SyncPinPolicySource =
  | 'RUNTIME_OVERRIDE'
  | 'ENV_REQUIRE'
  | 'ENV_ALLOW_OPEN'
  | 'PRODUCTION_DEFAULT'
  | 'DEV_DEFAULT';

export interface HostRuntimeConfig {
  backupRetention: number;
  minBackupRetention: number;
  maxBackupRetention: number;
  requireSyncPin: boolean;
  requireSyncPinSource: SyncPinPolicySource;
  autoBackupEnabled: boolean;
  autoBackupIntervalMinutes: number;
  minAutoBackupIntervalMinutes: number;
  maxAutoBackupIntervalMinutes: number;
  autoBackupStatus?: AutoBackupSchedulerStatus;
}

export interface HostRuntimeConfigUpdateInput {
  backupRetention?: number;
  requireSyncPin?: boolean;
  autoBackupEnabled?: boolean;
  autoBackupIntervalMinutes?: number;
}

export type ServerSecretStatusValue = 'CONFIGURED' | 'WEAK' | 'MISSING';

export interface ServerSecurityEnvStatus {
  environment: 'production' | 'development';
  storageEngine: ServerStorageEngine;
  apiToken: {
    status: ServerSecretStatusValue;
    requiredForWrites: boolean;
  };
  sessionSecret: {
    status: ServerSecretStatusValue;
    source:
      | 'ENV_SESSION_SECRET'
      | 'DERIVED_FROM_API_TOKEN'
      | 'EPHEMERAL_INSTANCE'
      | 'MISSING_PRODUCTION_SECRET';
  };
  mdns: MdnsAdvertiserStatus;
  hostConfig?: HostRuntimeConfig;
  clientViteKeysNote: string;
}

export type StreamImportMode = 'MERGE' | 'REPLACE';
export type ImportBatchLifecycleStatus = 'OPEN' | 'COMMITTED' | 'ABORTED';

export interface ImportBatchStatus {
  batchId: string;
  entity: string;
  mode: StreamImportMode;
  status: ImportBatchLifecycleStatus;
  rowCount: number;
  chunkCount: number;
  actor: string;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  committedVersion: number | null;
}

export interface ImportChunkAppendResult {
  batchId: string;
  chunkIndex: number;
  acceptedRows: number;
  duplicateChunk: boolean;
  totalRows: number;
  totalChunks: number;
}

export interface ImportCommitResult {
  batchId: string;
  entity: string;
  mode: StreamImportMode;
  stagedRows: number;
  insertedCount: number;
  updatedCount: number;
  totalCount: number;
  version: number;
  updatedAt: string;
}

export interface CreateGmaoApiAppOptions {
  dataDir?: string;
  dbFile?: string;
  storageEngine?: ServerStorageEngine;
  sqliteJournalMode?: SqliteJournalMode;
  backupRetention?: number;
  port?: number;
  isProduction?: boolean;
  initialState?: Record<string, unknown>;
  sessionSecret?: string;
  maxSensitiveSessions?: number;
  maxStandardSessions?: number;
  distDir?: string;
  enableMdns?: boolean;
  mdnsHostname?: string;
  requireSyncPin?: boolean;
  autoBackupEnabled?: boolean;
  autoBackupIntervalMinutes?: number;
}

export interface SseTicketEntry {
  sub: string;
  role: string;
  ip: string;
  exp: number;
}

export interface LoginThrottleEntry {
  failures: number;
  lockUntil: number;
  resetAt: number;
}

export interface GmaoApiRequest extends Request {
  resolvedServerActor?: ResolvedServerActor & {
    sessionVerified?: boolean;
  };
  serverSessionPayload?: ServerSessionPayload;
  sseTicketActor?: SseTicketEntry;
  isBootstrapAuthorized?: boolean;
}

export interface AuditWriteContext {
  actor?: string;
  action: string;
  entity: string;
  summary?: string;
}

export interface FieldLedgerEnvelopeRecord {
  envelopeId: string;
  ingestedAt: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  governanceMode: string;
  source: string;
  operatorName: string;
  summary: Record<string, unknown> | null;
  stateVersion: number;
}

export type FieldLedgerEnvelopeInsertInput = Omit<FieldLedgerEnvelopeRecord, 'stateVersion'>;

export interface PersistStateTransactionHooks {
  fieldLedgerEnvelope?: FieldLedgerEnvelopeInsertInput;
}

export type SessionSecretResolution = ReturnType<typeof resolveServerSessionSecret>;
export type ServerSessionStore = ReturnType<typeof createServerSessionStore>;
