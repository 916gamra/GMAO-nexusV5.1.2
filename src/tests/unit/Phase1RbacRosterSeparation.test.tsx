// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AuthorizationService } from '../../core/security/AuthorizationService';

const ROLES = {
  ADMIN: 'ADMIN',
  RESPONSABLE_MAINTENANCE: 'RESPONSABLE_MAINTENANCE',
  TECHNICIEN: 'TECHNICIEN',
  OPERATEUR: 'OPERATEUR',
  RESPONSABLE_MAGASIN: 'RESPONSABLE_MAGASIN',
  VIEWER: 'VIEWER',
} as const;
import {
  ADMIN_ONLY_ENTITIES,
  STRICT_ADMIN_ONLY_ENTITIES,
  SUPERVISOR_NO_PHYSICAL_DELETE_ENTITIES,
  SUPERVISOR_WRITABLE_ENTITIES,
  canRoleMutateEntity,
  sanitizeBulkStateForRole,
} from '../../core/security/serverRbacPolicy';
import {
  applyWorkspacePreset,
  isTabVisibleInWorkspace,
  loadWorkspaceProfile,
  normalizeWorkspaceProfile,
  refreshWorkspaceProfileCache,
  updateWorkspaceModuleVisibility,
} from '../../core/workspace/workspaceProfile';
import { resolveDashboardWorkspaceProjection } from '../../core/domain/DashboardEngine';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { I18nProvider } from '../../i18n/I18nContext';
import UtilisateursView from '../../presentation/pages/utilisateurs/UtilisateursView';
import QuickMovementModal from '../../presentation/pages/warehouse/QuickMovementModal';

const authMockState: {
  user: any;
  accounts: any[];
  getAccountForPersonnel: ReturnType<typeof vi.fn>;
  upsertPersonnelAuthAccount: ReturnType<typeof vi.fn>;
  toggleAccountActive: ReturnType<typeof vi.fn>;
  removePersonnelAuthAccount: ReturnType<typeof vi.fn>;
} = {
  user: null,
  accounts: [],
  getAccountForPersonnel: vi.fn(() => null),
  upsertPersonnelAuthAccount: vi.fn(),
  toggleAccountActive: vi.fn(),
  removePersonnelAuthAccount: vi.fn(),
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => authMockState,
}));

const SAMPLE_TECHNICIANS = [
  {
    id_technician: 'TECH-01',
    id: 'TECH-01',
    nom: 'Karim Benali',
    specialite: 'Électromécanique',
    zone_id: 'Z-01',
    is_active: true,
    actif: true,
    statut: 'ACTIF',
  },
];

const SAMPLE_ZONES = [
  {
    id_zone: 'Z-01',
    code_zone: 'Z-01',
    libelle: 'Atelier Presse',
  },
];

const SAMPLE_MACHINES = [
  {
    id_machine_registered: 'MCH-01',
    designation: 'Presse Hydraulique 1',
    id_zone_default: 'Z-01',
    status: 'En Service',
  },
];

const SAMPLE_ARTICLE = {
  ref: 'PDR-001',
  designation: 'Roulement SKF 6205',
  stockActuel: 12,
  stockInitial: 12,
  unite: 'U',
  prix_unitaire: 120,
};

