import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import { ROLES } from '../../core/security/Roles';
import {
  WORKSPACE_PRESET_DEFINITIONS,
  applyWorkspacePreset,
  canApplyLocalFieldLedgerDirectFallback,
  canLaunchSoloFieldLedger,
  canRoleSubmitFieldLedgerReturnViaLan,
} from '../../core/workspace/workspaceProfile';
import { useAppShell, setShellMode } from '../../core/shell/shellPolicy';
import MobileShell from '../../presentation/components/shell/MobileShell';
import SupervisoryMobileCockpit from '../../presentation/components/shell/mobile/SupervisoryMobileCockpit';
import Header from '../../presentation/components/layout/Header';
import { useGmaoStore } from '../../store/useGmaoStore';

vi.mock('../../i18n/I18nContext', () => ({
  useTranslation: () => ({
    language: 'fr',
    dir: 'ltr',
    setLanguage: vi.fn(),
    availableLanguages: [{ code: 'fr', label: 'FR', nativeLabel: 'Français' }],
    t: (_key: string, fallback?: string) => fallback || _key,
  }),
}));

describe('G8 — Shells Governance, Role Scopes, Routing & Solo Field Ledger Hardening', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    window.history.replaceState({}, '', '/');
    applyWorkspacePreset('TEAM_FULL');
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
    document.documentElement.removeAttribute('data-device-mode');
    document.documentElement.removeAttribute('data-resolved-shell');
  });

  it('G8-C1: Solo Field Ledger launch & local offline fallback are strictly fail-closed by role and governance mode', () => {
    const soloProfile = WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile;
    const coordProfile = WORKSPACE_PRESET_DEFINITIONS.CENTRAL_COORDINATOR.defaultProfile;
    const teamProfile = WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile;

    // 1. Launch button strictly ADMIN in SOLO_EXPERT only
    expect(canLaunchSoloFieldLedger(ROLES.ADMIN, soloProfile)).toBe(true);
    expect(canLaunchSoloFieldLedger(ROLES.RESPONSABLE_MAINTENANCE, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(ROLES.RESPONSABLE_MAGASIN, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(ROLES.TECHNICIEN, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(ROLES.OPERATEUR, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(ROLES.VIEWER, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(null, soloProfile)).toBe(false);
    expect(canLaunchSoloFieldLedger(ROLES.ADMIN, teamProfile)).toBe(false);

    // 2. Local direct offline fallback strictly restricted to direct-execution roles (never field/Maker-Checker roles)
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.ADMIN, soloProfile)).toBe(true);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.TECHNICIEN, soloProfile)).toBe(false);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.OPERATEUR, soloProfile)).toBe(false);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.RESPONSABLE_MAGASIN, soloProfile)).toBe(false);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.VIEWER, soloProfile)).toBe(false);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.ADMIN, teamProfile)).toBe(false);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.RESPONSABLE_MAINTENANCE, coordProfile)).toBe(true);
    expect(canApplyLocalFieldLedgerDirectFallback(ROLES.TECHNICIEN, coordProfile)).toBe(false);

    // 3. LAN submit guard blocks VIEWER / OBSERVATEUR / null / unknown roles
    expect(canRoleSubmitFieldLedgerReturnViaLan(ROLES.ADMIN)).toBe(true);
    expect(canRoleSubmitFieldLedgerReturnViaLan(ROLES.TECHNICIEN)).toBe(true);
    expect(canRoleSubmitFieldLedgerReturnViaLan(ROLES.VIEWER)).toBe(false);
    expect(canRoleSubmitFieldLedgerReturnViaLan('OBSERVATEUR')).toBe(false);
    expect(canRoleSubmitFieldLedgerReturnViaLan(null)).toBe(false);
    expect(canRoleSubmitFieldLedgerReturnViaLan('')).toBe(false);
  });

  it('G8-C1 (UI Surfaces): hides Solo Field Ledger launcher in Header, MobileShell (Tech) & SupervisoryMobileCockpit for non-ADMIN roles under SOLO_EXPERT', async () => {
    applyWorkspacePreset('SOLO_EXPERT');

    // Header for VIEWER under SOLO_EXPERT -> launcher MUST NOT render
    await act(async () => {
      root.render(
        <Header
          currentTab="dashboard"
          setCurrentTab={vi.fn()}
          currentUser={{ id: 'v1', role: ROLES.VIEWER, name: 'Obs' }}
          setMobileMenuOpen={vi.fn()}
          showToast={vi.fn()}
        />
      );
    });
    expect(container.querySelector('[data-testid="header-launch-solo-field-ledger-btn"]')).toBeNull();

    // Header for ADMIN under SOLO_EXPERT -> launcher renders
    await act(async () => {
      root.render(
        <Header
          currentTab="dashboard"
          setCurrentTab={vi.fn()}
          currentUser={{ id: 'a1', role: ROLES.ADMIN, name: 'Admin' }}
          setMobileMenuOpen={vi.fn()}
          showToast={vi.fn()}
        />
      );
    });
    expect(
      container.querySelector('[data-testid="header-launch-solo-field-ledger-btn"]')
    ).not.toBeNull();

    // MobileShell for TECHNICIEN under SOLO_EXPERT -> launcher MUST NOT render
    await act(async () => {
      root.render(
        <MobileShell
          currentUser={{ id: 't1', role: ROLES.TECHNICIEN, name: 'Karim' }}
          onLogout={vi.fn()}
          setCurrentTab={vi.fn()}
          machines={[]}
          zones={[]}
          stockItems={[]}
          technicians={[]}
          preventiveTasks={[]}
          preventiveExecutions={[]}
          correctiveInterventions={[]}
          sortieDemands={[]}
          mouvements={[]}
          onMarkTaskDone={vi.fn()}
          onAddDemandeIntervention={vi.fn(() => ({} as any))}
          onStartLiveIntervention={vi.fn()}
          onSubmitInterventionForValidation={vi.fn(() => null)}
        />
      );
    });
    expect(
      container.querySelector('[data-testid="mobile-shell-launch-solo-field-ledger-btn"]')
    ).toBeNull();

    // SupervisoryMobileCockpit for OPERATEUR under SOLO_EXPERT -> launcher MUST NOT render
    await act(async () => {
      root.render(
        <SupervisoryMobileCockpit
          currentUser={{ id: 'op1', role: ROLES.OPERATEUR, name: 'Op' }}
          mode="mobile"
          resolved="mobile"
          setMode={vi.fn()}
          setCurrentTab={vi.fn()}
          onLogout={vi.fn()}
          onOpenQrScanner={vi.fn()}
          machines={[]}
          stockItems={[]}
          preventiveTasks={[]}
          preventiveExecutions={[]}
          correctiveInterventions={[]}
          sortieDemands={[]}
          mouvements={[]}
        />
      );
    });
    expect(
      container.querySelector('[data-testid="supervisory-launch-solo-field-ledger-btn"]')
    ).toBeNull();
  });

  it('G8-C2: RESPONSABLE_MAINTENANCE has explicit allowlist excluding ADMIN-only settings and unknown tabs while keeping utilisateurs & appearance', () => {
    const resp = { id: 'resp-1', role: ROLES.RESPONSABLE_MAINTENANCE };
    const admin = { id: 'adm-1', role: ROLES.ADMIN };

    expect(AuthorizationService.canAccessTab(admin, 'settings')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'settings')).toBe(false);
    expect(AuthorizationService.canAccessTab(resp, 'unknown_admin_backdoor')).toBe(false);

    // Legitimate operational/supervisory tabs remain allowed
    expect(AuthorizationService.canAccessTab(resp, 'utilisateurs')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'appearance')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'validation_center')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'preventive_referentiel')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'corrective_referentiel')).toBe(true);
    expect(AuthorizationService.canAccessTab(resp, 'finance')).toBe(true);
    expect(AuthorizationService.canAccessTab(null, 'dashboard')).toBe(false);
  });

  it('G8-H1: MobileShell fails closed when currentUser is null (does not render SupervisoryMobileCockpit or plant telemetry)', async () => {
    const onLogout = vi.fn();
    await act(async () => {
      root.render(
        <MobileShell
          currentUser={null}
          onLogout={onLogout}
          setCurrentTab={vi.fn()}
          machines={[{ id: 'M-1', id_machine_registered: 'M-1', designation: 'Presse 1' } as any]}
          zones={[]}
          stockItems={[{ ref: 'PDR-1', stockActuel: 0, stockMin: 5 } as any]}
          technicians={[]}
          preventiveTasks={[]}
          preventiveExecutions={[]}
          correctiveInterventions={[]}
          sortieDemands={[]}
          mouvements={[]}
          onMarkTaskDone={vi.fn()}
          onAddDemandeIntervention={vi.fn(() => ({} as any))}
          onStartLiveIntervention={vi.fn()}
          onSubmitInterventionForValidation={vi.fn(() => null)}
        />
      );
    });

    expect(container.querySelector('[data-testid="mobile-shell-unauthenticated"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mobile-shell-admin-gateway"]')).toBeNull();
    expect(container.querySelector('[data-testid="mobile-shell-technician"]')).toBeNull();
  });

  it('G8-H2: SupervisoryMobileCockpit hides Rapport Poste for OPERATEUR/VIEWER and surfaces error (not success) when SoD rejects review', async () => {
    // 1. OPERATEUR radar MUST NOT show Rapport Poste button (`shift_weekly_report` denied)
    await act(async () => {
      root.render(
        <SupervisoryMobileCockpit
          currentUser={{ id: 'op1', role: ROLES.OPERATEUR, name: 'Opérateur' }}
          mode="mobile"
          resolved="mobile"
          setMode={vi.fn()}
          setCurrentTab={vi.fn()}
          onLogout={vi.fn()}
          onOpenQrScanner={vi.fn()}
          machines={[]}
          stockItems={[]}
          preventiveTasks={[]}
          preventiveExecutions={[]}
          correctiveInterventions={[]}
          sortieDemands={[]}
          mouvements={[]}
        />
      );
    });
    expect(container.querySelector('[data-testid="supervisory-radar-shift-report-btn"]')).toBeNull();

    // 2. Self-approval SoD rejection in SupervisoryMobileCockpit MUST show error toast and keep modal open
    const showToast = vi.fn();
    const reviewSpy = vi.fn().mockReturnValue(null);
    useGmaoStore.setState({
      handleReviewInterventionValidation: reviewSpy as any,
    });

    await act(async () => {
      root.render(
        <SupervisoryMobileCockpit
          currentUser={{ id: 'SUP-1', role: ROLES.RESPONSABLE_MAINTENANCE, name: 'Chef Maint' }}
          mode="mobile"
          resolved="mobile"
          setMode={vi.fn()}
          setCurrentTab={vi.fn()}
          onLogout={vi.fn()}
          onOpenQrScanner={vi.fn()}
          machines={[]}
          stockItems={[]}
          preventiveTasks={[]}
          preventiveExecutions={[]}
          correctiveInterventions={[
            {
              id: 'BT-SOD-1',
              num_bt: 'BT-2026-999',
              code_machine: 'M-01',
              anomalie: 'Fuite huile',
              statut: 'EN_ATTENTE_VALIDATION',
              validation_status: 'PENDING_VALIDATION',
              submitted_by_id: 'SUP-1',
              submitted_by_name: 'Chef Maint',
            } as any,
          ]}
          sortieDemands={[]}
          mouvements={[]}
          showToast={showToast}
        />
      );
    });

    // Ensure Corrective queue tab is active, then open the pending BT card
    const corrTabBtn = container.querySelector(
      '[data-testid="sup-tab-corrective"]'
    ) as HTMLButtonElement | null;
    await act(async () => {
      corrTabBtn?.click();
    });

    const openBtn = container.querySelector(
      '[data-testid="mobile-sup-review-bt-BT-SOD-1"]'
    ) as HTMLButtonElement | null;
    expect(openBtn).not.toBeNull();
    await act(async () => {
      openBtn?.click();
    });

    const approveBtn = container.querySelector(
      '[data-testid="mobile-sup-confirm-approve-btn"]'
    ) as HTMLButtonElement | null;
    expect(approveBtn).not.toBeNull();
    await act(async () => {
      approveBtn?.click();
    });

    expect(reviewSpy).toHaveBeenCalledWith(
      'BT-SOD-1',
      expect.objectContaining({
        decision: 'APPROVED',
        actorRole: ROLES.RESPONSABLE_MAINTENANCE,
        validated_by_id: 'SUP-1',
      })
    );
    expect(showToast).toHaveBeenCalledWith(expect.stringContaining('refusée'), 'error');
    expect(container.querySelector('[data-testid="mobile-sup-review-modal"]')).not.toBeNull();
  });

  it('G8-H4: useAppShell synchronizes data-resolved-shell and data-device-mode attributes on mount and hashchange', async () => {
    window.history.replaceState({}, '', '/#mobile');

    function ShellHarness() {
      const shell = useAppShell();
      return <div data-testid="shell-resolved">{shell.resolved}</div>;
    }

    await act(async () => {
      root.render(<ShellHarness />);
    });

    expect(container.querySelector('[data-testid="shell-resolved"]')?.textContent).toBe('mobile');
    expect(document.documentElement.getAttribute('data-resolved-shell')).toBe('mobile');

    // Switch via hashchange to #desktop
    await act(async () => {
      window.history.replaceState({}, '', '/#desktop');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(container.querySelector('[data-testid="shell-resolved"]')?.textContent).toBe('desktop');
    expect(document.documentElement.getAttribute('data-resolved-shell')).toBe('desktop');

    // Clean override reset
    setShellMode('auto');
  });
});
