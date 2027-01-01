import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  canRoleMutateEntity,
  sanitizeBulkStateForRole,
  resolveEffectiveServerRole,
} from '../../core/security/serverRbacPolicy';
import { AuthService } from '../../core/security/AuthService';
import { LicenseGateService } from '../../core/security/LicenseGateService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { mountAuthRoutes } from '../../server/routes/authRoutes';
import { hashPasswordPBKDF2, signServerSession } from '../../core/security/serverSession';
import { useAppEntityActions } from '../../hooks/useAppEntityActions';
import { ExternalMovementContextSections } from '../../presentation/pages/movements/components/ExternalMovementContextSections';
import { SortieInterneContextSection } from '../../presentation/pages/movements/components/SortieInterneContextSection';
import ZonesView from '../../presentation/pages/referentiel/ZonesView';
import { I18nProvider } from '../../i18n/I18nContext';
import AuthContext from '../../context/AuthContext';
import {
  ZONE_DEPENDENCY_KEYS,
  collectZoneDeleteDependencies,
} from '../../domain/referentiel/zoneDeleteDependencies';

const LICENSE_KEY = 'NX-G1TEST-2026-9999';
const ADMIN_PASS = 'AdminPass2026!';
const TECH_PASS = 'TechPass2026!';
const RESP_PASS = 'RespPass2026!';

