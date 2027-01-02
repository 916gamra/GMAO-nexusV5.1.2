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
import { resolveMobileSupervisoryProfile } from '../../core/security/supervisoryMobileScope';
import {
  resolveActiveMachineForQrScan,
  resolveMobileQrNavigationAction,
} from '../../core/shell/mobileQrNavigation';
import * as fieldLedgerLanClient from '../../services/fieldLedgerLanClient';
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

  it('G8-M1: supervisoryMobileScope.canForceDesktop is the SSOT aligned with MobileShell escape hatch and fail-closed on null user', async () => {
    const techProfile = resolveMobileSupervisoryProfile({ role: ROLES.TECHNICIEN });
    expect(techProfile.persona).toBe('TECHNICIEN');
    expect(techProfile.canForceDesktop).toBe(true);

    const unauthProfile = resolveMobileSupervisoryProfile(null);
    expect(unauthProfile.canForceDesktop).toBe(false);
    expect(unauthProfile.canValidateCorrective).toBe(false);
    expect(unauthProfile.canReportBreakdown).toBe(false);

    // Render MobileShell for TECHNICIEN on 'more' tab and confirm tech-force-desktop-btn renders
    await act(async () => {
      root.render(
        <MobileShell
          currentUser={{ id: 'TECH-1', name: 'Ali Tech', role: ROLES.TECHNICIEN }}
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
          onAddDemandeIntervention={vi.fn() as any}
          onStartLiveIntervention={vi.fn()}
          onSubmitInterventionForValidation={vi.fn() as any}
          externalTabRequest={{ tab: 'more', nonce: 1 }}
        />
      );
    });

    expect(container.querySelector('[data-testid="tech-force-desktop-btn"]')).not.toBeNull();
  });

  it('G8-M2: resolveMobileQrNavigationAction enforces RBAC & shell routing and MobileShell honors externalTabRequest', async () => {
    // TECHNICIEN -> Preventive stays inside MobileShell internal preventive tab
    expect(resolveMobileQrNavigationAction({ role: ROLES.TECHNICIEN }, 'preventive')).toEqual({
      allowed: true,
      action: 'MOBILE_INTERNAL_TAB',
      mobileTab: 'preventive',
      desktopTab: 'preventive',
    });

    // ADMIN / RESPONSABLE_MAINTENANCE -> Preventive switches to Desktop shell
    expect(resolveMobileQrNavigationAction({ role: ROLES.ADMIN }, 'preventive')).toEqual({
      allowed: true,
      action: 'SWITCH_DESKTOP_TAB',
      desktopTab: 'preventive',
    });
    expect(
      resolveMobileQrNavigationAction({ role: ROLES.RESPONSABLE_MAINTENANCE }, 'preventive')
    ).toEqual({
      allowed: true,
      action: 'SWITCH_DESKTOP_TAB',
      desktopTab: 'preventive',
    });

    // Quick Sortie -> Allowed roles switch to Desktop 'sortie' tab; VIEWER / null denied
    expect(resolveMobileQrNavigationAction({ role: ROLES.TECHNICIEN }, 'quick_sortie')).toEqual({
      allowed: true,
      action: 'SWITCH_DESKTOP_TAB',
      desktopTab: 'sortie',
    });
    expect(resolveMobileQrNavigationAction({ role: ROLES.OPERATEUR }, 'quick_sortie')).toEqual({
      allowed: true,
      action: 'SWITCH_DESKTOP_TAB',
      desktopTab: 'sortie',
    });
    expect(resolveMobileQrNavigationAction({ role: ROLES.VIEWER }, 'quick_sortie')).toEqual({
      allowed: false,
      action: 'DENY',
      requiredTab: 'sortie',
    });
    // Preventive -> OPERATEUR, RESPONSABLE_MAGASIN & null are denied
    expect(resolveMobileQrNavigationAction({ role: ROLES.OPERATEUR }, 'preventive')).toEqual({
      allowed: false,
      action: 'DENY',
      requiredTab: 'preventive',
    });
    expect(
      resolveMobileQrNavigationAction({ role: ROLES.RESPONSABLE_MAGASIN }, 'preventive')
    ).toEqual({
      allowed: false,
      action: 'DENY',
      requiredTab: 'preventive',
    });
    expect(resolveMobileQrNavigationAction(null, 'preventive')).toEqual({
      allowed: false,
      action: 'DENY',
      requiredTab: 'preventive',
    });

    // MobileShell switches internal activeTab when externalTabRequest targets 'preventive'
    await act(async () => {
      root.render(
        <MobileShell
          currentUser={{ id: 'TECH-1', name: 'Ali Tech', role: ROLES.TECHNICIEN }}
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
          onAddDemandeIntervention={vi.fn() as any}
          onStartLiveIntervention={vi.fn()}
          onSubmitInterventionForValidation={vi.fn() as any}
          externalTabRequest={{ tab: 'preventive', nonce: 42 }}
        />
      );
    });

    const prevNavBtn = container.querySelector(
      '[data-testid="mobile-nav-preventive"]'
    ) as HTMLButtonElement | null;
    expect(prevNavBtn?.getAttribute('aria-current')).toBe('page');
  });

  it('G8-M3: Desktop Header passes live computed stockItems (stockActuel) rather than rawStock to launchFieldLedgerPreferLan', async () => {
    applyWorkspacePreset('SOLO_EXPERT');
    const launchSpy = vi
      .spyOn(fieldLedgerLanClient, 'launchFieldLedgerPreferLan')
      .mockResolvedValue({ mode: 'LOCAL', url: '/solo-mobile/' } as any);

    const prevRawStock = useGmaoStore.getState().rawStock;
    useGmaoStore.setState({
      rawStock: [
        {
          id: 'PDR-1',
          reference: 'ROUL-6205',
          designation: 'Roulement 6205',
          stockInitial: 100,
          stockMin: 10,
          prixUnitaire: 50,
        } as any,
      ],
    });

    const liveComputedStock = [
      {
        id: 'PDR-1',
        reference: 'ROUL-6205',
        designation: 'Roulement 6205',
        stockInitial: 100,
        stockActuel: 42,
        stockMin: 10,
        prixUnitaire: 50,
      },
    ];

    try {
      await act(async () => {
        root.render(
          <Header
            currentTab="dashboard"
            setCurrentTab={vi.fn()}
            filters={{ searchTerm: '', setSearchTerm: vi.fn() }}
            counts={{}}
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
            stockItems={liveComputedStock}
            currentUser={{ id: 'ADM-1', name: 'Admin Solo', role: ROLES.ADMIN }}
            onOpenShortcuts={vi.fn()}
            onOpenShiftRapidEntry={vi.fn()}
            onLogout={vi.fn()}
            showToast={vi.fn()}
          />
        );
      });

      const launchBtn = container.querySelector(
        '[data-testid="header-launch-solo-field-ledger-btn"]'
      ) as HTMLButtonElement | null;
      expect(launchBtn).not.toBeNull();

      await act(async () => {
        launchBtn?.click();
      });

      expect(launchSpy).toHaveBeenCalledTimes(1);
      const passedArgs = launchSpy.mock.calls[0]?.[0];
      expect(passedArgs?.stockItems).toEqual(liveComputedStock);
      expect((passedArgs?.stockItems?.[0] as any)?.stockActuel).toBe(42);
    } finally {
      useGmaoStore.setState({ rawStock: prevRawStock });
    }
  });

  it('G8-L1: resolveActiveMachineForQrScan matches active machines only and explicitly rejects archived machines', () => {
    const machines = [
      {
        id: 'M-ACT-01',
        id_machine_registered: 'M-ACT-01',
        designation: 'Presse Hydraulique 1',
        status: 'EN_SERVICE',
        is_active: true,
      },
      {
        id: 'M-OLD-99',
        id_machine_registered: 'M-OLD-99',
        designation: 'Compresseur Retiré',
        status: 'ARCHIVEE',
        is_active: false,
      },
      {
        id: 'M-DUP-02',
        id_machine_registered: 'M-DUP-02',
        designation: 'Ligne Embouteillage (Archive)',
        status: 'ARCHIVEE',
        is_active: false,
      },
      {
        id: 'M-DUP-02',
        id_machine_registered: 'M-DUP-02',
        designation: 'Ligne Embouteillage (Active)',
        status: 'EN_SERVICE',
        is_active: true,
      },
    ] as any[];

    const activeDirect = resolveActiveMachineForQrScan(machines, 'm-act-01');
    expect(activeDirect.status).toBe('ACTIVE');
    if (activeDirect.status === 'ACTIVE') {
      expect(activeDirect.machineId).toBe('M-ACT-01');
    }

    const activeFromUrl = resolveActiveMachineForQrScan(
      machines,
      'https://nexus.lan/?machine_qr=M-ACT-01'
    );
    expect(activeFromUrl.status).toBe('ACTIVE');

    const archivedScan = resolveActiveMachineForQrScan(machines, 'M-OLD-99');
    expect(archivedScan.status).toBe('ARCHIVED');

    // When both archived and active entries share a code, active asset wins
    const duplicateCodeScan = resolveActiveMachineForQrScan(machines, 'M-DUP-02');
    expect(duplicateCodeScan.status).toBe('ACTIVE');
    if (duplicateCodeScan.status === 'ACTIVE') {
      expect(duplicateCodeScan.machine.designation).toBe('Ligne Embouteillage (Active)');
    }

    const missingScan = resolveActiveMachineForQrScan(machines, 'UNKNOWN-404');
    expect(missingScan.status).toBe('NOT_FOUND');
  });

  it('G8-L2: BackupView locks local Demo Seed and Empty Factory Reset in Nexus-managed mode while preserving them standalone', async () => {
    const backupViewPath = '../../../solo-field-ledger/src/components/BackupView';
    const { BackupView } = (await import(/* @vite-ignore */ backupViewPath)) as {
      BackupView: React.ComponentType<any>;
    };

    const baseBackupProps = {
      machines: [],
      records: [],
      auditLogs: [],
      spareParts: [],
      overduePmCount: 0,
      storageBackend: 'IndexedDB' as const,
      storageDiagnostics: {
        backend: 'IndexedDB' as const,
        persisted: true,
        usageBytes: 1024,
        quotaBytes: 1024 * 1024,
        isPrivateModeRisk: false,
      },
      onRequestPersistentStorage: vi.fn().mockResolvedValue(undefined),
      onOpenQrScanner: vi.fn(),
      onImportData: vi.fn(),
      onRestoreSeedData: vi.fn(),
      onClearEmptyFactory: vi.fn(),
    };

    // 1. Standalone mode: both Demo Seed and Empty Factory buttons are available
    await act(async () => {
      root.render(
        <BackupView {...baseBackupProps} isNexusManaged={false} nexusLanConnected={false} />
      );
    });

    expect(container.querySelector('[data-testid="backup-nexus-managed-lock"]')).toBeNull();
    expect(container.querySelector('[data-testid="btn-restore-seed"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="btn-empty-factory"]')).not.toBeNull();

    // 2. Nexus-managed / LAN-connected mode: Demo Seed & Empty Factory buttons are hidden and locked
    await act(async () => {
      root.render(
        <BackupView {...baseBackupProps} isNexusManaged={true} nexusLanConnected={true} />
      );
    });

    expect(container.querySelector('[data-testid="backup-nexus-managed-lock"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="btn-restore-seed"]')).toBeNull();
    expect(container.querySelector('[data-testid="btn-empty-factory"]')).toBeNull();
  });
});

