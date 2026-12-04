import { beforeEach, describe, expect, it } from 'vitest';
import {
  ISO_ACTIVITY_CATALOG,
  buildInheritanceIdempotencyKey,
  canPropagateCompTemplatePm,
  instantiatePmTasksFromCompTemplate,
  interpolateAcceptanceCriteria,
  normalizeEn13306StrategyType,
  normalizeIsoActivityCode,
  previewMasterUpdatePropagation,
  resolveIsoActivityFromLegacyAction,
  resolveTemplateNameplateSummary,
} from '../../application/services/preventive/ComponentTemplateInheritanceService';
import { ActionService } from '../../application/services/preventive/ActionService';
import {
  validateAndCommitEntrepotBomBundle,
  validateAndCommitPmCatalogBundle,
} from '../../services/import/unifiedImportPipeline';
import type { ICompTemplate, IMachine, IWarehouseItem } from '../../types/domain';
import type { IPreventiveActionCatalogItem, PreventiveTaskItem } from '../../types/store';
import { useGmaoStore } from '../../store/useGmaoStore';
import { applyBlueprintPlanToActiveMachines } from '../../core/domain/Blueprint';
import { DataGateway } from '../../application/DataGateway';

function buildMotorTemplate(overrides: Partial<ICompTemplate> = {}): ICompTemplate {
  return {
    id_templates: 'CTPL-MOT-7.5KW',
    id_family: 'CFAM-MOT',
    libelle: 'Moteur Asynchrone Triphasé 7.5 kW IE3',
    domaine_technique: 'ELECTRIQUE',
    courant_nominal_a: 15,
    tension_nominale: '400V',
    indice_protection: 'IP55',
    type_fixation: 'B3',
    specs: { puissance_kw: '7.5', vitesse_rpm: '1450' },
    default_pdr_slots: [
      { slot_code: 'BRG-FRONT', label: 'Roulement Avant', default_pdr_ref: 'PDR-6207-2RS', qte: 1 },
      { slot_code: 'BRG-REAR', label: 'Roulement Arrière', default_pdr_ref: 'PDR-6206-2RS', qte: 1 },
    ],
    default_pm_tasks: [
      {
        id: 'PM-AMP-CHECK',
        titre: 'Mesure intensité & température paliers',
        iso_activity_code: 'MON',
        strategy_type: 'CBM',
        machine_condition: 'RUNNING',
        frequence: 'Mensuel',
        duree_estimee: '15 min',
        acceptance_criteria_template:
          'I <= {{courant_nominal_a}} A · U = {{tension_nominale}} V · T < 70°C',
      },
      {
        id: 'PM-BRG-LUB',
        titre: 'Graissage paliers & contrôle fixation',
        iso_activity_code: 'LUB',
        strategy_type: 'SYSTEMATIC',
        machine_condition: 'SHUTDOWN',
        frequence: 'Trimestriel',
        compteur_seuil_intervalle: 1500,
        duree_estimee: '30 min',
        acceptance_criteria_template:
          'Fixation {{type_fixation}} serrée · Étanchéité {{indice_protection}} intacte',
        default_pdr_refs: [{ ref: 'PDR-GRAISSE-LITHIUM', qte: 1 }],
      },
    ],
    ...overrides,
  };
}

function buildMachine(code: string, overrides: Partial<IMachine> = {}): IMachine {
  return {
    id_machine_registered: code,
    code_machine: code,
    designation: `Machine ${code}`,
    id_zone_default: 'Z-PROD',
    status: 'ACTIF',
    compteur_heures: 1000,
    ...overrides,
  };
}

function buildMountedMotor(
  id: string,
  machineCode: string,
  templateId = 'CTPL-MOT-7.5KW',
  overrides: Partial<IWarehouseItem> = {}
): IWarehouseItem {
  return {
    id_warehouse_item: id,
    nature: 'COMPONENT',
    designation: `Moteur Principal ${id}`,
    id_templates: templateId,
    id_machine_registered: machineCode,
    statut: 'MONTE',
    ...overrides,
  };
}

