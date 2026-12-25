import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDefaultChecklistFromAcceptanceCriteria,
  buildInitialChecklistResponses,
  evaluatePmChecklistExecution,
} from '../../domain/preventive/preventiveChecklistService';
import {
  computeWorkforceScheduleMatrix,
  generateRebalanceProposals,
} from '../../domain/workforce/scheduleBalancerService';
import {
  evaluateCycleCountSession,
  generateCycleCountSession,
} from '../../domain/stock/cycleCountService';
import { StockCalculationService } from '../../core/domain/services/StockCalculationService';
import { useGmaoStore } from '../../store/useGmaoStore';
import PmChecklistRunner from '../../presentation/pages/preventive/components/PmChecklistRunner';
import TechnicianCapacitySchedulerView from '../../presentation/pages/preventive/components/TechnicianCapacitySchedulerView';
import type { PmChecklistItem } from '../../types/preventiveChecklist';
import type { IMouvement, IStockItem, ITechnician } from '../../types/domain';
import type { ITechnicianHabilitation } from '../../types/complianceGovernance';

describe('Wave 2 Industrial Capabilities (Checklists/Auto-DI, Workforce Balancer, Cycle Counting IRA)', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    useGmaoStore.setState({
      machines: [
        {
          id_machine_registered: 'M-COMP-01',
          designation: 'Compresseur Vis 75kW',
          id_zone_default: 'Z-UTIL',
          status: 'ACTIVE',
        } as any,
      ],
      technicians: [
        {
          id_technician: 'TECH-A',
          nom: 'Karim',
          prenom: 'Amrani',
          specialite: 'Électromécanicien',
          id_zone: 'Z-UTIL',
          shift_poste: 'MATIN',
          capacite_journaliere_min: 480,
          is_active: true,
          habilitations: [
            { code: 'BR', expiresAt: '2029-12-31' },
            { code: 'BC', expiresAt: '2029-12-31' },
          ],
        } as any,
        {
          id_technician: 'TECH-B',
          nom: 'Salma',
          prenom: 'Bennani',
          specialite: 'Électromécanicien',
          id_zone: 'Z-UTIL',
          shift_poste: 'MATIN',
          capacite_journaliere_min: 480,
          is_active: true,
          habilitations: [
            { code: 'BR', expiresAt: '2029-12-31' },
            { code: 'BC', expiresAt: '2029-12-31' },
          ],
        } as any,
        {
          id_technician: 'TECH-ARCH',
          nom: 'Ancien',
          prenom: 'Tech',
          is_active: false,
          statut: 'ARCHIVE',
        } as any,
      ],
      preventiveTasks: [],
      preventiveExecutions: [],
      correctiveInterventions: [],
      rawStock: [],
      mouvements: [],
      auditEvents: [],
      technicianHabilitations: [],
    });
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
  });

  // =========================================================================
  // PILLAR 2A — STRUCTURED PM CHECKLISTS & AUTOMATIC CORRECTIVE DI
  // =========================================================================
  describe('Pillar 2A: Structured PM Checklists & Auto-DI', () => {
    it('parses EN 13306 acceptance criteria into numeric range & pass/fail checklist items', () => {
      const items = buildDefaultChecklistFromAcceptanceCriteria(
        'Température palier 40 - 70 °C | Pression >= 6 bar | Vibration <= 2.8 mm/s | Absence fuite huile'
      );
      expect(items).toHaveLength(4);
      expect(items[0]).toMatchObject({
        type: 'NUMERIC_RANGE',
        minValue: 40,
        maxValue: 70,
        unit: '°C',
      });
      expect(items[1]).toMatchObject({
        type: 'NUMERIC_RANGE',
        minValue: 6,
        unit: 'bar',
      });
      expect(items[2]).toMatchObject({
        type: 'NUMERIC_RANGE',
        maxValue: 2.8,
        unit: 'mm/s',
      });
      expect(items[3]).toMatchObject({
        type: 'PASS_FAIL',
        label: 'Absence fuite huile',
      });
    });

    it('overrides OK to NOK when numeric reading exceeds tolerance and computes highest Auto-DI priority', () => {
      const items: PmChecklistItem[] = [
        {
          id: 'CHK-TEMP',
          label: 'Température palier',
          type: 'NUMERIC_RANGE',
          minValue: 20,
          maxValue: 75,
          unit: '°C',
          required: true,
          autoDiOnFail: true,
          priorityOnFail: 'URGENTE',
        },
        {
          id: 'CHK-OIL',
          label: 'Niveau huile voyant',
          type: 'PASS_FAIL',
          required: true,
          autoDiOnFail: true,
          priorityOnFail: 'HAUTE',
        },
      ];

      const evaluation = evaluatePmChecklistExecution(
        items,
        [
          { itemId: 'CHK-TEMP', status: 'OK', numericValue: 92, note: 'Surchauffe anormale' },
          { itemId: 'CHK-OIL', status: 'OK' },
        ],
        { taskCode: 'PM-COMP-01', machineCode: 'M-COMP-01', composant: 'Palier Avant' }
      );

      expect(evaluation.hasFailures).toBe(true);
      expect(evaluation.shouldAutoTriggerDi).toBe(true);
      expect(evaluation.recommendedDiPriority).toBe('URGENTE');
      expect(evaluation.summary).toMatchObject({ total: 2, completed: 2, ok: 1, nok: 1, na: 0 });
      expect(evaluation.normalizedResponses[0].status).toBe('NOK');
      expect(evaluation.normalizedResponses[0].outOfRange).toBe(true);
      expect(evaluation.failureSummary).toContain('[AUTO-DI CHECKLIST]');
      expect(evaluation.failureSummary).toContain('92 °C HORS TOLÉRANCE');
    });

    it('auto-creates AUTO_DI_PREVENTIF and logs PREVENTIVE_CHECKLIST_FAILED_AUTO_DI on store handleMarkTaskDone', () => {
      const checklistItems: PmChecklistItem[] = [
        {
          id: 'CHK-VIB',
          label: 'Vibration moteur',
          type: 'NUMERIC_RANGE',
          maxValue: 3.5,
          unit: 'mm/s',
          required: true,
          autoDiOnFail: true,
          priorityOnFail: 'URGENTE',
        },
      ];

      useGmaoStore.setState({
        preventiveTasks: [
          {
            id: 'TASK-W2-1',
            code: 'PM-W2-001',
            id_machine: 'M-COMP-01',
            id_zone: 'Z-UTIL',
            composant: 'Moteur Principal',
            action_code: 'C',
            frequence: 'Mensuel',
            responsable: 'Karim Amrani',
            etat: 'A faire',
            checklist_items: checklistItems,
          } as any,
        ],
      });

      const exec = useGmaoStore.getState().handleMarkTaskDone('TASK-W2-1', {
        actorRole: 'ADMIN',
        actorId: 'USR-ADMIN',
        actorName: 'Admin Central',
        technicien: 'Karim Amrani',
        date_realisation: '2026-05-10',
        duree_reelle: '30 min',
        observations: 'Contrôle vibration effectué.',
        checklist_results: [
          { itemId: 'CHK-VIB', status: 'OK', numericValue: 6.4, note: 'Roulement bruyant' },
        ],
      });

      expect(exec).toBeTruthy();
      if (!exec) throw new Error('Expected PreventiveExecutionRecord');
      expect(exec.validation_status).toBe('APPROVED');
      expect(exec.hasAnomaly).toBe(true);
      expect(exec.checklist_summary?.nok).toBe(1);
      expect(exec.generated_di_id).toBeTruthy();

      const stateAfter = useGmaoStore.getState();
      const autoDi = stateAfter.correctiveInterventions.find(
        (di) => String(di.id) === String(exec.generated_di_id)
      );
      expect(autoDi).toBeTruthy();
      expect(autoDi?.source).toBe('AUTO_DI_PREVENTIF');
      expect(autoDi?.priorite).toBe('HAUTE');
      expect(String(autoDi?.anomalie || '')).toContain('6.4 mm/s HORS TOLÉRANCE');

      const auditEntry = stateAfter.auditEvents.find(
        (ev) => ev.actionType === 'PREVENTIVE_CHECKLIST_FAILED_AUTO_DI'
      );
      expect(auditEntry).toBeTruthy();
      expect(auditEntry?.entityId).toBe(exec.id);
      expect((auditEntry?.after as Record<string, unknown>)?.priority).toBe('URGENTE');
    });

    it('renders PmChecklistRunner and shows live Auto-DI banner on out-of-range measurement', () => {
      const items: PmChecklistItem[] = [
        {
          id: 'CHK-1',
          label: 'Température huile',
          type: 'NUMERIC_RANGE',
          minValue: 30,
          maxValue: 65,
          unit: '°C',
          required: true,
          autoDiOnFail: true,
          priorityOnFail: 'HAUTE',
        },
      ];
      const initialResponses = buildInitialChecklistResponses(items);
      initialResponses[0].numericValue = 82;
      initialResponses[0].status = 'NOK';
      initialResponses[0].outOfRange = true;

      const onChange = vi.fn();
      root = createRoot(container);
      act(() => {
        root!.render(
          <PmChecklistRunner
            items={items}
            responses={initialResponses}
            onChange={onChange}
            taskCode="PM-01"
            machineCode="M-COMP-01"
          />
        );
      });

      expect(container.querySelector('[data-testid="pm-checklist-runner"]')).not.toBeNull();
      const banner = container.querySelector('[data-testid="pm-checklist-autodi-banner"]');
      expect(banner).not.toBeNull();
      expect(banner?.textContent).toContain('Auto-DI Activé');
      expect(banner?.textContent).toContain('82 °C HORS TOLÉRANCE');
    });
  });

  // =========================================================================
  // PILLAR 2B — TECHNICIAN CAPACITY & SCHEDULING BALANCER
  // =========================================================================
  describe('Pillar 2B: Technician Capacity & Scheduling Balancer', () => {
    it('excludes archived personnel, flags shift overload & HSE conflict, and generates safe rebalance proposals', () => {
      const technicians = useGmaoStore.getState().technicians as ITechnician[];
      const expiredRegistryHab: ITechnicianHabilitation[] = [
        {
          id: 'HAB-EXP-1',
          technicianId: 'TECH-A',
          technicianName: 'Karim Amrani',
          category: 'ELECTRIQUE',
          code: 'BR',
          label: 'Habilitation Électrique BR',
          issuedDate: '2021-01-01',
          expiryDate: '2024-01-01', // Expired!
          createdBy: 'USR-ADMIN',
          createdAt: '2021-01-01T00:00:00.000Z',
          updatedAt: '2021-01-01T00:00:00.000Z',
        },
      ];

      const matrix = computeWorkforceScheduleMatrix({
        technicians,
        mode: 'SHIFT',
        targetWeek: 'S20',
        referenceDate: '2026-05-15',
        registryHabilitations: expiredRegistryHab,
        correctiveInterventions: [
          {
            id: 'BT-ELEC-1',
            num_bt: 'BT-2026-001',
            statut: 'EN_COURS',
            type_panne: 'ELECTRIQUE',
            anomalie: 'Défaut variateur armoire électrique',
            code_machine: 'M-COMP-01',
            id_zone: 'Z-UTIL',
            intervenant: 'Karim Amrani',
            duree_prevue_mins: 300,
          } as any,
        ],
        preventiveTasks: [
          {
            id: 'PM-HEAVY-1',
            code: 'PM-S20-01',
            id_machine: 'M-COMP-01',
            id_zone: 'Z-UTIL',
            composant: 'Graissage paliers et courroies',
            responsable: 'Karim Amrani',
            etat: 'A faire',
            duree_estimee: '240 min',
            S20: 'C',
          } as any,
        ],
      });

      // Archived tech excluded
      expect(matrix.cards).toHaveLength(2);
      const karimCard = matrix.cards.find((c) => c.technicianId === 'TECH-A')!;
      const salmaCard = matrix.cards.find((c) => c.technicianId === 'TECH-B')!;

      expect(karimCard.totalMinutes).toBe(540); // 300 + 240 > 480 (113%)
      expect(karimCard.loadStatus).toBe('OVERLOADED');
      expect(karimCard.hseConflictsCount).toBe(1); // Expired BR for BT-ELEC-1
      expect(salmaCard.totalMinutes).toBe(0);
      expect(salmaCard.loadStatus).toBe('AVAILABLE');

      const proposals = generateRebalanceProposals(matrix, expiredRegistryHab);
      expect(proposals.length).toBeGreaterThanOrEqual(1);
      // First proposal must resolve the HSE conflict by moving BT-ELEC-1 to compliant Salma
      expect(proposals[0].reasonType).toBe('HSE_CONFLICT');
      expect(proposals[0].item.id).toBe('BT-ELEC-1');
      expect(proposals[0].toTechnicianId).toBe('TECH-B');
    });

    it('renders TechnicianCapacitySchedulerView and applies 1-click rebalance callback', () => {
      const technicians = useGmaoStore.getState().technicians as ITechnician[];
      const onReassignPreventiveTask = vi.fn();
      const onReassignCorrectiveBt = vi.fn();

      root = createRoot(container);
      act(() => {
        root!.render(
          <TechnicianCapacitySchedulerView
            technicians={technicians}
            preventiveTasks={[
              {
                id: 'PM-UNASS-1',
                code: 'PM-101',
                id_machine: 'M-COMP-01',
                id_zone: 'Z-UTIL',
                composant: 'Filtre Air',
                responsable: 'Non assigné',
                etat: 'A faire',
                duree_estimee: '60 min',
              } as any,
            ]}
            correctiveInterventions={[]}
            defaultWeek="ALL"
            canManageSchedule={true}
            onReassignPreventiveTask={onReassignPreventiveTask}
            onReassignCorrectiveBt={onReassignCorrectiveBt}
          />
        );
      });

      const proposalCard = container.querySelector('[data-testid="rebalance-proposal-PM-UNASS-1"]');
      expect(proposalCard).not.toBeNull();
      const applyBtn = proposalCard?.querySelector('button');
      expect(applyBtn).not.toBeNull();

      act(() => {
        applyBtn!.click();
      });

      expect(onReassignPreventiveTask).toHaveBeenCalledTimes(1);
      expect(onReassignPreventiveTask.mock.calls[0][0]).toBe('PM-UNASS-1');
    });
  });

  // =========================================================================
  // PILLAR 2C — CYCLE COUNTING ABC & IRA RECONCILIATION
  // =========================================================================
  describe('Pillar 2C: ABC Cycle Counting & Stock IRA Reconciliation', () => {
    const sampleStock: IStockItem[] = [
      {
        id: 'STK-1',
        ref: 'RLT-6205',
        designation: 'Roulement SKF 6205',
        type: 'ROULEMENT',
        stockInitial: 20,
        seuil: 5,
        prix_unitaire: 100,
        emplacement: 'A-01',
        criticite: 'A',
      } as any,
      {
        id: 'STK-2',
        ref: 'FLT-OIL-10',
        designation: 'Filtre Huile HP',
        type: 'FILTRE',
        stockInitial: 10,
        seuil: 4,
        prix_unitaire: 250,
        emplacement: 'A-01',
        criticite: 'A',
      } as any,
      {
        id: 'STK-3',
        ref: 'VIS-M8',
        designation: 'Vis M8 Standard',
        type: 'VISSERIE',
        stockInitial: 100,
        seuil: 20,
        prix_unitaire: 2,
        emplacement: 'C-12',
        criticite: 'C',
      } as any,
      {
        id: 'STK-ARCH',
        ref: 'OLD-999',
        designation: 'Article Obsolète Archivé',
        type: 'DIVERS',
        stockInitial: 5,
        seuil: 1,
        prix_unitaire: 500,
        emplacement: 'A-01',
        criticite: 'A',
        is_active: false,
      } as any,
    ];

    const sampleMovements: IMouvement[] = [
      {
        id: 'MVT-1',
        code_bon: 'BS-001',
        type: 'Sortie Interne',
        ref: 'RLT-6205',
        designation: 'Roulement SKF 6205',
        quantite: 4,
        date: '2026-05-01',
      } as any,
    ];

    it('generates Class A cycle count using StockCalculationService math and excluding archived items', () => {
      const session = generateCycleCountSession({
        stockItems: sampleStock,
        mouvements: sampleMovements,
        scope: 'CLASS_A_CRITICAL',
        tolerancePct: 5,
        actorName: 'Magasinier',
      });

      // Only the 2 active Class A items (RLT-6205 & FLT-OIL-10); excludes VIS-M8 (Class C) & OLD-999 (archived)
      expect(session.lines.map((l) => l.ref).sort()).toEqual(['FLT-OIL-10', 'RLT-6205']);
      const rltLine = session.lines.find((l) => l.ref === 'RLT-6205')!;
      // Theoretical = 20 initial - 4 sorties = 16
      expect(rltLine.theoreticalQty).toBe(16);
    });

    it('computes IRA %, out-of-tolerance variance, and reconciles strictly via handleBatchPhysicalInventory + RBAC guard', () => {
      useGmaoStore.setState({
        rawStock: sampleStock,
        mouvements: sampleMovements,
      });

      const session = generateCycleCountSession({
        stockItems: sampleStock,
        mouvements: sampleMovements,
        scope: 'CLASS_A_CRITICAL',
        tolerancePct: 5,
        actorName: 'Magasinier',
      });

      // Simulate counting: RLT-6205 has 14 instead of 16 (-2 units = -12.5% > 5% tolerance); FLT-OIL-10 matches 10
      session.lines = session.lines.map((l) =>
        l.ref === 'RLT-6205' ? { ...l, countedQty: 14 } : { ...l, countedQty: 10 }
      );

      const evalRes = evaluateCycleCountSession(session);
      expect(evalRes.countedLines).toBe(2);
      expect(evalRes.matchedLines).toBe(1);
      expect(evalRes.discrepancyLines).toBe(1);
      expect(evalRes.outOfToleranceLines).toBe(1);
      expect(evalRes.accuracyPct).toBe(50);
      expect(evalRes.netVarianceUnits).toBe(-2);
      expect(evalRes.netVarianceValueMad).toBe(-200);
      expect(evalRes.batchEntries).toEqual([{ ref: 'RLT-6205', countedQty: 14 }]);

      // RBAC Guard: TECHNICIEN must be denied
      const denied = useGmaoStore.getState().handleBatchPhysicalInventory({
        entries: evalRes.batchEntries,
        reason: 'Tentative non autorisée',
        actorRole: 'TECHNICIEN',
      });
      expect(denied.success).toBe(false);

      // Authorized reconciliation by RESPONSABLE_MAGASIN
      const okRes = useGmaoStore.getState().handleBatchPhysicalInventory({
        entries: evalRes.batchEntries,
        reason: 'Inventaire tournant Classe A',
        actorRole: 'RESPONSABLE_MAGASIN',
        actorName: 'Magasinier Central',
      });
      expect(okRes.success).toBe(true);
      expect(okRes.adjustedCount).toBe(1);
      expect(okRes.emittedMovements).toHaveLength(1);
      expect(okRes.emittedMovements[0].action_id).toBe('INVENTAIRE');

      // Stock math invariant preserved: stockInitial(20) - sorties(4 + 2) = 14
      const updatedMovements = useGmaoStore.getState().mouvements;
      const updatedRlt = useGmaoStore.getState().rawStock.find((s) => s.ref === 'RLT-6205')!;
      expect(StockCalculationService.calculateStockActuel(updatedRlt, updatedMovements)).toBe(14);
    });
  });
});
