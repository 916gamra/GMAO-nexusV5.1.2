import { beforeEach, describe, expect, it } from 'vitest';
import {
  canExecuteAtomicComponentSwap,
  executeAtomicComponentSwap,
  generateFunctionalTag,
  inferElementTagPrefix,
  inferSubsystemCodeFromElement,
  isWarehouseItemAvailableForSwapIn,
  isWarehouseItemMountedOnMachine,
} from '../../application/services/warehouse/AssetSwapService';
import {
  buildNexusSubsystemTree,
  buildUnifiedMachineNexusElements,
} from '../../core/domain';
import { useGmaoStore } from '../../store/useGmaoStore';
import {
  exportEntrepotBomBundle,
  getEntrepotBomOfficialTemplate,
  validateAndCommitEntrepotBomBundle,
} from '../../services/import/bundles/entrepotBomBundle';
import {
  buildTypeAExcelWorkbookBuffer,
  parseTypeAExcelWorkbook,
} from '../../services/import/typeAExcelBridge';
import { excelEngineService } from '../../services/excelEngineService';
import type { ICompTemplate, IMachine, IMeterReading, IStockItem, IWarehouseItem } from '../../types/domain';
import type { MachineElement } from '../../types/store';

function makeMachine(overrides: Partial<IMachine> = {}): IMachine {
  return {
    id: 'MAC-01',
    id_machine_registered: 'MAC-01',
    designation: 'Extrudeuse Principale 01',
    id_zone_default: 'Z-PROD-01',
    status: 'En service',
    is_active: true,
    compteur_actuel: 12450,
    heures_fonctionnement_jour: 16,
    ...overrides,
  };
}

function makeComponent(overrides: Partial<IWarehouseItem> = {}): IWarehouseItem {
  return {
    id: 'MOT-A',
    id_warehouse_item: 'MOT-A',
    code: 'MOT-A',
    ref: 'MOT-A',
    designation: 'Moteur Asynchrone 15kW Leroy-Somer',
    nature: 'COMPONENT',
    rattachement_type: 'MACHINE',
    id_machine: 'MAC-01',
    id_machine_registered: 'MAC-01',
    status: 'Monté',
    statut: 'Monté',
    etat: 'Monté',
    emplacement: 'MAC01-PWR-M01',
    subsystem_code: 'SYS-PWR',
    functional_tag: 'MAC01-PWR-M01',
    heures_actuelles: 4820,
    compteur_installation: 7630,
    historique_bobinage: [
      {
        id_sortie: 'SORT-HIST-001',
        code_sortie: 'SORT-HIST-2025-001',
        date_expedition: '2025-05-10',
        fournisseur: 'Bobinage Atlas',
        cout_bobinage: 3200,
        etat: 'Monté',
      },
    ],
    ...overrides,
  };
}

function makeSpareComponent(overrides: Partial<IWarehouseItem> = {}): IWarehouseItem {
  return {
    id: 'MOT-B',
    id_warehouse_item: 'MOT-B',
    code: 'MOT-B',
    ref: 'MOT-B',
    designation: 'Moteur Asynchrone 15kW Rechange',
    nature: 'COMPONENT',
    rattachement_type: 'STOCK',
    id_machine: '',
    id_machine_registered: '',
    status: 'En réserve',
    statut: 'En réserve',
    etat: 'En réserve',
    emplacement: 'Magasin Réserve',
    historique_bobinage: [],
    ...overrides,
  };
}

