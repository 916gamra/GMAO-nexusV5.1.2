import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import SettingsView from '../../presentation/pages/settings/SettingsView';
import SettingsMvtLogicTab from '../../presentation/pages/settings/components/SettingsMvtLogicTab';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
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

describe('Settings Polish Regression Suite (Findings A, C, D3, D4)', () => {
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

  it('keeps demo startup checkbox and storage unchanged when confirmation is cancelled, and commits atomically on confirm', async () => {
    storageService.setItem(STORAGE_KEYS.DEMO_MODE, false);
    storageService.setItem(STORAGE_KEYS.START_MODE, 'empty');

    const onLoadDemoData = vi.fn();
    const onClearAllForRealFactory = vi.fn();
    const confirmSpy = vi
      .spyOn(confirmActionModule, 'confirmAction')
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await React.act(async () => {
      root.render(
        <SettingsView
          initialTab="injection"
          onLoadDemoData={onLoadDemoData}
          onClearAllForRealFactory={onClearAllForRealFactory}
        />
      );
    });

    const checkbox = container.querySelector(
      '[data-testid="settings-demo-startup-checkbox"]'
    ) as HTMLInputElement | null;
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(false);

    // 1. User clicks checkbox, then CANCELS confirm dialog -> zero desync
    await React.act(async () => {
      checkbox?.click();
      await Promise.resolve();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(onLoadDemoData).not.toHaveBeenCalled();
    expect(checkbox?.checked).toBe(false);
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(false);
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');

    // 2. User clicks checkbox and CONFIRMS -> state & storage commit atomically
    await React.act(async () => {
      checkbox?.click();
      await Promise.resolve();
    });

    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(onLoadDemoData).toHaveBeenCalledTimes(1);
    expect(checkbox?.checked).toBe(true);
    expect(storageService.getItem(STORAGE_KEYS.DEMO_MODE)).toBe(true);
    expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('demo');
  });

  it('renders read-only documentation badge and opens Guide from SettingsMvtLogicTab', async () => {
    const onNavigateToGuide = vi.fn();

    await React.act(async () => {
      root.render(<SettingsMvtLogicTab onNavigateToGuide={onNavigateToGuide} />);
    });

    const badge = container.querySelector('[data-testid="mvt-logic-readonly-badge"]');
    expect(badge?.textContent).toContain('Documentation (Lecture seule)');

    const guideBtn = container.querySelector(
      '[data-testid="mvt-logic-open-guide-btn"]'
    ) as HTMLButtonElement | null;
    expect(guideBtn).not.toBeNull();

    await React.act(async () => {
      guideBtn?.click();
    });
    expect(onNavigateToGuide).toHaveBeenCalledTimes(1);
  });

  it('defaults sharedFolderPath to empty string (no fake Z:\\ mount) and switches QR URL between #mobile and /solo-mobile/', async () => {
    await React.act(async () => {
      root.render(<SettingsView initialTab="directory" />);
    });

    const folderInput = container.querySelector(
      'input[placeholder*="SERVEUR-USINE"]'
    ) as HTMLInputElement | null;
    expect(folderInput).not.toBeNull();
    expect(folderInput?.value).toBe('');
    expect(container.textContent).toContain('Mémo indicatif OS (non monté par le navigateur)');

    const activeUrl = () =>
      container.querySelector('[data-testid="lan-qr-active-url"]')?.textContent || '';

    expect(activeUrl().endsWith('/#mobile')).toBe(true);

    const soloBtn = container.querySelector(
      '[data-testid="qr-target-solo"]'
    ) as HTMLButtonElement | null;
    expect(soloBtn?.textContent).toContain('Field Ledger (/solo-mobile/)');

    await React.act(async () => {
      soloBtn?.click();
    });

    expect(activeUrl().endsWith('/solo-mobile/')).toBe(true);
  });
});
