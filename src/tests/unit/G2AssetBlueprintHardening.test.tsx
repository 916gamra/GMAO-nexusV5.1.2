import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAppComplexHandlers as createComplexHandlers } from '../../hooks/useAppComplexHandlers';
import { useAppEntityActions as createEntityActions } from '../../hooks/useAppEntityActions';
import { canRoleMutateEntity } from '../../core/security/serverRbacPolicy';
import { AuthService } from '../../core/security/AuthService';
import { dataIntegrityService } from '../../services/dataIntegrityService';
import { useGmaoStore } from '../../store/useGmaoStore';
import { I18nProvider } from '../../i18n/I18nContext';
import AuthContext from '../../context/AuthContext';
import FamilyView from '../../presentation/pages/machines/FamilyView';
import SupervisoryMobileCockpit from '../../presentation/components/shell/mobile/SupervisoryMobileCockpit';

const mockAdminAuth = {
  user: {
    id: 'ADMIN-01',
    username: 'admin',
    name: 'Admin Test',
    role: 'ADMIN',
  },
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  hasPermission: () => true,
  can: () => true,
} as any;

function withAdminProviders(node: React.ReactNode) {
  return (
    <I18nProvider>
      <AuthContext.Provider value={mockAdminAuth}>{node}</AuthContext.Provider>
    </I18nProvider>
  );
}

function makeSetter<T>(initial: T) {
  let state = initial;
  const setter = (updater: T | ((prev: T) => T)) => {
    state = typeof updater === 'function' ? (updater as (prev: T) => T)(state) : updater;
  };
  return {
    get: () => state,
    set: setter,
  };
}

function buildBaseContext(overrides: Record<string, any> = {}) {
  const machinesBox = makeSetter(overrides.machines ?? []);
  const familiesBox = makeSetter(overrides.families ?? []);
  const templatesBox = makeSetter(overrides.templates ?? []);
  const blueprintsBox = makeSetter(overrides.blueprints ?? []);
  const preventiveTasksBox = makeSetter(overrides.preventiveTasks ?? []);
  const meterReadingsBox = makeSetter(overrides.meterReadings ?? []);
  const machineDocumentsBox = makeSetter(overrides.machineDocuments ?? []);
  const techniciansBox = makeSetter(overrides.technicians ?? []);
  const audits: any[] = [];
  const toasts: Array<{ msg: string; type?: string }> = [];

  const gmaoState: any = {
    zones: overrides.zones ?? [{ id_zone: 'Z-01', libelle: 'Atelier A' }],
    setZones: () => {},
    operations: [],
    setOperations: () => {},
    get technicians() {
      return techniciansBox.get();
    },
    setTechnicians: techniciansBox.set,
    get machines() {
      return machinesBox.get();
    },
    setMachines: machinesBox.set,
    mouvements: overrides.mouvements ?? [],
    setMouvements: () => {},
    types: [],
    setTypes: () => {},
    rawStock: [],
    setRawStock: () => {},
    designations: [],
    setDesignations: () => {},
    get families() {
      return familiesBox.get();
    },
    setFamilies: familiesBox.set,
    get templates() {
      return templatesBox.get();
    },
    setTemplates: templatesBox.set,
    get blueprints() {
      return blueprintsBox.get();
    },
    setBlueprints: blueprintsBox.set,
    compGroups: [],
    setCompGroups: () => {},
    compFamilies: [],
    setCompFamilies: () => {},
    compTemplates: [],
    setCompTemplates: () => {},
    partGroups: [],
    setPartGroups: () => {},
    partTypes: [],
    setPartTypes: () => {},
    partDesignations: [],
    setPartDesignations: () => {},
    warehouseItems: overrides.warehouseItems ?? [],
    setWarehouseItems: () => {},
    sortiesExterne: overrides.sortiesExterne ?? [],
    setSortiesExterne: () => {},
    sortieDemands: overrides.sortieDemands ?? [],
    setSortieDemands: () => {},
    replenishmentOrders: [],
    get preventiveTasks() {
      return preventiveTasksBox.get();
    },
    setPreventiveTasks: preventiveTasksBox.set,
    preventiveExecutions: overrides.preventiveExecutions ?? [],
    setPreventiveExecutions: () => {},
    get meterReadings() {
      return meterReadingsBox.get();
    },
    setMeterReadings: meterReadingsBox.set,
    get machineDocuments() {
      return machineDocumentsBox.get();
    },
    setMachineDocuments: machineDocumentsBox.set,
    correctiveInterventions: overrides.correctiveInterventions ?? [],
    setCorrectiveInterventions: () => {},
    machineElementsLedger: overrides.machineElementsLedger ?? [],
    setMachineElementsLedger: () => {},
    appendAuditEvent: (ev: any) => audits.push(ev),
  };

  return {
    machinesBox,
    familiesBox,
    templatesBox,
    blueprintsBox,
    preventiveTasksBox,
    meterReadingsBox,
    machineDocumentsBox,
    techniciansBox,
    audits,
    toasts,
    gmaoState,
    getActions: () =>
      createEntityActions({
        gmaoState,
        showToast: (msg: string, type?: string) => toasts.push({ msg, type }),
        setCurrentTab: () => {},
      }),
    getComplexHandlers: () =>
      createComplexHandlers({
        ...gmaoState,
        machines: machinesBox.get(),
        families: familiesBox.get(),
        templates: templatesBox.get(),
        blueprints: blueprintsBox.get(),
        preventiveTasks: preventiveTasksBox.get(),
        meterReadings: meterReadingsBox.get(),
        machineDocuments: machineDocumentsBox.get(),
        technicians: techniciansBox.get(),
        showToast: (msg: string, type?: string) => toasts.push({ msg, type }),
        setCurrentTab: () => {},
      }),
  };
}

