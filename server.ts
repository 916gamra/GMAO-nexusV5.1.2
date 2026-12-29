import express from 'express';
import fs from 'fs';
import type http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { isWeakOrEmptyApiToken } from './src/core/security/serverRbacPolicy.ts';
import { resolveServerSessionSecret } from './src/core/security/serverSession.ts';
import { createServerSessionStore } from './src/core/security/serverSessionStore.ts';
import { createSerializedMutationLock } from './src/core/concurrency/mutationLock.ts';
import { randomBytesHex } from './src/core/security/nativeCrypto.ts';
import { serverLogger } from './src/server/serverLogger.ts';
import {
  ALLOWED_ENTITIES,
  MAX_STATE_PAYLOAD_LIMIT,
  type CreateGmaoApiAppOptions,
  type HostRuntimeConfig,
  type HostRuntimeConfigUpdateInput,
  type MdnsConfigUpdateInput,
  type ServerSecretStatusValue,
  type ServerSecurityEnvStatus,
  type ServerStorageEngine,
  type SqliteStorageInfo,
} from './src/server/types.ts';
import {
  buildCspHeaderValue,
  createLanCorsMiddleware,
  createSecurityHeadersMiddleware,
  jsonPayloadErrorMiddleware,
  renderHtmlWithCspNonce,
} from './src/server/middleware/securityHeaders.ts';
import { createSecurityCacheController } from './src/server/middleware/rateLimiter.ts';
import { createAuthenticateApiMiddleware } from './src/server/middleware/authenticateApi.ts';
import { mountSwaggerRoutes } from './src/server/middleware/swaggerGuard.ts';
import {
  createAtomicStatePersister,
  hydrateInitialDbState,
} from './src/server/persistence/stateStore.ts';
import {
  createSqliteStateStore,
  type SqliteStateStore,
} from './src/server/persistence/sqliteStateStore.ts';
import {
  createBackupScheduler,
  DEFAULT_AUTO_BACKUP_ENABLED,
  DEFAULT_AUTO_BACKUP_INTERVAL_MINUTES,
  MAX_AUTO_BACKUP_INTERVAL_MINUTES,
  MIN_AUTO_BACKUP_INTERVAL_MINUTES,
  parseAutoBackupEnabled,
  parseAutoBackupIntervalMinutes,
  type BackupRunOutcome,
  type BackupScheduler,
} from './src/server/persistence/backupScheduler.ts';
import { mountAuthRoutes } from './src/server/routes/authRoutes.ts';
import { mountEntityAndStateRoutes } from './src/server/routes/entityRoutes.ts';
import { mountFieldLedgerRoutes } from './src/server/routes/fieldLedgerRoutes.ts';
import { mountImportStreamRoutes } from './src/server/routes/importStreamRoutes.ts';
import { mountMediaRoutes } from './src/server/routes/mediaRoutes.ts';
import { createMdnsAdvertiser } from './src/server/network/mdnsAdvertiser.ts';
import { createSystemRoutesController } from './src/server/routes/systemRoutes.ts';
import {
  attachSoloSyncRoutes,
  getSyncPinPolicyStatus,
  getSyncPinRequiredOverride,
  handleSoloSyncWsUpgrade,
  setSyncPinRequiredOverride,
} from './solo-field-ledger/syncServerCore.ts';

export { ALLOWED_ENTITIES, buildCspHeaderValue, renderHtmlWithCspNonce };
export type { CreateGmaoApiAppOptions };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SOLO_MOBILE_ROOT_DIR = path.join(__dirname, 'solo-field-ledger');
const SOLO_MOBILE_DIST_DIR = path.join(SOLO_MOBILE_ROOT_DIR, 'dist');

// Prevent aborted pre-warm sockets or transient stream errors from killing the dev server process
process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  if (err?.code === 'ECONNRESET' || err?.code === 'EPIPE' || err?.message?.includes('aborted')) {
    return;
  }
  if (process.env.NODE_ENV === 'production' && !process.env.VITEST) {
    serverLogger.error('[Server] Fatal Uncaught Exception in production, shutting down:', err);
    process.exit(1);
  }
  serverLogger.error('[Server] Uncaught Exception (dev process kept alive):', err);
});

process.on('unhandledRejection', (reason: unknown) => {
  serverLogger.error('[Server] Unhandled Rejection:', reason);
});