describe('Wave 2 — EN 13306 Preventive Task Card & CompTemplate Inheritance Engine', () => {
  beforeEach(() => {
    useGmaoStore.setState({
      compTemplates: [],
      machines: [],
      warehouseItems: [],
      preventiveTasks: [],
      auditEvents: [],
    });
  });

  describe('1. Dynamic Nameplate Interpolation', () => {
    it('interpolates courant_nominal_a, tension_nominale, indice_protection, and type_fixation without duplicate units', () => {
      const tpl = buildMotorTemplate({
        courant_nominal_a: '15A',
        tension_nominale: '400V',
        indice_protection: 'IP55',
        type_fixation: 'B3',
      });

      const resolved = interpolateAcceptanceCriteria(
        'I <= {{courant_nominal_a}} A · U = {{tension_nominale}} V · {{indice_protection}} · {{type_fixation}}',
        tpl
      );

      expect(resolved).toBe('I <= 15 A · U = 400 V · IP55 · B3');
    });

    it('prioritizes physical warehouse component overrides over CompTemplate defaults', () => {
      const tpl = buildMotorTemplate({ courant_nominal_a: 15 });
      const physicalMotor = buildMountedMotor('COMP-M01', 'MAC-01', 'CTPL-MOT-7.5KW', {
        courant_nominal_a: 18.5,
      } as Partial<IWarehouseItem>);

      const resolved = interpolateAcceptanceCriteria('I <= {{courant_nominal_a}} A', tpl, physicalMotor);
      expect(resolved).toBe('I <= 18.5 A');
    });

    it('preserves unresolved placeholders transparently when nameplate value is missing', () => {
      const tpl = buildMotorTemplate({ courant_nominal_a: undefined });
      const resolved = interpolateAcceptanceCriteria('I <= {{courant_nominal_a}} A', tpl);
      expect(resolved).toBe('I <= {{courant_nominal_a}} A');
    });

    it('resolves nested catalog specs (specs.alimentation, specs.courant, specs.A, specs.V) cleanly', () => {
      const catalogMotor: ICompTemplate = {
        id_templates: 'TPL-MOT-ASYNC-041',
        libelle: 'Moteur Asynchrone 13 KW 18 CV 1440 tr/min',
        specs: {
          alimentation: 'Triphasé 380V',
          courant: '24,5A',
        },
      };

      const summary = resolveTemplateNameplateSummary(catalogMotor);
      expect(summary.courant).toBe('24,5A');
      expect(summary.tension).toBe('Triphasé 380V');

      const resolved = interpolateAcceptanceCriteria(
        'I <= {{courant_nominal_a}} A · U = {{tension_nominale}}',
        catalogMotor
      );
      expect(resolved).toBe('I <= 24,5 A · U = Triphasé 380V');
    });
  });

  describe('2. Pure Instantiation & Idempotency Guard', () => {
    it('clones default_pm_tasks with EN 13306 fields, dynamic acceptance_criteria, and meter thresholds', () => {
      const tpl = buildMotorTemplate();
      const machine = buildMachine('MAC-01', { compteur_heures: 1200 });
      const motor = buildMountedMotor('COMP-MOT-01', 'MAC-01');

      const res = instantiatePmTasksFromCompTemplate(tpl, machine, motor, []);
      expect(res.tasksToCreate).toHaveLength(2);
      expect(res.skippedExistingCount).toBe(0);
      expect(res.protectedCustomizedCount).toBe(0);

      const [ampTask, lubTask] = res.tasksToCreate;
      expect(ampTask.iso_activity_code).toBe('MON');
      expect(ampTask.strategy_type).toBe('CBM');
      expect(ampTask.machine_condition).toBe('RUNNING');
      expect(ampTask.acceptance_criteria).toBe('I <= 15 A · U = 400 V · T < 70°C');
      expect(ampTask.inherited_from_comp_template_id).toBe('CTPL-MOT-7.5KW');
      expect(ampTask.inheritance_key).toBe(
        buildInheritanceIdempotencyKey('MAC-01', 'COMP-MOT-01', 'PM-AMP-CHECK')
      );

      expect(lubTask.iso_activity_code).toBe('LUB');
      expect(lubTask.strategy_type).toBe('SYSTEMATIC');
      expect(lubTask.machine_condition).toBe('SHUTDOWN');
      expect(lubTask.type_declencheur).toBe('HYBRIDE');
      expect(lubTask.compteur_seuil_intervalle).toBe(1500);
      expect(lubTask.compteur_prochain_declenchement).toBe(2700);
      expect(lubTask.pdr_ref).toBe('PDR-GRAISSE-LITHIUM');
      expect(lubTask.acceptance_criteria).toBe('Fixation B3 serrée · Étanchéité IP55 intacte');
    });

    it('prevents duplicates on rerun or component remount via idempotency key', () => {
      const tpl = buildMotorTemplate();
      const machine = buildMachine('MAC-01');
      const motor = buildMountedMotor('COMP-MOT-01', 'MAC-01');

      const firstRun = instantiatePmTasksFromCompTemplate(tpl, machine, motor, []);
      expect(firstRun.tasksToCreate).toHaveLength(2);

      const secondRun = instantiatePmTasksFromCompTemplate(tpl, machine, motor, firstRun.tasksToCreate);
      expect(secondRun.tasksToCreate).toHaveLength(0);
      expect(secondRun.skippedExistingCount).toBe(2);
      expect(secondRun.protectedCustomizedCount).toBe(0);
    });
  });

  describe('3. Non-Destructive Master Update Preview, Store Propagation, Customization Protection & Audit', () => {
    it('skips archived machines and unmounted reserve components while targeting active mounted assets', () => {
      const tpl = buildMotorTemplate();
      const machines: IMachine[] = [
        buildMachine('MAC-01', { status: 'ACTIF' }),
        buildMachine('MAC-02', { status: 'ACTIF' }),
        buildMachine('MAC-ARCH', { status: 'ARCHIVEE' }),
      ];
      const warehouseItems: IWarehouseItem[] = [
        buildMountedMotor('COMP-01', 'MAC-01'),
        buildMountedMotor('COMP-02', 'MAC-02'),
        buildMountedMotor('COMP-ARCH', 'MAC-ARCH'),
        buildMountedMotor('COMP-RES', 'MAC-01', 'CTPL-MOT-7.5KW', { statut: 'EN_RESERVE' }),
        buildMountedMotor('COMP-BOB', 'MAC-02', 'CTPL-MOT-7.5KW', { statut: 'EN_BOBINAGE' }),
      ];

      const preview = previewMasterUpdatePropagation(tpl, machines, warehouseItems, []);
      expect(preview.affectedMachinesCount).toBe(2);
      expect(preview.matchedComponentsCount).toBe(2);
      expect(preview.tasksToCreate).toHaveLength(4);
      expect(preview.tasksToCreate.every((t) => t.id_machine !== 'MAC-ARCH')).toBe(true);
    });

    it('Master Update adds ONLY missing tasks, never overwrites customized tasks, and logs AUDIT_EVENTS', () => {
      const tpl = buildMotorTemplate({
        default_pm_tasks: [buildMotorTemplate().default_pm_tasks![0]],
      });
      const mac1 = buildMachine('MAC-01');
      const comp1 = buildMountedMotor('COMP-01', 'MAC-01');

      useGmaoStore.setState({
        compTemplates: [tpl],
        machines: [mac1],
        warehouseItems: [comp1],
        preventiveTasks: [],
        auditEvents: [],
      });

      // First propagation: creates 1 task (PM-AMP-CHECK)
      const firstResult = useGmaoStore
        .getState()
        .handlePropagateCompTemplatePmTasks('CTPL-MOT-7.5KW', { actorRole: 'ADMIN' });
      expect(firstResult.ok).toBe(true);
      expect(firstResult.createdCount).toBe(1);
      expect(firstResult.affectedMachinesCount).toBe(1);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(1);

      const createdTask = useGmaoStore.getState().preventiveTasks[0];
      expect(createdTask.acceptance_criteria).toBe('I <= 15 A · U = 400 V · T < 70°C');

      // Engineer manually customizes the inherited task on MAC-01
      useGmaoStore.getState().handleUpdateTask(createdTask.id, {
        acceptance_criteria: 'I <= 13.5 A (Seuil durci atelier) · T < 65°C',
        frequence: 'Hebdo',
      });
      const customizedTask = useGmaoStore.getState().preventiveTasks[0];
      expect(customizedTask.is_customized_override).toBe(true);
      expect(customizedTask.acceptance_criteria).toBe(
        'I <= 13.5 A (Seuil durci atelier) · T < 65°C'
      );

      // Now CompTemplate adds a second standard PM task (PM-BRG-LUB) and runs Master Update again
      const updatedTemplate = buildMotorTemplate();
      useGmaoStore.setState({ compTemplates: [updatedTemplate] });

      const secondResult = useGmaoStore
        .getState()
        .handlePropagateCompTemplatePmTasks('CTPL-MOT-7.5KW', {
          actorRole: 'RESPONSABLE_MAINTENANCE',
        });

      expect(secondResult.ok).toBe(true);
      expect(secondResult.createdCount).toBe(1); // ONLY the missing PM-BRG-LUB task is added
      expect(secondResult.protectedCustomizedCount).toBe(1);
      expect(secondResult.skippedExistingCount).toBe(0);

      const tasksAfter = useGmaoStore.getState().preventiveTasks;
      expect(tasksAfter).toHaveLength(2);

      // Customized task MUST remain strictly intact
      const preservedTask = tasksAfter.find((t) => String(t.id) === String(createdTask.id));
      expect(preservedTask?.acceptance_criteria).toBe(
        'I <= 13.5 A (Seuil durci atelier) · T < 65°C'
      );
      expect(preservedTask?.frequence).toBe('Hebdo');

      // Missing task was added cleanly
      const newlyAddedTask = tasksAfter.find(
        (t) => t.inherited_template_task_id === 'PM-BRG-LUB'
      );
      expect(newlyAddedTask).toBeDefined();
      expect(newlyAddedTask?.machine_condition).toBe('SHUTDOWN');

      // Verify AUDIT_EVENTS recorded both Master Update propagations
      const masterUpdateAudits = useGmaoStore
        .getState()
        .auditEvents.filter((ev) => ev.actionType === 'COMP_TEMPLATE_PM_MASTER_UPDATE');
      expect(masterUpdateAudits.length).toBeGreaterThanOrEqual(2);
      const latestAudit = masterUpdateAudits[0];
      expect(latestAudit.entityType).toBe('COMP_TEMPLATE');
      expect(latestAudit.entityId).toBe('CTPL-MOT-7.5KW');
      expect(latestAudit.after).toMatchObject({
        createdCount: 1,
        protectedCustomizedCount: 1,
      });
    });
  });

  describe('4. RBAC Security & Legacy Backward Compatibility', () => {
    it('enforces fail-closed RBAC on Master Update propagation', () => {
      expect(canPropagateCompTemplatePm('ADMIN')).toBe(true);
      expect(canPropagateCompTemplatePm('RESPONSABLE_MAINTENANCE')).toBe(true);
      expect(canPropagateCompTemplatePm('TECHNICIEN')).toBe(false);
      expect(canPropagateCompTemplatePm('OPERATEUR')).toBe(false);
      expect(canPropagateCompTemplatePm('RESPONSABLE_MAGASIN')).toBe(false);
      expect(canPropagateCompTemplatePm('VIEWER')).toBe(false);
      expect(canPropagateCompTemplatePm('')).toBe(false);

      useGmaoStore.setState({
        compTemplates: [buildMotorTemplate()],
        machines: [buildMachine('MAC-01')],
        warehouseItems: [buildMountedMotor('COMP-01', 'MAC-01')],
        preventiveTasks: [],
        auditEvents: [],
      });

      const denied = useGmaoStore
        .getState()
        .handlePropagateCompTemplatePmTasks('CTPL-MOT-7.5KW', { actorRole: 'TECHNICIEN' });
      expect(denied.ok).toBe(false);
      expect(denied.createdCount).toBe(0);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(0);
    });

    it('remains 100% backward compatible with legacy CompTemplate and PreventiveTaskItem records', () => {
      const legacyTemplate: ICompTemplate = {
        id_templates: 'CTPL-LEGACY-01',
        libelle: 'Pompe Ancienne',
      };
      const legacyTask: PreventiveTaskItem = {
        id: 'LEG-1',
        id_machine: 'MAC-01',
        composant: 'Filtre air',
        action_code: 'N',
        frequence: 'Mensuel',
      };

      const preview = previewMasterUpdatePropagation(
        legacyTemplate,
        [buildMachine('MAC-01')],
        [buildMountedMotor('COMP-LEG', 'MAC-01', 'CTPL-LEGACY-01')],
        [legacyTask]
      );
      expect(preview.tasksToCreate).toHaveLength(0);
      expect(resolveIsoActivityFromLegacyAction('C')).toBe('INS');
      expect(resolveIsoActivityFromLegacyAction('G')).toBe('LUB');
      expect(resolveIsoActivityFromLegacyAction('N')).toBe('CLN');
      expect(resolveIsoActivityFromLegacyAction('R')).toBe('ADJ');
      expect(resolveIsoActivityFromLegacyAction('V')).toBe('RPL');
    });
  });

  describe('5. Live Mount-Time Inheritance (handleInheritPmTasksForMountedComponent)', () => {
    it('automatically inherits EN 13306 PM tasks when a component is mounted on an active machine, logs COMP_TEMPLATE_PM_MOUNT_INHERITED audit, and is idempotent on remount', () => {
      const tpl = buildMotorTemplate();
      const mac = buildMachine('MAC-01');
      const mountedMotor = buildMountedMotor('COMP-LIVE-01', 'MAC-01');

      useGmaoStore.setState({
        compTemplates: [tpl],
        machines: [mac],
        warehouseItems: [mountedMotor],
        preventiveTasks: [],
        auditEvents: [],
      });

      const firstMount = useGmaoStore
        .getState()
        .handleInheritPmTasksForMountedComponent(mountedMotor, {
          actorRole: 'RESPONSABLE_MAINTENANCE',
          actorName: 'Ingénieur Fiabilité',
          source: 'MOUNT',
        });

      expect(firstMount.ok).toBe(true);
      expect(firstMount.createdCount).toBe(2);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(2);

      // Verify audit event COMP_TEMPLATE_PM_MOUNT_INHERITED was recorded
      const mountAudit = useGmaoStore
        .getState()
        .auditEvents.find((ev) => ev.actionType === 'COMP_TEMPLATE_PM_MOUNT_INHERITED');
      expect(mountAudit).toBeDefined();
      expect(mountAudit?.entityType).toBe('WAREHOUSE_ITEM');
      expect(mountAudit?.entityId).toBe('COMP-LIVE-01');
      expect(mountAudit?.after).toMatchObject({
        templateId: 'CTPL-MOT-7.5KW',
        machineId: 'MAC-01',
        createdCount: 2,
      });

      // Re-mounting the same component must be idempotent (0 duplicates)
      const secondMount = useGmaoStore
        .getState()
        .handleInheritPmTasksForMountedComponent(mountedMotor, {
          actorRole: 'RESPONSABLE_MAINTENANCE',
          source: 'REMOUNT_RETURN',
        });
      expect(secondMount.ok).toBe(true);
      expect(secondMount.createdCount).toBe(0);
      expect(secondMount.skippedExistingCount).toBe(2);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(2);
    });

    it('skips inheritance when component is in stock (EN_RESERVE) or machine is archived', () => {
      const tpl = buildMotorTemplate();
      const mac = buildMachine('MAC-01');
      const reserveMotor = buildMountedMotor('COMP-RES-01', '', 'CTPL-MOT-7.5KW', {
        statut: 'EN_RESERVE',
        id_machine_registered: '',
      });

      useGmaoStore.setState({
        compTemplates: [tpl],
        machines: [mac],
        warehouseItems: [reserveMotor],
        preventiveTasks: [],
        auditEvents: [],
      });

      const res = useGmaoStore.getState().handleInheritPmTasksForMountedComponent(reserveMotor);
      expect(res.ok).toBe(false);
      expect(res.createdCount).toBe(0);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(0);
    });
  });

  describe('6. Blueprint × CompTemplate Precedence & Conflict Guard', () => {
    it('prevents applyBlueprintPlanToActiveMachines from creating a duplicate task when a CompTemplate-inherited task already covers the same component and action', () => {
      const tpl = buildMotorTemplate();
      const mac = buildMachine('MAC-01', { id_blueprint: 'BP-LINE-01' });
      const motor = buildMountedMotor('COMP-MOT-01', 'MAC-01', 'CTPL-MOT-7.5KW', {
        designation: 'Moteur Principal 7.5kW',
      });

      // 1. Inherit tasks from CompTemplate first (LUB -> action_code 'G' and MON -> action_code 'C')
      const inherited = instantiatePmTasksFromCompTemplate(tpl, mac, motor, []);
      expect(inherited.tasksToCreate).toHaveLength(2);

      // 2. Apply a Blueprint plan that includes a conflicting component task ('G' on Moteur Principal)
      //    and a non-conflicting global machine task ('N' on Machine entière)
      const bpResult = applyBlueprintPlanToActiveMachines(
        {
          id_blueprint: 'BP-LINE-01',
          preventivePlanItems: [
            {
              id: 'BP-ITEM-CONFLICT',
              composant: 'Moteur Principal 7.5kW',
              action_code: 'G',
              frequence: 'Mensuel',
              description: 'Graissage moteur principal',
            },
            {
              id: 'BP-ITEM-GLOBAL',
              composant: 'Machine entière',
              action_code: 'N',
              frequence: 'Hebdomadaire',
              description: 'Nettoyage général châssis machine',
            },
          ],
        },
        [mac],
        inherited.tasksToCreate,
        [motor]
      );

      // The conflicting component task is skipped (CompTemplate takes precedence),
      // while the global machine task is added cleanly
      expect(bpResult.skippedCompTemplateConflicts).toBe(1);
      expect(bpResult.addedCount).toBe(1);
      expect(bpResult.addedTasks[0].composant).toBe('Machine entière');
      expect(bpResult.updatedTasks).toHaveLength(3);
    });
  });

  describe('7. Official Demo Seed CompTemplates (default_pm_tasks & default_pdr_slots Round-Trip)', () => {
    it('preserves default_pm_tasks, default_pdr_slots, and fmea_profile_code when loading official demo data via DataGateway', () => {
      const demoBundle = DataGateway.getOfficialDemoBundle();
      const seededWithPm = (demoBundle.entrepotBom?.compTemplates || []).filter(
        (t) => Array.isArray(t.default_pm_tasks) && t.default_pm_tasks.length > 0
      );
      expect(seededWithPm.length).toBeGreaterThanOrEqual(5);

      const tpl041 = seededWithPm.find((t) => t.code_comp_template === 'TPL-MOT-ASYNC-041');
      expect(tpl041).toBeDefined();
      expect(tpl041?.fmea_profile_code).toBe('MOTOR_ELECTRIC');
      expect(tpl041?.default_pm_tasks?.length).toBeGreaterThanOrEqual(2);
      expect(tpl041?.default_pdr_slots?.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('8. EN 13306 strategy_type Canonical Normalization (SSOT)', () => {
    it('normalizes canonical values, legacy tokens, aliases, and returns undefined for empty/unknown without inventing', () => {
      // Canonical passthrough
      expect(normalizeEn13306StrategyType('SYSTEMATIC')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType('CBM')).toBe('CBM');

      // Mandatory legacy mappings
      expect(normalizeEn13306StrategyType('TIME_BASED')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType('CONDITION_BASED')).toBe('CBM');

      // Case, whitespace, hyphen, and documented aliases
      expect(normalizeEn13306StrategyType(' time_based ')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType('time-based')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType('TIME')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType('CALENDAR')).toBe('SYSTEMATIC');
      expect(normalizeEn13306StrategyType(' condition_based ')).toBe('CBM');
      expect(normalizeEn13306StrategyType('CONDITION')).toBe('CBM');
      expect(normalizeEn13306StrategyType('Conditionnelle')).toBe('CBM');

      // Empty / unknown must return undefined (never invent)
      expect(normalizeEn13306StrategyType('')).toBeUndefined();
      expect(normalizeEn13306StrategyType('   ')).toBeUndefined();
      expect(normalizeEn13306StrategyType(null)).toBeUndefined();
      expect(normalizeEn13306StrategyType(undefined)).toBeUndefined();
      expect(normalizeEn13306StrategyType(42)).toBeUndefined();
      expect(normalizeEn13306StrategyType('RUN_TO_FAILURE')).toBeUndefined();
      expect(normalizeEn13306StrategyType('UNKNOWN_STRATEGY')).toBeUndefined();
    });

    it('normalizes legacy strategy_type values during CompTemplate inheritance and omits unknown ones', () => {
      const legacyTpl = buildMotorTemplate({
        id_templates: 'CTPL-LEGACY-STRAT',
        default_pm_tasks: [
          {
            id: 'LEG-T1',
            titre: 'Graissage périodique',
            iso_activity_code: 'LUB',
            strategy_type: 'TIME_BASED' as unknown as 'SYSTEMATIC',
            machine_condition: 'RUNNING',
            frequence: 'Mensuel',
          },
          {
            id: 'LEG-T2',
            titre: 'Analyse vibratoire',
            iso_activity_code: 'MON',
            strategy_type: 'CONDITION_BASED' as unknown as 'CBM',
            machine_condition: 'RUNNING',
            frequence: 'Trimestriel',
          },
          {
            id: 'LEG-T3',
            titre: 'Inspection générale sans stratégie valide',
            iso_activity_code: 'INS',
            strategy_type: 'INVALID_VAL' as unknown as 'SYSTEMATIC',
            machine_condition: 'SHUTDOWN',
            frequence: 'Annuel',
          },
        ],
      });

      const res = instantiatePmTasksFromCompTemplate(
        legacyTpl,
        buildMachine('MAC-01'),
        buildMountedMotor('COMP-LEG-STRAT', 'MAC-01', 'CTPL-LEGACY-STRAT'),
        []
      );

      expect(res.tasksToCreate).toHaveLength(3);
      expect(res.tasksToCreate[0].strategy_type).toBe('SYSTEMATIC');
      expect(res.tasksToCreate[1].strategy_type).toBe('CBM');
      expect(res.tasksToCreate[2].strategy_type).toBeUndefined();
      expect('strategy_type' in res.tasksToCreate[2]).toBe(false);

      // No created task may ever retain legacy tokens
      const rawStrategies = res.tasksToCreate.map((t) => String(t.strategy_type || ''));
      expect(rawStrategies).not.toContain('TIME_BASED');
      expect(rawStrategies).not.toContain('CONDITION_BASED');
    });

    it('normalizes strategy_type on Type A imports (PM_CATALOG & ENTREPOT_BOM) and ActionService CRUD', () => {
      const pmReport = validateAndCommitPmCatalogBundle(
        {
          bundleType: 'PM_CATALOG',
          actions: [
            {
              code_action: 'G',
              libelle: 'Graissage',
              iso_activity_code: 'LUB',
              strategy_type: 'TIME_BASED',
              machine_condition: 'RUNNING',
            },
            {
              code_action: 'C',
              libelle: 'Contrôle',
              iso_activity_code: 'INS',
              strategy_type: 'CONDITION_BASED',
              machine_condition: 'RUNNING',
            },
            {
              code_action: 'N',
              libelle: 'Nettoyage',
              iso_activity_code: 'CLN',
              strategy_type: 'UNRECOGNIZED',
            },
          ],
          guides: [],
        },
        { mode: 'MERGE', dryRun: true, existingPreventiveActions: [], existingPreventiveGuides: [] }
      );
      expect(pmReport.success).toBe(true);
      const actG = pmReport.staging.nextActions.find((a) => a.code === 'G');
      const actC = pmReport.staging.nextActions.find((a) => a.code === 'C');
      const actN = pmReport.staging.nextActions.find((a) => a.code === 'N');
      expect(actG?.strategy_type).toBe('SYSTEMATIC');
      expect(actC?.strategy_type).toBe('CBM');
      expect(actN?.strategy_type).toBeUndefined();

      const bomReport = validateAndCommitEntrepotBomBundle(
        {
          bundleType: 'ENTREPOT_BOM',
          compGroups: [{ code_comp_group: 'GRP-MOT', libelle: 'Moteurs' }],
          compFamilies: [
            { code_comp_family: 'FAM-MOT', code_comp_group: 'GRP-MOT', libelle: 'Moteurs AC' },
          ],
          compTemplates: [
            {
              code_comp_template: 'TPL-MOT-NORM',
              code_comp_family: 'FAM-MOT',
              libelle: 'Moteur Normalisé',
              default_pm_tasks: [
                {
                  id: 'PM-1',
                  titre: 'Graissage',
                  iso_activity_code: 'LUB',
                  strategy_type: 'TIME_BASED' as unknown as 'SYSTEMATIC',
                  machine_condition: 'RUNNING',
                },
                {
                  id: 'PM-2',
                  titre: 'Mesure',
                  iso_activity_code: 'MON',
                  strategy_type: 'CONDITION_BASED' as unknown as 'CBM',
                  machine_condition: 'RUNNING',
                },
              ],
            },
          ],
        },
        { mode: 'MERGE', dryRun: true }
      );
      expect(bomReport.success).toBe(true);
      const importedTpl = bomReport.staging.nextCompTemplates.find(
        (t) => t.id_templates === 'TPL-MOT-NORM'
      );
      expect(importedTpl?.default_pm_tasks?.map((t) => t.strategy_type)).toEqual([
        'SYSTEMATIC',
        'CBM',
      ]);

      // ActionService create & update normalization
      let memoryActions: IPreventiveActionCatalogItem[] = [];
      const adapter = {
        getActions: () => memoryActions,
        saveActions: (next: IPreventiveActionCatalogItem[]) => {
          memoryActions = next;
        },
      };
      ActionService.addAction(
        {
          id: 'ACT-NORM-1',
          code: 'X',
          libelle: 'Test Legacy',
          strategy_type: 'TIME_BASED' as unknown as 'SYSTEMATIC',
        },
        adapter
      );
      expect(memoryActions[0].strategy_type).toBe('SYSTEMATIC');

      const createdActionId = String(memoryActions[0].action_id || memoryActions[0].id);

      ActionService.updateAction(
        createdActionId,
        { strategy_type: 'CONDITION_BASED' as unknown as 'CBM' },
        adapter
      );
      expect(memoryActions[0].strategy_type).toBe('CBM');

      ActionService.updateAction(
        createdActionId,
        { strategy_type: '' as unknown as 'CBM' },
        adapter
      );
      expect(memoryActions[0].strategy_type).toBeUndefined();
    });

    it('guarantees official demo seeds only expose canonical EN 13306 strategy_type values (SYSTEMATIC | CBM)', () => {
      const demoBundle = DataGateway.getOfficialDemoBundle();
      const allowed = new Set(['SYSTEMATIC', 'CBM']);

      for (const action of demoBundle.pmCatalog.actions || []) {
        if (action.strategy_type !== undefined) {
          expect(allowed.has(action.strategy_type)).toBe(true);
        }
      }

      for (const tpl of demoBundle.entrepotBom?.compTemplates || []) {
        for (const task of tpl.default_pm_tasks || []) {
          if (task.strategy_type !== undefined) {
            expect(allowed.has(task.strategy_type)).toBe(true);
          }
        }
      }
    });
  });

  describe('9. ISO 14224 iso_activity_code Vocabulary Consistency & Bimestriel (2M) Inheritance', () => {
    it('normalizes canonical ISO activity codes, legacy tokens (TST -> MON, OVH -> RPL), and omits unknown values', () => {
      expect(normalizeIsoActivityCode('INS')).toBe('INS');
      expect(normalizeIsoActivityCode('MON')).toBe('MON');
      expect(normalizeIsoActivityCode('LUB')).toBe('LUB');
      expect(normalizeIsoActivityCode('CLN')).toBe('CLN');
      expect(normalizeIsoActivityCode('ADJ')).toBe('ADJ');
      expect(normalizeIsoActivityCode('RPL')).toBe('RPL');

      // Legacy out-of-union aliases
      expect(normalizeIsoActivityCode('TST')).toBe('MON');
      expect(normalizeIsoActivityCode(' tst ')).toBe('MON');
      expect(normalizeIsoActivityCode('TEST')).toBe('MON');
      expect(normalizeIsoActivityCode('OVH')).toBe('RPL');
      expect(normalizeIsoActivityCode('overhaul')).toBe('RPL');
      expect(normalizeIsoActivityCode('Révision')).toBe('RPL');

      // Empty / unknown must return undefined (never invent)
      expect(normalizeIsoActivityCode('')).toBeUndefined();
      expect(normalizeIsoActivityCode('   ')).toBeUndefined();
      expect(normalizeIsoActivityCode(null)).toBeUndefined();
      expect(normalizeIsoActivityCode(undefined)).toBeUndefined();
      expect(normalizeIsoActivityCode('UNKNOWN_ISO')).toBeUndefined();
    });

    it('guarantees official demo bundle and seeds expose zero out-of-union iso_activity_code values', () => {
      const demoBundle = DataGateway.getOfficialDemoBundle();
      const allowedIso = new Set(Object.keys(ISO_ACTIVITY_CATALOG));

      for (const action of demoBundle.pmCatalog.actions || []) {
        if (action.iso_activity_code !== undefined) {
          expect(allowedIso.has(action.iso_activity_code)).toBe(true);
        }
      }

      for (const tpl of demoBundle.entrepotBom?.compTemplates || []) {
        for (const task of tpl.default_pm_tasks || []) {
          if (task.iso_activity_code !== undefined) {
            expect(allowedIso.has(task.iso_activity_code)).toBe(true);
          }
        }
      }
    });

    it('normalizes legacy TST/OVH on PM_CATALOG import, ActionService CRUD, and template inheritance, and schedules Bimestriel (2M) every 8 weeks', () => {
      const pmReport = validateAndCommitPmCatalogBundle(
        {
          bundleType: 'PM_CATALOG',
          actions: [
            { code_action: 'V', libelle: 'Vérification', iso_activity_code: 'TST', strategy_type: 'CBM' },
            { code_action: 'R', libelle: 'Révision', iso_activity_code: 'OVH', strategy_type: 'SYSTEMATIC' },
            { code_action: 'Z', libelle: 'Autre', iso_activity_code: 'BOGUS_CODE' },
          ],
          guides: [],
        },
        { mode: 'MERGE', dryRun: true, existingPreventiveActions: [], existingPreventiveGuides: [] }
      );
      expect(pmReport.success).toBe(true);
      expect(pmReport.staging.nextActions.find((a) => a.code === 'V')?.iso_activity_code).toBe('MON');
      expect(pmReport.staging.nextActions.find((a) => a.code === 'R')?.iso_activity_code).toBe('RPL');
      expect(pmReport.staging.nextActions.find((a) => a.code === 'Z')?.iso_activity_code).toBeUndefined();

      const bimestrielTpl = buildMotorTemplate({
        id_templates: 'CTPL-BIMESTRIEL',
        default_pm_tasks: [
          {
            id: 'BIM-T1',
            titre: 'Mesure isolement bimestrielle',
            iso_activity_code: 'TST' as unknown as 'MON',
            strategy_type: 'CBM',
            machine_condition: 'SHUTDOWN',
            frequence: 'Bimestriel',
          },
        ],
      });

      const inherited = instantiatePmTasksFromCompTemplate(
        bimestrielTpl,
        buildMachine('MAC-02'),
        buildMountedMotor('COMP-BIM-01', 'MAC-02', 'CTPL-BIMESTRIEL'),
        []
      );
      expect(inherited.tasksToCreate).toHaveLength(1);
      const task = inherited.tasksToCreate[0];
      const planning = task.planning as Record<string, string> | undefined;
      expect(task.iso_activity_code).toBe('MON');
      expect(task.frequence).toBe('Bimestriel');
      expect(planning?.S1).toBe('X');
      expect(planning?.S9).toBe('X');
      expect(planning?.S17).toBe('X');
      expect(planning?.S5).toBeUndefined();
    });
  });
});



