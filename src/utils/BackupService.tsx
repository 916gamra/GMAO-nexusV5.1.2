import { AutoBackupService } from '../core/backup/AutoBackupService';
import { Logger } from '../core/logger/LoggerService';
import { STORAGE_KEYS } from '../infrastructure/persistence/storageKeys';
import { APP_VERSION } from '../config/appVersion';

/**
 * Backup Service for GMAO Application & AutoBackup integration
 */
export class BackupService {
  static autoBackupTimer = null;

  /**
   * Create a full snapshot backup of all tables/collections or db instance
   * @param {Object|string} [dbOrReason] - Database instance or snapshot reason description
   * @returns {Promise<Object>} Created backup snapshot object
   */
  static async createBackup(dbOrReason: any = 'Sauvegarde manuelle') {
    try {
      Logger.debug('🔄 Creating backup snapshot...');

      // If a database wrapper with getAll is passed
      if (dbOrReason && typeof dbOrReason === 'object' && typeof dbOrReason.getAll === 'function') {
        const articles = await dbOrReason.getAll('articles');
        const movements = await dbOrReason.getAll('movements');
        const machines = await dbOrReason.getAll('machines');

        const timestamp = new Date().toISOString();
        const backupId = 'backup_' + Date.now();
        const backupData = {
          id: backupId,
          timestamp,
          reason: 'Sauvegarde automatique / DB',
          data: { articles, movements, machines },
        };

        localStorage.setItem(backupId, JSON.stringify(backupData));
        Logger.debug(`✅ Backup created: ${backupId}`);
        return backupData;
      }

      // Default AutoBackupService snapshot creation across all GMAO collections
      const reason = typeof dbOrReason === 'string' ? dbOrReason : 'Sauvegarde manuelle';
      const snapshot = await AutoBackupService.createSnapshotAsync(reason, true);
      if (!snapshot) {
        Logger.error('❌ Durable backup snapshot creation failed');
        return null;
      }
      Logger.debug('✅ Backup snapshot created successfully');
      return snapshot;
    } catch (error) {
      Logger.error('❌ Backup creation failed:', error);
      return null;
    }
  }

  /**
   * Restore a backup snapshot from db or localStorage
   * @param {Object|string} dbOrSnapshotId - Database instance or snapshot ID to restore
   * @param {string} [backupId] - Optional backup ID if db instance is passed first
   */
  static async restoreBackup(dbOrSnapshotId: any, backupId?: string) {
    try {
      Logger.debug('🔄 Restoring backup...');

      // Case 1: restoreBackup(db, 'backup_1234567890')
      if (dbOrSnapshotId && typeof dbOrSnapshotId === 'object' && backupId) {
        const raw = localStorage.getItem(backupId);
        if (!raw) {
          Logger.warn(`❌ Legacy DB backup '${backupId}' not found in localStorage`);
          return false;
        }
        const backup = JSON.parse(raw);
        const legacyData = backup?.data;
        if (!legacyData || typeof legacyData !== 'object') {
          Logger.warn(`❌ Legacy DB backup '${backupId}' has invalid payload structure`);
          return false;
        }
        if (typeof dbOrSnapshotId.update !== 'function') {
          Logger.warn('❌ Database handler missing required update() method');
          return false;
        }

        const stores: Array<'articles' | 'movements' | 'machines'> = [
          'articles',
          'movements',
          'machines',
        ];
        let recognizedCollectionCount = 0;
        for (const storeName of stores) {
          if (Array.isArray(legacyData[storeName])) {
            recognizedCollectionCount++;
            for (const record of legacyData[storeName]) {
              await dbOrSnapshotId.update(storeName, record);
            }
          }
        }
        if (recognizedCollectionCount === 0) {
          Logger.warn(`❌ Legacy DB backup '${backupId}' contains no restorable collections`);
          return false;
        }

        Logger.debug('✅ Backup restored from DB handler (articles, movements, machines)');
        return true;
      }

      // Case 2: restoreBackup('snap-123456') or restoreBackup('backup_123456')
      const targetId = typeof dbOrSnapshotId === 'string' ? dbOrSnapshotId : backupId;
      if (!targetId) return false;

      if (targetId.startsWith('backup_') || targetId.startsWith('gmao_backup_')) {
        const raw = localStorage.getItem(targetId);
        if (raw) {
          const backupData = JSON.parse(raw);
          const legacyData = backupData?.data;
          if (
            legacyData &&
            typeof legacyData === 'object' &&
            (Array.isArray(legacyData.articles) ||
              Array.isArray(legacyData.movements) ||
              Array.isArray(legacyData.machines))
          ) {
            const normalizedPayload = {
              version: APP_VERSION,
              partition: 'full',
              exportDate: backupData.timestamp || new Date().toISOString(),
              data: {
                ...legacyData,
                ...(Array.isArray(legacyData.articles)
                  ? { [STORAGE_KEYS.RAW_STOCK]: legacyData.articles }
                  : {}),
                ...(Array.isArray(legacyData.movements)
                  ? { [STORAGE_KEYS.MOUVEMENTS]: legacyData.movements }
                  : {}),
                ...(Array.isArray(legacyData.machines)
                  ? { [STORAGE_KEYS.MACHINES]: legacyData.machines }
                  : {}),
              },
            };
            const adaptedImported = await AutoBackupService.importFullBackupJSON(
              JSON.stringify(normalizedPayload)
            );
            if (adaptedImported) {
              Logger.debug(`✅ Legacy backup ${targetId} adapted and restored via SSOT`);
              return true;
            }
          }
          const imported = await AutoBackupService.importFullBackupJSON(raw);
          if (imported) {
            Logger.debug(`✅ Backup ${targetId} restored successfully via AutoBackupService`);
            return true;
          }
          Logger.warn(`❌ Backup ${targetId} payload could not be validated by AutoBackupService`);
          return false;
        }
        return false;
      }

      const res = await AutoBackupService.restoreSnapshot(targetId);
      if (res) {
        Logger.debug(`✅ Backup ${targetId} restored successfully`);
      }
      return res;
    } catch (error) {
      Logger.error('❌ Restore failed:', error);
      return false;
    }
  }

