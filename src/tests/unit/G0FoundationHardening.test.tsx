import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import SettingsView from '../../presentation/pages/settings/SettingsView';
import SettingsBackupAuditTab from '../../presentation/pages/settings/components/SettingsBackupAuditTab';
import { resolveStartModeOnSettingsSave } from '../../presentation/pages/settings/hooks/useSettingsInjectionHandlers';
import {
  folderSyncService,
  normalizeGmaoStorageMode,
} from '../../application/folderStore';
import {
  buildStorageAuthoritySummary,
  DEFAULT_HOST_SQLITE_ENTITY_COUNT,
  DEVICE_LOCAL_ONLY_KEYS,
} from '../../application/services/settings/storageAuthorityStatus';
import { ALLOWED_ENTITIES } from '../../server/types';
import { DataGateway } from '../../application/DataGateway';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { syncQueueService } from '../../services/syncQueueService';
import * as confirmActionModule from '../../utils/confirmAction';

const mockAuthState = {
  user: { id: 'admin-1', username: 'admin', name: 'Admin', role: 'ADMIN' },
  getAvailableAccounts: () => [],
  isVaultExists: true,
  isVaultUnlocked: true,
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../i18n/I18nContext', () => ({
  useTranslation: () => ({
    language: 'fr',
    t: (k: string) => k,
  }),
  useI18n: () => ({
    language: 'fr',
    t: (k: string) => k,
  }),
}));