/**
 * Composes and configures the Express LAN API server from modular persistence, security,
 * authentication, entity CRUD, and SSE subsystems.
 */
export function createGmaoApiApp(options: CreateGmaoApiAppOptions = {}) {
  const app = express();
  const portArgIdx = process.argv.indexOf('--port');
  const portEqArg = process.argv.find((arg) => arg.startsWith('--port='));
  const cliPort =
    portArgIdx !== -1 && process.argv[portArgIdx + 1]
      ? Number(process.argv[portArgIdx + 1])
      : portEqArg
        ? Number(portEqArg.slice('--port='.length))
        : null;
  const PORT = options.port ?? (cliPort || Number(process.env.GMAO_PORT) || 3000);
  const isProduction = options.isProduction ?? process.env.NODE_ENV === 'production';

  if (isWeakOrEmptyApiToken(process.env.GMAO_API_TOKEN)) {
    if (isProduction) {
      serverLogger.error(
        '[Server][SEC-HARDENING-P1] CRITIQUE : GMAO_API_TOKEN est absent ou faible (ex: empty, change-me, secret, gmao, 1234). Vous devez définir un GMAO_API_TOKEN fort (>= 8 caractères) dans les variables d’environnement. Les requêtes d’écriture API seront refusées.'
      );
    } else {
      serverLogger.warn(
        '[Server][SEC-HARDENING-P1] AVERTISSEMENT DEV : GMAO_API_TOKEN absent ou faible. Autorisé uniquement en développement local ; définissez un GMAO_API_TOKEN robuste en production.'
      );
    }
  }

  const readCliFlag = (flag: string): string | null => {
    const idx = process.argv.indexOf(flag);
    return idx !== -1 && process.argv[idx + 1] ? String(process.argv[idx + 1]).trim() : null;
  };

  const rawDataDir = options.dataDir || readCliFlag('--data-dir') || process.env.GMAO_DATA_DIR;
  const rawDbFile = options.dbFile || readCliFlag('--db-file') || process.env.GMAO_DB_FILE;
  const DATA_DIR = rawDataDir
    ? path.resolve(rawDataDir)
    : rawDbFile
    ? path.dirname(path.resolve(rawDbFile))
    : path.join(__dirname, 'data');
  const DB_FILE = rawDbFile ? path.resolve(rawDbFile) : path.join(DATA_DIR, 'ciob_gmao.db');
  const BACKUP_DIR = path.join(DATA_DIR, 'backups');
  const STATE_FILE = path.join(DATA_DIR, 'gmao_state.json');
  const STATE_TMP_FILE = path.join(DATA_DIR, 'gmao_state.json.tmp');
  const AUDIT_FILE = path.join(DATA_DIR, 'gmao_audit.jsonl');

  const envEngine = String(process.env.GMAO_STORAGE_ENGINE || '').trim().toLowerCase();
  const storageEngine: ServerStorageEngine =
    options.storageEngine || (envEngine === 'json' ? 'json' : 'sqlite');
  const MIN_BACKUP_RETENTION = 1;
  const MAX_BACKUP_RETENTION = 100;
  const DEFAULT_BACKUP_RETENTION = 10;
  const parseBackupRetentionValue = (raw: unknown): number | null => {
    if (raw === null || raw === undefined || raw === '') return null;
    const parsed = Number(raw);
    if (!Number.isInteger(parsed) || parsed < MIN_BACKUP_RETENTION || parsed > MAX_BACKUP_RETENTION) {
      return null;
    }
    return parsed;
  };
  let backupRetention =
    parseBackupRetentionValue(options.backupRetention) ??
    parseBackupRetentionValue(process.env.GMAO_BACKUP_RETENTION) ??
    DEFAULT_BACKUP_RETENTION;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const sessionStore = createServerSessionStore({
    dataDir: DATA_DIR,
    maxSensitiveSessions: options.maxSensitiveSessions,
    maxStandardSessions: options.maxStandardSessions,
  });

  const ephemeralInstanceSecret = randomBytesHex(32);
  const getSessionSecretInfo = () =>
    resolveServerSessionSecret({
      explicitSecret: options.sessionSecret ?? process.env.GMAO_SESSION_SECRET,
      apiToken: process.env.GMAO_API_TOKEN,
      fallbackInstanceSecret: ephemeralInstanceSecret,
      isProduction,
    });

  if (isProduction && getSessionSecretInfo().missingInProduction) {
    serverLogger.error(
      '[Server][SEC-LAN-P2] CRITIQUE : GMAO_SESSION_SECRET est absent ou faible (< 16 caractères) en production. Générez une clé avec `openssl rand -hex 32`. Émission et validation des sessions refusées.'
    );
  }

  // Core transport & security middleware
  app.use(createLanCorsMiddleware(PORT));
  app.use(express.json({ limit: MAX_STATE_PAYLOAD_LIMIT, strict: true }));
  app.use(jsonPayloadErrorMiddleware);
  app.use(createSecurityHeadersMiddleware(isProduction));

  const securityCache = createSecurityCacheController(sessionStore);
  app.use('/api', securityCache.apiRateLimiter);

  // Mount Solo Field Ledger Peer Sync API routes (/api/sync/*)
  attachSoloSyncRoutes(app, PORT);

  // Hydrate durable state (SQLite Single-File ACID default, or legacy Atomic JSON fallback)
  let broadcastStateEvent: ((eventPayload: Record<string, unknown>) => void) | null = null;
  let sqliteStore: SqliteStateStore | null = null;

  const dbState =
    storageEngine === 'sqlite'
      ? (() => {
          sqliteStore = createSqliteStateStore({
            dbFile: DB_FILE,
            legacyStateFile: STATE_FILE,
            legacyAuditFile: AUDIT_FILE,
            initialState: options.initialState,
            journalMode: options.sqliteJournalMode,
            onStatePersisted: (payload) => broadcastStateEvent?.(payload),
          });
          return sqliteStore.dbState;
        })()
      : hydrateInitialDbState({
          stateFile: STATE_FILE,
          initialState: options.initialState,
        });

  const authenticateApi = createAuthenticateApiMiddleware({
    dbState,
    sessionStore,
    sseTickets: securityCache.sseTickets,
    isProduction,
    getSessionSecretInfo,
  });
  app.use('/api/gmao', authenticateApi);

  // OpenAPI / Swagger UI (environment & token guarded)
  mountSwaggerRoutes(app, isProduction);

  const getStorageInfo = (): SqliteStorageInfo => {
    if (sqliteStore) {
      return sqliteStore.getStorageInfo(BACKUP_DIR);
    }
    const sizeBytes = fs.existsSync(STATE_FILE) ? fs.statSync(STATE_FILE).size : 0;
    return {
      engine: 'json',
      dbFile: STATE_FILE,
      journalMode: 'NONE',
      schemaVersion: 0,
      version: dbState.version,
      updatedAt: dbState.updatedAt,
      sizeBytes,
      walSizeBytes: 0,
      entityCount: ALLOWED_ENTITIES.length,
      auditCount: 0,
      backupsCount: 0,
      migratedFromJsonAt: null,
      isNetworkPath: false,
    };
  };

  const storageDescriptor = sqliteStore
    ? `SQLite Single-File ACID Engine (${sqliteStore.journalMode})`
    : 'Atomic JSON File + Serialized Memory Engine';

  // Optional RFC 6762/6763 mDNS responder (persisted in SQLite gmao_meta when updated via ADMIN Settings;
  // env vars provide initial defaults). QR Code & manual IP remain the guaranteed primary fallback.
  const persistedMdnsEnabled = sqliteStore?.getMetaValue('mdns_enabled');
  const persistedMdnsHostname = sqliteStore?.getMetaValue('mdns_hostname');
  const mdnsEnabled =
    options.enableMdns ??
    (persistedMdnsEnabled !== null && persistedMdnsEnabled !== undefined
      ? persistedMdnsEnabled === 'true'
      : String(process.env.GMAO_ENABLE_MDNS || '').trim().toLowerCase() === 'true');
  const trimmedPersistedMdnsHostname = persistedMdnsHostname?.trim();
  const mdnsHostname =
    options.mdnsHostname ?? (trimmedPersistedMdnsHostname || process.env.GMAO_MDNS_HOSTNAME);
  const mdnsAdvertiser = createMdnsAdvertiser({
    enabled: mdnsEnabled,
    hostname: mdnsHostname,
    port: PORT,
  });

  const updateMdnsConfig = async (input: MdnsConfigUpdateInput, actor: string) => {
    const updated = await mdnsAdvertiser.reconfigure({
      enabled: input.enabled,
      hostname: input.hostname,
    });
    if (sqliteStore) {
      sqliteStore.setMetaValue('mdns_enabled', String(updated.enabled));
      sqliteStore.setMetaValue('mdns_hostname', updated.hostname);
      await sqliteStore.appendAuditEvent({
        actor,
        action: 'MDNS_CONFIG_UPDATED',
        entity: 'network_mdns',
        summary: `mDNS set to enabled=${updated.enabled}, fqdn=${updated.fqdn}, active=${updated.active}`,
      });
    }
    return updated;
  };

  // Hydrate persisted LAN Host runtime config (backupRetention, requireSyncPin, autoBackup) from SQLite gmao_meta.
  // Explicit options take precedence; otherwise SQLite persisted settings override env defaults.
  const persistedBackupRetention = parseBackupRetentionValue(
    sqliteStore?.getMetaValue('backup_retention')
  );
  if (options.backupRetention === undefined && persistedBackupRetention !== null) {
    backupRetention = persistedBackupRetention;
  }

  let autoBackupEnabled =
    parseAutoBackupEnabled(options.autoBackupEnabled) ??
    parseAutoBackupEnabled(sqliteStore?.getMetaValue('auto_backup_enabled')) ??
    parseAutoBackupEnabled(process.env.GMAO_AUTO_BACKUP_ENABLED) ??
    DEFAULT_AUTO_BACKUP_ENABLED;

  let autoBackupIntervalMinutes =
    parseAutoBackupIntervalMinutes(options.autoBackupIntervalMinutes) ??
    parseAutoBackupIntervalMinutes(sqliteStore?.getMetaValue('auto_backup_interval_minutes')) ??
    parseAutoBackupIntervalMinutes(process.env.GMAO_AUTO_BACKUP_INTERVAL_MINUTES) ??
    DEFAULT_AUTO_BACKUP_INTERVAL_MINUTES;

  const persistedLastBackupVersionRaw = sqliteStore?.getMetaValue('last_auto_backup_version');
  const persistedLastBackupVersion =
    persistedLastBackupVersionRaw !== null && persistedLastBackupVersionRaw !== undefined
      ? Number.parseInt(persistedLastBackupVersionRaw, 10)
      : Number.NaN;

  const backupScheduler: BackupScheduler | null = sqliteStore
    ? createBackupScheduler({
        enabled: autoBackupEnabled,
        intervalMinutes: autoBackupIntervalMinutes,
        initialLastSuccessAt: sqliteStore.getMetaValue('last_auto_backup_at'),
        initialLastBackupFile: sqliteStore.getMetaValue('last_auto_backup_file'),
        initialLastBackupVersion:
          !Number.isNaN(persistedLastBackupVersion) &&
          Number.isInteger(persistedLastBackupVersion)
            ? persistedLastBackupVersion
            : null,
        getDbVersion: () => dbState.version,
        getExistingBackupsCount: () => sqliteStore!.getStorageInfo(BACKUP_DIR).backupsCount,
        executeHotBackup: () => sqliteStore!.createHotBackup(BACKUP_DIR, backupRetention),
        onBackupCompleted: async (result, reason, actor) => {
          sqliteStore?.setMetaValue('last_auto_backup_at', result.createdAt);
          sqliteStore?.setMetaValue('last_auto_backup_file', result.fileName);
          sqliteStore?.setMetaValue('last_auto_backup_version', String(result.version));
          if (reason === 'SCHEDULED') {
            serverLogger.info(
              `[BackupScheduler] Scheduled SQLite VACUUM INTO backup created: ${result.fileName} (${result.sizeBytes} B, retained=${result.retainedBackups})`
            );
          }
          await sqliteStore?.appendAuditEvent({
            actor,
            action: reason === 'SCHEDULED' ? 'AUTO_BACKUP_CREATED' : 'MANUAL_BACKUP_CREATED',
            entity: 'sqlite_backup',
            summary: `SQLite VACUUM INTO ${result.fileName} (v${result.version}, ${result.sizeBytes} B, retained=${result.retainedBackups})`,
          });
        },
        onBackupFailed: async (error, reason, actor) => {
          await sqliteStore?.appendAuditEvent({
            actor,
            action: reason === 'SCHEDULED' ? 'AUTO_BACKUP_FAILED' : 'MANUAL_BACKUP_FAILED',
            entity: 'sqlite_backup',
            summary: `SQLite VACUUM INTO failed: ${error.message.slice(0, 200)}`,
          });
        },
      })
    : null;

  const previousSyncPinOverride = getSyncPinRequiredOverride();
  let touchedSyncPinOverride = false;
  const persistedRequireSyncPinRaw = sqliteStore?.getMetaValue('sync_require_pin');
  const persistedRequireSyncPin =
    persistedRequireSyncPinRaw === 'true'
      ? true
      : persistedRequireSyncPinRaw === 'false'
      ? false
      : null;

  if (typeof options.requireSyncPin === 'boolean') {
    setSyncPinRequiredOverride(options.requireSyncPin);
    touchedSyncPinOverride = true;
  } else if (persistedRequireSyncPin !== null) {
    setSyncPinRequiredOverride(persistedRequireSyncPin);
    touchedSyncPinOverride = true;
  }

  const getHostConfig = (): HostRuntimeConfig => {
    const pinPolicy = getSyncPinPolicyStatus();
    return {
      backupRetention,
      minBackupRetention: MIN_BACKUP_RETENTION,
      maxBackupRetention: MAX_BACKUP_RETENTION,
      requireSyncPin: pinPolicy.requireSyncPin,
      requireSyncPinSource: pinPolicy.source,
      autoBackupEnabled: backupScheduler ? backupScheduler.getConfig().enabled : false,
      autoBackupIntervalMinutes: backupScheduler
        ? backupScheduler.getConfig().intervalMinutes
        : autoBackupIntervalMinutes,
      minAutoBackupIntervalMinutes: MIN_AUTO_BACKUP_INTERVAL_MINUTES,
      maxAutoBackupIntervalMinutes: MAX_AUTO_BACKUP_INTERVAL_MINUTES,
      ...(backupScheduler ? { autoBackupStatus: backupScheduler.getStatus() } : {}),
    };
  };

  const updateHostConfig = async (
    input: HostRuntimeConfigUpdateInput,
    actor: string
  ): Promise<HostRuntimeConfig> => {
    const changes: string[] = [];
    if (input.backupRetention !== undefined) {
      backupRetention = input.backupRetention;
      sqliteStore?.setMetaValue('backup_retention', String(backupRetention));
      changes.push(`backupRetention=${backupRetention}`);
    }
    if (input.requireSyncPin !== undefined) {
      setSyncPinRequiredOverride(input.requireSyncPin);
      touchedSyncPinOverride = true;
      sqliteStore?.setMetaValue('sync_require_pin', String(input.requireSyncPin));
      changes.push(`requireSyncPin=${input.requireSyncPin}`);
    }
    if (input.autoBackupEnabled !== undefined) {
      autoBackupEnabled = input.autoBackupEnabled;
      sqliteStore?.setMetaValue('auto_backup_enabled', String(autoBackupEnabled));
      changes.push(`autoBackupEnabled=${autoBackupEnabled}`);
    }
    if (input.autoBackupIntervalMinutes !== undefined) {
      autoBackupIntervalMinutes = input.autoBackupIntervalMinutes;
      sqliteStore?.setMetaValue('auto_backup_interval_minutes', String(autoBackupIntervalMinutes));
      changes.push(`autoBackupIntervalMinutes=${autoBackupIntervalMinutes}`);
    }
    if (
      backupScheduler &&
      (input.autoBackupEnabled !== undefined || input.autoBackupIntervalMinutes !== undefined)
    ) {
      backupScheduler.reconfigure({
        ...(input.autoBackupEnabled !== undefined ? { enabled: autoBackupEnabled } : {}),
        ...(input.autoBackupIntervalMinutes !== undefined
          ? { intervalMinutes: autoBackupIntervalMinutes }
          : {}),
      });
    }
    const updated = getHostConfig();
    if (sqliteStore && changes.length > 0) {
      await sqliteStore.appendAuditEvent({
        actor,
        action: 'HOST_CONFIG_UPDATED',
        entity: 'network_host_config',
        summary: `Host config updated: ${changes.join(', ')}`,
      });
    }
    return updated;
  };

  // Strictly read-only secret strength status — NEVER returns secret values, prefixes, or lengths.
  const getSecurityEnvStatus = (): ServerSecurityEnvStatus => {
    const rawApiToken = String(process.env.GMAO_API_TOKEN || '').trim();
    let apiTokenStatus: ServerSecretStatusValue = 'CONFIGURED';
    if (!rawApiToken) {
      apiTokenStatus = 'MISSING';
    } else if (isWeakOrEmptyApiToken(rawApiToken)) {
      apiTokenStatus = 'WEAK';
    }

    const sessionInfo = getSessionSecretInfo();
    let sessionSecretStatus: ServerSecretStatusValue = 'WEAK';
    if (sessionInfo.source === 'ENV_SESSION_SECRET') {
      sessionSecretStatus = 'CONFIGURED';
    } else if (sessionInfo.source === 'MISSING_PRODUCTION_SECRET') {
      sessionSecretStatus = 'MISSING';
    }

    return {
      environment: isProduction ? 'production' : 'development',
      storageEngine,
      apiToken: {
        status: apiTokenStatus,
        requiredForWrites: isProduction,
      },
      sessionSecret: {
        status: sessionSecretStatus,
        source: sessionInfo.source,
      },
      mdns: mdnsAdvertiser.getStatus(),
      hostConfig: getHostConfig(),
      clientViteKeysNote:
        'Les variables VITE_* sont intégrées au bundle navigateur à la compilation : elles ne constituent pas des secrets serveur et ne sont jamais modifiables depuis cette interface.',
    };
  };

  // System, LAN discovery, DB diagnostics/backup & SSE routes
  const systemRoutes = createSystemRoutesController({
    app,
    dbState,
    port: PORT,
    sseTickets: securityCache.sseTickets,
    sseTicketTtlMs: securityCache.sseTicketTtlMs,
    pruneSecurityCaches: securityCache.pruneSecurityCaches,
    authenticateApi,
    storageDescriptor,
    getStorageInfo,
    createHotBackup: backupScheduler
      ? async (actor?: string) => {
          const outcome = await backupScheduler.runNow({
            force: true,
            reason: 'MANUAL',
            actor: actor || 'admin',
          });
          if (!outcome.backup) {
            throw new Error('SQLite backup did not produce a snapshot file.');
          }
          return outcome.backup;
        }
      : undefined,
    getMdnsStatus: mdnsAdvertiser.getStatus,
    updateMdnsConfig,
    getHostConfig,
    updateHostConfig,
    getSecurityEnvStatus,
  });
  broadcastStateEvent = systemRoutes.broadcastSseEvent;
  systemRoutes.mountRoutes();

  // Atomic disk persistence & SSE broadcast hook
  const persistState = sqliteStore
    ? sqliteStore.persistState
    : createAtomicStatePersister({
        dbState,
        stateFile: STATE_FILE,
        stateTmpFile: STATE_TMP_FILE,
        auditFile: AUDIT_FILE,
        onStatePersisted: systemRoutes.broadcastSseEvent,
      }).persistState;

  // Authentication & Entity CRUD routes (including DELETE stock invariant guard)
  mountAuthRoutes(app, {
    dbState,
    sessionStore,
    loginThrottleMap: securityCache.loginThrottleMap,
    isProduction,
    getSessionSecretInfo,
  });

  // Shared serialized mutation lock with TTL deadlock watchdog across Field-Ledger ingestion and entity/state CRUD
  const sharedMutationLock = createSerializedMutationLock({ label: 'gmao-server-state' });
  const withStateMutationLock = sharedMutationLock.withLock;

  // Phase 5: LAN Field-Ledger Snapshot & Idempotent Coordinator Return Ingestion
  // Mounted BEFORE /api/gmao/:entity so Express matches /api/gmao/field-ledger/* first
  mountFieldLedgerRoutes(app, {
    dbState,
    persistState,
    withStateMutationLock,
    fieldLedgerEnvelopeStore: sqliteStore,
  });

  // Wave 1 (Pillar 1C): Authenticated LAN Work Order Media API (/api/gmao/media)
  // Mounted BEFORE /api/gmao/:entity so Express matches /api/gmao/media/* first
  mountMediaRoutes(app, {
    dataDir: DATA_DIR,
  });

  // Chunked streaming bulk import backed by SQLite staging tables (/api/gmao/import/stream/*)
  // Mounted BEFORE /api/gmao/:entity so Express matches /api/gmao/import/stream/* first
  mountImportStreamRoutes(app, {
    sqliteStore,
    withStateMutationLock,
  });

  mountEntityAndStateRoutes(app, {
    dbState,
    auditFile: AUDIT_FILE,
    readAuditEntries: sqliteStore ? sqliteStore.readRecentAuditEntries : undefined,
    verifyAuditIntegrity: sqliteStore ? sqliteStore.verifyAuditIntegrity : undefined,
    persistState,
    withStateMutationLock,
  });

  if (options.distDir) {
    systemRoutes.mountProductionStaticWithCspNonce(options.distDir);
  }

  const cleanup = () => {
    backupScheduler?.stop();
    void mdnsAdvertiser.stop();
    if (touchedSyncPinOverride) {
      setSyncPinRequiredOverride(previousSyncPinOverride);
    }
    securityCache.dispose();
    sessionStore.clearMemoryOnly();
    systemRoutes.closeAllSseClients();
    sqliteStore?.close();
  };

  return {
    app,
    dbState,
    port: PORT,
    isProduction,
    storageEngine,
    dbFile: sqliteStore ? sqliteStore.dbFile : STATE_FILE,
    backupDir: BACKUP_DIR,
    getStorageInfo,
    getMdnsStatus: mdnsAdvertiser.getStatus,
    getHostConfig,
    startMdns: mdnsAdvertiser.start,
    stopMdns: mdnsAdvertiser.stop,
    startBackupScheduler: () => backupScheduler?.start(),
    stopBackupScheduler: () => backupScheduler?.stop(),
    triggerScheduledBackup: (opts?: { force?: boolean }): Promise<BackupRunOutcome> =>
      backupScheduler
        ? backupScheduler.runNow({
            force: opts?.force ?? false,
            reason: 'SCHEDULED',
            actor: 'system:auto-backup',
          })
        : Promise.resolve({ skipped: true, backup: null }),
    getBackupSchedulerStatus: () => backupScheduler?.getStatus() ?? null,
    sessionStore,
    mountProductionStaticWithCspNonce: systemRoutes.mountProductionStaticWithCspNonce,
    cleanup,
  };
}

