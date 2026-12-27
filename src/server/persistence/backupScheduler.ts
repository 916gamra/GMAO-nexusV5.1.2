import { serverLogger } from '../serverLogger.ts';
import type { AutoBackupSchedulerStatus, SqliteBackupResult } from '../types.ts';

export const MIN_AUTO_BACKUP_INTERVAL_MINUTES = 15;
export const MAX_AUTO_BACKUP_INTERVAL_MINUTES = 10080; // 7 days
export const DEFAULT_AUTO_BACKUP_INTERVAL_MINUTES = 360; // 6 hours
export const DEFAULT_AUTO_BACKUP_ENABLED = true;

export type BackupTriggerReason = 'SCHEDULED' | 'MANUAL';

export interface BackupRunOutcome {
  skipped: boolean;
  skipReason?: 'UNCHANGED_VERSION';
  backup: SqliteBackupResult | null;
}

export interface BackupSchedulerDependencies {
  enabled: boolean;
  intervalMinutes: number;
  initialLastSuccessAt?: string | null;
  initialLastBackupFile?: string | null;
  initialLastBackupVersion?: number | null;
  getDbVersion: () => number;
  getExistingBackupsCount: () => number;
  executeHotBackup: () => Promise<SqliteBackupResult>;
  onBackupCompleted?: (
    result: SqliteBackupResult,
    reason: BackupTriggerReason,
    actor: string
  ) => Promise<void> | void;
  onBackupFailed?: (
    error: Error,
    reason: BackupTriggerReason,
    actor: string
  ) => Promise<void> | void;
  now?: () => number;
}

/**
 * Parses an integer auto-backup interval in minutes within `[MIN, MAX]`, or returns `null` if invalid.
 */
export function parseAutoBackupIntervalMinutes(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_AUTO_BACKUP_INTERVAL_MINUTES ||
    parsed > MAX_AUTO_BACKUP_INTERVAL_MINUTES
  ) {
    return null;
  }
  return parsed;
}

/**
 * Parses a boolean auto-backup enabled flag from env/meta/options, or returns `null` if unset/invalid.
 */
export function parseAutoBackupEnabled(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return null;
}

/**
 * Pure decision helper: skips redundant periodic backups when DB version has not changed since
 * the last successful backup AND at least one backup file still exists on disk.
 * Never skips forced/manual backups.
 */
export function shouldSkipUnchangedBackup(input: {
  force: boolean;
  currentVersion: number;
  lastBackedUpVersion: number | null;
  existingBackupsCount: number;
}): boolean {
  if (input.force) return false;
  if (input.existingBackupsCount <= 0) return false;
  if (input.lastBackedUpVersion === null) return false;
  return input.currentVersion === input.lastBackedUpVersion;
}

/**
 * Creates a single-flight, restart-safe SQLite `VACUUM INTO` auto-backup scheduler.
 * Uses `.unref()` timers and explicit `stop()` disposal so tests and graceful shutdown never leak handles.
 */