function renderHookViaComponent<T>(useFn: () => T): {
  current: () => T;
  unmount: () => void;
} {
  let latest!: T;
  function Harness() {
    latest = useFn();
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  React.act(() => {
    root.render(<Harness />);
  });
  return {
    current: () => latest,
    unmount: () => {
      React.act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe('G1 Referential, Roster, Auth & Cross-Links Hardening (G1-01..G1-05)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('G1-01 — Server/Client RBAC DELETE parity for zones & operations', () => {
    it('blocks RESPONSABLE_MAINTENANCE from hard-deleting zones, operations, and technicians on single-entity and bulk routes', () => {
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'zones', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'operations', 'DELETE').allowed).toBe(
        false
      );
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'technicians', 'DELETE').allowed).toBe(
        false
      );

      // Supervisor can still create/update zones, technicians, and cascade-update operations
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'zones', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'zones', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'operations', 'PUT').allowed).toBe(true);

      // ADMIN retains full DELETE authority
      expect(canRoleMutateEntity('ADMIN', 'zones', 'DELETE').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'operations', 'DELETE').allowed).toBe(true);
      expect(canRoleMutateEntity('ADMIN', 'technicians', 'DELETE').allowed).toBe(true);

      const bulk = sanitizeBulkStateForRole('RESPONSABLE_MAINTENANCE', {
        deletedIdsByEntity: {
          zones: ['Z-01'],
          operations: ['OP-01'],
          technicians: ['TECH-01'],
          preventiveTasks: ['PM-01'],
        },
      });
      expect(bulk.allowed).toBe(true);
      const deleted = bulk.sanitizedState.deletedIdsByEntity as Record<string, unknown>;
      expect(deleted.zones).toBeUndefined();
      expect(deleted.operations).toBeUndefined();
      expect(deleted.technicians).toBeUndefined();
      expect(deleted.preventiveTasks).toEqual(['PM-01']);
    });
  });

  describe('G1-02 — Archived personnel cannot bypass login, refresh, or session verification', () => {
    it('resolves archived dbOperations and archived linked personnelId in authAccounts as ARCHIVED/VIEWER on server', () => {
      const dbUsers: any[] = [];
      const dbTechnicians = [
        { id_technician: 'TECH-01', nom: 'Karim', is_active: false, statut: 'ARCHIVE' },
      ];
      const dbOperations = [
        {
          id_operation: 'RESP-01',
          nom: 'Youssef Resp',
          type: 'RESPONSABLE',
          is_active: false,
          statut: 'ARCHIVE',
        },
      ];
      const dbAuthAccounts = [
        {
          id: 'acct-TECH-01',
          username: 'karim',
          personnelId: 'TECH-01',
          role: 'TECHNICIEN',
          isActive: true,
        },
        {
          id: 'acct-RESP-01',
          username: 'youssef',
          personnelId: 'RESP-01',
          role: 'RESPONSABLE_MAINTENANCE',
          isActive: true,
        },
      ];

      // Archived tech looked up via username in authAccounts
      const resolvedTechByUsername = resolveEffectiveServerRole(
        { 'x-gmao-actor-id': 'karim', 'x-gmao-role': 'TECHNICIEN' },
        dbUsers,
        dbTechnicians,
        dbAuthAccounts,
        dbOperations
      );
      expect(resolvedTechByUsername.identityStatus).toBe('ARCHIVED');
      expect(resolvedTechByUsername.isArchivedActor).toBe(true);
      expect(resolvedTechByUsername.effectiveRole).toBe('VIEWER');

      // Archived operation looked up directly by id_operation
      const resolvedOpDirect = resolveEffectiveServerRole(
        { 'x-gmao-actor-id': 'RESP-01', 'x-gmao-role': 'RESPONSABLE_MAINTENANCE' },
        dbUsers,
        dbTechnicians,
        dbAuthAccounts,
        dbOperations
      );
      expect(resolvedOpDirect.identityStatus).toBe('ARCHIVED');
      expect(resolvedOpDirect.isArchivedActor).toBe(true);
      expect(resolvedOpDirect.effectiveRole).toBe('VIEWER');

      // Archived operation looked up via username in authAccounts
      const resolvedOpByUsername = resolveEffectiveServerRole(
        { 'x-gmao-actor-id': 'youssef', 'x-gmao-role': 'RESPONSABLE_MAINTENANCE' },
        dbUsers,
        dbTechnicians,
        dbAuthAccounts,
        dbOperations
      );
      expect(resolvedOpByUsername.identityStatus).toBe('ARCHIVED');
      expect(resolvedOpByUsername.isArchivedActor).toBe(true);
      expect(resolvedOpByUsername.effectiveRole).toBe('VIEWER');
    });

    it('blocks archived dbState.operations member on /api/gmao/auth/login and /api/gmao/auth/refresh', () => {
      const secret = 'super-strong-test-secret-key-2026';
      const handlers: Record<string, (req: any, res: any) => void> = {};
      const fakeApp = {
        post: (path: string, fn: (req: any, res: any) => void) => {
          handlers[path] = fn;
        },
        get: () => {},
      } as any;

      const dbState: any = {
        users: [],
        technicians: [],
        operations: [
          {
            id_operation: 'RESP-01',
            nom: 'Youssef Resp',
            type: 'RESPONSABLE',
            is_active: false,
            statut: 'ARCHIVE',
          },
        ],
        authAccounts: [
          {
            id: 'acct-RESP-01',
            username: 'youssef',
            personnelId: 'RESP-01',
            role: 'RESPONSABLE_MAINTENANCE',
            name: 'Youssef Resp',
            passwordHash: hashPasswordPBKDF2(RESP_PASS),
            isActive: true,
          },
        ],
      };

      const revokedSessionIds = new Set<string>();
      mountAuthRoutes(fakeApp, {
        dbState,
        isProduction: false,
        getSessionSecretInfo: () => ({
          secret,
          source: 'ENV_SESSION_SECRET',
          missingInProduction: false,
        }),
        sessionStore: {
          revokedSessionIds,
          recordSecurityEvent: vi.fn(),
          registerIssuedSession: vi.fn(),
          revokeSession: (sid: string) => revokedSessionIds.add(sid),
          listActiveSessions: () => [],
          listSecurityEvents: () => [],
        } as any,
        loginThrottleMap: new Map(),
      });

      const makeRes = () => {
        const res = {
          statusCode: 200,
          body: null as any,
          setHeader: vi.fn(),
          status(code: number) {
            this.statusCode = code;
            return this;
          },
          json(payload: any) {
            this.body = payload;
            return this;
          },
        };
        return res;
      };

      // 1. /auth/login must return 403 ACTOR_ARCHIVED even though authAccount.isActive is true
      const loginRes = makeRes();
      handlers['/api/gmao/auth/login'](
        {
          body: { identifier: 'youssef', password: RESP_PASS },
          socket: { remoteAddress: '127.0.0.1' },
        },
        loginRes
      );
      expect(loginRes.statusCode).toBe(403);
      expect(loginRes.body?.code).toBe('ACTOR_ARCHIVED');

      // 2. /auth/refresh for an already-issued token must revoke and return 403 ACTOR_ARCHIVED
      const issued = signServerSession(
        { sub: 'RESP-01', role: 'RESPONSABLE_MAINTENANCE', name: 'Youssef Resp' },
        secret
      );
      const refreshRes = makeRes();
      handlers['/api/gmao/auth/refresh'](
        {
          headers: { 'x-gmao-session': issued.token },
          body: {},
          socket: { remoteAddress: '127.0.0.1' },
        },
        refreshRes
      );
      expect(refreshRes.statusCode).toBe(403);
      expect(refreshRes.body?.code).toBe('ACTOR_ARCHIVED');
      expect(revokedSessionIds.has(issued.payload.sid)).toBe(true);
    });

    it('blocks archived personnel on client AuthService.login, switchSessionToUser, getAvailableAccounts, sync, and revokes active session on disable/delete', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });

      // Provision active technician account
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-01',
        nom: 'Karim Tech',
        username: 'karim',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });

      // Soft-archive TECH-01 in persisted field roster (simulating supervisor archiving without touching authAccounts)
      localStorage.setItem(
        STORAGE_KEYS.TECHNICIANS,
        JSON.stringify([
          { id_technician: 'TECH-01', nom: 'Karim Tech', is_active: false, statut: 'ARCHIVE' },
        ])
      );

      // Login screen listing hides archived personnel when includeInactive=false
      const activeList = auth.getAvailableAccounts(false);
      expect(activeList.some((a) => a.personnelId === 'TECH-01')).toBe(false);

      // Client login is blocked even with valid license key + password
      await expect(auth.login('karim', TECH_PASS, LICENSE_KEY)).rejects.toThrow(
        /désactivé|archivé/i
      );

      // Admin cannot switchSessionToUser into archived personnel
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);
      expect(() => auth.switchSessionToUser('karim')).toThrow(/désactivé|archivé/i);

      // Sync from personnel respects archived status (forces isActive: false)
      auth.syncTechnicianAccountsFromPersonnel([
        { id_technician: 'TECH-01', nom: 'Karim Tech', is_active: false, statut: 'ARCHIVE' },
      ]);
      const allAccounts = auth.getAvailableAccounts(true);
      const syncedTech = allAccounts.find((a) => a.personnelId === 'TECH-01');
      expect(syncedTech?.isActive).toBe(false);

      // Disabling the currently signed-in account immediately logs out
      localStorage.setItem(
        STORAGE_KEYS.TECHNICIANS,
        JSON.stringify([{ id_technician: 'TECH-02', nom: 'Sami Tech', is_active: true }])
      );
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-02',
        nom: 'Sami Tech',
        username: 'sami',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.login('sami', TECH_PASS, LICENSE_KEY);
      expect(auth.getCurrentUser()?.username).toBe('sami');
      auth.toggleAccountActive('sami', false);
      expect(auth.getCurrentUser()).toBeNull();

      // Removing a signed-in personnel auth account immediately logs out
      auth.toggleAccountActive('sami', true);
      await auth.login('sami', TECH_PASS, LICENSE_KEY);
      expect(auth.getCurrentUser()?.username).toBe('sami');
      expect(auth.removePersonnelAuthAccount('TECH-02')).toBe(true);
      expect(auth.getCurrentUser()).toBeNull();
    });
  });

  describe('G1-03 — Client handler RBAC guards & switchSessionToUser privilege escalation guard', () => {
    it('prevents non-ADMIN logged-in session from escalating via AuthService.switchSessionToUser', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-01',
        nom: 'Karim Tech',
        username: 'karim',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });

      await auth.login('karim', TECH_PASS, LICENSE_KEY);
      expect(auth.getCurrentUser()?.role).toBe('TECHNICIEN');
      expect(() => auth.switchSessionToUser('admin')).toThrow(/Administrateur/i);

      // ADMIN can still switch to an active non-archived user
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);
      const switched = auth.switchSessionToUser('karim');
      expect(switched.username).toBe('karim');
    });

    it('blocks unauthorized roles inside handleAddZone, handleUpdateZone, handleDeleteZone, operation CRUD, and workload reassignment', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-01',
        nom: 'Karim Tech',
        username: 'karim',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'RESP-01',
        nom: 'Youssef Resp',
        username: 'youssef',
        role: 'RESPONSABLE_MAINTENANCE',
        plainPassword: RESP_PASS,
        isActive: true,
      });

      const setZones = vi.fn();
      const setOperations = vi.fn();
      const setMachines = vi.fn();
      const showToast = vi.fn();

      const useTestEntityActions = () =>
        useAppEntityActions({
          gmaoState: {
            zones: [{ id_zone: 'Z-01', code_zone: 'Z-01', libelle: 'Atelier A' }],
            setZones,
            operations: [{ id_operation: 'OP-01', nom: 'Ali Op', type: 'OPERATEUR' }],
            setOperations,
            technicians: [
              { id_technician: 'TECH-01', nom: 'Karim Tech', is_active: true },
              { id_technician: 'TECH-02', nom: 'Nabil Tech', is_active: true },
            ],
            setTechnicians: vi.fn(),
            machines: [{ id_machine_registered: 'M-01', technician: 'Karim Tech' }],
            setMachines,
            mouvements: [],
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: [],
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partGroups: [],
            setPartGroups: vi.fn(),
            partTypes: [],
            setPartTypes: vi.fn(),
            partDesignations: [],
            setPartDesignations: vi.fn(),
            preventiveTasks: [],
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: [],
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: [],
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: [],
            setSortieDemands: vi.fn(),
            machineElementsLedger: [],
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast,
          setCurrentTab: vi.fn(),
        });

      const harness = renderHookViaComponent(useTestEntityActions);
      try {
        // Logged in as TECHNICIEN -> all zone/op/reassignment mutations denied
        await auth.login('karim', TECH_PASS, LICENSE_KEY);
        expect(
          harness.current().handleAddZone({ id_zone: 'Z-02', libelle: 'Atelier B' })
        ).toBe(false);
        expect(
          harness.current().handleUpdateZone('Z-01', { id_zone: 'Z-01', libelle: 'Renamed' })
        ).toBe(false);
        expect(harness.current().handleDeleteZone('Z-01')).toBe(false);
        expect(
          harness.current().handleAddOperation({ id_operation: 'OP-02', nom: 'New Op' })
        ).toBe(false);
        expect(
          harness.current().handleUpdateOperation('OP-01', { id_operation: 'OP-01', nom: 'X' })
        ).toBe(false);
        expect(harness.current().handleDeleteOperation('OP-01')).toBe('DENIED');
        expect(
          harness.current().handleReassignTechnicianWorkload({
            sourceTechId: 'TECH-01',
            targetTechId: 'TECH-02',
            includeMachines: true,
          })
        ).toBeNull();
        expect(setZones).not.toHaveBeenCalled();
        expect(setOperations).not.toHaveBeenCalled();
        expect(setMachines).not.toHaveBeenCalled();

        // Logged in as RESPONSABLE_MAINTENANCE -> zone.delete and operations CRUD denied
        await auth.login('youssef', RESP_PASS, LICENSE_KEY);
        expect(harness.current().handleDeleteZone('Z-01')).toBe(false);
        expect(harness.current().handleDeleteOperation('OP-01')).toBe('DENIED');
        expect(setZones).not.toHaveBeenCalled();
        expect(setOperations).not.toHaveBeenCalled();
      } finally {
        harness.unmount();
      }
    });
  });

  describe('G1-04 — Complete zone deletion integrity guard', () => {
    it('blocks zone deletion when referenced by preventiveExecutions, sortieDemands, machineElementsLedger, or correctiveInterventions.zone', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      const scenarios: Array<{ label: string; overrides: Record<string, unknown> }> = [
        {
          label: 'preventiveExecutions',
          overrides: { preventiveExecutions: [{ id: 'EX-1', id_zone: 'Z-01' }] },
        },
        {
          label: 'sortieDemands',
          overrides: { sortieDemands: [{ id: 'SD-1', id_zone: 'Z-01' }] },
        },
        {
          label: 'machineElementsLedger',
          overrides: { machineElementsLedger: [{ id: 'EL-1', id_zone: 'Z-01' }] },
        },
        {
          label: 'correctiveInterventions.zone',
          overrides: { correctiveInterventions: [{ id: 'BT-1', zone: 'Z-01' }] },
        },
      ];

      for (const sc of scenarios) {
        const setZones = vi.fn();
        const showToast = vi.fn();
        const harness = renderHookViaComponent(() =>
          useAppEntityActions({
            gmaoState: {
              zones: [{ id_zone: 'Z-01', code_zone: 'Z-01', libelle: 'Atelier A' }],
              setZones,
              operations: [],
              setOperations: vi.fn(),
              technicians: [],
              setTechnicians: vi.fn(),
              machines: [],
              setMachines: vi.fn(),
              mouvements: [],
              setMouvements: vi.fn(),
              types: [],
              setTypes: vi.fn(),
              rawStock: [],
              setRawStock: vi.fn(),
              designations: [],
              setDesignations: vi.fn(),
              families: [],
              setFamilies: vi.fn(),
              templates: [],
              setTemplates: vi.fn(),
              blueprints: [],
              setBlueprints: vi.fn(),
              warehouseItems: [],
              setWarehouseItems: vi.fn(),
              compGroups: [],
              setCompGroups: vi.fn(),
              compFamilies: [],
              setCompFamilies: vi.fn(),
              compTemplates: [],
              setCompTemplates: vi.fn(),
              partGroups: [],
              setPartGroups: vi.fn(),
              partTypes: [],
              setPartTypes: vi.fn(),
              partDesignations: [],
              setPartDesignations: vi.fn(),
              preventiveTasks: [],
              setPreventiveTasks: vi.fn(),
              preventiveExecutions: [],
              setPreventiveExecutions: vi.fn(),
              correctiveInterventions: [],
              setCorrectiveInterventions: vi.fn(),
              sortiesExterne: [],
              setSortiesExterne: vi.fn(),
              sortieDemands: [],
              setSortieDemands: vi.fn(),
              machineElementsLedger: [],
              setMachineElementsLedger: vi.fn(),
              appendAuditEvent: vi.fn(),
              ...sc.overrides,
            },
            showToast,
            setCurrentTab: vi.fn(),
          })
        );
        try {
          const deleted = harness.current().handleDeleteZone('Z-01');
          expect(deleted, `Expected zone delete blocked for ${sc.label}`).toBe(false);
          expect(setZones).not.toHaveBeenCalled();
          expect(showToast).toHaveBeenCalledWith(
            expect.stringContaining('Suppression refusée'),
            'warning'
          );
        } finally {
          harness.unmount();
        }
      }

      // Clean unreferenced zone deletes successfully for ADMIN
      const setZonesOk = vi.fn();
      const harnessOk = renderHookViaComponent(() =>
        useAppEntityActions({
          gmaoState: {
            zones: [{ id_zone: 'Z-99', code_zone: 'Z-99', libelle: 'Vide' }],
            setZones: setZonesOk,
            operations: [],
            setOperations: vi.fn(),
            technicians: [],
            setTechnicians: vi.fn(),
            machines: [],
            setMachines: vi.fn(),
            mouvements: [],
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: [],
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partGroups: [],
            setPartGroups: vi.fn(),
            partTypes: [],
            setPartTypes: vi.fn(),
            partDesignations: [],
            setPartDesignations: vi.fn(),
            preventiveTasks: [],
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: [],
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: [],
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: [],
            setSortieDemands: vi.fn(),
            machineElementsLedger: [],
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast: vi.fn(),
          setCurrentTab: vi.fn(),
        })
      );
      try {
        expect(harnessOk.current().handleDeleteZone('Z-99')).toBe(true);
        expect(setZonesOk).toHaveBeenCalledTimes(1);
      } finally {
        harnessOk.unmount();
      }
    });
  });

  describe('G1-05 — Archived technicians excluded from movement dropdowns', () => {
    it('excludes archived technicians in ExternalMovementContextSections and SortieInterneContextSection', () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);

      const allTechs = [
        { id_technician: 'TECH-01', nom: 'Actif Karim', is_active: true },
        { id_technician: 'TECH-02', nom: 'Archive Omar', is_active: false, statut: 'ARCHIVE' },
      ];
      const activeOnly = allTechs.filter((t) => t.is_active !== false);

      try {
        // 1. ExternalMovementContextSections (Bon de Sortie Externe)
        React.act(() => {
          root.render(
            <ExternalMovementContextSections
              isBonSortie={true}
              isEntreeExterne={false}
              isCommandeFlow={false}
              form={{ action_id: 'REPARATION_EXTERNE', technicien: '' }}
              setForm={vi.fn()}
              supplierOptions={[]}
              machines={[]}
              activeMachinesList={[]}
              technicians={allTechs}
              activeExternalRepairs={[]}
              handleReceiveRepairReturn={vi.fn()}
            />
          );
        });

        const triggerBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Technicien émetteur')
        );
        expect(triggerBtn).toBeTruthy();
        React.act(() => {
          triggerBtn!.click();
        });
        expect(container.textContent).toContain('Actif Karim');
        expect(container.textContent).not.toContain('Archive Omar');

        // 2. SortieInterneContextSection (USAGE -> technician)
        React.act(() => {
          root.render(
            <SortieInterneContextSection
              form={{
                action_id: 'USAGE',
                usage_type: 'technician',
                technicien: '',
                id_zone: 'Z-01',
              }}
              setForm={vi.fn()}
              zones={[{ id_zone: 'Z-01', libelle: 'Maintenance' }]}
              machines={[]}
              activeMachinesList={[]}
              availableMachines={[]}
              technicians={allTechs}
              availableTechs={activeOnly}
              responsablesList={[]}
              operatorsList={[]}
              currentUsageResponsable={null}
              maintenanceZone={{ id_zone: 'Z-MAINT', libelle: 'Atelier Central' }}
              usageAllowedZones={[]}
              usageAvailableMachines={[]}
              operatorFilteredResponsables={[]}
              getResponsableAllowedZones={() => []}
              getResponsablesForZone={() => []}
              findSupervisorForZone={() => null}
            />
          );
        });

        const techDemandeurBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Sélectionner le Technicien')
        );
        expect(techDemandeurBtn).toBeTruthy();
        React.act(() => {
          techDemandeurBtn!.click();
        });
        expect(container.textContent).toContain('Actif Karim');
        expect(container.textContent).not.toContain('Archive Omar');
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }
    });
  });

  describe('G1-M1 — Immediate portal auth account deactivation on personnel archive', () => {
    it('immediately sets isActive=false on linked authAccounts when archiving technician or operation via handlers without calling manual sync, preserves account record, and is idempotent', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-M1',
        nom: 'Technicien M1',
        username: 'tech.m1',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'OP-M1',
        nom: 'Operateur M1',
        username: 'op.m1',
        role: 'OPERATEUR',
        plainPassword: RESP_PASS,
        isActive: true,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      const syncTechSpy = vi.spyOn(AuthService.prototype, 'syncTechnicianAccountsFromPersonnel');
      const syncOpSpy = vi.spyOn(AuthService.prototype, 'syncOperationAccountsFromPersonnel');

      const setTechnicians = vi.fn();
      const setOperations = vi.fn();
      const harness = renderHookViaComponent(() =>
        useAppEntityActions({
          gmaoState: {
            zones: [],
            setZones: vi.fn(),
            operations: [{ id_operation: 'OP-M1', nom: 'Operateur M1', is_active: true }],
            setOperations,
            technicians: [{ id_technician: 'TECH-M1', nom: 'Technicien M1', is_active: true }],
            setTechnicians,
            machines: [],
            setMachines: vi.fn(),
            mouvements: [
              { id: 'MV-1', technicien: 'Technicien M1', operation: 'Operateur M1' },
            ],
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: [],
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partGroups: [],
            setPartGroups: vi.fn(),
            partTypes: [],
            setPartTypes: vi.fn(),
            partDesignations: [],
            setPartDesignations: vi.fn(),
            preventiveTasks: [],
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: [],
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: [],
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: [],
            setSortieDemands: vi.fn(),
            machineElementsLedger: [],
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast: vi.fn(),
          setCurrentTab: vi.fn(),
        })
      );

      try {
        // 1. Archive technician via handleDeleteTechnician
        const techResult = harness.current().handleDeleteTechnician('TECH-M1');
        expect(techResult).toBe('ARCHIVED');
        expect(syncTechSpy).not.toHaveBeenCalled();

        const techAcctAfter = auth
          .getStoredUsersList()
          .find((u) => u.personnelId === 'TECH-M1');
        expect(techAcctAfter).toBeDefined();
        expect(techAcctAfter?.isActive).toBe(false);

        // Idempotent re-archive leaves account intact with isActive === false
        expect(harness.current().handleDeleteTechnician('TECH-M1')).toBe('ARCHIVED');
        const techAcctAfterSecond = auth
          .getStoredUsersList()
          .find((u) => u.personnelId === 'TECH-M1');
        expect(techAcctAfterSecond).toBeDefined();
        expect(techAcctAfterSecond?.isActive).toBe(false);

        // 2. Archive operation via handleDeleteOperation
        const opResult = harness.current().handleDeleteOperation('OP-M1');
        expect(opResult).toBe('ARCHIVED');
        expect(syncOpSpy).not.toHaveBeenCalled();

        const opAcctAfter = auth
          .getStoredUsersList()
          .find((u) => u.personnelId === 'OP-M1');
        expect(opAcctAfter).toBeDefined();
        expect(opAcctAfter?.isActive).toBe(false);

        // 3. Available accounts visibility: excluded by default, visible with isActive=false for admin view
        expect(auth.getAvailableAccounts(false).some((a) => a.personnelId === 'TECH-M1')).toBe(
          false
        );
        expect(auth.getAvailableAccounts(false).some((a) => a.personnelId === 'OP-M1')).toBe(false);
        const adminAccounts = auth.getAvailableAccounts(true);
        expect(adminAccounts.find((a) => a.personnelId === 'TECH-M1')?.isActive).toBe(false);
        expect(adminAccounts.find((a) => a.personnelId === 'OP-M1')?.isActive).toBe(false);

        // 4. Admin session stays intact while switchSessionToUser & login reject archived/inactive accounts
        expect(auth.getCurrentUser()?.username).toBe('admin');
        expect(() => auth.switchSessionToUser('tech.m1')).toThrow(/désactivé|archivé/i);
        expect(() => auth.switchSessionToUser('op.m1')).toThrow(/désactivé|archivé/i);
        await expect(auth.login('tech.m1', TECH_PASS, LICENSE_KEY)).rejects.toThrow(
          /désactivé|archivé/i
        );
        await expect(auth.login('op.m1', RESP_PASS, LICENSE_KEY)).rejects.toThrow(
          /désactivé|archivé/i
        );
      } finally {
        harness.unmount();
      }
    });

    it('immediately deactivates linked auth account via handleUpdateTechnician archive path and ends active session if archived user is logged in', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-M1-LIVE',
        nom: 'Technicien Live',
        username: 'tech.live',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'RESP-M1',
        nom: 'Responsable M1',
        username: 'resp.m1',
        role: 'RESPONSABLE_MAINTENANCE',
        plainPassword: RESP_PASS,
        isActive: true,
      });

      // 1. RESPONSABLE_MAINTENANCE archives technician via handleUpdateTechnician
      await auth.login('resp.m1', RESP_PASS, LICENSE_KEY);
      const harness = renderHookViaComponent(() =>
        useAppEntityActions({
          gmaoState: {
            zones: [],
            setZones: vi.fn(),
            operations: [],
            setOperations: vi.fn(),
            technicians: [
              { id_technician: 'TECH-M1-LIVE', nom: 'Technicien Live', is_active: true },
            ],
            setTechnicians: vi.fn(),
            machines: [],
            setMachines: vi.fn(),
            mouvements: [],
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: [],
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partGroups: [],
            setPartGroups: vi.fn(),
            partTypes: [],
            setPartTypes: vi.fn(),
            partDesignations: [],
            setPartDesignations: vi.fn(),
            preventiveTasks: [],
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: [],
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: [],
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: [],
            setSortieDemands: vi.fn(),
            machineElementsLedger: [],
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast: vi.fn(),
          setCurrentTab: vi.fn(),
        })
      );

      try {
        harness.current().handleUpdateTechnician('TECH-M1-LIVE', {
          id_technician: 'TECH-M1-LIVE',
          nom: 'Technicien Live',
          is_active: false,
          actif: false,
          statut: 'ARCHIVE',
        });
        const acct = auth
          .getStoredUsersList()
          .find((u) => u.personnelId === 'TECH-M1-LIVE');
        expect(acct).toBeDefined();
        expect(acct?.isActive).toBe(false);
      } finally {
        harness.unmount();
      }

      // 2. If the archived user holds the active session, deactivation immediately terminates it
      auth.toggleAccountActive('TECH-M1-LIVE', true);
      await auth.login('tech.live', TECH_PASS, LICENSE_KEY);
      expect(auth.getCurrentUser()?.username).toBe('tech.live');

      const deactivatedCount = auth.deactivatePersonnelAuthAccounts(['TECH-M1-LIVE']);
      expect(deactivatedCount).toBe(1);
      expect(auth.getCurrentUser()).toBeNull();
      expect(
        auth.getStoredUsersList().find((u) => u.personnelId === 'TECH-M1-LIVE')?.isActive
      ).toBe(false);
    });
  });

  describe('G1-L1 — Shared 10-entity zone delete dependency helper & ZonesView modal parity', () => {
    it('scans all 10 canonical entity keys consistently and matches handleDeleteZone toast message', () => {
      expect(ZONE_DEPENDENCY_KEYS).toEqual([
        'machines',
        'technicians',
        'operations',
        'warehouseItems',
        'correctiveInterventions',
        'preventiveTasks',
        'preventiveExecutions',
        'mouvements',
        'sortieDemands',
        'machineElementsLedger',
      ]);

      const snapshots = {
        zones: [{ id_zone: 'Z-10', code_zone: 'ZONE-10', libelle: 'Zone 10' }],
        machines: [
          { id_machine_registered: 'M-1', id_zone_default: 'Z-10' },
          { id_machine_registered: 'M-ALL', id_zone_default: 'ALL' },
        ],
        technicians: [{ id_technician: 'T-1', id_zone: 'Z-01, ZONE-10' }],
        operations: [{ id_operation: 'O-1', zones: ['Z-10'] }],
        warehouseItems: [{ id: 'W-1', id_zone: 'Z-10' }],
        correctiveInterventions: [{ id: 'BT-1', zone: 'ZONE-10' }],
        preventiveTasks: [{ id: 'PT-1', id_zone: 'Z-10' }],
        preventiveExecutions: [{ id: 'PE-1', id_zone: 'Z-10' }],
        mouvements: [{ id: 'MV-1', id_zone: 'Z-10' }],
        sortieDemands: [
          { id: 'SD-1', id_zone: 'Z-10' },
          { id: 'SD-2', id_zone: 'ZONE-10' },
        ],
        machineElementsLedger: [{ id: 'EL-1', id_zone: 'Z-10' }],
      };

      const report = collectZoneDeleteDependencies('Z-10', snapshots);
      expect(report.isBlocked).toBe(true);
      expect(report.zoneId).toBe('Z-10');
      expect(report.totalCount).toBe(11);
      expect(report.counts).toEqual({
        machines: 1,
        technicians: 1,
        operations: 1,
        warehouseItems: 1,
        correctiveInterventions: 1,
        preventiveTasks: 1,
        preventiveExecutions: 1,
        mouvements: 1,
        sortieDemands: 2,
        machineElementsLedger: 1,
      });
      expect(report.items.map((i) => i.key)).toEqual([...ZONE_DEPENDENCY_KEYS]);

      const showToast = vi.fn();
      const setZones = vi.fn();
      const harness = renderHookViaComponent(() =>
        useAppEntityActions({
          gmaoState: {
            zones: snapshots.zones,
            setZones,
            operations: snapshots.operations,
            setOperations: vi.fn(),
            technicians: snapshots.technicians,
            setTechnicians: vi.fn(),
            machines: snapshots.machines,
            setMachines: vi.fn(),
            mouvements: snapshots.mouvements,
            setMouvements: vi.fn(),
            types: [],
            setTypes: vi.fn(),
            rawStock: [],
            setRawStock: vi.fn(),
            designations: [],
            setDesignations: vi.fn(),
            families: [],
            setFamilies: vi.fn(),
            templates: [],
            setTemplates: vi.fn(),
            blueprints: [],
            setBlueprints: vi.fn(),
            warehouseItems: snapshots.warehouseItems,
            setWarehouseItems: vi.fn(),
            compGroups: [],
            setCompGroups: vi.fn(),
            compFamilies: [],
            setCompFamilies: vi.fn(),
            compTemplates: [],
            setCompTemplates: vi.fn(),
            partGroups: [],
            setPartGroups: vi.fn(),
            partTypes: [],
            setPartTypes: vi.fn(),
            partDesignations: [],
            setPartDesignations: vi.fn(),
            preventiveTasks: snapshots.preventiveTasks,
            setPreventiveTasks: vi.fn(),
            preventiveExecutions: snapshots.preventiveExecutions,
            setPreventiveExecutions: vi.fn(),
            correctiveInterventions: snapshots.correctiveInterventions,
            setCorrectiveInterventions: vi.fn(),
            sortiesExterne: [],
            setSortiesExterne: vi.fn(),
            sortieDemands: snapshots.sortieDemands,
            setSortieDemands: vi.fn(),
            machineElementsLedger: snapshots.machineElementsLedger,
            setMachineElementsLedger: vi.fn(),
            appendAuditEvent: vi.fn(),
          },
          showToast,
          setCurrentTab: vi.fn(),
        })
      );
      try {
        expect(harness.current().handleDeleteZone('Z-10')).toBe(false);
        expect(setZones).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(report.summaryMessage, 'warning');
      } finally {
        harness.unmount();
      }
    });

    it('renders sortieDemands and machineElementsLedger dependencies in ZonesView delete modal and blocks deletion', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      const onDeleteZone = vi.fn();

      try {
        React.act(() => {
          root.render(
            <AuthContext.Provider
              value={{
                user: { id: 'admin', username: 'admin', role: 'ADMIN', name: 'Admin' },
                currentUser: { id: 'admin', username: 'admin', role: 'ADMIN', name: 'Admin' },
              }}
            >
              <I18nProvider>
                <ZonesView
                  zones={[{ id_zone: 'Z-BOM-01', code_zone: 'Z-BOM-01', libelle: 'Atelier BOM' }]}
                  machines={[]}
                  technicians={[]}
                  operations={[]}
                  warehouseItems={[]}
                  correctiveInterventions={[]}
                  preventiveTasks={[]}
                  preventiveExecutions={[]}
                  mouvements={[]}
                  sortieDemands={[
                    { id: 'SD-101', id_zone: 'Z-BOM-01' },
                    { id: 'SD-102', id_zone: 'Z-BOM-01' },
                  ]}
                  machineElementsLedger={[{ id: 'EL-101', id_zone: 'Z-BOM-01' }]}
                  onDeleteZone={onDeleteZone}
                />
              </I18nProvider>
            </AuthContext.Provider>
          );
        });

        // Open delete modal for Z-BOM-01
        const rowDeleteBtn = Array.from(container.querySelectorAll('button')).find((b) =>
          (b.getAttribute('aria-label') || '').toLowerCase().includes('supprimer')
        );
        expect(rowDeleteBtn).toBeTruthy();

        React.act(() => {
          rowDeleteBtn!.click();
        });

        const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
        expect(dialog).toBeTruthy();
        expect(dialog!.textContent).toContain('2 demande(s) de sortie');
        expect(dialog!.textContent).toContain('1 élément(s) BOM');
        expect(dialog!.querySelector('[data-dependency-key="sortieDemands"]')).toBeTruthy();
        expect(dialog!.querySelector('[data-dependency-key="machineElementsLedger"]')).toBeTruthy();

        const confirmDeleteBtn = Array.from(dialog!.querySelectorAll('button')).find((b) =>
          (b.textContent || '').toLowerCase().includes('supprimer')
        );
        expect(confirmDeleteBtn).toBeTruthy();
        expect(confirmDeleteBtn!.hasAttribute('disabled')).toBe(true);

        React.act(() => {
          confirmDeleteBtn!.click();
        });
        expect(onDeleteZone).not.toHaveBeenCalled();
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }
    });
  });

  it('keeps LicenseGateService clean after test suite', () => {
    expect(LicenseGateService.isLicenseActive()).toBe(false);
  });
});