describe('G2 — Asset, Hierarchy, Family, Template & Blueprint Hardening', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('G2-01 — Server & Client RBAC parity for Machines, Families, Templates & Blueprints', () => {
    it('enforces server RBAC parity across ASSET_CATALOG_ENTITIES and machines HTTP methods', () => {
      for (const entity of ['families', 'templates', 'blueprints', 'machineDocuments', 'generalSystemTypes']) {
        // TECHNICIEN, OPERATEUR, RESPONSABLE_MAGASIN cannot mutate asset catalog entities
        for (const role of ['TECHNICIEN', 'OPERATEUR', 'RESPONSABLE_MAGASIN']) {
          expect(canRoleMutateEntity(role, entity, 'POST').allowed).toBe(false);
          expect(canRoleMutateEntity(role, entity, 'PUT').allowed).toBe(false);
          expect(canRoleMutateEntity(role, entity, 'DELETE').allowed).toBe(false);
        }
        // RESPONSABLE_MAINTENANCE can POST/PUT but cannot hard-DELETE
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'POST').allowed).toBe(true);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'PUT').allowed).toBe(true);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'DELETE').allowed).toBe(false);
        // ADMIN has full access
        expect(canRoleMutateEntity('ADMIN', entity, 'DELETE').allowed).toBe(true);
      }

      // Machines: POST/DELETE blocked for non-supervisors; DELETE ADMIN-only
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'machines', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'machines', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', 'machines', 'DELETE').allowed).toBe(false);
      expect(canRoleMutateEntity('ADMIN', 'machines', 'DELETE').allowed).toBe(true);

      expect(canRoleMutateEntity('TECHNICIEN', 'machines', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('TECHNICIEN', 'machines', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('TECHNICIEN', 'machines', 'DELETE').allowed).toBe(false);

      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'machines', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'machines', 'DELETE').allowed).toBe(false);
    });

    it('blocks unauthorized authenticated users on client Machine / Family / Template / Blueprint handlers', async () => {
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-tech',
        username: 'tech1',
        role: 'TECHNICIEN',
        name: 'Karim',
      } as any);

      const ctx = buildBaseContext({
        machines: [{ id_machine_registered: 'MCH-01', designation: 'Presse 1', status: 'En Service' }],
        families: [{ id_family: 'FAM-01', libelle: 'Presses' }],
        templates: [{ id_templates: 'TPL-01', id_family: 'FAM-01', libelle: 'P100' }],
        blueprints: [{ id_blueprint: 'BPT-01', id_family: 'FAM-01', id_templates: 'TPL-01', libelle: 'Plan 1' }],
      });
      const actions = ctx.getActions();

      expect(await actions.handleAddMachine({ id_machine_registered: 'MCH-02', designation: 'P2' })).toBe(false);
      expect(actions.handleUpdateMachine('MCH-01', { id_machine_registered: 'MCH-01', designation: 'Hacked' })).toBe(false);
      expect(actions.handleDeleteMachine('MCH-01')).toBe(false);
      expect(actions.handleAddFamily({ id_family: 'FAM-02', libelle: 'CNC' })).toBe(false);
      expect(actions.handleUpdateFamily('FAM-01', { id_family: 'FAM-01', libelle: 'Hacked' })).toBe(false);
      expect(actions.handleDeleteFamily('FAM-01')).toBe(false);
      expect(actions.handleAddTemplate({ id_templates: 'TPL-02', id_family: 'FAM-01', libelle: 'P200' })).toBe(false);
      expect(actions.handleUpdateTemplate('TPL-01', { id_templates: 'TPL-01', libelle: 'Hacked' })).toBe(false);
      expect(actions.handleDeleteTemplate('TPL-01')).toBe(false);
      expect(actions.handleAddBlueprint({ id_blueprint: 'BPT-02', libelle: 'New' })).toBe(false);
      expect(actions.handleUpdateBlueprint('BPT-01', { libelle: 'Hacked' })).toBe(false);
      expect(actions.handleDeleteBlueprint('BPT-01')).toBe(false);

      expect(ctx.machinesBox.get()).toHaveLength(1);
      expect(ctx.machinesBox.get()[0].designation).toBe('Presse 1');
      expect(ctx.familiesBox.get()).toHaveLength(1);
      expect(ctx.templatesBox.get()).toHaveLength(1);
      expect(ctx.blueprintsBox.get()).toHaveLength(1);
    });

    it('blocks RESPONSABLE_MAINTENANCE from hard-deleting machines/families/templates/blueprints while allowing edit', () => {
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-resp',
        username: 'resp1',
        role: 'RESPONSABLE_MAINTENANCE',
        name: 'Resp',
      } as any);

      const ctx = buildBaseContext({
        machines: [{ id_machine_registered: 'MCH-01', designation: 'Presse 1', status: 'En Service' }],
        families: [{ id_family: 'FAM-FREE', libelle: 'Libre' }],
        templates: [{ id_templates: 'TPL-FREE', id_family: 'FAM-FREE', libelle: 'Libre' }],
        blueprints: [{ id_blueprint: 'BPT-FREE', libelle: 'Libre' }],
      });
      const actions = ctx.getActions();

      expect(actions.handleDeleteMachine('MCH-01')).toBe(false);
      expect(actions.handleDeleteFamily('FAM-FREE')).toBe(false);
      expect(actions.handleDeleteTemplate('TPL-FREE')).toBe(false);
      expect(actions.handleDeleteBlueprint('BPT-FREE')).toBe(false);

      expect(actions.handleUpdateMachine('MCH-01', { id_machine_registered: 'MCH-01', designation: 'Presse 1 Modifiée' })).toBe(true);
      expect(ctx.machinesBox.get()[0].designation).toBe('Presse 1 Modifiée');
    });
  });

  describe('G2-02 — Machine Rename Collision, Hierarchy Cycle & Archived Parent Guards', () => {
    it('rejects duplicate code collision on handleUpdateMachine rename', () => {
      const ctx = buildBaseContext({
        machines: [
          { id_machine_registered: 'MCH-01', designation: 'Machine 1', status: 'En Service' },
          { id_machine_registered: 'MCH-02', designation: 'Machine 2', status: 'En Service' },
        ],
      });

      const res = ctx.getComplexHandlers().handleUpdateMachine('MCH-01', {
        id_machine_registered: 'mch-02',
        designation: 'Machine 1 Renamed',
      });
      expect(res).toBe(false);
      expect(ctx.machinesBox.get().map((m: any) => m.id_machine_registered)).toEqual(['MCH-01', 'MCH-02']);
    });

    it('rejects self-parenting, hierarchy cycles, and archived parent attachment in handleUpdateMachine & handleAddMachine', async () => {
      const ctx = buildBaseContext({
        machines: [
          { id_machine_registered: 'LINE-A', designation: 'Ligne A', asset_level: 'LINE', status: 'En Service', parent_id: null },
          { id_machine_registered: 'MCH-B', designation: 'Machine B', asset_level: 'MACHINE', status: 'En Service', parent_id: 'LINE-A' },
          { id_machine_registered: 'LINE-OLD', designation: 'Ligne Archivée', asset_level: 'LINE', status: 'ARCHIVEE', is_active: false },
        ],
      });
      const handlers = ctx.getComplexHandlers();

      // Cycle: LINE-A -> MCH-B (where MCH-B -> LINE-A)
      expect(
        handlers.handleUpdateMachine('LINE-A', {
          ...ctx.machinesBox.get()[0],
          parent_id: 'MCH-B',
        })
      ).toBe(false);

      // Self-parenting
      expect(
        handlers.handleUpdateMachine('MCH-B', {
          ...ctx.machinesBox.get()[1],
          parent_id: 'MCH-B',
        })
      ).toBe(false);

      // Archived parent on update
      expect(
        handlers.handleUpdateMachine('MCH-B', {
          ...ctx.machinesBox.get()[1],
          parent_id: 'LINE-OLD',
        })
      ).toBe(false);

      // Archived parent on create
      expect(
        await handlers.handleAddMachine({
          id_machine_registered: 'MCH-NEW',
          designation: 'Nouvelle Machine',
          parent_id: 'LINE-OLD',
        })
      ).toBe(false);

      // Empty designation on create
      expect(
        await handlers.handleAddMachine({
          id_machine_registered: 'MCH-EMPTY',
          designation: '   ',
        })
      ).toBe(false);
    });
  });

  describe('G2-03 — Safe Archive Protection for meterReadings, machineDocuments & Archived Children', () => {
    it('soft-archives instead of hard-deleting when a machine has meterReadings or machineDocuments', () => {
      const deps = dataIntegrityService.getMachineDependencies('MCH-METER', {
        meterReadings: [{ id: 'MR-1', machineId: 'MCH-METER' }],
        machineDocuments: [{ id: 'DOC-1', machineCode: 'MCH-METER' }],
      });
      expect(deps.meterReadingsCount).toBe(1);
      expect(deps.documentsCount).toBe(1);
      expect(deps.canHardDelete).toBe(false);

      const ctx = buildBaseContext({
        machines: [{ id_machine_registered: 'MCH-METER', designation: 'Compresseur', status: 'En Service', is_active: true }],
        meterReadings: [{ id: 'MR-1', machineId: 'MCH-METER', valeur: 120 }],
      });
      const outcome = ctx.getComplexHandlers().handleDeleteMachine('MCH-METER');
      expect(outcome).toBe('ARCHIVED');
      expect(ctx.machinesBox.get()).toHaveLength(1);
      expect(ctx.machinesBox.get()[0].status).toBe('ARCHIVEE');
    });

    it('soft-archives a parent LINE that still has archived child references', () => {
      const ctx = buildBaseContext({
        machines: [
          { id_machine_registered: 'LINE-P', designation: 'Ligne Parent', asset_level: 'LINE', status: 'En Service', is_active: true },
          { id_machine_registered: 'MCH-ARCH', designation: 'Enfant Archivé', asset_level: 'MACHINE', parent_id: 'LINE-P', status: 'ARCHIVEE', is_active: false },
        ],
      });
      const outcome = ctx.getComplexHandlers().handleDeleteMachine('LINE-P');
      expect(outcome).toBe('ARCHIVED');
      expect(ctx.machinesBox.get().find((m: any) => m.id_machine_registered === 'LINE-P')?.status).toBe('ARCHIVEE');
    });
  });

  describe('G2-04 — Family / Template / Blueprint Collision, Case-Insensitive Delete & Tier-3 Purity', () => {
    it('blocks Family/Template rename collisions and case-insensitive referenced deletions', () => {
      const ctx = buildBaseContext({
        families: [
          { id_family: 'FAM-01', libelle: 'Presses' },
          { id_family: 'FAM-02', libelle: 'CNC' },
        ],
        templates: [
          { id_templates: 'TPL-01', id_family: 'fam-01', libelle: 'P100' },
          { id_templates: 'TPL-02', id_family: 'FAM-02', libelle: 'CNC-5X' },
        ],
        machines: [
          { id_machine_registered: 'MCH-01', id_family: 'FAM-01', id_template: 'tpl-01', status: 'En Service' },
        ],
      });
      const handlers = ctx.getComplexHandlers();

      // Family rename collision
      expect(handlers.handleUpdateFamily('FAM-01', { id_family: 'fam-02', libelle: 'Collision' })).toBe(false);
      // Case-insensitive delete protection on Family referenced via lowercase 'fam-01'
      expect(handlers.handleDeleteFamily('FAM-01')).toBe(false);

      // Template rename collision
      expect(handlers.handleUpdateTemplate('TPL-01', { id_templates: 'tpl-02', libelle: 'Collision' })).toBe(false);
      // Case-insensitive delete protection on Template referenced via lowercase id_template 'tpl-01'
      expect(handlers.handleDeleteTemplate('TPL-01')).toBe(false);
    });

    it('strips physical Zone/Technician fields from Blueprints, blocks rename collision, and cascades Blueprint rename to machines & PM tasks', () => {
      const ctx = buildBaseContext({
        blueprints: [
          { id_blueprint: 'BPT-01', libelle: 'Plan 1' },
          { id_blueprint: 'BPT-02', libelle: 'Plan 2' },
        ],
        machines: [{ id_machine_registered: 'MCH-01', id_blueprint: 'BPT-01', status: 'En Service' }],
        preventiveTasks: [{ id: 'PM-01', id_machine: 'MCH-01', id_blueprint: 'bpt-01' }],
      });

      // Add strips physical zone/technician fields (Rule 4 Tier-3 purity)
      const added = ctx.getActions().handleAddBlueprint({
        id_blueprint: 'bpt-03',
        libelle: 'Plan 3',
        id_zone: 'Z-01',
        id_zone_default: 'Z-01',
        technician: 'TECH-01',
      });
      expect(added).toBe(true);
      const bp3 = ctx.blueprintsBox.get().find((b: any) => b.id_blueprint === 'BPT-03');
      expect(bp3).toBeDefined();
      expect(bp3.id_zone).toBeUndefined();
      expect(bp3.id_zone_default).toBeUndefined();
      expect(bp3.technician).toBeUndefined();

      // Rename collision blocked
      expect(
        ctx.getActions().handleUpdateBlueprint('BPT-01', { id_blueprint: 'BPT-02', libelle: 'Dup' })
      ).toBe(false);

      // Valid rename cascades to machines & preventiveTasks
      expect(
        ctx.getActions().handleUpdateBlueprint('BPT-01', {
          id_blueprint: 'BPT-01-V2',
          libelle: 'Plan 1 V2',
          id_zone_default: 'Z-HACK',
        })
      ).toBe(true);
      expect(ctx.blueprintsBox.get().find((b: any) => b.id_blueprint === 'BPT-01-V2')?.id_zone_default).toBeUndefined();
      expect(ctx.machinesBox.get()[0].id_blueprint).toBe('BPT-01-V2');
      expect(ctx.preventiveTasksBox.get()[0].id_blueprint).toBe('BPT-01-V2');
    });
  });

  describe('G2-05 — Archived Machines Excluded from Mobile DI Creation Dropdown', () => {
    it('renders only active machines in SupervisoryMobileCockpit operator DI selector', () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root: Root = createRoot(container);

      try {
        React.act(() => {
          root.render(
            <SupervisoryMobileCockpit
              currentUser={{ id: 'op-1', name: 'Opérateur 1', role: 'OPERATEUR' }}
              mode="mobile"
              resolved="mobile"
              setMode={() => {}}
              setCurrentTab={() => {}}
              onLogout={() => {}}
              onOpenQrScanner={() => {}}
              machines={[
                { id_machine_registered: 'MCH-ACT', designation: 'Machine Active', status: 'En Service', is_active: true },
                { id_machine_registered: 'MCH-ARC', designation: 'Machine Archivée', status: 'ARCHIVEE', is_active: false },
              ]}
              stockItems={[]}
              preventiveTasks={[]}
              preventiveExecutions={[]}
              correctiveInterventions={[]}
              sortieDemands={[]}
              mouvements={[]}
              onAddDemandeIntervention={() => {}}
            />
          );
        });

        const declareBtn = container.querySelector<HTMLButtonElement>(
          '[data-testid="operator-report-di-btn"]'
        );
        expect(declareBtn).not.toBeNull();

        React.act(() => {
          declareBtn!.click();
        });

        const options = Array.from(container.querySelectorAll('select option')).map(
          (o) => (o as HTMLOptionElement).value
        );
        expect(options).toContain('MCH-ACT');
        expect(options).not.toContain('MCH-ARC');
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }
    });
  });

  describe('G2-06 — machineDocuments RBAC, FK Machine Validation & Machine Rename Cascade', () => {
    const validPdfPayload = {
      machineCode: 'mch-doc-01',
      title: 'Notice Presse',
      category: 'NOTICE' as const,
      fileName: 'notice.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1024,
      dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
    };

    it('enforces RBAC and registered-machine FK on handleAddMachineDocument & handleDeleteMachineDocument', () => {
      useGmaoStore.setState({
        machines: [
          {
            id_machine_registered: 'MCH-DOC-01',
            designation: 'Presse Doc',
            status: 'En Service',
            is_active: true,
          } as any,
        ],
        machineDocuments: [],
      });

      // 1. TECHNICIEN cannot add documents
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-tech',
        username: 'tech1',
        role: 'TECHNICIEN',
        name: 'Tech',
      } as any);
      const techAttempt = useGmaoStore.getState().handleAddMachineDocument(validPdfPayload);
      expect(techAttempt.ok).toBe(false);
      expect(useGmaoStore.getState().machineDocuments).toHaveLength(0);

      // 2. RESPONSABLE_MAINTENANCE can add to registered machine (canonical code), blocked on unknown machine FK, blocked on delete
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-resp',
        username: 'resp1',
        role: 'RESPONSABLE_MAINTENANCE',
        name: 'Resp',
      } as any);
      const unknownFk = useGmaoStore.getState().handleAddMachineDocument({
        ...validPdfPayload,
        machineCode: 'MCH-UNKNOWN',
      });
      expect(unknownFk.ok).toBe(false);

      const added = useGmaoStore.getState().handleAddMachineDocument(validPdfPayload);
      expect(added.ok).toBe(true);
      expect(added.document?.machineCode).toBe('MCH-DOC-01');
      expect(useGmaoStore.getState().machineDocuments).toHaveLength(1);

      // RESPONSABLE_MAINTENANCE cannot hard-delete document (matches serverRbacPolicy ADMIN-only DELETE)
      expect(useGmaoStore.getState().handleDeleteMachineDocument(added.document!.id)).toBe(false);
      expect(useGmaoStore.getState().machineDocuments).toHaveLength(1);

      // 3. ADMIN can delete document
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-admin',
        username: 'admin',
        role: 'ADMIN',
        name: 'Admin',
      } as any);
      expect(useGmaoStore.getState().handleDeleteMachineDocument(added.document!.id)).toBe(true);
      expect(useGmaoStore.getState().machineDocuments).toHaveLength(0);
    });

    it('cascades machine rename to machineDocuments.machineCode', () => {
      const ctx = buildBaseContext({
        machines: [{ id_machine_registered: 'MCH-OLD', designation: 'Presse', status: 'En Service' }],
        machineDocuments: [
          { id: 'DOC-1', machineCode: 'mch-old', title: 'Schéma' },
          { id: 'DOC-2', machineCode: 'MCH-OTHER', title: 'Autre' },
        ],
      });

      const ok = ctx.getComplexHandlers().handleUpdateMachine('MCH-OLD', {
        id_machine_registered: 'MCH-NEW',
        designation: 'Presse Renommée',
      });
      expect(ok).toBe(true);
      expect(ctx.machineDocumentsBox.get()).toEqual([
        { id: 'DOC-1', machineCode: 'MCH-NEW', title: 'Schéma' },
        { id: 'DOC-2', machineCode: 'MCH-OTHER', title: 'Autre' },
      ]);
    });
  });

  describe('G2-07 — Technician ID & Legacy Name Cascade on Machines', () => {
    it('cascades technician ID rename and legacy display-name rename across machine assignment fields', () => {
      const ctx = buildBaseContext({
        technicians: [{ id_technician: 'TECH-01', nom: 'Ahmed Benali', is_active: true }],
        machines: [
          { id_machine_registered: 'MCH-ID', technician: 'TECH-01', status: 'En Service' },
          {
            id_machine_registered: 'MCH-NAME',
            technician: 'ahmed benali',
            technicien_responsable: 'Ahmed Benali',
            status: 'En Service',
          },
          { id_machine_registered: 'MCH-OTHER', technician: 'TECH-02', status: 'En Service' },
        ],
      });

      ctx.getComplexHandlers().handleUpdateTechnician('TECH-01', {
        id_technician: 'TECH-99',
        nom: 'Ahmed El Benali',
        is_active: true,
      });

      const updatedMachines = ctx.machinesBox.get();
      expect(updatedMachines.find((m: any) => m.id_machine_registered === 'MCH-ID')?.technician).toBe(
        'TECH-99'
      );
      expect(updatedMachines.find((m: any) => m.id_machine_registered === 'MCH-NAME')?.technician).toBe(
        'Ahmed El Benali'
      );
      expect(
        updatedMachines.find((m: any) => m.id_machine_registered === 'MCH-NAME')
          ?.technicien_responsable
      ).toBe('Ahmed El Benali');
      expect(
        updatedMachines.find((m: any) => m.id_machine_registered === 'MCH-OTHER')?.technician
      ).toBe('TECH-02');
    });
  });

  describe('G2-08 — Store BOM Mutators RBAC Guard (assetNexusSlice)', () => {
    it('blocks TECHNICIEN, OPERATEUR, and VIEWER from mutating machineElementsLedger and allows ADMIN, RESPONSABLE_MAINTENANCE, and RESPONSABLE_MAGASIN', () => {
      useGmaoStore.setState({
        machines: [
          { id_machine_registered: 'MCH-BOM-1', designation: 'Presse 1', status: 'En Service' } as any,
          { id_machine_registered: 'MCH-BOM-2', designation: 'Presse 2', status: 'En Service' } as any,
        ],
        machineElementsLedger: [
          {
            id: 'BOM-SEED-1',
            id_machine_registered: 'MCH-BOM-1',
            element_type: 'PDR',
            ref_element: 'RLM-6205',
            designation: 'Roulement',
            qte_montee: 2,
          } as any,
        ],
      });

      for (const blockedRole of ['TECHNICIEN', 'OPERATEUR', 'VIEWER']) {
        vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
          id: `u-${blockedRole}`,
          username: blockedRole.toLowerCase(),
          role: blockedRole,
          name: blockedRole,
        } as any);

        useGmaoStore.getState().addMachineElement({
          id_machine_registered: 'MCH-BOM-1',
          ref_element: 'RLM-BLOCKED',
          qte_montee: 1,
        });
        useGmaoStore.getState().updateMachineElement('BOM-SEED-1', { qte_montee: 99 });
        const batchRes = useGmaoStore.getState().upsertMachineElementsBatch([
          { id_machine_registered: 'MCH-BOM-1', ref_element: 'RLM-BATCH-BLOCKED' },
        ]);
        const updBatchRes = useGmaoStore
          .getState()
          .updateMachineElementsBatch([{ id: 'BOM-SEED-1', updates: { qte_montee: 88 } }]);
        useGmaoStore.getState().deleteMachineElement('BOM-SEED-1');
        const dupCount = useGmaoStore.getState().duplicateBOMToTwins('MCH-BOM-1', ['MCH-BOM-2']);

        expect(batchRes).toEqual({ addedCount: 0, updatedCount: 0, skippedSystemCount: 0 });
        expect(updBatchRes).toEqual({ updatedCount: 0 });
        expect(dupCount).toBe(0);
        expect(useGmaoStore.getState().machineElementsLedger).toHaveLength(1);
        expect(useGmaoStore.getState().machineElementsLedger[0].qte_montee).toBe(2);
      }

      // RESPONSABLE_MAGASIN is permitted to manage BOM / warehouse ledger (matches serverRbacPolicy)
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-mag',
        username: 'magasin',
        role: 'RESPONSABLE_MAGASIN',
        name: 'Magasinier',
      } as any);
      useGmaoStore.getState().addMachineElement({
        id: 'BOM-MAG-1',
        id_machine_registered: 'MCH-BOM-1',
        ref_element: 'RLM-6305',
        qte_montee: 1,
      });
      expect(useGmaoStore.getState().machineElementsLedger.some((e) => e.id === 'BOM-MAG-1')).toBe(
        true
      );
      useGmaoStore.getState().deleteMachineElement('BOM-MAG-1');
      expect(useGmaoStore.getState().machineElementsLedger.some((e) => e.id === 'BOM-MAG-1')).toBe(
        false
      );
    });
  });

  describe('G2-09 — FamilyView Delete Modal Blueprint Awareness', () => {
    it('blocks FamilyView delete modal and displays blueprint count when only a blueprint references the family', () => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root: Root = createRoot(container);
      const onDeleteFamily = vi.fn();

      try {
        useGmaoStore.setState({
          blueprints: [{ id_blueprint: 'BPT-ONLY', id_family: 'fam-bp', libelle: 'Plan Seul' } as any],
        });

        React.act(() => {
          root.render(
            withAdminProviders(
              <FamilyView
                families={[{ id_family: 'FAM-BP', libelle: 'Famille Blueprint Seul' }]}
                templates={[]}
                machines={[]}
                search=""
                setSearch={vi.fn()}
                onAddFamily={vi.fn()}
                onUpdateFamily={vi.fn()}
                onDeleteFamily={onDeleteFamily}
                onNavigateToTemplatesFiltered={vi.fn()}
                onQuickCreateTemplate={vi.fn()}
                onNavigateToMachinesByFamily={vi.fn()}
              />
            )
          );
        });

        const moreBtns = container.querySelectorAll('.action-menu-container button');
        const menuTrigger = moreBtns[moreBtns.length - 1] as HTMLButtonElement;
        React.act(() => {
          menuTrigger.click();
        });
        const deleteMenuItem = Array.from(container.querySelectorAll('button')).find((b) =>
          b.className.includes('text-rose-600')
        );
        React.act(() => {
          deleteMenuItem?.click();
        });

        const alertEl = container.querySelector('[data-testid="family-delete-blocked-alert"]');
        expect(alertEl).not.toBeNull();
        expect(alertEl?.textContent).toContain('1 blueprint(s)');
        expect(onDeleteFamily).not.toHaveBeenCalled();
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }
    });
  });

  describe('G2-10 — generalSystemTypes Store Update/Delete Actions (RBAC, Validation, FK & Audit)', () => {
    it('enforces RBAC, duplicate code check, linked equipment protection, and audit trail on generalSystemTypes actions', () => {
      useGmaoStore.setState({
        generalSystemTypes: [
          { id: 'SYS-AIR', code: 'AIR', name: 'Air Comprimé', is_active: true },
          { id: 'SYS-EAU', code: 'EAU', name: 'Eau Glacée', is_active: true },
        ],
        machines: [
          {
            id_machine_registered: 'AIR-01',
            designation: 'Compresseur 1',
            asset_class: 'SYSTEM_GENERAL',
            id_general_system_type: 'SYS-AIR',
            status: 'En Service',
          } as any,
        ],
        auditEvents: [],
      });

      // 1. TECHNICIEN blocked on add/update/delete/toggle
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-tech',
        username: 'tech1',
        role: 'TECHNICIEN',
        name: 'Tech',
      } as any);
      expect(useGmaoStore.getState().handleAddGeneralSystemType({ code: 'GAZ', name: 'Gaz' })).toBeNull();
      expect(
        useGmaoStore.getState().handleUpdateGeneralSystemType('SYS-EAU', { code: 'H2O', name: 'Eau' }).ok
      ).toBe(false);
      expect(useGmaoStore.getState().handleDeleteGeneralSystemType('SYS-EAU').ok).toBe(false);

      // 2. RESPONSABLE_MAINTENANCE can edit (with duplicate validation) but cannot delete
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-resp',
        username: 'resp1',
        role: 'RESPONSABLE_MAINTENANCE',
        name: 'Resp',
      } as any);
      expect(
        useGmaoStore.getState().handleUpdateGeneralSystemType('SYS-EAU', { code: 'AIR', name: 'Dup' }).ok
      ).toBe(false);
      const updated = useGmaoStore
        .getState()
        .handleUpdateGeneralSystemType('SYS-EAU', { code: 'EAU2', name: 'Eau Industrielle' });
      expect(updated.ok).toBe(true);
      expect(updated.updated?.code).toBe('EAU2');
      expect(useGmaoStore.getState().handleDeleteGeneralSystemType('SYS-EAU').ok).toBe(false);

      // 3. ADMIN blocked on linked type (SYS-AIR) and allowed on unlinked type (SYS-EAU) with audit trail
      vi.spyOn(AuthService.prototype, 'getCurrentUser').mockReturnValue({
        id: 'u-admin',
        username: 'admin',
        role: 'ADMIN',
        name: 'Admin',
      } as any);
      const blockedLinked = useGmaoStore.getState().handleDeleteGeneralSystemType('SYS-AIR');
      expect(blockedLinked.ok).toBe(false);
      expect(blockedLinked.linkedCount).toBe(1);

      const deleted = useGmaoStore.getState().handleDeleteGeneralSystemType('SYS-EAU');
      expect(deleted.ok).toBe(true);
      expect(useGmaoStore.getState().generalSystemTypes.map((t) => t.id)).toEqual(['SYS-AIR']);

      const auditTypes = (useGmaoStore.getState().auditEvents || []).map((e) => e.actionType);
      expect(auditTypes).toContain('GENERAL_SYSTEM_TYPE_UPDATED');
      expect(auditTypes).toContain('GENERAL_SYSTEM_TYPE_DELETED');
    });
  });
});
