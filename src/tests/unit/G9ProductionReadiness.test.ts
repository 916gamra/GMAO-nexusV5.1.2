import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AuthService } from '../../core/security/AuthService';
import { ROLES } from '../../core/security/Roles';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { DataGateway } from '../../application/DataGateway';
import { useGmaoStore } from '../../store/useGmaoStore';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import { collectZoneDeleteDependencies } from '../../domain/referentiel/zoneDeleteDependencies';
import { useAppEntityActions } from '../../hooks/useAppEntityActions';
import { useSettingsAuditMatching } from '../../presentation/pages/settings/hooks/useSettingsAuditMatching';
import { AuditRelinkModal } from '../../presentation/pages/settings/components/AuditModals';
import {
  buildStorageAuthoritySummary,
  DEVICE_LOCAL_ONLY_KEYS,
} from '../../application/services/settings/storageAuthorityStatus';
import {
  reconcileFieldLedgerReturnIntoNexus,
} from '../../core/workspace/soloFieldLedgerBridge';
import {
  WORKSPACE_PRESET_DEFINITIONS,
  canLaunchSoloFieldLedger,
  canApplyLocalFieldLedgerDirectFallback,
  canRoleSubmitFieldLedgerReturnViaLan,
} from '../../core/workspace/workspaceProfile';
import {
  resolveActiveMachineForQrScan,
  resolveMobileQrNavigationAction,
} from '../../core/shell/mobileQrNavigation';
import {
  filterActiveMachines,
  filterProductionMachines,
  isSystemGeneralMachine,
} from '../../utils/activeMachines';

const LICENSE_KEY = 'NX-G9READY-2027-7777';
const ADMIN_PASS = 'Admin_G9_Ready_2027!';
const TECH_PASS = 'Tech_G9_Ready_2027!';
const OP_PASS = 'Op_G9_Ready_2027!';

function renderHookNoJsx<T>(useFn: () => T): { current: () => T; unmount: () => void } {
  let latest!: T;
  function Harness() {
    latest = useFn();
    return null;
  }
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  React.act(() => {
    root.render(React.createElement(Harness));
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

function makeBaseEntityActionsProps(overrides: Record<string, any> = {}) {
  return {
    gmaoState: {
      zones: [],
      setZones: vi.fn(),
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
      partFamilies: [],
      setPartFamilies: vi.fn(),
      partTemplates: [],
      setPartTemplates: vi.fn(),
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
      ...overrides,
    },
    showToast: vi.fn(),
    isDemoMode: false,
  } as any;
}

function collectSourceFilesRecursive(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === '__tests__' ||
        entry.name === 'tests'
      ) {
        continue;
      }
      collectSourceFilesRecursive(full, acc);
    } else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.(test|spec)\.(ts|tsx)$/.test(entry.name)
    ) {
      acc.push(full);
    }
  }
  return acc;
}

