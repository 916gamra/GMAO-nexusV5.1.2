// @vitest-environment jsdom
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import SettingsNavTabs from '../../presentation/pages/settings/components/SettingsNavTabs';
import {
  AuditZoneModal,
  AuditUserModal,
  AuditArticleModal,
  AuditRelinkModal,
  BulkRelinkModal,
} from '../../presentation/pages/settings/components/AuditModals';
import BackupManagerModal from '../../presentation/components/backup/BackupManagerModal';
import SettingsAdminTab from '../../presentation/pages/settings/components/SettingsAdminTab';
import { AppearanceLayoutSelector } from '../../presentation/components/settings/AppearanceLayoutSelector';
import SettingsView from '../../presentation/pages/settings/SettingsView';
import { AutoBackupService } from '../../core/backup/AutoBackupService';

type MockUser = {
  id: string;
  username: string;
  name: string;
  role: string;
};

const ADMIN_USER: MockUser = {
  id: 'admin-1',
  username: 'admin',
  name: 'Admin GMAO',
  role: 'ADMIN',
};

const TECH_USER: MockUser = {
  id: 'tech-1',
  username: 'tech01',
  name: 'Tech Field',
  role: 'TECHNICIEN',
};

const mockAuthState: {
  user: MockUser;
  currentUser: MockUser;
  isAuthenticated: boolean;
  isLicenseActive: boolean;
  licenseRecord: {
    licenseKeyId: string;
    organizationLabel: string;
    activatedAt: string;
    lastAuthAt: string;
  };
  getAvailableAccounts: () => Array<Record<string, unknown>>;
  updateUserPassword: ReturnType<typeof vi.fn>;
  switchSessionToUser: ReturnType<typeof vi.fn>;
} = {
  user: ADMIN_USER,
  currentUser: ADMIN_USER,
  isAuthenticated: true,
  isLicenseActive: true,
  licenseRecord: {
    licenseKeyId: 'LIC-HARDEN-001',
    organizationLabel: 'Usine Nexus Test',
    activatedAt: '2026-01-01T00:00:00.000Z',
    lastAuthAt: '2026-01-02T00:00:00.000Z',
  },
  getAvailableAccounts: () => [
    { id: 'admin-1', username: 'admin', displayName: 'Admin GMAO', role: 'ADMIN' },
  ],
  updateUserPassword: vi.fn(),
  switchSessionToUser: vi.fn(),
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

function setMockUser(user: MockUser) {
  mockAuthState.user = user;
  mockAuthState.currentUser = user;
}

function dispatchEscape() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
}

function assertDialogA11y(rootEl: ParentNode) {
  const dialog = rootEl.querySelector('[role="dialog"]') as HTMLElement | null;
  expect(dialog).not.toBeNull();
  expect(dialog?.getAttribute('aria-modal')).toBe('true');
  const labelledBy = dialog?.getAttribute('aria-labelledby');
  expect(labelledBy).toBeTruthy();
  const titleEl = labelledBy ? document.getElementById(labelledBy) : null;
  expect(titleEl).not.toBeNull();
  return dialog as HTMLElement;
}

function assertLabelsBound(dialog: HTMLElement) {
  const labels = Array.from(dialog.querySelectorAll('label'));
  expect(labels.length).toBeGreaterThan(0);
  for (const label of labels) {
    const htmlFor = label.getAttribute('for');
    expect(htmlFor).toBeTruthy();
    expect(htmlFor ? document.getElementById(htmlFor) : null).not.toBeNull();
  }
}

function renderWithI18n(node: React.ReactNode) {
  return <I18nProvider>{node}</I18nProvider>;
}