describe('Phase 1 — RBAC Drift Closure & Field Roster vs Auth Accounts Separation', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();

    authMockState.user = null;
    authMockState.accounts = [];
    authMockState.getAccountForPersonnel = vi.fn(() => null);
    authMockState.upsertPersonnelAuthAccount = vi.fn();
    authMockState.toggleAccountActive = vi.fn();
    authMockState.removePersonnelAuthAccount = vi.fn();

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
  });

  // =========================================================================
  // Group 1: AuthorizationService (UI RBAC Matrix)
  // =========================================================================
  describe('Group 1 — AuthorizationService roster vs auth account permissions', () => {
    it('grants personnel.roster.view & personnel.roster.manage to RESPONSABLE_MAINTENANCE and RESPONSABLE alias while denying user.*/users.manage/settings.*', () => {
      const supervisor = { id: 'resp-1', username: 'resp', role: ROLES.RESPONSABLE_MAINTENANCE };
      const legacyAlias = { id: 'resp-2', username: 'resp2', role: 'RESPONSABLE' };

      for (const actor of [supervisor, legacyAlias]) {
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.view')).toBe(true);
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.manage')).toBe(true);

        expect(AuthorizationService.hasPermission(actor, 'users.manage')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'user.view')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'user.create')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'user.edit')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'user.delete')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'settings.backup')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'settings.restore')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'settings.reset')).toBe(false);
      }
    });

    it('grants ADMIN both Field Roster and Auth Account / System permissions', () => {
      const admin = { id: 'admin-1', username: 'admin', role: ROLES.ADMIN };
      expect(AuthorizationService.hasPermission(admin, 'personnel.roster.view')).toBe(true);
      expect(AuthorizationService.hasPermission(admin, 'personnel.roster.manage')).toBe(true);
      expect(AuthorizationService.hasPermission(admin, 'users.manage')).toBe(true);
      expect(AuthorizationService.hasPermission(admin, 'user.delete')).toBe(true);
      expect(AuthorizationService.hasPermission(admin, 'settings.restore')).toBe(true);
    });

    it('fails closed on personnel.roster.* for non-supervisor roles, null, and unknown roles', () => {
      const deniedActors = [
        { role: ROLES.TECHNICIEN },
        { role: ROLES.OPERATEUR },
        { role: ROLES.RESPONSABLE_MAGASIN },
        { role: ROLES.VIEWER },
        { role: 'UNKNOWN_ROLE' },
        null,
      ];

      for (const actor of deniedActors) {
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.view')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.manage')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'users.manage')).toBe(false);
      }
    });
  });

  // =========================================================================
  // Group 2: serverRbacPolicy (Server-Side Entity, DELETE & replaceAll Guards)
  // =========================================================================
  describe('Group 2 — serverRbacPolicy strict admin entities, safe-archive DELETE block, and replaceAll lock', () => {
    it('classifies users, authAccounts, and currencyConfig as STRICT_ADMIN_ONLY_ENTITIES while preserving ADMIN_ONLY_ENTITIES union', () => {
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('users')).toBe(true);
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('authAccounts')).toBe(true);
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('currencyConfig')).toBe(true);

      expect(SUPERVISOR_WRITABLE_ENTITIES.has('technicians')).toBe(true);
      expect(SUPERVISOR_WRITABLE_ENTITIES.has('operations')).toBe(true);
      expect(SUPERVISOR_WRITABLE_ENTITIES.has('zones')).toBe(true);

      expect(SUPERVISOR_NO_PHYSICAL_DELETE_ENTITIES.has('technicians')).toBe(true);
      expect(SUPERVISOR_NO_PHYSICAL_DELETE_ENTITIES.has('operations')).toBe(true);
      expect(SUPERVISOR_NO_PHYSICAL_DELETE_ENTITIES.has('zones')).toBe(true);

      // Backward-compatible exported union
      expect(ADMIN_ONLY_ENTITIES.has('users')).toBe(true);
      expect(ADMIN_ONLY_ENTITIES.has('currencyConfig')).toBe(true);
      expect(ADMIN_ONLY_ENTITIES.has('technicians')).toBe(true);
    });

    it('allows RESPONSABLE_MAINTENANCE to create/update technicians but blocks physical DELETE and strict admin entities', () => {
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'PATCH').allowed).toBe(true);

      // Physical DELETE on roster/referential entities blocked for non-ADMIN
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'operations', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'zones', 'DELETE').allowed).toBe(false);

      // Strict ADMIN-only entities blocked for all methods
      for (const entity of ['users', 'authAccounts', 'currencyConfig']) {
        for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
          expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, method).allowed).toBe(false);
        }
      }
    });

    it('blocks non-supervisor roles from mutating technicians while allowing ADMIN full access', () => {
      for (const role of ['TECHNICIEN', 'RESPONSABLE_MAGASIN', 'OPERATEUR', 'VIEWER']) {
        expect(canRoleMutateEntity(role, 'technicians', 'POST').allowed).toBe(false);
        expect(canRoleMutateEntity(role, 'technicians', 'PUT').allowed).toBe(false);
        expect(canRoleMutateEntity(role, 'technicians', 'DELETE').allowed).toBe(false);
      }

      expect(canRoleMutateEntity('ADMIN', 'technicians', 'DELETE').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'users', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'authAccounts', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'currencyConfig', 'PUT').allowed).toBe(true);
    });

    it('blocks replaceAll: true for RESPONSABLE_MAINTENANCE and strips strict-admin entities & physical deletedIdsByEntity in incremental bulk sync', () => {
      const replaceResult = sanitizeBulkStateForRole(
        'RESPONSABLE_MAINTENANCE',
        { replaceAll: true, technicians: [{ id_technician: 'TECH-01', nom: 'Karim' }] },
        {}
      );
      expect(replaceResult.allowed).toBe(false);

      const adminReplaceResult = sanitizeBulkStateForRole(
        'ADMIN',
        { replaceAll: true, users: [{ id: 'u1' }], currencyConfig: { code: 'MAD' } },
        {}
      );
      expect(adminReplaceResult.allowed).toBe(true);

      const bulkResult = sanitizeBulkStateForRole(
        'RESPONSABLE_MAINTENANCE',
        {
          technicians: [{ id_technician: 'TECH-01', nom: 'Karim', is_active: false }],
          users: [{ id: 'hacked-admin', role: 'ADMIN' }],
          authAccounts: [{ id: 'acc-1', role: 'ADMIN' }],
          currencyConfig: { code: 'USD' },
          deletedIdsByEntity: {
            technicians: ['TECH-01'],
            zones: ['Z-01'],
            operations: ['OP-01'],
            users: ['u-1'],
            machines: ['MCH-01'],
          },
        },
        {}
      );

      expect(bulkResult.allowed).toBe(true);
      expect(bulkResult.sanitizedState.technicians).toHaveLength(1);
      expect(bulkResult.sanitizedState.users).toBeUndefined();
      expect(bulkResult.sanitizedState.authAccounts).toBeUndefined();
      expect(bulkResult.sanitizedState.currencyConfig).toBeUndefined();
      expect(bulkResult.strippedKeys).toEqual(
        expect.arrayContaining([
          'users',
          'authAccounts',
          'currencyConfig',
          'deletedIdsByEntity.technicians',
          'deletedIdsByEntity.zones',
          'deletedIdsByEntity.operations',
          'deletedIdsByEntity.users',
        ])
      );
      expect(bulkResult.sanitizedState.deletedIdsByEntity).toEqual({
        machines: ['MCH-01'],
      });
    });
  });

  // =========================================================================
  // Group 3: WorkspaceProfile & DashboardEngine Split Flags
  // =========================================================================
  describe('Group 3 — WorkspaceProfile showAccountControls vs showFieldRoster & DashboardEngine', () => {
    it('sets TEAM_FULL defaults to true/true and SOLO_EXPERT defaults to false/false while keeping utilisateurs tab accessible', () => {
      const teamProfile = loadWorkspaceProfile();
      expect(teamProfile.preset).toBe('TEAM_FULL');
      expect(teamProfile.moduleVisibility.showAccountControls).toBe(true);
      expect(teamProfile.moduleVisibility.showFieldRoster).toBe(true);
      expect(teamProfile.moduleVisibility.showTeamManagement).toBe(true);

      const soloResult = applyWorkspacePreset('SOLO_EXPERT');
      expect(soloResult.ok).toBe(true);
      const soloProfile = soloResult.profile;
      expect(soloProfile.moduleVisibility.showAccountControls).toBe(false);
      expect(soloProfile.moduleVisibility.showFieldRoster).toBe(false);
      expect(soloProfile.moduleVisibility.showTeamManagement).toBe(false);
      expect(isTabVisibleInWorkspace('utilisateurs', soloProfile)).toBe(true);

      const soloProjection = resolveDashboardWorkspaceProjection(soloProfile, 0);
      expect(soloProjection.showAccountControlsNav).toBe(false);
      expect(soloProjection.showFieldRosterNav).toBe(false);
      expect(soloProjection.showTeamManagementNav).toBe(false);
    });

    it('supports independent showFieldRoster opt-in in SOLO_EXPERT and legacy showTeamManagement migration in TEAM_FULL', () => {
      applyWorkspacePreset('SOLO_EXPERT');
      const soloWithRoster = updateWorkspaceModuleVisibility({ showFieldRoster: true });
      expect(soloWithRoster.moduleVisibility.showFieldRoster).toBe(true);
      expect(soloWithRoster.moduleVisibility.showAccountControls).toBe(false);
      expect(soloWithRoster.moduleVisibility.showTeamManagement).toBe(false);

      const soloRosterProj = resolveDashboardWorkspaceProjection(soloWithRoster, 0);
      expect(soloRosterProj.showFieldRosterNav).toBe(true);
      expect(soloRosterProj.showAccountControlsNav).toBe(false);
      expect(soloRosterProj.showTeamManagementNav).toBe(true);

      // Legacy persisted TEAM_FULL profile with showTeamManagement: false migrates to showAccountControls: false while keeping showFieldRoster: true
      const migrated = normalizeWorkspaceProfile({
        preset: 'TEAM_FULL',
        moduleVisibility: { showTeamManagement: false },
      });
      expect(migrated.moduleVisibility.showAccountControls).toBe(false);
      expect(migrated.moduleVisibility.showTeamManagement).toBe(false);
      expect(migrated.moduleVisibility.showFieldRoster).toBe(true);

      // Disabling showAccountControls in TEAM_FULL preserves showFieldRoster: true
      applyWorkspacePreset('TEAM_FULL');
      const teamNoLoginUi = updateWorkspaceModuleVisibility({ showAccountControls: false });
      expect(teamNoLoginUi.moduleVisibility.showAccountControls).toBe(false);
      expect(teamNoLoginUi.moduleVisibility.showTeamManagement).toBe(false);
      expect(teamNoLoginUi.moduleVisibility.showFieldRoster).toBe(true);
    });
  });

  // =========================================================================
  // Group 4: UI Integration — UtilisateursView & QuickMovementModal
  // =========================================================================
  describe('Group 4 — UI Integration (UtilisateursView & QuickMovementModal)', () => {
    it('lets RESPONSABLE_MAINTENANCE manage the Field Roster with safe-archive only and hides GMAO auth account controls', async () => {
      authMockState.user = {
        id: 'resp-1',
        username: 'resp.maint',
        name: 'Responsable Maintenance',
        role: ROLES.RESPONSABLE_MAINTENANCE,
      };
      const onUpdateTechnician = vi.fn();
      const onDeleteTechnician = vi.fn();

      await act(async () => {
        root.render(
          <I18nProvider>
            <UtilisateursView
              technicians={SAMPLE_TECHNICIANS}
              operations={[]}
              zones={SAMPLE_ZONES}
              machines={SAMPLE_MACHINES}
              onUpdateTechnician={onUpdateTechnician}
              onDeleteTechnician={onDeleteTechnician}
              showToast={vi.fn()}
            />
          </I18nProvider>
        );
      });

      // Field Roster badge visible; Accès GMAO column and Key login controls hidden
      expect(
        container.querySelector('[data-testid="utilisateurs-field-roster-badge"]')
      ).not.toBeNull();
      expect(container.textContent).not.toContain('Accès GMAO');
      expect(container.textContent).not.toContain('Avec login');

      // Add modal restricts profile tabs to TECHNICIEN and hides login onboarding
      const addButton = container.querySelector<HTMLButtonElement>(
        'button[title="Ajouter un technicien (Annuaire Terrain)"]'
      );
      expect(addButton).not.toBeNull();

      await act(async () => {
        addButton!.click();
      });

      const dialogButtons = Array.from(container.querySelectorAll('button'));
      const operatorTab = dialogButtons.find((btn) => btn.textContent?.includes('Opérateur'));
      const responsableTab = dialogButtons.find((btn) =>
        btn.textContent?.includes('Responsable')
      );
      expect(operatorTab?.disabled).toBe(true);
      expect(responsableTab?.disabled).toBe(true);
      expect(container.textContent).not.toContain('Créer un compte de connexion GMAO');

      // Close Add modal
      const cancelBtn = dialogButtons.find((btn) => btn.textContent?.trim() === 'Annuler');
      await act(async () => {
        cancelBtn?.click();
      });

      // Safe-archive flow via lazy UtilisateursModals
      const archiveTrigger = container.querySelector<HTMLButtonElement>(
        'button[title="Archiver le technicien (désactivation sûre)"]'
      );
      expect(archiveTrigger).not.toBeNull();

      await act(async () => {
        archiveTrigger!.click();
        await new Promise((r) => setTimeout(r, 30));
      });

      const confirmArchiveBtn = Array.from(document.querySelectorAll('button')).find((btn) =>
        btn.textContent?.includes('Archiver le technicien')
      );
      expect(confirmArchiveBtn).toBeTruthy();

      await act(async () => {
        confirmArchiveBtn!.click();
      });

      expect(onUpdateTechnician).toHaveBeenCalledTimes(1);
      expect(onUpdateTechnician).toHaveBeenCalledWith(
        'TECH-01',
        expect.objectContaining({
          id_technician: 'TECH-01',
          is_active: false,
          actif: false,
          statut: 'ARCHIVE',
        })
      );
      expect(onDeleteTechnician).not.toHaveBeenCalled();
      expect(authMockState.removePersonnelAuthAccount).not.toHaveBeenCalled();
      expect(authMockState.upsertPersonnelAuthAccount).not.toHaveBeenCalled();
    });

    it('shows Accès GMAO controls and hides the Field Roster restriction badge for ADMIN in TEAM_FULL', async () => {
      authMockState.user = {
        id: 'admin-1',
        username: 'admin',
        name: 'Administrateur',
        role: ROLES.ADMIN,
      };

      await act(async () => {
        root.render(
          <I18nProvider>
            <UtilisateursView
              technicians={SAMPLE_TECHNICIANS}
              operations={[]}
              zones={SAMPLE_ZONES}
              machines={SAMPLE_MACHINES}
              showToast={vi.fn()}
            />
          </I18nProvider>
        );
      });

      expect(container.querySelector('[data-testid="utilisateurs-field-roster-badge"]')).toBeNull();
      expect(container.textContent).toContain('Accès GMAO');
    });

    it('controls QuickMovementModal technician selector strictly via showFieldRoster independently of showAccountControls', async () => {
      const renderModal = async () => {
        await act(async () => {
          root.render(
            <I18nProvider>
              <QuickMovementModal
                isOpen={true}
                onClose={vi.fn()}
                article={SAMPLE_ARTICLE}
                zones={SAMPLE_ZONES}
                machines={SAMPLE_MACHINES}
                technicians={SAMPLE_TECHNICIANS}
                mouvements={[]}
                onAddMouvement={vi.fn()}
              />
            </I18nProvider>
          );
        });
      };

      // 1) TEAM_FULL with showAccountControls: false, showFieldRoster: true -> picker VISIBLE
      applyWorkspacePreset('TEAM_FULL');
      updateWorkspaceModuleVisibility({ showAccountControls: false });
      await renderModal();
      expect(container.textContent).toContain('Intervenant / Technicien');

      // 2) Default SOLO_EXPERT (showFieldRoster: false) -> picker HIDDEN
      applyWorkspacePreset('SOLO_EXPERT');
      await renderModal();
      expect(container.textContent).not.toContain('Intervenant / Technicien');

      // 3) SOLO_EXPERT with independent showFieldRoster: true -> picker VISIBLE while showAccountControls stays false
      const updated = updateWorkspaceModuleVisibility({ showFieldRoster: true });
      expect(updated.moduleVisibility.showAccountControls).toBe(false);
      await renderModal();
      expect(container.textContent).toContain('Intervenant / Technicien');
    });
  });
});