describe('Wave 3 — IEC 81346 Sub-Systems, Functional Location Tag & Atomic Asset Swap', () => {
  beforeEach(() => {
    localStorage.clear();
    useGmaoStore.getState().handleClearAllForRealFactory();
  });

  describe('1. Deterministic IEC 81346 Functional Location Tag Generator', () => {
    it('generates standardized IEC 81346 tags and increments sequentially on collisions', () => {
      const tag1 = generateFunctionalTag('MAC-01', 'SYS-PWR', 'M', []);
      expect(tag1).toBe('MAC01-PWR-M01');

      const tag2 = generateFunctionalTag('MAC-01', 'SYS-PWR', 'M', [tag1]);
      expect(tag2).toBe('MAC01-PWR-M02');

      const tag3 = generateFunctionalTag('MAC-01', 'SYS-PWR', 'M', [
        'mac01-pwr-m01',
        'MAC01-PWR-M02',
      ]);
      expect(tag3).toBe('MAC01-PWR-M03');

      expect(generateFunctionalTag('CNC-02', 'SYS-CTRL', 'PLC', [])).toBe('CNC02-CTRL-PLC01');
      expect(generateFunctionalTag('EXT-04', 'SYS-MECH', 'RED', [])).toBe('EXT04-MECH-RED01');
      expect(generateFunctionalTag('PRS-07', 'SYS-UTIL', 'PMP', [])).toBe('PRS07-UTIL-PMP01');
    });

    it('infers coherent subsystem codes and device prefixes from industrial designations', () => {
      expect(inferSubsystemCodeFromElement({ designation: 'Automate Siemens S7-1500' })).toBe('SYS-CTRL');
      expect(inferSubsystemCodeFromElement({ designation: 'Moteur Triphasé 22kW' })).toBe('SYS-PWR');
      expect(inferSubsystemCodeFromElement({ designation: 'Pompe Hydraulique Rexroth' })).toBe('SYS-UTIL');
      expect(inferSubsystemCodeFromElement({ designation: 'Réducteur à Engrenages SEW' })).toBe('SYS-MECH');

      expect(inferElementTagPrefix({ designation: 'Moteur Principal' })).toBe('M');
      expect(inferElementTagPrefix({ designation: 'Automate PLC' })).toBe('PLC');
      expect(inferElementTagPrefix({ designation: 'Réducteur arbre creux' })).toBe('RED');
      expect(inferElementTagPrefix({ designation: 'Pompe hydraulique' })).toBe('PMP');
    });
  });

  describe('2. Fail-Closed RBAC & Precondition Validation (Illegal States Unrepresentable)', () => {
    it('enforces fail-closed RBAC for Atomic Asset Swap across TEAM_FULL and SOLO_EXPERT', () => {
      expect(canExecuteAtomicComponentSwap('ADMIN')).toBe(true);
      expect(canExecuteAtomicComponentSwap('RESPONSABLE')).toBe(true);
      expect(canExecuteAtomicComponentSwap('RESPONSABLE_MAINTENANCE')).toBe(true);
      expect(canExecuteAtomicComponentSwap('RESPONSABLE_MAGASIN')).toBe(true);
      expect(canExecuteAtomicComponentSwap('SOLO_DIRECT', true)).toBe(true);

      // Fail-closed denials
      expect(canExecuteAtomicComponentSwap('VIEWER')).toBe(false);
      expect(canExecuteAtomicComponentSwap('VIEWER', true)).toBe(false);
      expect(canExecuteAtomicComponentSwap('OPERATEUR')).toBe(false);
      expect(canExecuteAtomicComponentSwap('TECHNICIEN')).toBe(false);
      expect(canExecuteAtomicComponentSwap('')).toBe(false);
      expect(canExecuteAtomicComponentSwap(undefined)).toBe(false);
    });

    it('rejects swapping in a component currently EN_BOBINAGE, already MONTE, or REFORME', () => {
      const machine = makeMachine();
      const motA = makeComponent();
      const motInBobinage = makeSpareComponent({
        id: 'MOT-BOB',
        id_warehouse_item: 'MOT-BOB',
        status: 'En bobinage',
        statut: 'En bobinage',
      });
      const motAlreadyMounted = makeComponent({
        id: 'MOT-OTHER',
        id_warehouse_item: 'MOT-OTHER',
        id_machine: 'MAC-02',
        id_machine_registered: 'MAC-02',
      });
      const motReforme = makeSpareComponent({
        id: 'MOT-HS',
        id_warehouse_item: 'MOT-HS',
        status: 'Réformé',
        statut: 'Réformé',
      });

      expect(isWarehouseItemMountedOnMachine(motA, 'MAC-01')).toBe(true);
      expect(isWarehouseItemAvailableForSwapIn(motInBobinage)).toBe(false);
      expect(isWarehouseItemAvailableForSwapIn(motAlreadyMounted)).toBe(false);
      expect(isWarehouseItemAvailableForSwapIn(motReforme)).toBe(false);

      const resBob = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-BOB',
        outgoingNextStatus: 'EN_BOBINAGE',
        warehouseItems: [motA, motInBobinage],
        machineElementsLedger: [],
        actorRole: 'ADMIN',
      });
      expect(resBob.ok).toBe(false);
      expect(resBob.error).toContain('disponible en réserve');

      const resMounted = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-OTHER',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [motA, motAlreadyMounted],
        machineElementsLedger: [],
        actorRole: 'ADMIN',
      });
      expect(resMounted.ok).toBe(false);

      const resSame = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-A',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [motA],
        machineElementsLedger: [],
        actorRole: 'ADMIN',
      });
      expect(resSame.ok).toBe(false);

      const resArchived = executeAtomicComponentSwap({
        machine: makeMachine({ status: 'ARCHIVEE', is_active: false }),
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-B',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [motA, makeSpareComponent()],
        machineElementsLedger: [],
        actorRole: 'ADMIN',
      });
      expect(resArchived.ok).toBe(false);

      const resRbac = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-B',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [motA, makeSpareComponent()],
        machineElementsLedger: [],
        actorRole: 'TECHNICIEN',
      });
      expect(resRbac.ok).toBe(false);
      expect(resRbac.error).toContain('RBAC');
    });

    it('rejects non-COMPONENT items (PART / structural organ)', () => {
      const machine = makeMachine();
      const partOut = makeComponent({
        id: 'PART-01',
        id_warehouse_item: 'PART-01',
        nature: 'PART',
        part_type: 'ARBRE',
      });
      const motB = makeSpareComponent();

      const res = executeAtomicComponentSwap({
        machine,
        outgoingItemId: 'PART-01',
        incomingItemId: 'MOT-B',
        outgoingNextStatus: 'EN_RESERVE',
        warehouseItems: [partOut, motB],
        machineElementsLedger: [],
        actorRole: 'ADMIN',
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('COMPONENT');
    });
  });

  describe('3. Full Transactional Atomic Asset Swap via Store (Zero rawStock Mutation + Audit + SortieExterne)', () => {
    it('executes Atomic Swap preserving outgoing history, anchoring incoming counter, opening SortieExterne, recording ASSET_SWAP audit, and leaving rawStock 100% untouched', () => {
      const store = useGmaoStore.getState();

      const compTemplate: ICompTemplate = {
        id: 'TPL-MOT-15KW',
        id_template: 'TPL-MOT-15KW',
        id_templates: 'TPL-MOT-15KW',
        code: 'TPL-MOT-15KW',
        libelle: 'Moteur Asynchrone 15kW',
        default_pm_tasks: [
          {
            id: 'PM-TPL-VIB',
            titre: 'Contrôle vibratoire & température paliers 15kW',
            iso_activity_code: 'INS',
            strategy_type: 'CBM',
            machine_condition: 'RUNNING',
            frequence: 'Mensuelle',
          },
        ],
      };

      const machine = makeMachine({ compteur_actuel: 15200 });
      const meterReadings: IMeterReading[] = [
        {
          id: 'MR-01',
          machineId: 'MAC-01',
          date_releve: '2026-04-01',
          valeur: 15200,
          valeur_precedente: 15000,
          delta: 200,
          unite: 'Heures',
          releve_par: 'Ing. Mehdi',
          source: 'MANUEL',
          createdAt: '2026-04-01T08:00:00.000Z',
        },
      ];
      const motA = makeComponent({
        id_template: 'TPL-MOT-15KW',
        id_templates: 'TPL-MOT-15KW',
      });
      const motB = makeSpareComponent({
        id_template: 'TPL-MOT-15KW',
        id_templates: 'TPL-MOT-15KW',
      });
      const stockPdr: IStockItem[] = [
        {
          id: 'STK-1',
          ref: 'ROUL-6308-2RS',
          designation: 'Roulement SKF 6308-2RS',
          stockInitial: 10,
          stockActuel: 10,
          seuil: 2,
          prixUnitaire: 145,
          unite: 'U',
        },
      ];
      const ledgerEntry: MachineElement = {
        id: 'BOM-MOT-A',
        id_machine_registered: 'MAC-01',
        element_type: 'COMPONENT',
        ref_element: 'MOT-A',
        designation: 'Moteur Asynchrone 15kW Leroy-Somer',
        qte_montee: 1,
        unite: 'U',
        criticalite: 'CRITIQUE',
        duree_vie_estimee_heures: 15000,
        heures_actuelles: 4820,
        compteur_installation: 7630,
        date_installation: '2025-01-15',
        subsystem_code: 'SYS-PWR',
        functional_tag: 'MAC01-PWR-M01',
        emplacement_machine: 'MAC01-PWR-M01',
        statut: 'A_REMPLACER',
      };

      store.setCompTemplates([compTemplate]);
      store.setMachines([machine]);
      store.setMeterReadings(meterReadings);
      store.setWarehouseItems([motA, motB]);
      store.setRawStock(stockPdr);
      store.setMouvements([]);
      store.setMachineElementsLedger([ledgerEntry]);

      const rawStockBefore = JSON.stringify(useGmaoStore.getState().rawStock);
      const mouvementsBefore = useGmaoStore.getState().mouvements.length;

      const result = useGmaoStore.getState().handleExecuteAtomicComponentSwap({
        machineId: 'MAC-01',
        outgoingItemId: 'MOT-A',
        incomingItemId: 'MOT-B',
        outgoingNextStatus: 'EN_BOBINAGE',
        reason: 'Isolement stator faible détecté au mégohmmètre',
        actor: 'Ing. Mehdi',
        actorId: 'USR-ADMIN-1',
        actorRole: 'ADMIN',
        dateIso: '2026-04-02',
        fournisseurExterne: 'Atelier Bobinage Nord',
      });

      expect(result.ok).toBe(true);
      expect(result.functionalTag).toBe('MAC01-PWR-M01');
      expect(result.subsystemCode).toBe('SYS-PWR');
      expect(result.installCounter).toBe(15200);
      expect(result.sortieCreatedCode).toBeTruthy();
      expect(result.inheritedPmTasksCount).toBe(1);

      const afterState = useGmaoStore.getState();

      // 1. Outgoing component unmounted, keeps 100% of prior historique_bobinage + new sortie + SWAP_OUT
      const updatedA = afterState.warehouseItems.find((w) => w.id_warehouse_item === 'MOT-A')!;
      expect(updatedA.rattachement_type).toBe('STOCK');
      expect(updatedA.id_machine_registered).toBe('');
      expect(updatedA.historique_bobinage?.length).toBeGreaterThanOrEqual(2);
      expect(
        updatedA.historique_bobinage?.some((h) => h.id_sortie === 'SORT-HIST-001')
      ).toBe(true);
      expect(updatedA.swap_history).toHaveLength(1);
      expect(updatedA.swap_history?.[0]).toMatchObject({
        action: 'SWAP_OUT',
        machine_id: 'MAC-01',
        functional_tag: 'MAC01-PWR-M01',
        counterpart_item_id: 'MOT-B',
      });

      // 2. Incoming component mounted on exact same functional_tag & subsystem, counter anchored, wear reset
      const updatedB = afterState.warehouseItems.find((w) => w.id_warehouse_item === 'MOT-B')!;
      expect(updatedB.rattachement_type).toBe('MACHINE');
      expect(updatedB.id_machine_registered).toBe('MAC-01');
      expect(updatedB.status).toBe('Monté');
      expect(updatedB.functional_tag).toBe('MAC01-PWR-M01');
      expect(updatedB.subsystem_code).toBe('SYS-PWR');
      expect(updatedB.compteur_installation).toBe(15200);
      expect(updatedB.heures_actuelles).toBe(0);
      expect(updatedB.swap_history).toHaveLength(1);
      expect(updatedB.swap_history?.[0]).toMatchObject({
        action: 'SWAP_IN',
        machine_id: 'MAC-01',
        functional_tag: 'MAC01-PWR-M01',
        counterpart_item_id: 'MOT-A',
      });

      // 3. Linked SortieExterne created ONLY for MOT-A
      expect(afterState.sortiesExterne).toHaveLength(1);
      expect(afterState.sortiesExterne[0].code_moteur_reel).toBe('MOT-A');
      expect(afterState.sortiesExterne[0].fournisseur_externe).toBe('Atelier Bobinage Nord');

      // 4. Ledger updated atomically with reset wear
      const updatedLedger = afterState.machineElementsLedger.find((e) => e.id === 'BOM-MOT-A')!;
      expect(updatedLedger.ref_element).toBe('MOT-B');
      expect(updatedLedger.functional_tag).toBe('MAC01-PWR-M01');
      expect(updatedLedger.heures_actuelles).toBe(0);
      expect(updatedLedger.compteur_installation).toBe(15200);
      expect(updatedLedger.statut).toBe('OPERATIONNEL');

      // 5. ZERO stock math touch (rawStock & mouvements 100% unchanged)
      expect(JSON.stringify(afterState.rawStock)).toBe(rawStockBefore);
      expect(afterState.mouvements.length).toBe(mouvementsBefore);

      // 6. Immutable ASSET_SWAP audit event recorded
      const swapAudit = afterState.auditEvents.find((ev) => ev.actionType === 'ASSET_SWAP');
      expect(swapAudit).toBeDefined();
      expect(swapAudit?.entityType).toBe('WAREHOUSE_ITEM');
      expect(swapAudit?.entityId).toBe('MAC01-PWR-M01');
      expect(swapAudit?.before).toMatchObject({ machine_id: 'MAC-01' });
      expect(swapAudit?.after).toMatchObject({
        machine_id: 'MAC-01',
        functional_tag: 'MAC01-PWR-M01',
        subsystem_code: 'SYS-PWR',
        outgoing_next_status: 'EN_BOBINAGE',
      });
    });
  });

  describe('4. IEC 81346 Sub-System Grouping & Backward Compatibility (NexusEngine + Blueprint)', () => {
    it('projects functional_tag/subsystem_code from mounted warehouseItems and groups elements with legacy UNASSIGNED fallback', () => {
      const mountedMotor = makeComponent({
        id_warehouse_item: 'MOT-10',
        subsystem_code: 'SYS-PWR',
        functional_tag: 'MAC01-PWR-M01',
      });
      const ledger: MachineElement[] = [
        {
          id: 'BOM-ROUL-1',
          id_machine_registered: 'MAC-01',
          element_type: 'PDR',
          ref_element: 'ROUL-6308',
          designation: 'Roulement moteur 6308',
          parent_component_key: 'MOT-10',
          qte_montee: 2,
          // No explicit subsystem_code -> must inherit SYS-PWR from parent MOT-10!
        },
        {
          id: 'BOM-PLC-1',
          id_machine_registered: 'MAC-01',
          element_type: 'COMPONENT',
          ref_element: 'PLC-S7',
          designation: 'Automate S7-1200',
          subsystem_code: 'SYS-CTRL',
          functional_tag: 'MAC01-CTRL-PLC01',
          qte_montee: 1,
        },
        {
          id: 'BOM-LEGACY-1',
          id_machine_registered: 'MAC-01',
          element_type: 'PDR',
          ref_element: 'COUR-B52',
          designation: 'Courroie héritée sans sous-système',
          qte_montee: 1,
        },
      ];

      const unified = buildUnifiedMachineNexusElements('MAC-01', ledger, [mountedMotor]);
      const projectedMotor = unified.find((e) => e.ref_element === 'MOT-10');
      expect(projectedMotor?.subsystem_code).toBe('SYS-PWR');
      expect(projectedMotor?.functional_tag).toBe('MAC01-PWR-M01');

      const subsystemTree = buildNexusSubsystemTree(unified, unified);
      expect(subsystemTree.assignedCount).toBe(3); // MOT-10 + ROUL-6308 (inherited!) + PLC-S7
      expect(subsystemTree.unassignedCount).toBe(1); // COUR-B52

      const pwrBucket = subsystemTree.subsystems.find((b) => b.code === 'SYS-PWR');
      expect(pwrBucket?.totalElements).toBe(2);
      expect(pwrBucket?.tree.organeGroups).toHaveLength(1);
      expect(pwrBucket?.tree.organeGroups[0].children.map((c) => c.ref_element)).toEqual([
        'ROUL-6308',
      ]);

      const ctrlBucket = subsystemTree.subsystems.find((b) => b.code === 'SYS-CTRL');
      expect(ctrlBucket?.totalElements).toBe(1);

      const legacyBucket = subsystemTree.subsystems.find((b) => b.code === 'UNASSIGNED');
      expect(legacyBucket?.totalElements).toBe(1);
      expect(legacyBucket?.tree.standalonePdrs[0].ref_element).toBe('COUR-B52');
    });
  });

  describe('5. Type A ENTREPOT_BOM Round-Trip (JSON + Excel), Fail-Closed Validation & Template Inheritance', () => {
    it('preserves default_subsystem_code across ENTREPOT_BOM JSON & Type A .xlsx round-trips', () => {
      const template = getEntrepotBomOfficialTemplate();
      const commitReport = validateAndCommitEntrepotBomBundle(template, {
        mode: 'MERGE',
        origin: 'JSON_BUNDLE',
        dryRun: false,
        actorRole: 'ADMIN',
      });
      expect(commitReport.success).toBe(true);
      expect(commitReport.committed).toBe(true);

      const state = useGmaoStore.getState();
      const motTpl = state.compTemplates.find(
        (t) => t.id_template === 'TPL-MOT-3PH-40KW-1430-001'
      );
      expect(motTpl?.default_subsystem_code).toBe('SYS-PWR');

      const mecPart = state.partDesignations.find((p) => p.ref === 'MEC-01');
      expect(mecPart?.default_subsystem_code).toBe('SYS-MECH');

      // Reverse export -> Type A .xlsx -> parse -> dryRun validate
      const exported = exportEntrepotBomBundle();
      expect(exported.compTemplates[0].default_subsystem_code).toBe('SYS-PWR');
      expect(exported.partDesignations[0].default_subsystem_code).toBe('SYS-MECH');

      const xlsxBuffer = buildTypeAExcelWorkbookBuffer('ENTREPOT_BOM', exported);
      const parsed = parseTypeAExcelWorkbook(xlsxBuffer);
      expect(parsed.ok).toBe(true);
      expect(parsed.bundleType).toBe('ENTREPOT_BOM');

      const dryReport = validateAndCommitEntrepotBomBundle(parsed.payload as any, {
        mode: 'MERGE',
        origin: 'EXCEL',
        dryRun: true,
        actorRole: 'ADMIN',
      });
      expect(dryReport.success).toBe(true);
      expect(dryReport.staging.nextCompTemplates[0].default_subsystem_code).toBe('SYS-PWR');
      expect(dryReport.staging.nextPartDesignations[0].default_subsystem_code).toBe('SYS-MECH');
    });

    it('rejects invalid default_subsystem_code and forbids physical functional_tag / swap_history inside Level 2 ENTREPOT_BOM', () => {
      const template = getEntrepotBomOfficialTemplate();
      const badReport = validateAndCommitEntrepotBomBundle(
        {
          ...template,
          compTemplates: [
            {
              ...template.compTemplates![0],
              default_subsystem_code: 'SYS-INVALID',
            },
          ],
          partDesignations: [
            {
              ...template.partDesignations![0],
              functional_tag: 'DET01-MECH-TR01',
              swap_history: [],
            } as any,
          ],
        },
        { dryRun: true, actorRole: 'ADMIN' }
      );

      expect(badReport.success).toBe(false);
      expect(
        badReport.rejected.some(
          (r) => r.stage === '06_COMP_TEMPLATES' && r.code === 'SCHEMA_MISMATCH'
        )
      ).toBe(true);
      expect(
        badReport.rejected.some(
          (r) => r.stage === '06_PART_DESIGNATIONS' && r.code === 'FORBIDDEN_BUNDLE_FIELD'
        )
      ).toBe(true);
    });

    it('respects CompTemplate default_subsystem_code in inferSubsystemCodeFromElement before heuristics', () => {
      const inferred = inferSubsystemCodeFromElement(
        { designation: 'Bloc générique sans mot-clé' },
        { default_subsystem_code: 'SYS-UTIL' }
      );
      expect(inferred).toBe('SYS-UTIL');
    });

    it('exports Wave 3 operational fields (functional_tag, subsystem_code, compteur_installation, swap_history) in Excel Warehouse_Items and Machine_BOM_Ledger even when row 0 omits them', async () => {
      const wb = await excelEngineService.buildGmaoWorkbook({
        warehouseItems: [
          {
            id: 'WH-PLAIN',
            id_warehouse_item: 'WH-PLAIN',
            nature: 'COMPONENT',
            designation: 'Piece standard sans tag',
            status: 'EN_RESERVE',
          } as IWarehouseItem,
          {
            id: 'WH-TAGGED',
            id_warehouse_item: 'WH-TAGGED',
            nature: 'COMPONENT',
            designation: 'Moteur Principal 7.5KW',
            id_machine_registered: 'MAC-01',
            status: 'MONTE',
            functional_tag: 'MAC01-PWR-M01',
            subsystem_code: 'SYS-PWR',
            compteur_installation: 4200,
            swap_history: [
              {
                date: '2026-06-01T10:00:00Z',
                action: 'SWAP_IN',
                machine_id: 'MAC-01',
                functional_tag: 'MAC01-PWR-M01',
                subsystem_code: 'SYS-PWR',
                reason: 'SWAP-VERIFY-01',
              },
            ],
          } as IWarehouseItem,
        ],
        machineElementsLedger: [
          {
            id: 'LED-1',
            id_machine_registered: 'MAC-01',
            designation: 'Moteur Principal 7.5KW',
            functional_tag: 'MAC01-PWR-M01',
            subsystem_code: 'SYS-PWR',
            compteur_installation: 4200,
          },
        ],
      });

      const whSheet = wb.getWorksheet('Warehouse_Items');
      expect(whSheet).toBeDefined();
      const whHeaders = (whSheet!.getRow(1).values as Array<unknown>).map((v) => String(v || ''));
      expect(whHeaders).toContain('functional_tag');
      expect(whHeaders).toContain('subsystem_code');
      expect(whHeaders).toContain('compteur_installation');
      expect(whHeaders).toContain('swap_history');

      const row2 = whSheet!.getRow(3).values as Array<unknown>;
      const tagCol = whHeaders.indexOf('functional_tag');
      const swapCol = whHeaders.indexOf('swap_history');
      expect(row2[tagCol]).toBe('MAC01-PWR-M01');
      expect(String(row2[swapCol])).toContain('SWAP-VERIFY-01');

      const bomSheet = wb.getWorksheet('Machine_BOM_Ledger');
      expect(bomSheet).toBeDefined();
      const bomHeaders = (bomSheet!.getRow(1).values as Array<unknown>).map((v) => String(v || ''));
      expect(bomHeaders).toContain('functional_tag');
      expect(bomHeaders).toContain('subsystem_code');
    });
  });
});