describe('Settings & Appearance Group Hardening', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.className = '';
    setMockUser(ADMIN_USER);
    mockAuthState.isLicenseActive = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('exposes WCAG tablist/tab semantics and switches active tab in SettingsNavTabs', async () => {
    const setActiveTab = vi.fn();
    await React.act(async () => {
      root.render(
        renderWithI18n(
          <SettingsNavTabs
            activeTab="overview"
            setActiveTab={setActiveTab}
            discoveredItemsCount={4}
            allowedTabIds={['overview', 'appearance', 'currency', 'matching']}
          />
        )
      );
    });

    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist).not.toBeNull();
    expect(tablist?.getAttribute('aria-label')).toBeTruthy();

    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    expect(tabs.length).toBe(4);

    const overviewTab = container.querySelector('[data-testid="settings-tab-overview"]');
    const appearanceTab = container.querySelector('[data-testid="settings-tab-appearance"]') as HTMLButtonElement | null;
    expect(overviewTab?.getAttribute('aria-selected')).toBe('true');
    expect(appearanceTab?.getAttribute('aria-selected')).toBe('false');

    await React.act(async () => {
      appearanceTab?.click();
    });
    expect(setActiveTab).toHaveBeenCalledWith('appearance');
  });

  it('enforces WCAG dialog a11y, label bindings, and Escape close across all 5 AuditModals (including BulkRelinkModal)', async () => {
    const noop = () => {};

    // 1. AuditZoneModal
    const onCloseZone = vi.fn();
    await React.act(async () => {
      root.render(
        <AuditZoneModal
          isOpen={true}
          onClose={onCloseZone}
          auditZoneForm={{ libelle: 'Atelier A' }}
          setAuditZoneForm={noop}
          getNextZoneId={() => 'Z-01'}
          setZones={noop}
        />
      );
    });
    assertLabelsBound(assertDialogA11y(container));
    await React.act(async () => dispatchEscape());
    expect(onCloseZone).toHaveBeenCalledTimes(1);

    // 2. AuditUserModal
    const onCloseUser = vi.fn();
    await React.act(async () => {
      root.render(
        <AuditUserModal
          isOpen={true}
          onClose={onCloseUser}
          auditUserForm={{ type: 'TECHNICIEN', nom: 'Karim', specialite: 'Mécanique', id_zone: '' }}
          setAuditUserForm={noop}
          getNextUserId={() => 'TECH-09'}
          zones={[{ id_zone: 'Z-01', libelle: 'Atelier A' }]}
          setTechnicians={noop}
          setOperations={noop}
        />
      );
    });
    assertLabelsBound(assertDialogA11y(container));
    await React.act(async () => dispatchEscape());
    expect(onCloseUser).toHaveBeenCalledTimes(1);

    // 3. AuditArticleModal
    const onCloseArticle = vi.fn();
    await React.act(async () => {
      root.render(
        <AuditArticleModal
          isOpen={true}
          onClose={onCloseArticle}
          auditArticleForm={{
            ref: 'PDR-101',
            designation: 'Roulement 6204',
            type: 'MECANIQUE',
            emplacement: 'Magasin',
            stockInitial: 10,
            seuil: 2,
          }}
          setAuditArticleForm={noop}
          types={['MECANIQUE']}
        />
      );
    });
    assertLabelsBound(assertDialogA11y(container));
    await React.act(async () => dispatchEscape());
    expect(onCloseArticle).toHaveBeenCalledTimes(1);

    // 4. AuditRelinkModal
    const onCloseRelink = vi.fn();
    await React.act(async () => {
      root.render(
        <AuditRelinkModal
          isOpen={true}
          onClose={onCloseRelink}
          relinkData={{ oldKey: 'OLD-1', targetKey: '', occurrencesCount: 3, entityType: 'zone' }}
          setRelinkData={noop}
          zones={[{ id_zone: 'Z-01', libelle: 'Atelier A' }]}
          handleExecuteRelink={noop}
        />
      );
    });
    assertLabelsBound(assertDialogA11y(container));
    await React.act(async () => dispatchEscape());
    expect(onCloseRelink).toHaveBeenCalledTimes(1);

    // 5. BulkRelinkModal (previously had zero Escape handling)
    const setBulkState = vi.fn();
    await React.act(async () => {
      root.render(
        <BulkRelinkModal
          modalState={{ isOpen: true, entityType: 'preventive', targetMachineId: 'M-01' }}
          setModalState={setBulkState}
          machines={[
            {
              id_machine_registered: 'M-01',
              designation: 'Presse Hydraulique',
              status: 'ACTIVE',
            } as any,
          ]}
          onConfirm={(e) => e.preventDefault()}
        />
      );
    });
    assertLabelsBound(assertDialogA11y(container));
    await React.act(async () => dispatchEscape());
    expect(setBulkState).toHaveBeenCalledTimes(1);
    const updater = setBulkState.mock.calls[0][0];
    expect(updater({ isOpen: true, entityType: 'preventive', targetMachineId: 'M-01' }).isOpen).toBe(false);
  });

  it('enforces dialog a11y, tabs, and fail-closed RBAC in BackupManagerModal', async () => {
    vi.spyOn(AutoBackupService, 'listSnapshots').mockReturnValue([
      {
        id: 'snap-1',
        label: 'Sauvegarde manuelle test',
        dateStr: '2026-12-21 10:00',
        timestamp: Date.now(),
        sizeKB: 42,
        isManual: true,
        keyCount: 5,
      } as any,
    ]);

    const onClose = vi.fn();

    // TECHNICIEN: backup/restore/delete/purge controls must be disabled
    setMockUser(TECH_USER);
    await React.act(async () => {
      root.render(<BackupManagerModal isOpen={true} onClose={onClose} onDataRestored={() => {}} />);
    });

    assertDialogA11y(container);

    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    expect(tabs.length).toBe(2);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');
    expect(tabs[1].getAttribute('aria-selected')).toBe('false');

    const techCreateBtn = container.querySelector('[data-testid="backup-create-btn"]') as HTMLButtonElement | null;
    const techImportBtn = container.querySelector('[data-testid="backup-import-btn"]') as HTMLButtonElement | null;
    const techDeleteBtn = container.querySelector(
      'button[aria-label="Supprimer le point de restauration 2026-12-21 10:00"]'
    ) as HTMLButtonElement | null;

    expect(techCreateBtn?.disabled).toBe(true);
    expect(techImportBtn?.disabled).toBe(true);
    expect(techDeleteBtn?.disabled).toBe(true);

    // Switch to partitions tab to verify purge button is disabled for TECHNICIEN
    await React.act(async () => {
      (tabs[1] as HTMLButtonElement).click();
    });
    expect(tabs[1].getAttribute('aria-selected')).toBe('true');
    const purgeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Purger Historique Opérations')
    );
    expect(purgeBtn?.disabled).toBe(true);

    // Escape closes BackupManagerModal
    await React.act(async () => dispatchEscape());
    expect(onClose).toHaveBeenCalledTimes(1);

    // ADMIN: backup-create-btn and backup-import-btn must be enabled
    setMockUser(ADMIN_USER);
    await React.act(async () => {
      root.render(<BackupManagerModal isOpen={true} onClose={onClose} onDataRestored={() => {}} />);
    });
    await React.act(async () => {
      (container.querySelectorAll('[role="tab"]')[0] as HTMLButtonElement).click();
    });
    const adminCreateBtn = container.querySelector('[data-testid="backup-create-btn"]') as HTMLButtonElement | null;
    const adminImportBtn = container.querySelector('[data-testid="backup-import-btn"]') as HTMLButtonElement | null;
    expect(adminCreateBtn?.disabled).toBe(false);
    expect(adminImportBtn?.disabled).toBe(false);
  });

  it('opens vaultModal in SettingsAdminTab with WCAG dialog semantics, bound labels, and Escape close', async () => {
    await React.act(async () => {
      root.render(
        <SettingsAdminTab
          currentUser={ADMIN_USER}
          isVaultExists={true}
          isVaultUnlocked={true}
          accountsList={[
            { id: 'admin-1', username: 'admin', displayName: 'Admin GMAO', role: 'ADMIN' },
          ]}
          getAvailableAccounts={mockAuthState.getAvailableAccounts}
          tempPin=""
          setTempPin={() => {}}
          currentMasterPin=""
          setCurrentMasterPin={() => {}}
        />
      );
    });

    const changePassBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Changer Pass')
    );
    expect(changePassBtn).toBeDefined();

    await React.act(async () => {
      changePassBtn?.click();
    });

    const dialog = assertDialogA11y(container);
    assertLabelsBound(dialog);

    await React.act(async () => dispatchEscape());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it('exposes aria-pressed across AppearanceLayoutSelector option cards and aria-label on switches', async () => {
    await React.act(async () => {
      root.render(<AppearanceLayoutSelector />);
    });

    const darkThemeBtn = container.querySelector('[data-testid="appearance-theme-dark"]') as HTMLButtonElement | null;
    const bottomTabsBtn = container.querySelector(
      '[data-testid="appearance-tabs-mode-floating-bottom"]'
    ) as HTMLButtonElement | null;

    expect(darkThemeBtn?.getAttribute('aria-pressed')).toBe('false');
    expect(bottomTabsBtn?.getAttribute('aria-pressed')).toBe('false');

    await React.act(async () => {
      darkThemeBtn?.click();
      bottomTabsBtn?.click();
    });

    expect(darkThemeBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(bottomTabsBtn?.getAttribute('aria-pressed')).toBe('true');

    const pressedButtons = container.querySelectorAll('button[aria-pressed]');
    expect(pressedButtons.length).toBeGreaterThanOrEqual(14);

    const switches = Array.from(container.querySelectorAll('[role="switch"]'));
    expect(switches.length).toBe(2);
    for (const sw of switches) {
      expect((sw.getAttribute('aria-label') || '').trim().length).toBeGreaterThan(0);
    }
  });

  it('renders SettingsView stably with omitted array props and mounts modals outside AnimatedPage', async () => {
    await React.act(async () => {
      root.render(
        renderWithI18n(
          <SettingsView initialTab="overview" showToast={() => {}} />
        )
      );
    });

    const backupBtn = container.querySelector(
      'button[aria-label="Gestionnaire des sauvegardes et restauration"]'
    ) as HTMLButtonElement | null;
    expect(backupBtn).not.toBeNull();

    await React.act(async () => {
      backupBtn?.click();
    });

    const dialog = assertDialogA11y(container);
    // AnimatedPage is the first child inside the fragment; modal must be a sibling outside it
    const animatedWrapper = container.firstElementChild;
    expect(animatedWrapper).not.toBeNull();
    expect(animatedWrapper?.contains(dialog)).toBe(false);
  });
});
