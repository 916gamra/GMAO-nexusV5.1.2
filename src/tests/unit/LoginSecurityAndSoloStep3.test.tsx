import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AuthService } from '@/core/security/AuthService';
import { LicenseGateService } from '@/core/security/LicenseGateService';
import { SecurityService } from '@/core/security/SecurityService';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { Container } from '@/core/di/Container';
import { STORAGE_KEYS } from '@/infrastructure/persistence/storageKeys';
import { indexedDBService } from '@/infrastructure/database/IndexedDBService';
import {
  applyWorkspacePreset,
  loadWorkspaceProfile,
} from '@/core/workspace/workspaceProfile';
import LoginScreen from '@/presentation/pages/auth/LoginScreen';

const LICENSE_KEY = 'CIOB-LIC-STEP3-9981';
const ADMIN_PASS = 'AdminStep3Pass2026!';

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Step 3 — LoginScreen SOLO_EXPERT, Collapsible Clé 1, Dual-Key Factory Reset & Auth Hardening', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  let authService: AuthService;

  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    LicenseGateService.clearLicenseRecord();
    AuthService.instance = null;
    authService = new AuthService();
    vi.spyOn(Container, 'resolve').mockImplementation((key: string) => {
      if (key === 'auth') return authService;
      return null;
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('1) Fail-Closed AuthService.getCurrentUser rejects unsigned raw JSON and tampered tokens in both sessionStorage and localStorage', () => {
    // Attempt 1: Unsigned raw ADMIN session forged in sessionStorage
    sessionStorage.setItem(
      'gmao_session_v2',
      JSON.stringify({ id: 'admin', username: 'admin', role: 'ADMIN' })
    );
    expect(authService.getCurrentUser()).toBeNull();
    expect(sessionStorage.getItem('gmao_session_v2')).toBeNull();

    // Attempt 2: Unsigned raw ADMIN session forged in localStorage
    localStorage.setItem(
      'gmao_session_v2',
      JSON.stringify({ id: 'admin', username: 'admin', role: 'ADMIN' })
    );
    expect(authService.getCurrentUser()).toBeNull();
    expect(localStorage.getItem('gmao_session_v2')).toBeNull();

    // Attempt 3: Tampered HMAC token envelope
    sessionStorage.setItem(
      'gmao_session_v2',
      JSON.stringify({
        token: 'fake.tampered.signature',
        payload: { id: 'admin', username: 'admin', role: 'ADMIN' },
      })
    );
    expect(authService.getCurrentUser()).toBeNull();
    expect(sessionStorage.getItem('gmao_session_v2')).toBeNull();

    // Legitimate signed session still works
    authService.saveSignedSession({
      id: 'admin',
      username: 'admin',
      role: 'ADMIN',
      name: 'Administrateur',
    });
    const verified = authService.getCurrentUser();
    expect(verified).not.toBeNull();
    expect(verified.username).toBe('admin');
    expect(verified.role).toBe('ADMIN');
  });

  it('2) Persistent encrypted rate limiting in localStorage survives sessionStorage wipe (new tab simulation)', async () => {
    await authService.activateLicenseAndAdmin({
      licenseKey: LICENSE_KEY,
      adminPassword: ADMIN_PASS,
    });

    let ctx: any = null;
    function Probe() {
      ctx = useAuth();
      return null;
    }

    await act(async () => {
      root.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>
      );
    });

    for (let i = 0; i < 5; i++) {
      await expect(ctx.login('admin', 'WrongPass2026!', LICENSE_KEY)).rejects.toThrow(
        /Échec d'authentification/i
      );
    }

    // Encrypted attempt counter must be persisted in localStorage, NOT sessionStorage
    expect(localStorage.getItem(STORAGE_KEYS.LOGIN_ATTEMPTS)).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEYS.LOGIN_ATTEMPTS)).not.toContain('lockUntil');
    expect(sessionStorage.getItem('gmao_login_attempts')).toBeNull();

    // Simulate opening a brand-new tab (clearing sessionStorage) -> lockout MUST still hold
    sessionStorage.clear();
    await expect(ctx.login('admin', ADMIN_PASS, LICENSE_KEY)).rejects.toThrow(
      /temporairement verrouillé|Trop de tentatives/i
    );
  }, 20000);

  it('3) verifyDualKeyForFactoryReset enforces Clé 1 AND Clé 2 and performFactoryResetWipe clears localStorage, sessionStorage & IndexedDB', async () => {
    await authService.activateLicenseAndAdmin({
      licenseKey: LICENSE_KEY,
      adminPassword: ADMIN_PASS,
    });

    // Wrong Clé 1 -> rejected
    await expect(
      authService.verifyDualKeyForFactoryReset({
        licenseKey: 'WRONG-LIC-9999',
        adminPassword: ADMIN_PASS,
      })
    ).rejects.toThrow(/Autorisation refusée/i);

    // Wrong Clé 2 -> rejected
    await expect(
      authService.verifyDualKeyForFactoryReset({
        licenseKey: LICENSE_KEY,
        adminPassword: 'WrongAdminPass999!',
      })
    ).rejects.toThrow(/Autorisation refusée/i);

    // Both valid -> authorized
    const res = await authService.verifyDualKeyForFactoryReset({
      licenseKey: LICENSE_KEY,
      adminPassword: ADMIN_PASS,
    });
    expect(res.verified).toBe(true);

    // Deep wipe invokes IndexedDB + Keystore purge and clears both Web Storage tiers
    const idbSpy = vi.spyOn(indexedDBService, 'wipeAllStoresAndDeleteDb').mockResolvedValue(true);
    const keystoreSpy = vi.spyOn(SecurityService, 'purgeKeystore').mockResolvedValue(undefined);
    localStorage.setItem('gmao_test_marker', 'keep_not');
    sessionStorage.setItem('gmao_session_marker', 'keep_not');

    await authService.performFactoryResetWipe();

    expect(idbSpy).toHaveBeenCalledTimes(1);
    expect(keystoreSpy).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('gmao_test_marker')).toBeNull();
    expect(sessionStorage.getItem('gmao_session_marker')).toBeNull();
  }, 15000);

  it('4) LoginScreen adapts to SOLO_EXPERT, collapses remembered Clé 1 with dedicated Clé 1 tab, and enforces post-auth mode selection', async () => {
    await authService.activateLicenseAndAdmin({
      licenseKey: LICENSE_KEY,
      adminPassword: ADMIN_PASS,
      rememberLicenseOnDevice: true,
    });
    applyWorkspacePreset('SOLO_EXPERT');

    await act(async () => {
      root.render(
        <AuthProvider>
          <LoginScreen />
        </AuthProvider>
      );
    });

    // SOLO_EXPERT focused card shown; multi-role grid hidden
    expect(container.querySelector('[data-testid="login-solo-expert-card"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="login-header-solo-badge"]')).toBeTruthy();

    // Clé 1 is auto-collapsed when memorized on device
    const compactBar = container.querySelector('[data-testid="login-license-compact-bar"]');
    expect(compactBar?.textContent).toContain('Mémorisée');
    expect(container.querySelector('#input-login-license-key')).toBeNull();

    // Clicking dedicated "Clé 1 & Poste" tab opens full Clé 1 panel
    const licTabBtn = container.querySelector(
      '[data-testid="login-tab-license"]'
    ) as HTMLButtonElement;
    await act(async () => {
      licTabBtn.click();
    });
    expect(container.querySelector('[data-testid="login-license-tab-panel"]')).toBeTruthy();
    expect(container.querySelector('[data-testid="input-login-license-key-tab"]')).toBeTruthy();

    // Return to Connexion tab
    const doneBtn = container.querySelector(
      '[data-testid="btn-license-tab-done"]'
    ) as HTMLButtonElement;
    await act(async () => {
      doneBtn.click();
    });

    // Selecting TEAM_FULL in the post-auth mode picker MUST NOT mutate persisted profile before login!
    const teamPresetBtn = container.querySelector(
      '[data-testid="login-preset-team-full"]'
    ) as HTMLButtonElement;
    expect(teamPresetBtn).toBeTruthy();
    await act(async () => {
      teamPresetBtn.click();
    });
    expect(loadWorkspaceProfile().preset).toBe('SOLO_EXPERT');

    // Discreet toggle allows displaying all team accounts if needed
    const showTeamBtn = container.querySelector(
      '[data-testid="btn-login-show-team-accounts"]'
    ) as HTMLButtonElement;
    await act(async () => {
      showTeamBtn.click();
    });
    expect(container.querySelector('[data-testid="login-solo-expert-card"]')).toBeNull();
    expect(container.querySelector('[data-testid="btn-login-back-solo"]')).toBeTruthy();
  }, 15000);

  it('5) Discreet footer Reset button opens FactoryResetDualKeyModal and keeps format button disabled until Clé 1 AND Clé 2 are provided', async () => {
    await authService.activateLicenseAndAdmin({
      licenseKey: LICENSE_KEY,
      adminPassword: ADMIN_PASS,
    });

    await act(async () => {
      root.render(
        <AuthProvider>
          <LoginScreen />
        </AuthProvider>
      );
    });

    const openResetBtn = container.querySelector(
      '[data-testid="btn-open-factory-reset"]'
    ) as HTMLButtonElement;
    expect(openResetBtn).toBeTruthy();
    // Preserves subtle discreet styling
    expect(openResetBtn.className).toContain('text-[9px]');
    expect(openResetBtn.className).toContain('text-slate-300');

    await act(async () => {
      openResetBtn.click();
    });

    const modal = container.querySelector('[data-testid="factory-reset-dual-key-modal"]');
    expect(modal).toBeTruthy();

    const confirmBtn = container.querySelector(
      '[data-testid="btn-confirm-factory-reset"]'
    ) as HTMLButtonElement;
    const key1Input = container.querySelector(
      '[data-testid="input-reset-license-key"]'
    ) as HTMLInputElement;
    const key2Input = container.querySelector(
      '[data-testid="input-reset-admin-password"]'
    ) as HTMLInputElement;

    // Disabled initially
    expect(confirmBtn.disabled).toBe(true);

    // Still disabled with only Clé 1
    await act(async () => {
      setNativeInputValue(key1Input, LICENSE_KEY);
    });
    expect(confirmBtn.disabled).toBe(true);

    // Enabled only when BOTH Clé 1 and Clé 2 are filled
    await act(async () => {
      setNativeInputValue(key2Input, 'WrongPass2026!');
    });
    expect(confirmBtn.disabled).toBe(false);

    // Submitting wrong Clé 2 shows inline error (after async PBKDF2 verification) and does NOT wipe storage
    const form = modal?.querySelector('form') as HTMLFormElement;
    await act(async () => {
      if (form) {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      } else {
        confirmBtn.click();
      }
    });

    for (let i = 0; i < 40; i++) {
      if (container.querySelector('[data-testid="factory-reset-error"]')) break;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 50));
      });
    }

    expect(container.querySelector('[data-testid="factory-reset-error"]')).toBeTruthy();
    expect(LicenseGateService.isLicenseActive()).toBe(true);
  }, 15000);
});
