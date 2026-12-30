import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import SettingsView from '../../presentation/pages/settings/SettingsView';
import { resolveStartModeOnSettingsSave } from '../../presentation/pages/settings/hooks/useSettingsInjectionHandlers';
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

describe('G0 Foundation Audit Hardening (G0-01, G0-02, G0-03)', () => {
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
});
