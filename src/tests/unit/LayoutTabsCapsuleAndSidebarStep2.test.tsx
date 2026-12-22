import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Header from '../../presentation/components/layout/Header';
import MainLayout from '../../presentation/components/layout/MainLayout';
import MobileSidebarDrawer from '../../presentation/components/layout/MobileSidebarDrawer';
import AppearanceLayoutSelector from '../../presentation/components/settings/AppearanceLayoutSelector';
import {
  applyAppearanceDomFromStorage,
  normalizeTabsCapsuleMode,
} from '../../presentation/components/layout/appearanceBootstrap';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { I18nProvider } from '../../i18n/I18nContext';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';

const mockAuthState: {
  user: { id: string; username: string; name: string; role: string; titleFr?: string } | null;
  logout: ReturnType<typeof vi.fn>;
} = {
  user: { id: 'admin-1', username: 'admin', name: 'Admin', role: 'ADMIN', titleFr: 'Administrateur' },
  logout: vi.fn(),
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

describe('Step 2 — Topbar Decongestion, Floating Tabs Capsule (Top/Bottom), SOLO_EXPERT & Sidebar Deduplication', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    document.documentElement.removeAttribute('data-tabs-capsule-mode');
    document.documentElement.removeAttribute('data-sidebar-style');
    document.documentElement.removeAttribute('data-sidebar-theme');
    storageService.setItem(STORAGE_KEYS.LANGUAGE, 'fr');
    applyWorkspacePreset('TEAM_FULL');
    mockAuthState.user = {
      id: 'admin-1',
      username: 'admin',
      name: 'Admin',
      role: 'ADMIN',
      titleFr: 'Administrateur',
    };
    mockAuthState.logout = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
    applyWorkspacePreset('TEAM_FULL');
  });

  it('hydrates data-tabs-capsule-mode on Cold Boot and normalizes invalid values fail-safely to inline', () => {
    expect(normalizeTabsCapsuleMode('floating_top')).toBe('floating_top');
    expect(normalizeTabsCapsuleMode('floating_bottom')).toBe('floating_bottom');
    expect(normalizeTabsCapsuleMode('unknown_mode')).toBe('inline');

    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, 'floating_bottom');
    const applied = applyAppearanceDomFromStorage(document);
    expect(applied.tabsCapsuleMode).toBe('floating_bottom');
    expect(document.documentElement.getAttribute('data-tabs-capsule-mode')).toBe('floating_bottom');

    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, 'malformed');
    const fallbackApplied = applyAppearanceDomFromStorage(document);
    expect(fallbackApplied.tabsCapsuleMode).toBe('inline');
    expect(document.documentElement.getAttribute('data-tabs-capsule-mode')).toBe('inline');
  });

  it('keeps Tabs Capsule visible in SOLO_EXPERT (with min-width protection) and hides Maker-Checker Bell in SOLO_EXPERT & non-validator roles', async () => {
    applyWorkspacePreset('SOLO_EXPERT');
    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, 'inline');

    await React.act(async () => {
      root.render(
        <I18nProvider>
          <Header
            currentTab="machines"
            setCurrentTab={vi.fn()}
            counts={{ pendingSortieDemands: 3 }}
            setMobileMenuOpen={vi.fn()}
            fileInputRef={{ current: null }}
            handleImportFile={vi.fn()}
            handleExportExcel={vi.fn()}
            currentUser={mockAuthState.user}
          />
        </I18nProvider>
      );
    });

    // Inline Tabs Capsule must remain rendered & protected against flex collapse in SOLO_EXPERT
    const inlineNav = container.querySelector('[data-testid="tabs-capsule-inline"]');
    expect(inlineNav).not.toBeNull();
    expect(inlineNav?.className).toContain('min-w-[180px]');
    expect(inlineNav?.className).toContain('sm:min-w-[215px]');
    expect(inlineNav?.className).toContain('xl:min-w-[240px]');
    const tabs = Array.from(container.querySelectorAll('[role="tab"]')).map((el) => el.textContent);
    expect(tabs.length).toBe(3); // Machines, Familles, Templates (Blueprints hidden in SOLO_EXPERT)
    expect(tabs.some((txt) => txt?.includes('Machines'))).toBe(true);

    // Maker-Checker Bell must be hidden in SOLO_EXPERT
    expect(container.querySelector('[data-testid="header-notifications-bell"]')).toBeNull();
    // SOLO pill remains present and compactable
    expect(container.querySelector('[data-testid="header-workspace-mode-pill"]')).not.toBeNull();

    // Switch back to TEAM_FULL: ADMIN sees Bell, OPERATEUR does not
    applyWorkspacePreset('TEAM_FULL');
    await React.act(async () => {
      root.render(
        <I18nProvider>
          <Header
            currentTab="machines"
            setCurrentTab={vi.fn()}
            counts={{ pendingSortieDemands: 3 }}
            setMobileMenuOpen={vi.fn()}
            fileInputRef={{ current: null }}
            handleImportFile={vi.fn()}
            handleExportExcel={vi.fn()}
            currentUser={mockAuthState.user}
          />
        </I18nProvider>
      );
    });
    expect(container.querySelector('[data-testid="header-notifications-bell"]')).not.toBeNull();

    await React.act(async () => {
      root.render(
        <I18nProvider>
          <Header
            currentTab="machines"
            setCurrentTab={vi.fn()}
            counts={{ pendingSortieDemands: 3 }}
            setMobileMenuOpen={vi.fn()}
            fileInputRef={{ current: null }}
            handleImportFile={vi.fn()}
            handleExportExcel={vi.fn()}
            currentUser={{ id: 'op-1', username: 'op', name: 'Opérateur', role: 'OPERATEUR' }}
          />
        </I18nProvider>
      );
    });
    expect(container.querySelector('[data-testid="header-notifications-bell"]')).toBeNull();
  });

  it('renders Floating Tabs Capsule (floating_top & floating_bottom) in MainLayout under SOLO_EXPERT and toggles Top <-> Bottom <-> Inline live', async () => {
    applyWorkspacePreset('SOLO_EXPERT');
    storageService.setItem(STORAGE_KEYS.TABS_CAPSULE_MODE, 'floating_top');

    const renderLayout = () =>
      root.render(
        <I18nProvider>
          <MainLayout
            currentTab="sortie"
            setCurrentTab={vi.fn()}
            filters={{}}
            navigation={{}}
            counts={{}}
            mobileMenuOpen={false}
            setMobileMenuOpen={vi.fn()}
            fileInputRef={{ current: null }}
            handleImportFile={vi.fn()}
            handleExportExcel={vi.fn()}
            exportMasterTopologyWorkbook={vi.fn()}
            exportInventoryMaterialsWorkbook={vi.fn()}
            exportMovementsUnifiedWorkbook={vi.fn()}
            linkedFileName={null}
            onDirectLink={vi.fn()}
            onDirectSave={vi.fn()}
            stockItems={[]}
            machines={[]}
            zones={[]}
            technicians={[]}
            preventiveTasks={[]}
            onMarkTaskDone={vi.fn()}
            onAddMouvement={vi.fn()}
            showToast={vi.fn()}
            operationProgress={null}
          >
            <div>Workspace Content</div>
          </MainLayout>
        </I18nProvider>
      );

    await React.act(async () => {
      renderLayout();
    });

    // floating_top rendered below Header; inline tabs omitted inside Header
    expect(container.querySelector('[data-testid="tabs-capsule-floating-top"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs-capsule-inline"]')).toBeNull();
    expect(container.querySelector('[data-testid="tabs-capsule-floating-bottom"]')).toBeNull();
    // SOLO_EXPERT Stock module has 4 visible sub-tabs (Sortie, Groupes, Types, Désignations)
    expect(container.querySelectorAll('[role="tab"]').length).toBe(4);

    // Click live toggle button -> switches to floating_bottom & updates storage + bottom padding
    const toggleBtn = container.querySelector(
      '[data-testid="tabs-capsule-toggle-position"]'
    ) as HTMLButtonElement | null;
    expect(toggleBtn).not.toBeNull();

    await React.act(async () => {
      toggleBtn?.click();
    });

    expect(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)).toBe('floating_bottom');
    expect(document.documentElement.getAttribute('data-tabs-capsule-mode')).toBe('floating_bottom');
    expect(container.querySelector('[data-testid="tabs-capsule-floating-bottom"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs-capsule-floating-top"]')).toBeNull();
    const mainEl = container.querySelector('main#main-content');
    expect(mainEl?.className).toContain('lg:pb-24');

    // Click pin-inline button -> returns smoothly to inline Header mode
    const pinInlineBtn = container.querySelector(
      '[data-testid="tabs-capsule-pin-inline"]'
    ) as HTMLButtonElement | null;
    await React.act(async () => {
      pinInlineBtn?.click();
    });
    expect(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)).toBe('inline');
    expect(container.querySelector('[data-testid="tabs-capsule-inline"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="tabs-capsule-floating-bottom"]')).toBeNull();
  });

  it('AppearanceLayoutSelector updates tabsCapsuleMode, live preview, single event dispatch, and factory reset', async () => {
    const eventSpy = vi.fn();
    window.addEventListener('gmao_appearance_changed', eventSpy);

    try {
      await React.act(async () => {
        root.render(
          <I18nProvider>
            <AppearanceLayoutSelector />
          </I18nProvider>
        );
      });

      // Default is inline
      expect(container.querySelector('[data-testid="appearance-preview-tabs-inline"]')).not.toBeNull();

      // Switch to floating_top
      eventSpy.mockClear();
      const topBtn = container.querySelector(
        '[data-testid="appearance-tabs-mode-floating-top"]'
      ) as HTMLButtonElement | null;
      await React.act(async () => {
        topBtn?.click();
      });
      expect(eventSpy).toHaveBeenCalledTimes(1);
      expect(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)).toBe('floating_top');
      expect(container.querySelector('[data-testid="appearance-preview-tabs-floating-top"]')).not.toBeNull();

      // Switch to floating_bottom
      eventSpy.mockClear();
      const bottomBtn = container.querySelector(
        '[data-testid="appearance-tabs-mode-floating-bottom"]'
      ) as HTMLButtonElement | null;
      await React.act(async () => {
        bottomBtn?.click();
      });
      expect(eventSpy).toHaveBeenCalledTimes(1);
      expect(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)).toBe('floating_bottom');
      expect(container.querySelector('[data-testid="appearance-preview-tabs-floating-bottom"]')).not.toBeNull();

      // Factory Reset restores 'inline'
      const resetBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes("Valeurs d'usine")
      );
      await React.act(async () => {
        resetBtn?.click();
      });
      expect(storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)).toBe('inline');
      expect(container.querySelector('[data-testid="appearance-preview-tabs-inline"]')).not.toBeNull();
    } finally {
      window.removeEventListener('gmao_appearance_changed', eventSpy);
    }
  });

  it('MobileSidebarDrawer deduplicates desktop fixed-sidebar Export/Import, PWA, and SOLO badge (scoped to <lg)', async () => {
    applyWorkspacePreset('SOLO_EXPERT');

    await React.act(async () => {
      root.render(
        <I18nProvider>
          <MobileSidebarDrawer
            isFixedDesktop={true}
            desktopSidebarCollapsed={false}
            currentTab="dashboard"
            setCurrentTab={vi.fn()}
            mobileMenuOpen={false}
            setMobileMenuOpen={vi.fn()}
            counts={{}}
            currentUser={mockAuthState.user}
            fileInputRef={{ current: { click: vi.fn() } }}
            handleExportExcel={vi.fn()}
          />
        </I18nProvider>
      );
    });

    const excelActions = container.querySelector('[data-testid="sidebar-mobile-excel-actions"]');
    const pwaContainer = container.querySelector('[data-testid="sidebar-mobile-pwa-install"]');
    const soloBadge = container.querySelector('[data-testid="sidebar-solo-expert-badge"]');

    expect(excelActions?.className).toContain('lg:hidden');
    expect(pwaContainer?.className).toContain('lg:hidden');
    expect(soloBadge?.className).toContain('lg:hidden');
  });
});