  /**
   * Get list of all backup snapshots stored in localStorage
   * @returns {Array<string|Object>} Backup keys or snapshot items
   */
  static getBackupList() {
    const backups = [];

    // 1. Gather keys starting with backup_
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('backup_')) {
          backups.push(key);
        }
      }
    } catch {
      // ignore storage access error
    }

    // 2. Combine with AutoBackupService snapshots
    const snapshots = AutoBackupService.listSnapshots();
    snapshots.forEach((snap) => {
      if (snap && snap.id && !backups.includes(snap.id)) {
        backups.push(snap.id);
      }
    });

    Logger.debug(`✅ Found ${backups.length} backups`);
    return backups;
  }

  // Structured list for SettingsBackupAuditTab
  static getBackupsList() {
    const structured: Array<{ id: string; timestamp: string | number; userId: string; reason?: string }> = [];
    const seenIds = new Set<string>();

    const snapshots = AutoBackupService.listSnapshots();
    snapshots.forEach((snap: any) => {
      if (snap && snap.id && !seenIds.has(snap.id)) {
        seenIds.add(snap.id);
        structured.push({
          id: snap.id,
          timestamp: snap.timestamp || new Date().toISOString(),
          userId: snap.userId || snap.reason || 'Système AutoBackup',
          reason: snap.reason,
        });
      }
    });

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('backup_') && !seenIds.has(key)) {
          seenIds.add(key);
          let ts: string | number = new Date().toISOString();
          try {
            const raw = localStorage.getItem(key);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed?.timestamp) ts = parsed.timestamp;
            }
          } catch {
            // ignore parse error
          }
          structured.push({
            id: key,
            timestamp: ts,
            userId: 'Sauvegarde Locale',
          });
        }
      }
    } catch {
      // ignore storage access error
    }

    return structured;
  }

  static startAutoBackup(_getDataFn, _user) {
    if (this.autoBackupTimer) {
      clearInterval(this.autoBackupTimer);
    }
    this.autoBackupTimer = setInterval(() => {
      try {
        AutoBackupService.createSnapshot('Snapshot navigateur périodique (localStorage)', false);
      } catch (e) {
        Logger.warn('Auto backup interval failed', e);
      }
    }, 10 * 60 * 1000);
  }

  static stopAutoBackup() {
    if (this.autoBackupTimer) {
      clearInterval(this.autoBackupTimer);
      this.autoBackupTimer = null;
    }
  }

  static exportBackup(_id?: string) {
    return AutoBackupService.exportFullBackupJSON();
  }
}

export const backupService = BackupService;
export default BackupService;