describe('G9 — Production Readiness & Cross-Module Integration Gate', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe('Path 1 — Personnel Archive & Hard-Delete → Auth Deactivation & Server 403 ACTOR_ARCHIVED (G9-H1)', () => {
    it('G9-H1: hard-deleting a technician or operation with 0 history immediately sets linked portal authAccount.isActive=false and denies local login', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'TECH-DEL-G9',
        nom: 'Youssef Nouveau',
        username: 'youssef.g9',
        role: 'TECHNICIEN',
        plainPassword: TECH_PASS,
        isActive: true,
      });
      await auth.upsertPersonnelAuthAccount({
        personnelId: 'OP-DEL-G9',
        nom: 'Salma Operatrice',
        username: 'salma.g9',
        role: 'OPERATEUR',
        plainPassword: OP_PASS,
        isActive: true,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      const setTechnicians = vi.fn();
      const setOperations = vi.fn();
      const harness = renderHookNoJsx(() =>
        useAppEntityActions(
          makeBaseEntityActionsProps({
            technicians: [
              { id_technician: 'TECH-DEL-G9', nom: 'Youssef Nouveau', is_active: true },
            ],
            setTechnicians,
            operations: [
              { id_operation: 'OP-DEL-G9', nom: 'Salma Operatrice', is_active: true },
            ],
            setOperations,
          })
        )
      );

      try {
        const techOutcome = harness.current().handleDeleteTechnician('TECH-DEL-G9');
        const opOutcome = harness.current().handleDeleteOperation('OP-DEL-G9');
        expect(techOutcome).toBe('DELETED');
        expect(opOutcome).toBe('DELETED');
        expect(setTechnicians).toHaveBeenCalledTimes(1);
        expect(setOperations).toHaveBeenCalledTimes(1);

        const accountsAfter = auth.getStoredUsersList();
        const techAcc = accountsAfter.find((u) => u.username === 'youssef.g9');
        const opAcc = accountsAfter.find((u) => u.username === 'salma.g9');
        expect(techAcc?.isActive).toBe(false);
        expect(opAcc?.isActive).toBe(false);

        await expect(auth.login('youssef.g9', TECH_PASS, LICENSE_KEY)).rejects.toThrow(
          /désactivé|archivé/i
        );
        await expect(auth.login('salma.g9', OP_PASS, LICENSE_KEY)).rejects.toThrow(
          /désactivé|archivé/i
        );
      } finally {
        harness.unmount();
      }
    });
  });

  describe('Path 2 — Zone Cross-Link Integrity on Delete & Rename (G9-H2)', () => {
    it('G9-H2: collectZoneDeleteDependencies blocks zone deletion when legacy `zone` alias is used across machines, technicians, preventiveTasks, mouvements, or sortieDemands', () => {
      const report = collectZoneDeleteDependencies('Z-OLD', {
        zones: [{ id_zone: 'Z-OLD', code_zone: 'ZOLD' }],
        machines: [{ id_machine_registered: 'MCH-LEGACY', zone: 'Z-OLD' }],
        technicians: [{ id_technician: 'TECH-1', zone: 'Z-OLD' }],
        preventiveTasks: [{ id: 'PM-1', zone: 'Z-OLD' }],
        mouvements: [{ id: 'MVT-1', zone: 'Z-OLD' }],
        sortieDemands: [{ id: 'SD-1', zone: 'Z-OLD' }],
      });

      expect(report.isBlocked).toBe(true);
      expect(report.counts.machines).toBe(1);
      expect(report.counts.technicians).toBe(1);
      expect(report.counts.preventiveTasks).toBe(1);
      expect(report.counts.mouvements).toBe(1);
      expect(report.counts.sortieDemands).toBe(1);
      expect(report.totalCount).toBe(5);
    });

    it('G9-H2: handleUpdateZone cascades zone ID rename across both canonical id_zone_default/id_zone and legacy zone aliases', async () => {
      const auth = new AuthService();
      await auth.activateLicenseAndAdmin({
        licenseKey: LICENSE_KEY,
        adminPassword: ADMIN_PASS,
      });
      await auth.login('admin', ADMIN_PASS, LICENSE_KEY);

      let machinesState: any[] = [
        { id_machine_registered: 'MCH-1', id_zone_default: 'Z-01', zone: 'Z-01' },
      ];
      let techsState: any[] = [{ id_technician: 'T-1', nom: 'Karim', zone: 'Z-01' }];
      let pmTasksState: any[] = [{ id: 'PM-1', zone: 'Z-01' }];
      let mvtState: any[] = [{ id: 'MV-1', zone: 'Z-01' }];
      let sdState: any[] = [{ id: 'SD-1', zone: 'Z-01' }];

      const harness = renderHookNoJsx(() =>
        useAppEntityActions(
          makeBaseEntityActionsProps({
            zones: [{ id_zone: 'Z-01', code_zone: 'Z-01', libelle: 'Atelier Nord' }],
            machines: machinesState,
            setMachines: (updater: any) => {
              machinesState = typeof updater === 'function' ? updater(machinesState) : updater;
            },
            technicians: techsState,
            setTechnicians: (updater: any) => {
              techsState = typeof updater === 'function' ? updater(techsState) : updater;
            },
            preventiveTasks: pmTasksState,
            setPreventiveTasks: (updater: any) => {
              pmTasksState = typeof updater === 'function' ? updater(pmTasksState) : updater;
            },
            mouvements: mvtState,
            setMouvements: (updater: any) => {
              mvtState = typeof updater === 'function' ? updater(mvtState) : updater;
            },
            sortieDemands: sdState,
            setSortieDemands: (updater: any) => {
              sdState = typeof updater === 'function' ? updater(sdState) : updater;
            },
          })
        )
      );

      try {
        const ok = harness.current().handleUpdateZone('Z-01', {
          id_zone: 'Z-99',
          code_zone: 'Z-99',
          libelle: 'Atelier Nord Renommé',
        });
        expect(ok).toBe(true);
        expect(machinesState[0].id_zone_default).toBe('Z-99');
        expect(machinesState[0].zone).toBe('Z-99');
        expect(techsState[0].zone).toBe('Z-99');
        expect(pmTasksState[0].zone).toBe('Z-99');
        expect(mvtState[0].zone).toBe('Z-99');
        expect(sdState[0].zone).toBe('Z-99');
      } finally {
        harness.unmount();
      }
    });
  });

  describe('Path 3 — End-to-End Maker-Checker Single-Deduction Pipeline (Sortie, PM, CM)', () => {
    it('enforces PENDING_VALIDATION (0 deduct) → REJECTED (0 deduct) vs APPROVED (exact single stock deduct + idempotent replay)', () => {
      const store = useGmaoStore.getState();
      store.setRawStock([
        {
          ref: 'PDR-G9-01',
          designation: 'Roulement G9',
          type: 'Mécanique',
          emplacement: 'A1',
          stockInitial: 10,
          seuil: 2,
          prixUnitaire: 50,
        } as any,
      ]);
      store.setMouvements([]);
      store.setSortieDemands([]);
      store.setPreventiveExecutions([]);
      store.setCorrectiveInterventions([]);

      const calcStock = () => {
        const s = useGmaoStore.getState();
        const computed = StockCalculationService.calculateAllStocks(
          s.rawStock,
          s.mouvements
        );
        return computed.find((item) => item.ref === 'PDR-G9-01')?.stockActuel ?? -1;
      };

      // 1) Sortie Demand: submit -> reject (0 deduct) & submit -> approve (deduct 2) -> replay (still 8)
      const sdReject = useGmaoStore.getState().handleSubmitSortieDemand({
        submitted_by_id: 'TECH-01',
        submitted_by_name: 'Karim',
        technicien: 'Karim',
        id_machine_registered: 'MCH-01',
        items: [{ ref: 'PDR-G9-01', designation: 'Roulement G9', quantite: 2 }],
      } as any);
      expect(sdReject?.validation_status).toBe('PENDING_VALIDATION');
      expect(calcStock()).toBe(10);

      const rejectedSd = useGmaoStore.getState().handleReviewSortieDemandValidation(
        sdReject!.id,
        {
          decision: 'REJECTED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADMIN-01',
          validated_by_name: 'Admin Usine',
          validation_note: 'Quantité non justifiée',
        }
      );
      expect(rejectedSd?.validation_status).toBe('REJECTED');
      expect(rejectedSd?.stock_effect).toBe('NONE');
      expect(calcStock()).toBe(10);

      const sdApprove = useGmaoStore.getState().handleSubmitSortieDemand({
        submitted_by_id: 'TECH-01',
        submitted_by_name: 'Karim',
        technicien: 'Karim',
        id_machine_registered: 'MCH-01',
        items: [{ ref: 'PDR-G9-01', designation: 'Roulement G9', quantite: 2 }],
      } as any);
      expect(calcStock()).toBe(10);

      const approvedSd = useGmaoStore.getState().handleReviewSortieDemandValidation(
        sdApprove!.id,
        {
          decision: 'APPROVED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADMIN-01',
          validated_by_name: 'Admin Usine',
        }
      );
      expect(approvedSd?.validation_status).toBe('APPROVED');
      expect(calcStock()).toBe(8);

      // Replay must be idempotent (0 extra deduction)
      const replaySd = useGmaoStore.getState().handleReviewSortieDemandValidation(
        sdApprove!.id,
        {
          decision: 'APPROVED',
          actorRole: ROLES.ADMIN,
          validated_by_id: 'ADMIN-01',
          validated_by_name: 'Admin Usine',
        }
      );
      expect(replaySd).toBeNull();
      expect(calcStock()).toBe(8);

      // 2) Preventive Execution: PENDING -> REJECTED (0 deduct) & PENDING -> APPROVED (deduct 1 -> 7)
      useGmaoStore.getState().setPreventiveExecutions([
        {
          id: 'PMEX-REJ',
          taskId: 'PM-1',
          code_machine: 'MCH-01',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim',
          sparesProposed: [{ ref: 'PDR-G9-01', qty: 1 }],
        } as any,
        {
          id: 'PMEX-APP',
          taskId: 'PM-1',
          code_machine: 'MCH-01',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim',
          sparesProposed: [{ ref: 'PDR-G9-01', qty: 1 }],
        } as any,
      ]);
      expect(calcStock()).toBe(8);

      const rejPm = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('PMEX-REJ', {
        decision: 'REJECTED',
        actorRole: ROLES.ADMIN,
        validated_by_id: 'ADMIN-01',
        validated_by_name: 'Admin Usine',
      });
      expect(rejPm?.validation_status).toBe('REJECTED');
      expect(calcStock()).toBe(8);

      const appPm = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('PMEX-APP', {
        decision: 'APPROVED',
        actorRole: ROLES.ADMIN,
        validated_by_id: 'ADMIN-01',
        validated_by_name: 'Admin Usine',
      });
      expect(appPm?.validation_status).toBe('APPROVED');
      expect(calcStock()).toBe(7);

      // 3) Corrective BT: PENDING -> REJECTED (0 deduct) & PENDING -> APPROVED (deduct 2 -> 5) -> replay null
      useGmaoStore.getState().setCorrectiveInterventions([
        {
          id: 'BT-REJ-G9',
          num_bt: 'BT-REJ-G9',
          code_machine: 'MCH-01',
          statut: 'EN_COURS',
          anomalie: 'Fuite vérin',
          action_realisee: 'Remplacement joint',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim',
          pieces_proposees: [{ ref: 'PDR-G9-01', quantite: 2 }],
        } as any,
        {
          id: 'BT-APP-G9',
          num_bt: 'BT-APP-G9',
          code_machine: 'MCH-01',
          statut: 'EN_COURS',
          anomalie: 'Bruit roulement',
          action_realisee: 'Changement roulement',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim',
          pieces_proposees: [{ ref: 'PDR-G9-01', quantite: 2 }],
        } as any,
      ]);

      const rejBt = useGmaoStore.getState().handleReviewInterventionValidation('BT-REJ-G9', {
        decision: 'REJECTED',
        actorRole: ROLES.ADMIN,
        validated_by_id: 'ADMIN-01',
        validated_by_name: 'Admin Usine',
      });
      expect(rejBt?.validation_status).toBe('REJECTED');
      expect(rejBt?.stock_effect).toBe('NONE');
      expect(calcStock()).toBe(7);

      const appBt = useGmaoStore.getState().handleReviewInterventionValidation('BT-APP-G9', {
        decision: 'APPROVED',
        actorRole: ROLES.ADMIN,
        validated_by_id: 'ADMIN-01',
        validated_by_name: 'Admin Usine',
      });
      expect(appBt?.validation_status).toBe('APPROVED');
      expect(appBt?.statut).toBe('CLOTURE');
      expect(appBt?.stock_deducted).toBe(true);
      expect(calcStock()).toBe(5);

      const replayBt = useGmaoStore.getState().handleReviewInterventionValidation('BT-APP-G9', {
        decision: 'APPROVED',
        actorRole: ROLES.ADMIN,
        validated_by_id: 'ADMIN-01',
        validated_by_name: 'Admin Usine',
      });
      expect(replayBt).toBeNull();
      expect(calcStock()).toBe(5);
    });
  });

  describe('Path 4 — Pure Field Ledger Return Reconciliation (Archived Machines & PM Templates)', () => {
    it('reconcileFieldLedgerReturnIntoNexus skips archived machines, advances operating hours monotonically, and never echoes PM-* templates as phantom executions', () => {
      const result = reconcileFieldLedgerReturnIntoNexus(
        {
          schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
          exportedAt: '2027-01-02T10:00:00.000Z',
          source: 'FIELD_LEDGER',
          envelopeId: 'ENV-PURE-G9',
          operator: { fullName: 'Karim Terrain', employeeId: 'TECH-01', role: 'TECHNICIEN' },
          zones: [],
          machines: [
            { id: 'MCH-ARC', code: 'MCH-ARC', name: 'Vieille Presse', operatingHours: 9999 } as any,
            { id: 'MCH-ACT', code: 'MCH-ACT', name: 'Presse Active', operatingHours: 250 } as any,
          ],
          records: [
            {
              id: 'PM-TASK-1',
              type: 'preventive',
              machineId: 'MCH-ACT',
              title: 'Graissage mensuel',
              status: 'open',
              date: '2027-01-02',
            } as any,
          ],
          stockMovements: [],
        },
        {
          zones: [{ id_zone: 'Z-01', libelle: 'Atelier' } as any],
          machines: [
            {
              id_machine_registered: 'MCH-ARC',
              designation: 'Vieille Presse',
              status: 'ARCHIVEE',
              compteur_actuel: 100,
            } as any,
            {
              id_machine_registered: 'MCH-ACT',
              designation: 'Presse Active',
              status: 'ACTIVE',
              compteur_actuel: 200,
            } as any,
          ],
          rawStock: [],
          mouvements: [],
          correctiveInterventions: [],
          preventiveExecutions: [],
        }
      );

      const archivedMachine = result.nextMachines.find(
        (m: any) => m.id_machine_registered === 'MCH-ARC'
      );
      const activeMachine = result.nextMachines.find(
        (m: any) => m.id_machine_registered === 'MCH-ACT'
      );
      expect(archivedMachine?.compteur_actuel).toBe(100);
      expect(activeMachine?.compteur_actuel).toBe(250);
      expect(result.nextPreventiveExecutions).toHaveLength(0);
    });
  });

  describe('Path 5 — Settings Authority, Clear-to-Zero & Active-Only Relink Guard (G9-H3)', () => {
    it('G9-H3: AuditRelinkModal hides archived machines/personnel and handleExecuteRelink blocks archived targets fail-closed', () => {
      const machines: any[] = [
        { id_machine_registered: 'MCH-ACTIVE', designation: 'Tour CNC', status: 'ACTIVE' },
        { id_machine_registered: 'MCH-ARCH', designation: 'Tour Retiré', status: 'ARCHIVEE' },
      ];
      const technicians: any[] = [
        { id_technician: 'TECH-ACT', nom: 'Amine Actif', is_active: true },
        { id_technician: 'TECH-ARC', nom: 'Said Archive', is_active: false, statut: 'ARCHIVE' },
      ];
      const operations: any[] = [
        { id_operation: 'OP-ACT', nom: 'Lina Active', is_active: true },
        { id_operation: 'OP-ARC', nom: 'Nabil Archive', is_active: false, statut: 'ARCHIVE' },
      ];

      // 1) UI Modal filter proof (machine & user modes)
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      try {
        React.act(() => {
          root.render(
            React.createElement(AuditRelinkModal, {
              isOpen: true,
              onClose: vi.fn(),
              relinkData: {
                entityType: 'machine',
                oldKey: 'ORPHAN-MCH',
                targetKey: '',
                occurrencesCount: 2,
              },
              setRelinkData: vi.fn(),
              machines,
              rawStock: [],
              zones: [],
              technicians,
              operations,
              handleExecuteRelink: vi.fn(),
            })
          );
        });
        expect(container.textContent).toContain('MCH-ACTIVE');
        expect(container.textContent).not.toContain('MCH-ARCH');

        React.act(() => {
          root.render(
            React.createElement(AuditRelinkModal, {
              isOpen: true,
              onClose: vi.fn(),
              relinkData: {
                entityType: 'user',
                oldKey: 'ORPHAN-USER',
                targetKey: '',
                occurrencesCount: 1,
              },
              setRelinkData: vi.fn(),
              machines,
              rawStock: [],
              zones: [],
              technicians,
              operations,
              handleExecuteRelink: vi.fn(),
            })
          );
        });
        expect(container.textContent).toContain('Amine Actif');
        expect(container.textContent).toContain('Lina Active');
        expect(container.textContent).not.toContain('Said Archive');
        expect(container.textContent).not.toContain('Nabil Archive');
      } finally {
        React.act(() => {
          root.unmount();
        });
        container.remove();
      }

      // 2) Handler fail-closed guard proof
      const setMouvements = vi.fn();
      const showToast = vi.fn();
      const hook = renderHookNoJsx(() =>
        useSettingsAuditMatching({
          canManageSettings: true,
          rawStock: [],
          mouvements: [{ id: 'MV-1', id_machine_registered: 'ORPHAN-MCH', technicien: 'ORPHAN-USER' } as any],
          setMouvements,
          machines,
          families: [],
          templates: [],
          zones: [],
          technicians,
          operations,
          types: [],
          preventiveTasks: [],
          correctiveInterventions: [],
          preventiveOrphans: [],
          correctiveOrphans: [],
          showToast,
        })
      );

      try {
        // Attempt relink to archived machine -> must be blocked
        React.act(() => {
          hook.current().setRelinkData({
            entityType: 'machine',
            oldKey: 'ORPHAN-MCH',
            targetKey: 'MCH-ARCH',
            occurrencesCount: 1,
          });
        });
        React.act(() => {
          hook.current().handleExecuteRelink();
        });
        expect(setMouvements).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(
          expect.stringContaining('archivée'),
          'error'
        );

        // Attempt relink to archived technician -> must be blocked
        showToast.mockClear();
        React.act(() => {
          hook.current().setRelinkData({
            entityType: 'user',
            oldKey: 'ORPHAN-USER',
            targetKey: 'Said Archive',
            occurrencesCount: 1,
          });
        });
        React.act(() => {
          hook.current().handleExecuteRelink();
        });
        expect(setMouvements).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(
          expect.stringContaining('archivé'),
          'error'
        );

        // Valid relink to active machine -> succeeds
        showToast.mockClear();
        React.act(() => {
          hook.current().setRelinkData({
            entityType: 'machine',
            oldKey: 'ORPHAN-MCH',
            targetKey: 'MCH-ACTIVE',
            occurrencesCount: 1,
          });
        });
        React.act(() => {
          hook.current().handleExecuteRelink();
        });
        expect(setMouvements).toHaveBeenCalledTimes(1);
        expect(showToast).toHaveBeenCalledWith(
          expect.stringContaining('MCH-ACTIVE'),
          'success'
        );
      } finally {
        hook.unmount();
      }
    });

    it('preserves Zero Silent Seed Reinjection on clearAllForRealFactory and coherent 4-layer storage authority summary', async () => {
      const summary = buildStorageAuthoritySummary({
        hostOnline: true,
        hostVersion: 42,
        hostConnectedClients: 3,
        hostPrimaryIp: '192.168.1.10',
        nodeMode: 'HOST',
        lastSyncAt: '2027-01-02T10:00:00.000Z',
        lastSyncStatus: 'SUCCESS',
        hasUnresolvedConflict: false,
        browserEngine: 'indexeddb-primary',
        browserPersisted: true,
        browserFailedKeysCount: 0,
        pendingSyncQueueCount: 0,
        folderConnected: false,
        folderLabel: null,
        folderDirtyFilesCount: 0,
        folderLastSyncAt: null,
        linkedExcelFileName: null,
        auditEventsCount: 12,
      });
      expect(summary.layers).toHaveLength(4);
      expect(summary.layers[0]?.id).toBe('host_sqlite');
      expect(summary.layers[0]?.isPrimaryWriter).toBe(true);
      expect(summary.deviceLocalOnlyKeys).toEqual(DEVICE_LOCAL_ONLY_KEYS);

      await DataGateway.clearAllForRealFactory();
      expect(localStorage.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
      expect(localStorage.getItem(STORAGE_KEYS.DEMO_MODE)).toBe('false');
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.MACHINES) || '[]')).toEqual([]);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.RAW_STOCK) || '[]')).toEqual([]);
    });
  });

  describe('Path 6 — Shells, Solo Launch, QR Active-Only & SYSTEM_GENERAL vs PRODUCTION Coherence', () => {
    it('enforces solo launch policy, QR active-only resolution, RBAC QR routing, and SYSTEM_GENERAL separation', () => {
      const solo = WORKSPACE_PRESET_DEFINITIONS.SOLO_EXPERT.defaultProfile;
      const team = WORKSPACE_PRESET_DEFINITIONS.TEAM_FULL.defaultProfile;

      expect(canLaunchSoloFieldLedger(ROLES.ADMIN, solo)).toBe(true);
      expect(canLaunchSoloFieldLedger(ROLES.ADMIN, team)).toBe(false);
      expect(canLaunchSoloFieldLedger(ROLES.TECHNICIEN, solo)).toBe(false);
      expect(canApplyLocalFieldLedgerDirectFallback(ROLES.TECHNICIEN, solo)).toBe(false);
      expect(canRoleSubmitFieldLedgerReturnViaLan(ROLES.VIEWER)).toBe(false);

      const fleet: any[] = [
        {
          id_machine_registered: 'MCH-PROD-1',
          designation: 'Extrudeuse 1',
          status: 'ACTIVE',
          asset_category: 'PRODUCTION',
        },
        {
          id_machine_registered: 'SYS-COMP-1',
          designation: 'Compresseur Air Central',
          status: 'ACTIVE',
          asset_category: 'SYSTEM_GENERAL',
        },
        {
          id_machine_registered: 'MCH-ARCH-1',
          designation: 'Ancienne Extrudeuse',
          status: 'ARCHIVEE',
          asset_category: 'PRODUCTION',
        },
      ];

      // Active machines include both active PRODUCTION & SYSTEM_GENERAL, excluding ARCHIVEE
      const activeIds = filterActiveMachines(fleet).map((m) => m.id_machine_registered);
      expect(activeIds).toEqual(['MCH-PROD-1', 'SYS-COMP-1']);

      // Production machines strictly exclude SYSTEM_GENERAL and ARCHIVEE
      const prodIds = filterProductionMachines(fleet).map((m) => m.id_machine_registered);
      expect(prodIds).toEqual(['MCH-PROD-1']);
      expect(isSystemGeneralMachine(fleet[1])).toBe(true);
      expect(isSystemGeneralMachine(fleet[0])).toBe(false);

      // QR scan resolves active machine only (explicitly tags archived machine as ARCHIVED)
      const activeQr = resolveActiveMachineForQrScan(fleet, 'MCH-PROD-1');
      const archivedQr = resolveActiveMachineForQrScan(fleet, 'MCH-ARCH-1');
      expect(activeQr.status).toBe('ACTIVE');
      if (activeQr.status === 'ACTIVE') {
        expect(activeQr.machineId).toBe('MCH-PROD-1');
      }
      expect(archivedQr.status).toBe('ARCHIVED');

      // QR navigation enforces RBAC (VIEWER denied quick_sortie; TECHNICIEN routed to internal preventive tab)
      const viewerNav = resolveMobileQrNavigationAction({ role: ROLES.VIEWER }, 'quick_sortie');
      const techNav = resolveMobileQrNavigationAction({ role: ROLES.TECHNICIEN }, 'preventive');
      expect(viewerNav.allowed).toBe(false);
      expect(techNav.allowed).toBe(true);
      if (techNav.allowed) {
        expect(techNav.action).toBe('MOBILE_INTERNAL_TAB');
      }
    });
  });

  describe('Path 7 — Sonar typescript:S2871 Static Regression Guard', () => {
    it('contains zero bare .sort() calls without explicit comparator across src/, server.ts, and solo-field-ledger/src/', () => {
      const rootDir = process.cwd();
      const files = [
        ...collectSourceFilesRecursive(path.join(rootDir, 'src')),
        ...collectSourceFilesRecursive(path.join(rootDir, 'solo-field-ledger', 'src')),
      ];
      const serverTs = path.join(rootDir, 'server.ts');
      if (fs.existsSync(serverTs)) files.push(serverTs);

      const offenders: string[] = [];
      for (const filePath of files) {
        const content = fs.readFileSync(filePath, 'utf-8');
        const lines = content.split(/\r?\n/);
        lines.forEach((line, idx) => {
          if (/\.sort\(\s*\)/.test(line)) {
            offenders.push(`${path.relative(rootDir, filePath)}:${idx + 1}`);
          }
        });
      }

      expect(offenders).toEqual([]);
    });
  });
});