describe('G0 Foundation Audit Hardening (G0-01..G0-08)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('G0-01: resolveStartModeOnSettingsSave preserves Real Factory Mode ("custom") and never clobbers it to "empty"', () => {
    expect(resolveStartModeOnSettingsSave(false, 'custom')).toBe('custom');
    expect(resolveStartModeOnSettingsSave(false, 'empty')).toBe('empty');
    expect(resolveStartModeOnSettingsSave(false, null)).toBe('empty');
    expect(resolveStartModeOnSettingsSave(true, 'custom')).toBe('demo');
    expect(resolveStartModeOnSettingsSave(true, 'empty')).toBe('demo');
  });

  it('G0-01 (UI): saving directory/LAN settings in Real Factory Mode keeps START_MODE="custom"', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'custom');

    const showToast = vi.fn();

    await React.act(async () => {
      root.render(<SettingsView initialTab="directory" showToast={showToast} />);
    });

    const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Enregistrer la Configuration')
    );
    expect(saveBtn).toBeTruthy();

    await React.act(async () => {
      saveBtn?.click();
      await Promise.resolve();
    });

    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('custom');
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('Paramètres système'),
      'success'
    );
  });

  it('G0-02: DataGateway.clearAllForRealFactory wipes CYCLE_COUNT_SESSIONS, pending deleted tombstones, and offline sync queue', async () => {
    storageService.setItem(STORAGE_KEYS.CYCLE_COUNT_SESSIONS, [
      { id: 'CC-2026-01', status: 'OPEN', lines: [{ stockId: 'PDR-1', countedQty: 4 }] },
    ]);
    storageService.setItem('gmao_pending_deleted_ids_v1', { machines: ['M-OLD-1'] });
    const clearQueueSpy = vi.spyOn(syncQueueService, 'clearQueue').mockResolvedValue();

    const result = await DataGateway.clearAllForRealFactory();

    expect(result.cleared).toBe(true);
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    expect(storageService.getItem(STORAGE_KEYS.CYCLE_COUNT_SESSIONS)).toEqual([]);
    expect(storageService.getItem('gmao_pending_deleted_ids_v1')).toBeNull();
    expect(clearQueueSpy).toHaveBeenCalledTimes(1);
  });

  it('G0-03: handleResetToZero awaits async onClearAllForRealFactory before committing toast and resolving', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, true);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'demo');

    let resolveClear!: () => void;
    const clearPromise = new Promise<void>((resolve) => {
      resolveClear = resolve;
    });
    const onClearAllForRealFactory = vi.fn(() => clearPromise);
    const showToast = vi.fn();
    vi.spyOn(confirmActionModule, 'confirmAction').mockResolvedValueOnce(true);

    await React.act(async () => {
      root.render(
        <SettingsView
          initialTab="injection"
          onClearAllForRealFactory={onClearAllForRealFactory}
          showToast={showToast}
        />
      );
    });

    const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Effacer tout et démarrer à vide')
    );
    expect(resetBtn).toBeTruthy();

    await React.act(async () => {
      resetBtn?.click();
      await Promise.resolve();
    });

    expect(onClearAllForRealFactory).toHaveBeenCalledTimes(1);
    // Must NOT announce completion while IndexedDB cleanup Promise is still in flight
    expect(showToast).not.toHaveBeenCalled();

    await React.act(async () => {
      resolveClear();
      await clearPromise;
      await Promise.resolve();
    });

    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('Base de données vidée'),
      'info'
    );
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
  });

  it('G0-04: normalizes deprecated LOCAL_FOLDER_SSOT alias to LOCAL_FOLDER_MIRROR with mirror-only writePolicy', () => {
    expect(normalizeGmaoStorageMode('LOCAL_FOLDER_MIRROR')).toBe('LOCAL_FOLDER_MIRROR');
    expect(normalizeGmaoStorageMode('LOCAL_FOLDER_SSOT')).toBe('LOCAL_FOLDER_MIRROR');
    expect(normalizeGmaoStorageMode('BROWSER_STORAGE')).toBe('BROWSER_STORAGE');
    expect(normalizeGmaoStorageMode(null)).toBe('BROWSER_STORAGE');

    // Legacy persisted key in storage upgrades cleanly on read & write
    storageService.setItem(STORAGE_KEYS.STORAGE_MODE, 'LOCAL_FOLDER_SSOT');
    expect(folderSyncService.getStorageMode()).toBe('LOCAL_FOLDER_MIRROR');
    expect(folderSyncService.getSnapshot().writePolicy).toBe('mirror-only');

    folderSyncService.setStorageMode('LOCAL_FOLDER_SSOT');
    expect(storageService.getItem(STORAGE_KEYS.STORAGE_MODE)).toBe('LOCAL_FOLDER_MIRROR');
  });

  it('G0-05 (UI): mounts compact StorageAuthorityClarityCard on SettingsBackupAuditTab backups subtab', async () => {
    const onOpenOverviewTab = vi.fn();

    await React.act(async () => {
      root.render(
        <SettingsBackupAuditTab
          auditSubTab="backups"
          setAuditSubTab={() => {}}
          setShowBackupManagerModal={() => {}}
          handleExportBackup={() => {}}
          handleRestoreBackup={() => {}}
          onOpenOverviewTab={onOpenOverviewTab}
        />
      );
      await Promise.resolve();
    });

    const compactCard = container.querySelector('[data-testid="backup-storage-authority-compact"]');
    expect(compactCard).not.toBeNull();
    expect(compactCard?.textContent).toContain('VACUUM INTO');
    expect(compactCard?.textContent).toContain('cycle_count_sessions');
    expect(compactCard?.textContent).toContain('sla_policy_config');

    const overviewBtn = container.querySelector(
      '[data-testid="storage-authority-open-overview-btn"]'
    ) as HTMLButtonElement | null;
    expect(overviewBtn).not.toBeNull();
    await React.act(async () => {
      overviewBtn?.click();
    });
    expect(onOpenOverviewTab).toHaveBeenCalledTimes(1);
  });

  it('G0-06 & G0-08: keeps ALLOWED_ENTITIES consistent with contract (58), exposes device-local policy keys, and distinguishes memory-degraded from localstorage-fallback', () => {
    expect(ALLOWED_ENTITIES.length).toBe(DEFAULT_HOST_SQLITE_ENTITY_COUNT);
    expect(DEVICE_LOCAL_ONLY_KEYS).toEqual(['cycle_count_sessions', 'sla_policy_config']);

    const baseInput = {
      hostOnline: false,
      hostVersion: null,
      hostConnectedClients: 0,
      hostPrimaryIp: null,
      nodeMode: 'HOST' as const,
      lastSyncAt: null,
      lastSyncStatus: 'IDLE' as const,
      hasUnresolvedConflict: false,
      browserPersisted: false,
      browserFailedKeysCount: 0,
      pendingSyncQueueCount: 0,
      folderConnected: false,
      folderLabel: null,
      folderDirtyFilesCount: 0,
      folderLastSyncAt: null,
      linkedExcelFileName: null,
      auditEventsCount: 0,
    };

    const fallbackSummary = buildStorageAuthoritySummary({
      ...baseInput,
      browserEngine: 'localstorage-fallback',
    });
    const degradedSummary = buildStorageAuthoritySummary({
      ...baseInput,
      browserEngine: 'memory-degraded',
    });

    expect(fallbackSummary.activeWriterLabel).toBe('Base Locale Navigateur (Fallback localStorage)');
    expect(fallbackSummary.hasAttentionWarning).toBe(false);

    expect(degradedSummary.activeWriterLabel).toBe(
      'Mémoire Navigateur Dégradée (Volatil — Non persisté)'
    );
    expect(degradedSummary.activeWriterTone).toBe('warning');
    expect(degradedSummary.hasAttentionWarning).toBe(true);
    expect(degradedSummary.attentionMessage).toContain('Mode mémoire dégradée');
    expect(degradedSummary.deviceLocalOnlyKeys).toEqual(['cycle_count_sessions', 'sla_policy_config']);

    const degradedBrowserLayer = degradedSummary.layers.find((l) => l.id === 'browser_datagateway');
    expect(degradedBrowserLayer?.tone).toBe('warning');
    expect(degradedBrowserLayer?.statusLabel).toContain('Mémoire dégradée');
    expect(degradedBrowserLayer?.detailLabel).toContain('Non persisté');
  });
});