export function createBackupScheduler(deps: BackupSchedulerDependencies) {
  const nowFn = deps.now ?? (() => Date.now());

  let enabled = Boolean(deps.enabled);
  let intervalMinutes =
    parseAutoBackupIntervalMinutes(deps.intervalMinutes) ?? DEFAULT_AUTO_BACKUP_INTERVAL_MINUTES;
  let armed = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let inFlightPromise: Promise<BackupRunOutcome> | null = null;

  let lastRunAt: string | null = deps.initialLastSuccessAt ?? null;
  let lastSuccessAt: string | null = deps.initialLastSuccessAt ?? null;
  let lastSkippedAt: string | null = null;
  let lastBackupFile: string | null = deps.initialLastBackupFile ?? null;
  let lastBackupSizeBytes: number | null = null;
  let lastBackupVersion: number | null =
    typeof deps.initialLastBackupVersion === 'number' && Number.isFinite(deps.initialLastBackupVersion)
      ? deps.initialLastBackupVersion
      : null;
  let nextRunAt: string | null = null;
  let lastError: string | null = null;
  let totalRuns = 0;
  let totalFailures = 0;

  const clearActiveTimer = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    nextRunAt = null;
  };

  const computeNextRunIso = () => new Date(nowFn() + intervalMinutes * 60_000).toISOString();

  const runNow = async (options?: {
    force?: boolean;
    reason?: BackupTriggerReason;
    actor?: string;
  }): Promise<BackupRunOutcome> => {
    if (inFlightPromise !== null) {
      return inFlightPromise;
    }

    const reason: BackupTriggerReason = options?.reason ?? 'MANUAL';
    const force = options?.force ?? reason === 'MANUAL';
    const actor = (options?.actor || (reason === 'SCHEDULED' ? 'system:auto-backup' : 'admin')).trim();

    const execute = async (): Promise<BackupRunOutcome> => {
      const startedIso = new Date(nowFn()).toISOString();
      lastRunAt = startedIso;

      const currentVersion = deps.getDbVersion();
      const existingBackupsCount = deps.getExistingBackupsCount();

      if (
        shouldSkipUnchangedBackup({
          force,
          currentVersion,
          lastBackedUpVersion: lastBackupVersion,
          existingBackupsCount,
        })
      ) {
        lastSkippedAt = startedIso;
        if (timer) {
          nextRunAt = computeNextRunIso();
        }
        return {
          skipped: true,
          skipReason: 'UNCHANGED_VERSION',
          backup: null,
        };
      }

      try {
        const result = await deps.executeHotBackup();
        lastSuccessAt = result.createdAt || new Date(nowFn()).toISOString();
        lastBackupFile = result.fileName;
        lastBackupSizeBytes = result.sizeBytes;
        lastBackupVersion = result.version;
        lastError = null;
        totalRuns += 1;
        if (timer) {
          nextRunAt = computeNextRunIso();
        }

        try {
          await deps.onBackupCompleted?.(result, reason, actor);
        } catch (hookErr) {
          serverLogger.warn('[BackupScheduler] Post-backup hook failed:', hookErr);
        }

        return {
          skipped: false,
          backup: result,
        };
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err || 'Backup failed'));
        lastError = errorObj.message.slice(0, 300);
        totalFailures += 1;
        if (timer) {
          nextRunAt = computeNextRunIso();
        }

        try {
          await deps.onBackupFailed?.(errorObj, reason, actor);
        } catch (hookErr) {
          serverLogger.warn('[BackupScheduler] Failure audit hook failed:', hookErr);
        }

        throw errorObj;
      }
    };

    inFlightPromise = execute().finally(() => {
      inFlightPromise = null;
    });
    return inFlightPromise;
  };

  const armIntervalIfNeeded = () => {
    clearActiveTimer();
    if (!armed || !enabled) {
      return;
    }
    const intervalMs = intervalMinutes * 60_000;
    nextRunAt = computeNextRunIso();
    timer = setInterval(() => {
      void runNow({ force: false, reason: 'SCHEDULED', actor: 'system:auto-backup' }).catch(
        (err) => {
          serverLogger.error('[BackupScheduler] Scheduled SQLite VACUUM INTO backup failed:', err);
        }
      );
    }, intervalMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  };

  const start = () => {
    armed = true;
    armIntervalIfNeeded();
  };

  const stop = () => {
    armed = false;
    clearActiveTimer();
  };

  const reconfigure = (patch: { enabled?: boolean; intervalMinutes?: number }) => {
    if (typeof patch.enabled === 'boolean') {
      enabled = patch.enabled;
    }
    if (patch.intervalMinutes !== undefined) {
      const parsed = parseAutoBackupIntervalMinutes(patch.intervalMinutes);
      if (parsed !== null) {
        intervalMinutes = parsed;
      }
    }
    armIntervalIfNeeded();
  };

  const getConfig = () => ({
    enabled,
    intervalMinutes,
  });

  const getStatus = (): AutoBackupSchedulerStatus => ({
    enabled,
    running: timer !== null,
    inProgress: inFlightPromise !== null,
    intervalMinutes,
    lastRunAt,
    lastSuccessAt,
    lastSkippedAt,
    lastBackupFile,
    lastBackupSizeBytes,
    lastBackupVersion,
    nextRunAt,
    lastError,
    totalRuns,
    totalFailures,
  });

  return {
    start,
    stop,
    reconfigure,
    runNow,
    getConfig,
    getStatus,
  };
}

export type BackupScheduler = ReturnType<typeof createBackupScheduler>;
