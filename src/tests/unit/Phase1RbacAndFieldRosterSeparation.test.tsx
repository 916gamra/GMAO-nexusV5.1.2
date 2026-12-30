// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import {
  canRoleMutateEntity,
  sanitizeBulkStateForRole,
  STRICT_ADMIN_ONLY_ENTITIES,
  SUPERVISOR_WRITABLE_ENTITIES,
} from '../../core/security/serverRbacPolicy';
import {
  applyWorkspacePreset,
  normalizeWorkspaceProfile,
  resolveWorkspacePeopleVisibility,
  updateWorkspaceModuleVisibility,
} from '../../core/workspace/workspaceProfile';
import { I18nProvider } from '../../i18n/I18nContext';
import { storageService } from '../../utils/storageService';
import { useAuth } from '../../context/AuthContext';
import UtilisateursView from '../../presentation/pages/utilisateurs/UtilisateursView';
import QuickMovementModal from '../../presentation/pages/warehouse/QuickMovementModal';
import AddMachineModal from '../../presentation/pages/machines/AddMachineModal';

vi.mock('../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockedUseAuth = vi.mocked(useAuth);

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => {
    root.render(<I18nProvider>{ui}</I18nProvider>);
  });
}

describe('Phase 1 — RBAC Drift Closure & Field Roster vs Auth Accounts Separation', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.clearCache();
    applyWorkspacePreset('TEAM_FULL');
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  describe('1. AuthorizationService & serverRbacPolicy Parity Matrix', () => {
    it('grants RESPONSABLE_MAINTENANCE Field Roster permissions while denying Auth Accounts, Settings, hard-delete, currencyConfig, and replaceAll', () => {
      const respUser = { id: 'RESP-01', role: 'RESPONSABLE_MAINTENANCE' };

      // UI RBAC permissions
      expect(AuthorizationService.hasPermission(respUser, 'personnel.roster.view')).toBe(true);
      expect(AuthorizationService.hasPermission(respUser, 'personnel.roster.manage')).toBe(true);
      expect(AuthorizationService.hasPermission(respUser, 'users.manage')).toBe(false);
      expect(AuthorizationService.hasPermission(respUser, 'user.create')).toBe(false);
      expect(AuthorizationService.hasPermission(respUser, 'user.edit')).toBe(false);
      expect(AuthorizationService.hasPermission(respUser, 'user.delete')).toBe(false);
      expect(AuthorizationService.hasPermission(respUser, 'settings.manage')).toBe(false);
      expect(AuthorizationService.hasPermission(respUser, 'settings.restore')).toBe(false);

      // Server single-entity rules
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('currencyConfig')).toBe(true);
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('authAccounts')).toBe(true);
      expect(STRICT_ADMIN_ONLY_ENTITIES.has('users')).toBe(true);
      expect(SUPERVISOR_WRITABLE_ENTITIES.has('technicians')).toBe(true);

      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'authAccounts', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'users', 'PUT').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'currencyConfig', 'POST').allowed).toBe(false);

      // Server bulk state: replaceAll strictly denied for non-ADMIN
      const replaceResult = sanitizeBulkStateForRole('RESPONSABLE_MAINTENANCE', {
        replaceAll: true,
        technicians: [{ id_technician: 'TECH-01', nom: 'Karim' }],
      });
      expect(replaceResult.allowed).toBe(false);

      // Server bulk state: technicians allowed, strict-admin entities + technician deletions stripped
      const normalBulk = sanitizeBulkStateForRole('RESPONSABLE_MAINTENANCE', {
        technicians: [{ id_technician: 'TECH-01', nom: 'Karim', is_active: false }],
        users: [{ id: 'U1', role: 'ADMIN' }],
        authAccounts: [{ id: 'A1', role: 'ADMIN' }],
        currencyConfig: { activeCurrencyCode: 'EUR' },
        deletedIdsByEntity: {
          technicians: ['TECH-99'],
          operations: ['OP-01'],
          users: ['U1'],
          zones: ['Z-01'],
          preventiveTasks: ['PM-01'],
        },
      });
      expect(normalBulk.allowed).toBe(true);
      expect(normalBulk.sanitizedState.technicians).toHaveLength(1);
      expect(normalBulk.sanitizedState.users).toBeUndefined();
      expect(normalBulk.sanitizedState.authAccounts).toBeUndefined();
      expect(normalBulk.sanitizedState.currencyConfig).toBeUndefined();
      expect(normalBulk.strippedKeys).toEqual(
        expect.arrayContaining(['users', 'authAccounts', 'currencyConfig'])
      );
      expect(
        (normalBulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>).technicians
      ).toBeUndefined();
      expect(
        (normalBulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>).operations
      ).toBeUndefined();
      expect(
        (normalBulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>).users
      ).toBeUndefined();
      expect(
        (normalBulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>).zones
      ).toBeUndefined();
      expect(
        (normalBulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>).preventiveTasks
      ).toEqual(['PM-01']);
    });

    it('grants ADMIN full roster, accounts, currencyConfig, hard-delete, and replaceAll authority', () => {
      const adminUser = { id: 'ADMIN-01', role: 'ADMIN' };
      expect(AuthorizationService.hasPermission(adminUser, 'personnel.roster.view')).toBe(true);
      expect(AuthorizationService.hasPermission(adminUser, 'personnel.roster.manage')).toBe(true);
      expect(AuthorizationService.hasPermission(adminUser, 'users.manage')).toBe(true);
      expect(AuthorizationService.hasPermission(adminUser, 'settings.restore')).toBe(true);

      expect(canRoleMutateEntity('ADMIN', 'technicians', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'technicians', 'DELETE').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'authAccounts', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'currencyConfig', 'POST').allowed).toBe(true);

      const replaceResult = sanitizeBulkStateForRole('ADMIN', {
        replaceAll: true,
        technicians: [],
        currencyConfig: { activeCurrencyCode: 'MAD' },
      });
      expect(replaceResult.allowed).toBe(true);
      expect(replaceResult.sanitizedState.replaceAll).toBe(true);
      expect(replaceResult.sanitizedState.currencyConfig).toEqual({ activeCurrencyCode: 'MAD' });
    });

    it('denies TECHNICIEN and VIEWER from Field Roster management and server technician mutations', () => {
      for (const role of ['TECHNICIEN', 'VIEWER'] as const) {
        const actor = { id: `${role}-1`, role };
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.view')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'personnel.roster.manage')).toBe(false);
        expect(AuthorizationService.hasPermission(actor, 'users.manage')).toBe(false);

        expect(canRoleMutateEntity(role, 'technicians', 'POST').allowed).toBe(false);
        expect(canRoleMutateEntity(role, 'technicians', 'PUT').allowed).toBe(false);
        expect(canRoleMutateEntity(role, 'technicians', 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity(role, 'currencyConfig', 'POST').allowed).toBe(false);

        const bulk = sanitizeBulkStateForRole(role, {
          technicians: [{ id_technician: 'TECH-01', nom: 'Tamper' }],
        });
        if (role === 'VIEWER') {
          expect(bulk.allowed).toBe(false);
        } else {
          expect(bulk.sanitizedState.technicians).toBeUndefined();
          expect(bulk.strippedKeys).toContain('technicians');
        }
      }
    });
  });

  describe('2. Workspace Flags Separation (showAccountControls vs showFieldRoster)', () => {
    it('keeps showFieldRoster=true in SOLO_EXPERT while hiding showAccountControls and syncing legacy showTeamManagement', () => {
      const solo = applyWorkspacePreset('SOLO_EXPERT');
      expect(solo.ok).toBe(true);
      expect(solo.profile.moduleVisibility.showAccountControls).toBe(false);
      expect(solo.profile.moduleVisibility.showTeamManagement).toBe(false);
      expect(solo.profile.moduleVisibility.showFieldRoster).toBe(true);

      // Legacy serialized payload with only showTeamManagement=false still resolves showFieldRoster=true
      const migrated = normalizeWorkspaceProfile({
        preset: 'TEAM_FULL',
        governanceMode: 'TEAM_MAKER_CHECKER',
        moduleVisibility: {
          showFinance: true,
          showStockInventory: true,
          showBlueprintsInPrimaryNav: true,
          showTeamManagement: false,
        },
      });
      expect(migrated.moduleVisibility.showAccountControls).toBe(false);
      expect(migrated.moduleVisibility.showTeamManagement).toBe(false);
      expect(migrated.moduleVisibility.showFieldRoster).toBe(true);
      expect(resolveWorkspacePeopleVisibility(migrated)).toEqual({
        showAccountControls: false,
        showFieldRoster: true,
      });

      // Toggling showAccountControls=false never disables showFieldRoster
      applyWorkspacePreset('TEAM_FULL');
      const updated = updateWorkspaceModuleVisibility({ showAccountControls: false });
      expect(updated.moduleVisibility.showAccountControls).toBe(false);
      expect(updated.moduleVisibility.showTeamManagement).toBe(false);
      expect(updated.moduleVisibility.showFieldRoster).toBe(true);
    });

    it('keeps technician pickers rendered in QuickMovementModal and AddMachineModal when showAccountControls=false & showFieldRoster=true', () => {
      applyWorkspacePreset('TEAM_FULL');
      updateWorkspaceModuleVisibility({ showAccountControls: false, showFieldRoster: true });

      const technicians = [{ id_technician: 'TECH-01', id: 'TECH-01', nom: 'Youssef Terrain', is_active: true }];
      const zones = [{ id_zone: 'Z-01', libelle: 'Atelier Nord' }];
      const machines = [{ id_machine_registered: 'M-01', designation: 'Presse 01', id_zone_default: 'Z-01', status: 'ACTIVE' }];

      render(
        <QuickMovementModal
          isOpen={true}
          onClose={vi.fn()}
          article={{ id_warehouse_item: 'PDR-01', designation: 'Courroie', stockActuel: 5 }}
          zones={zones}
          machines={machines}
          technicians={technicians}
          mouvements={[]}
          onAddMouvement={vi.fn()}
        />
      );
      expect(container.textContent).toContain('Youssef Terrain');

      render(
        <AddMachineModal
          isOpen={true}
          onClose={vi.fn()}
          families={[{ id_family: 'FAM-1', libelle: 'Presses' }]}
          templates={[{ id_templates: 'TPL-1', id_family: 'FAM-1', libelle: 'Presse 50T' }]}
          blueprints={[]}
          zones={zones}
          technicians={technicians}
          machines={machines}
          onAddMachine={vi.fn()}
        />
      );
      // Switch to Classic mode if Wizard is enabled so Step 3 (Technicien) is mounted
      const classicBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Mode Classique')
      );
      if (classicBtn) {
        act(() => {
          classicBtn.click();
        });
      }
      const techField = container.querySelector('[data-testid="add-machine-technician-field"]');
      expect(techField).not.toBeNull();
      // Never silently pre-assigns the first technician on modal open
      expect(techField?.textContent).toContain('Non assigné');
      const techSelectTrigger = techField?.querySelector('button[aria-haspopup], button:not([title])') as HTMLButtonElement | null;
      const dropdownTriggers = Array.from(techField?.querySelectorAll('button') || []).filter(
        (b) => !b.textContent?.includes('Nouveau')
      );
      const triggerBtn = (dropdownTriggers[0] || techSelectTrigger) as HTMLButtonElement | null;
      expect(triggerBtn).not.toBeNull();
      act(() => {
        triggerBtn?.click();
      });
      expect(document.body.textContent).toContain('Youssef Terrain');
    });
  });

  describe('3. UtilisateursView Surgical Split (Field Roster vs Comptes & Accès RBAC)', () => {
    const sampleTechnicians = [
      { id_technician: 'TECH-01', nom: 'Samir Elec', id_zone: 'Z-01', specialite: 'Électricité', is_active: true },
    ];
    const sampleZones = [{ id_zone: 'Z-01', libelle: 'Atelier Nord' }];

    it('allows RESPONSABLE_MAINTENANCE to manage & soft-archive Field Roster technicians without exposing RBAC accounts or touching authAccounts', async () => {
      const onUpdateTechnician = vi.fn();
      const onDeleteTechnician = vi.fn();
      const upsertPersonnelAuthAccount = vi.fn();
      const toggleAccountActive = vi.fn();
      const removePersonnelAuthAccount = vi.fn();

      mockedUseAuth.mockReturnValue({
        user: { id: 'RESP-01', name: 'Chef Maintenance', role: 'RESPONSABLE_MAINTENANCE' },
        accounts: [],
        getAccountForPersonnel: () => null,
        upsertPersonnelAuthAccount,
        toggleAccountActive,
        removePersonnelAuthAccount,
      } as any);

      applyWorkspacePreset('TEAM_FULL');
      await act(async () => {
        root.render(
          <I18nProvider>
            <UtilisateursView
              technicians={sampleTechnicians}
              operations={[]}
              zones={sampleZones}
              machines={[]}
              onUpdateTechnician={onUpdateTechnician}
              onDeleteTechnician={onDeleteTechnician}
              showToast={vi.fn()}
            />
          </I18nProvider>
        );
        await new Promise((r) => setTimeout(r, 20));
      });

      // Section 1 (Field Roster) present, Section 2 (RBAC Accounts) completely absent
      expect(container.querySelector('[data-testid="utilisateurs-field-roster-section"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="utilisateurs-rbac-accounts-section"]')).toBeNull();
      expect(container.textContent).not.toContain('Comptes & accès RBAC');
      expect(container.textContent).not.toContain('Activer accès');

      // Archive button triggers soft-archive via onUpdateTechnician, NEVER hard-delete or authAccount removal
      const archiveBtn = container.querySelector(
        'button[title="Archiver le technicien (sans suppression définitive)"]'
      ) as HTMLButtonElement | null;
      expect(archiveBtn).not.toBeNull();

      await act(async () => {
        archiveBtn!.click();
      });

      let confirmArchiveBtn: HTMLButtonElement | undefined;
      for (let attempt = 0; attempt < 40; attempt += 1) {
        confirmArchiveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          /Archiver le technicien/i.test(b.textContent || '')
        );
        if (confirmArchiveBtn) break;
        await act(async () => {
          await new Promise((r) => setTimeout(r, 25));
        });
      }
      expect(confirmArchiveBtn).toBeDefined();

      act(() => {
        confirmArchiveBtn!.click();
      });

      expect(onUpdateTechnician).toHaveBeenCalledTimes(1);
      expect(onUpdateTechnician.mock.calls[0][0]).toBe('TECH-01');
      expect(onUpdateTechnician.mock.calls[0][1]).toMatchObject({
        is_active: false,
        actif: false,
        statut: 'ARCHIVE',
      });
      expect(onDeleteTechnician).not.toHaveBeenCalled();
      expect(upsertPersonnelAuthAccount).not.toHaveBeenCalled();
      expect(toggleAccountActive).not.toHaveBeenCalled();
      expect(removePersonnelAuthAccount).not.toHaveBeenCalled();
    });

    it('renders BOTH sections for ADMIN in TEAM_FULL and hides RBAC Accounts section in SOLO_EXPERT', () => {
      mockedUseAuth.mockReturnValue({
        user: { id: 'ADMIN-01', name: 'Administrateur', role: 'ADMIN' },
        accounts: [{ id: 'TECH-01', username: 'samir', role: 'TECHNICIEN', isActive: true, hasPassword: true }],
        getAccountForPersonnel: (id: string) =>
          id === 'TECH-01'
            ? { id: 'TECH-01', username: 'samir', role: 'TECHNICIEN', isActive: true, hasPassword: true }
            : null,
        upsertPersonnelAuthAccount: vi.fn(),
        toggleAccountActive: vi.fn(),
        removePersonnelAuthAccount: vi.fn(),
      } as any);

      applyWorkspacePreset('TEAM_FULL');
      render(
        <UtilisateursView
          technicians={sampleTechnicians}
          operations={[]}
          zones={sampleZones}
          machines={[]}
        />
      );
      expect(container.querySelector('[data-testid="utilisateurs-field-roster-section"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="utilisateurs-rbac-accounts-section"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="utilisateurs-solo-expert-badge"]')).toBeNull();

      act(() => {
        applyWorkspacePreset('SOLO_EXPERT');
      });
      render(
        <UtilisateursView
          technicians={sampleTechnicians}
          operations={[]}
          zones={sampleZones}
          machines={[]}
        />
      );
      expect(container.querySelector('[data-testid="utilisateurs-field-roster-section"]')).not.toBeNull();
      expect(container.querySelector('[data-testid="utilisateurs-rbac-accounts-section"]')).toBeNull();
      expect(container.querySelector('[data-testid="utilisateurs-solo-expert-badge"]')).not.toBeNull();
    });
  });
});