export async function startServer() {
  const {
    app,
    port: PORT,
    isProduction,
    mountProductionStaticWithCspNonce,
    startMdns,
    startBackupScheduler,
    cleanup,
  } = createGmaoApiApp();

  // Redirect bare /solo-mobile to /solo-mobile/ preserving query string
  app.use((req, res, next) => {
    if (req.path === '/solo-mobile' && !req.originalUrl.startsWith('/solo-mobile/')) {
      const qIdx = req.originalUrl.indexOf('?');
      const query = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
      res.redirect(302, `/solo-mobile/${query}`);
      return;
    }
    next();
  });

  // If pre-built Field Ledger bundle exists in solo-field-ledger/dist, serve it directly at /solo-mobile/
  if (fs.existsSync(path.join(SOLO_MOBILE_DIST_DIR, 'index.html'))) {
    app.use('/solo-mobile', express.static(SOLO_MOBILE_DIST_DIR, { index: false }));
    app.get(['/solo-mobile/', '/solo-mobile/*splat'], (_req, res) => {
      const indexHtmlPath = path.join(SOLO_MOBILE_DIST_DIR, 'index.html');
      const rawHtml = fs.readFileSync(indexHtmlPath, 'utf-8');
      const nonce = (res.locals && typeof res.locals.cspNonce === 'string' && res.locals.cspNonce) || '';
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      if (isProduction && nonce) {
        res.setHeader(
          'Content-Security-Policy',
          buildCspHeaderValue({ isProduction: true, nonce, isHtml: true })
        );
        res.send(renderHtmlWithCspNonce(rawHtml, nonce));
      } else {
        res.send(rawHtml);
      }
    });
    serverLogger.info('[Server] Mounted GMAO Field Ledger at /solo-mobile/ from solo-field-ledger/dist');
  } else if (!isProduction && fs.existsSync(path.join(SOLO_MOBILE_ROOT_DIR, 'index.html'))) {
    let soloViteInstance: Awaited<ReturnType<typeof import('vite')['createServer']>> | null = null;
    let soloVitePromise: Promise<Awaited<ReturnType<typeof import('vite')['createServer']>> | null> | null = null;

    const getSoloViteServer = () => {
      if (soloViteInstance) return Promise.resolve(soloViteInstance);
      if (!soloVitePromise) {
        soloVitePromise = import('vite')
          .then(({ createServer: createViteServer }) =>
            createViteServer({
              root: SOLO_MOBILE_ROOT_DIR,
              base: '/solo-mobile/',
              configFile: path.join(SOLO_MOBILE_ROOT_DIR, 'vite.config.ts'),
              server: {
                middlewareMode: true,
                hmr: false,
                ws: false,
                allowedHosts: true,
                watch: {
                  ignored: ['**/dist/**', '**/node_modules/**', '**/.git/**'],
                },
              },
              appType: 'spa',
            })
          )
          .then((v) => {
            soloViteInstance = v;
            serverLogger.info('[Server] Mounted GMAO Field Ledger live Vite middleware at /solo-mobile/');
            return v;
          })
          .catch((err) => {
            serverLogger.error('[Server] Failed to initialize /solo-mobile/ Vite middleware:', err);
            return null;
          });
      }
      return soloVitePromise;
    };

    app.use(async (req, res, next) => {
      if (!req.path.startsWith('/solo-mobile/')) {
        next();
        return;
      }
      try {
        const soloVite = await getSoloViteServer();
        if (soloVite && soloVite.middlewares) {
          soloVite.middlewares(req, res, next);
        } else {
          next();
        }
      } catch (err) {
        next(err);
      }
    });
  }

  if (!isProduction) {
    // In dev mode, neutralize any previously installed Service Worker so browsers never serve stale cached chunks
    app.get(['/service-worker.js', '/sw.js', '/registerSW.js'], (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.send(
        `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
      await self.registration.unregister();
    } catch {}
  })());
  self.clients.claim();
});`
      );
    });

    let viteInstance: Awaited<ReturnType<typeof import('vite')['createServer']>> | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
            allowedHosts: true,
            watch: {
              ignored: ['**/dist/**', '**/coverage/**', '**/data/**', '**/node_modules/**', '**/.git/**', '**/solo-field-ledger/**'],
            },
          },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteInstance = vite;
        serverLogger.info('[Server] Vite development middleware enabled');
        return vite;
      })
      .catch((err) => {
        serverLogger.error('[Server] Vite development middleware initialization failed:', err);
        return null;
      });

    app.use(async (req, res, next) => {
      try {
        const vite = viteInstance || (await viteReadyPromise);
        if (vite && vite.middlewares) {
          vite.middlewares(req, res, next);
        } else {
          res.setHeader('Retry-After', '1');
          res.setHeader('Cache-Control', 'no-store');
          res.status(503).send('Server initializing, please retry...');
        }
      } catch (err) {
        next(err);
      }
    });
  } else {
    mountProductionStaticWithCspNonce(path.join(__dirname, 'dist'));
    serverLogger.info('[Server] Production static serving enabled from dist/ with nonced CSP');
  }

  let activeHttpServer: http.Server | null = null;
  const shutdown = () => {
    try {
      cleanup();
      if (activeHttpServer) {
        activeHttpServer.close(() => {
          process.exit(0);
        });
      }
      setTimeout(() => process.exit(0), 500).unref();
    } catch {
      process.exit(0);
    }
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  const listenWithRetry = (port: number, retriesLeft = 25) => {
    const httpServer = app.listen(port, '0.0.0.0', () => {
      activeHttpServer = httpServer;
      serverLogger.info(`🚀 GMAO Enterprise Server running on http://localhost:${port}`);
      void startMdns();
      startBackupScheduler();
    });

    httpServer.on('upgrade', (req, socket, head) => {
      if (handleSoloSyncWsUpgrade(req, socket, head, port)) {
        return;
      }
    });

    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      if (err?.code === 'EADDRINUSE' && retriesLeft > 0) {
        serverLogger.warn(
          `[Server] Port ${port} busy, retrying in 300ms (${retriesLeft} attempts left)...`
        );
        setTimeout(() => {
          try {
            httpServer.close();
          } catch {
            // ignore
          }
          listenWithRetry(port, retriesLeft - 1);
        }, 300);
        return;
      }
      serverLogger.error('[Server] HTTP server error:', err);
      process.exit(1);
    });
  };

  listenWithRetry(Number(PORT));
}

const isMainModule =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainModule && !process.env.VITEST) {
  startServer().catch((err) => {
    serverLogger.error('[Server] Fatal startup error:', err);
    process.exit(1);
  });
}
