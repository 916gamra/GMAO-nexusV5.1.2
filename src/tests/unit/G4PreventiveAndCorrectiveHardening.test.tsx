import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { SecurityService } from '../../core/security/SecurityService';
import {
  canRoleMutateEntity,
  sanitizeBulkStateForRole,
  FIELD_WRITABLE_ENTITIES,
  OPERATOR_WRITABLE_ENTITIES,
} from '../../core/security/serverRbacPolicy';
import { validateProjectedLotoInvariant } from '../../server/lotoInvariantGuard';
import { WorkOrderStateMachine } from '../../domain/corrective/services/WorkOrderStateMachine';
import { validateNeedRequestTransition } from '../../domain/corrective/needRequestService';
import {
  matchesTechnicianRecord,
  buildTechnicianDashboardScope,
} from '../../core/security/technicianScope';
import { PreventiveService } from '../../application/services/PreventiveService';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import express from 'express';
import http from 'http';
import { mountFieldLedgerRoutes } from '../../server/routes/fieldLedgerRoutes';
import type { GmaoDbState } from '../../server/types';

function setSignedSession(role: string, userId = 'U-TEST', name = 'Test User') {
  SecurityService.saveSessionSecure('gmao_session_v2', {
    payload: {
      userId,
      id: userId,
      username: userId.toLowerCase(),
      nom: name,
      name,
      role,
    },
  });
}

describe('G4 — Preventive & Corrective Maintenance Deep Security, LOTO, FSM & Integrity Hardening', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useGmaoStore.setState({
      machines: [
        {
          id: 'M-ACT',
          id_machine_registered: 'M-ACT',
          designation: 'Presse Active',
          status: 'ACTIVE',
          id_zone_default: 'Z1',
          compteur_heures: 1000,
        } as any,
        {
          id: 'M-ARC',
          id_machine_registered: 'M-ARC',
          designation: 'Presse Archivée',
          status: 'ARCHIVEE',
          is_active: false,
          id_zone_default: 'Z1',
          compteur_heures: 500,
        } as any,
      ],
      rawStock: [
        {
          id: 'STK-1',
          ref: 'FILT-01',
          designation: 'Filtre HP',
          stockInitial: 10,
          seuil: 2,
          prix_unitaire: 100,
        } as any,
      ],
      mouvements: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventivePlans: [],
      preventiveExecutions: [],
      meterReadings: [],
      workshopOrders: [],
      needRequests: [],
      sortiesExterne: [],
      auditEvents: [],
    });
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  // =========================================================================
  // G4-01: Server RBAC Parity for Preventive & Corrective Entities
  // =========================================================================
  describe('G4-01 — Server RBAC Parity (canRoleMutateEntity & sanitizeBulkStateForRole)', () => {
    it('blocks non-supervisors from DELETE on operational maintenance records and from mutating PM/CM catalogs', () => {
      const catalogEntities = [
        'preventivePlans',
        'preventiveActions',
        'preventiveGuides',
        'correctiveActionsByPanne',
        'correctivePanneCategories',
        'correctiveTravauxAFaire',
        'correctiveIntervenants',
      ];
      for (const entity of catalogEntities) {
        expect(canRoleMutateEntity('TECHNICIEN', entity, 'POST').allowed).toBe(false);
        expect(canRoleMutateEntity('OPERATEUR', entity, 'PUT').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'POST').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'POST').allowed).toBe(true);
        expect(canRoleMutateEntity('ADMIN', entity, 'DELETE').allowed).toBe(true);
      }

      const maintenanceOps = [
        'correctiveInterventions',
        'preventiveTasks',
        'preventiveExecutions',
        'meterReadings',
        'cbmManualRules',
        'workshopOrders',
        'needRequests',
      ];
      for (const entity of maintenanceOps) {
        expect(canRoleMutateEntity('TECHNICIEN', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('OPERATEUR', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'DELETE').allowed).toBe(true);
        expect(canRoleMutateEntity('ADMIN', entity, 'DELETE').allowed).toBe(true);
      }
    });

    it('restricts OPERATEUR and RESPONSABLE_MAGASIN to their authorized maintenance domains on REST and bulk sync', () => {
      // OPERATEUR: allowed DI + meterReadings, blocked on preventive/workshop/needRequests
      expect(canRoleMutateEntity('OPERATEUR', 'correctiveInterventions', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('OPERATEUR', 'meterReadings', 'POST').allowed).toBe(true);
      expect(canRoleMutateEntity('OPERATEUR', 'preventiveTasks', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'preventiveExecutions', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'workshopOrders', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'needRequests', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('OPERATEUR', 'cbmManualRules', 'POST').allowed).toBe(false);

      // RESPONSABLE_MAGASIN: allowed needRequests (handoff), blocked on PM/CM/meters/workshopOrders
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'needRequests', 'PUT').allowed).toBe(true);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'correctiveInterventions', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'preventiveTasks', 'PUT').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'preventiveExecutions', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'meterReadings', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'workshopOrders', 'POST').allowed).toBe(false);

      // Bulk sync: OPERATEUR uses OPERATOR_WRITABLE_ENTITIES while TECHNICIEN keeps FIELD_WRITABLE_ENTITIES
      expect(FIELD_WRITABLE_ENTITIES.has('preventiveTasks')).toBe(true);
      expect(OPERATOR_WRITABLE_ENTITIES.has('preventiveTasks')).toBe(false);
      const opBulk = sanitizeBulkStateForRole('OPERATEUR', {
        correctiveInterventions: [{ id: 'DI-1', statut: 'DEMANDE' }],
        meterReadings: [{ id: 'MR-1', machineId: 'M-ACT', valeur: 1050 }],
        preventiveTasks: [{ id: 'PM-1' }],
        preventiveExecutions: [{ id: 'EX-1' }],
        workshopOrders: [{ id: 'WO-1' }],
        needRequests: [{ id: 'NR-1' }],
      });
      expect(opBulk.allowed).toBe(true);
      expect(opBulk.sanitizedState.correctiveInterventions).toBeDefined();
      expect(opBulk.sanitizedState.meterReadings).toBeDefined();
      expect(opBulk.strippedKeys).toEqual(
        expect.arrayContaining(['preventiveTasks', 'preventiveExecutions', 'workshopOrders', 'needRequests'])
      );
    });
  });

  // =========================================================================
  // G4-02: Client-Side actorRole Spoofing Prevention
  // =========================================================================
  describe('G4-02 — Prevents actorRole Spoofing When Signed Session Is Active', () => {
    it('prevents logged-in TECHNICIEN or VIEWER from spoofing actorRole: ADMIN across PM/CM/LOTO/Need/Import actions', () => {
      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'BT-SPOOF-1',
            num_bt: 'BT-2026-801',
            code_machine: 'M-ACT',
            statut: 'EN_COURS',
            action_realisee: 'Remplacement joint',
            validation_status: 'PENDING_VALIDATION',
            submitted_by_id: 'TECH-01',
            submitted_by_name: 'Karim',
          } as any,
        ],
        preventiveTasks: [
          {
            id: 'PM-SPOOF-1',
            id_machine: 'M-ACT',
            composant: 'Pompe',
            action_code: 'C',
            frequence: 'Mensuel',
            etat: 'À faire',
          } as any,
        ],
        preventiveExecutions: [
          {
            id: 'EXEC-SPOOF-1',
            taskId: 'PM-SPOOF-1',
            machineCode: 'M-ACT',
            validation_status: 'PENDING_VALIDATION',
            submitted_by_id: 'TECH-01',
          } as any,
        ],
        needRequests: [
          {
            id: 'NR-SPOOF-1',
            code_demande: 'ND-2026-001',
            id_machine: 'M-ACT',
            material_class: 'PDR',
            quantite: 1,
            description_besoin: 'Joint',
            statut: 'DEMANDE_TECH',
            timestamps: { DEMANDE_TECH: new Date().toISOString() },
          } as any,
        ],
      });

      // Logged in as TECHNICIEN attempting to spoof actorRole: 'ADMIN'
      setSignedSession('TECHNICIEN', 'TECH-01', 'Karim');

      // 1. Cannot self-approve BT by passing actorRole: 'ADMIN'
      const btApproval = useGmaoStore.getState().handleReviewInterventionValidation('BT-SPOOF-1', {
        decision: 'APPROVED',
        actorRole: 'ADMIN',
      });
      expect(btApproval).toBeNull();

      // 2. Cannot self-approve PM execution by passing actorRole: 'ADMIN'
      const pmApproval = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('EXEC-SPOOF-1', {
        decision: 'APPROVED',
        actorRole: 'ADMIN',
      });
      expect(pmApproval).toBeNull();

      // 3. Cannot directly approve PM task completion by passing actorRole: 'ADMIN'
      useGmaoStore.getState().handleMarkTaskDone('PM-SPOOF-1', {
        actorRole: 'ADMIN',
        date_realisation: '2026-12-01',
        duree_reelle_min: 20,
      });
      const latestExec = useGmaoStore.getState().preventiveExecutions.find((e) => e.taskId === 'PM-SPOOF-1');
      expect(latestExec?.validation_status).toBe('PENDING_VALIDATION');
      expect(useGmaoStore.getState().preventiveTasks.find((t) => t.id === 'PM-SPOOF-1')?.etat).toBe(
        'En attente validation'
      );

      // 4. Cannot review NeedRequest as supervisor by passing actorRole: 'ADMIN'
      const needReview = useGmaoStore.getState().handleReviewNeedRequest('NR-SPOOF-1', {
        decision: 'REVUE_SUPERVISEUR',
        actorRole: 'ADMIN',
      });
      expect(needReview.valid).toBe(false);

      // 5. Cannot bulk-import PM tasks by passing actorRole: 'ADMIN'
      expect(() =>
        PreventiveService.bulkImportTasks(
          [{ id_machine: 'M-ACT', composant: 'Pompe', action_code: 'C', frequence: 'Mensuel' }],
          false,
          { actorRole: 'ADMIN' }
        )
      ).toThrow(/RBAC_DENIED/);

      // 6. Logged in as VIEWER cannot consign LOTO by passing actorRole: 'ADMIN'
      setSignedSession('VIEWER', 'U-VIEW', 'Observateur');
      const lotoSpoof = useGmaoStore.getState().handleConsignInterventionLoto('BT-SPOOF-1', {
        num_cadenas: 'CAD-999',
        energy_types: ['ELECTRIQUE'],
        vat_verified: true,
        actorRole: 'ADMIN',
      });
      expect(lotoSpoof.valid).toBe(false);
    });
  });

  // =========================================================================
  // G4-03 & G4-10: LOTO Bypass Vectors & Diacritics Normalization
  // =========================================================================
  describe('G4-03 & G4-10 — LOTO Invariant Guard, Store Tampering Prevention & FSM Diacritics', () => {
    it('blocks accented closure aliases and rec.status field in server validateProjectedLotoInvariant', () => {
      const prev = [
        {
          id: 'BT-L1',
          num_bt: 'BT-2026-901',
          statut: 'EN_COURS',
          requires_loto: true,
          loto_status: 'CONSIGNE',
          loto: { required: true, status: 'CONSIGNE', num_cadenas: 'CAD-1', energy_types: ['ELECTRIQUE'], vat_verified: true },
        },
      ];

      for (const alias of ['CLÔTURÉE', 'FERMÉE', 'TERMINÉE', 'CLOTURER', 'DONE']) {
        const res = validateProjectedLotoInvariant({
          previousCorrective: prev,
          nextCorrective: [{ ...prev[0], statut: undefined, status: alias }],
        });
        expect(res.valid).toBe(false);
        expect(res.violations[0]?.rule).toBe('LOTO_CLOSURE_BLOCKED');
      }

      // FSM diacritics normalization
      expect(WorkOrderStateMachine.normalizeStatus('CLÔTURÉE')).toBe('CLOTURE');
      expect(WorkOrderStateMachine.normalizeStatus('FERMÉE')).toBe('CLOTURE');
      expect(WorkOrderStateMachine.normalizeStatus('TERMINÉE')).toBe('CLOTURE');
      expect(WorkOrderStateMachine.normalizeStatus('ANNULÉE')).toBe('ANNULE');
    });

    it('blocks LOTO/Maker-Checker/terminal tampering in handleUpdateCorrectiveIntervention and RESPONSABLE_MAGASIN LOTO access', () => {
      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'BT-L2',
            num_bt: 'BT-2026-902',
            code_machine: 'M-ACT',
            statut: 'EN_COURS',
            requires_loto: true,
            loto_status: 'CONSIGNE',
            loto: { required: true, status: 'CONSIGNE', num_cadenas: 'CAD-2', energy_types: ['ELECTRIQUE'], vat_verified: true },
          } as any,
          {
            id: 'BT-CLOSED',
            num_bt: 'BT-2026-903',
            code_machine: 'M-ACT',
            statut: 'CLOTURE',
            action_fermee: 'OUI',
            anomalie: 'Originale',
          } as any,
        ],
      });

      const store = useGmaoStore.getState();
      // Cannot disable requires_loto while CONSIGNE
      expect(store.handleUpdateCorrectiveIntervention('BT-L2', { requires_loto: false })).toBe(false);
      // Cannot forge DECONSIGNE via generic update
      expect(store.handleUpdateCorrectiveIntervention('BT-L2', { loto_status: 'DECONSIGNE' as any })).toBe(false);
      // Cannot forge closure / approval / stock_deducted via generic update
      expect(store.handleUpdateCorrectiveIntervention('BT-L2', { action_fermee: 'OUI' })).toBe(false);
      expect(store.handleUpdateCorrectiveIntervention('BT-L2', { validation_status: 'APPROVED' as any })).toBe(false);
      expect(store.handleUpdateCorrectiveIntervention('BT-L2', { stock_deducted: true })).toBe(false);
      // Cannot edit an already CLOTURE BT without changing statut
      expect(store.handleUpdateCorrectiveIntervention('BT-CLOSED', { anomalie: 'Modifiée' })).toBe(false);
      expect(useGmaoStore.getState().correctiveInterventions.find((b) => b.id === 'BT-CLOSED')?.anomalie).toBe('Originale');

      // Cannot deconsign a CLOTURE BT
      const deconsignClosed = store.handleDeconsignInterventionLoto('BT-CLOSED', { zone_cleared: true });
      expect(deconsignClosed.valid).toBe(false);

      // RESPONSABLE_MAGASIN blocked from LOTO consign/deconsign
      setSignedSession('RESPONSABLE_MAGASIN', 'MAG-1', 'Magasinier');
      expect(
        useGmaoStore.getState().handleConsignInterventionLoto('BT-L2', {
          num_cadenas: 'CAD-X',
          energy_types: ['ELECTRIQUE'],
          vat_verified: true,
        }).valid
      ).toBe(false);
      expect(
        useGmaoStore.getState().handleDeconsignInterventionLoto('BT-L2', { zone_cleared: true }).valid
      ).toBe(false);
    });
  });

  // =========================================================================
  // G4-04: Archived Machine Guards Across PM, Meters, Workshop, Need & CM
  // =========================================================================
  describe('G4-04 — Archived Machine Rejection Across All Maintenance Flows', () => {
    it('blocks meter readings, PM plans, PM task retargeting/completion, live BT start, workshop orders, and need requests on archived machines', () => {
      useGmaoStore.setState({
        preventiveTasks: [
          {
            id: 'PM-ACT',
            id_machine: 'M-ACT',
            composant: 'Moteur',
            action_code: 'C',
            frequence: 'Mensuel',
            etat: 'À faire',
          } as any,
          {
            id: 'PM-ARC',
            id_machine: 'M-ARC',
            composant: 'Moteur',
            action_code: 'C',
            frequence: 'Mensuel',
            etat: 'À faire',
          } as any,
        ],
        correctiveInterventions: [
          { id: 'BT-ARC', num_bt: 'BT-ARC', code_machine: 'M-ARC', statut: 'BT_PLANIFIE' } as any,
          { id: 'BT-ACT', num_bt: 'BT-ACT', code_machine: 'M-ACT', statut: 'BT_PLANIFIE' } as any,
        ],
      });

      const store = useGmaoStore.getState();

      // Meters
      expect(store.handleRecordMeterReading({ machineId: 'M-ARC', valeur: 600 })).toBeNull();
      const batch = store.handleBatchRecordMeterReadings([
        { machineId: 'M-ARC', valeur: 600 },
        { machineId: 'M-ACT', valeur: 1100 },
      ]);
      expect(batch).toHaveLength(1);
      expect(batch[0].machineId).toBe('M-ACT');

      // PM plan creation & task retargeting & completion
      const planRes = store.handleCreatePlanWithTasks(
        { id_machine: 'M-ARC', nom_machine: 'Presse Archivée' },
        [{ composant: 'Pompe', action_code: 'C', frequence: 'Mensuel' }]
      );
      expect(planRes.tasks).toHaveLength(0);

      store.handleUpdateTask('PM-ACT', { id_machine: 'M-ARC' });
      expect(useGmaoStore.getState().preventiveTasks.find((t) => t.id === 'PM-ACT')?.id_machine).toBe('M-ACT');

      expect(store.handleMarkTaskDone('PM-ARC', { duree_reelle_min: 15 })).toBeUndefined();
      expect(useGmaoStore.getState().preventiveExecutions).toHaveLength(0);

      // Live BT start & retargeting
      store.handleStartLiveIntervention('BT-ARC');
      expect(useGmaoStore.getState().correctiveInterventions.find((b) => b.id === 'BT-ARC')?.statut).toBe('BT_PLANIFIE');
      expect(store.handleUpdateCorrectiveIntervention('BT-ACT', { code_machine: 'M-ARC' })).toBe(false);

      // Workshop order & Need request
      expect(
        store.handleCreateWorkshopOrder({
          type_demande: 'REALISATION',
          id_machine: 'M-ARC',
          quantite: 1,
          description_travaux: 'Usinage axe',
        })
      ).toBeNull();
      expect(
        store.handleCreateNeedRequest({
          id_machine: 'M-ARC',
          material_class: 'PDR',
          quantite: 1,
          description_besoin: 'Filtre',
        })
      ).toBeNull();
    });
  });

  // =========================================================================
  // G4-05 & G4-06: Terminal States, Forged Fields, Phantom PM, Invalid Decisions & Dangerous Resets
  // =========================================================================
  describe('G4-05 & G4-06 — Terminal-State Integrity, Invalid Decisions & Dangerous Reset Guards', () => {
    it('prevents reopening CLOTURE/ANNULE BTs via submitForValidation, strips forged DI fields, and rejects unknown validation decisions', () => {
      const store = useGmaoStore.getState();

      // Strip forged approval/stock fields on DI creation
      const di = store.handleAddDemandeIntervention({
        code_machine: 'M-ACT',
        anomalie: 'Fuite huile',
        validation_status: 'APPROVED',
        stock_deducted: true,
        validated_by_id: 'FORGED',
      } as any);
      expect(di.statut).toBe('DEMANDE');
      expect(di.stock_deducted).toBe(false);
      expect((di as any).validation_status).toBeUndefined();
      expect((di as any).validated_by_id).toBeUndefined();

      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'BT-TERM-1',
            num_bt: 'BT-TERM-1',
            code_machine: 'M-ACT',
            statut: 'CLOTURE',
            action_fermee: 'OUI',
            stock_deducted: true,
            pieces_utilisees: [{ ref: 'FILT-01', quantite: 1 }],
          } as any,
          {
            id: 'BT-CANCEL-1',
            num_bt: 'BT-CANCEL-1',
            code_machine: 'M-ACT',
            statut: 'ANNULE',
            validation_status: 'PENDING_VALIDATION',
          } as any,
          {
            id: 'BT-PEND-1',
            num_bt: 'BT-PEND-1',
            code_machine: 'M-ACT',
            statut: 'EN_COURS',
            validation_status: 'PENDING_VALIDATION',
            submitted_by_id: 'TECH-01',
          } as any,
        ],
        preventiveExecutions: [
          {
            id: 'EXEC-PEND-1',
            taskId: 'PM-1',
            machineCode: 'M-ACT',
            validation_status: 'PENDING_VALIDATION',
            submitted_by_id: 'TECH-01',
          } as any,
        ],
      });

      // Cannot reopen CLOTURE BT via submitForValidation
      expect(useGmaoStore.getState().handleSubmitInterventionForValidation('BT-TERM-1', {})).toBeNull();
      expect(useGmaoStore.getState().correctiveInterventions.find((b) => b.id === 'BT-TERM-1')?.statut).toBe('CLOTURE');

      // Cannot review ANNULE BT
      expect(
        useGmaoStore.getState().handleReviewInterventionValidation('BT-CANCEL-1', { decision: 'APPROVED' })
      ).toBeNull();

      // Unknown decision string must NOT fall through to APPROVED
      expect(
        useGmaoStore.getState().handleReviewInterventionValidation('BT-PEND-1', {
          decision: 'BOGUS_DECISION' as any,
        })
      ).toBeNull();
      expect(
        useGmaoStore.getState().handleReviewPreventiveExecutionValidation('EXEC-PEND-1', {
          decision: 'BOGUS_DECISION' as any,
        })
      ).toBeNull();

      // Non-existent taskId in handleMarkTaskDone must NOT create phantom execution
      expect(useGmaoStore.getState().handleMarkTaskDone('NON-EXISTENT-TASK', { duree_reelle_min: 10 })).toBeUndefined();
      expect(useGmaoStore.getState().preventiveExecutions).toHaveLength(1);
    });

    it('restricts handleClearPreventiveForRealFactory to ADMIN and blocks handleResetSortiesToBaseline outside demo mode or for non-ADMIN', async () => {
      useGmaoStore.setState({
        preventiveTasks: [{ id: 'PM-1', id_machine: 'M-ACT', etat: 'À faire' } as any],
      });

      setSignedSession('RESPONSABLE_MAINTENANCE', 'RESP-1', 'Chef');
      const clearRes = await useGmaoStore.getState().handleClearPreventiveForRealFactory();
      expect(clearRes.cancelled).toBe(true);
      expect(useGmaoStore.getState().preventiveTasks).toHaveLength(1);

      // handleResetSortiesToBaseline blocked for non-ADMIN and in empty/custom start mode
      expect(useGmaoStore.getState().handleResetSortiesToBaseline().cancelled).toBe(true);
      setSignedSession('ADMIN', 'ADM-1', 'Admin');
      storageService.setItem(STORAGE_KEYS.START_MODE, 'custom');
      expect(useGmaoStore.getState().handleResetSortiesToBaseline().cancelled).toBe(true);
    });
  });

  // =========================================================================
  // G4-07 & G4-09: Need Request RBAC, Atomic ATELIER Handoff, Audit & RCA Guards
  // =========================================================================
  describe('G4-07 & G4-09 — Need Request RBAC, Atomic Handoff & RCA/Stream Guards', () => {
    it('restricts RESPONSABLE_MAGASIN to handoff states only and blocks OPERATEUR in validateNeedRequestTransition', () => {
      expect(
        validateNeedRequestTransition('DEMANDE_TECH', 'REVUE_SUPERVISEUR', { actorRole: 'RESPONSABLE_MAGASIN' }).valid
      ).toBe(false);
      expect(
        validateNeedRequestTransition('REMIS_TECHNICIEN', 'POSE_ESSAI', { actorRole: 'RESPONSABLE_MAGASIN' }).valid
      ).toBe(false);
      expect(
        validateNeedRequestTransition('APPROVISIONNEMENT', 'RECU_STRUCTURE', {
          actorRole: 'RESPONSABLE_MAGASIN',
          existingCanalAppro: 'STOCK',
        }).valid
      ).toBe(true);
      expect(
        validateNeedRequestTransition('REMIS_TECHNICIEN', 'POSE_ESSAI', { actorRole: 'OPERATEUR' }).valid
      ).toBe(false);
    });

    it('aborts handleReviewNeedRequest atomically if ATELIER workshop order creation fails (archived machine)', () => {
      useGmaoStore.setState({
        needRequests: [
          {
            id: 'NR-AT-1',
            code_besoin: 'BES-2026-099',
            id_machine: 'M-ARC',
            material_class: 'PART',
            quantite: 1,
            description_besoin: 'Arbre sur mesure',
            statut: 'REVUE_SUPERVISEUR',
            timestamps: {},
          } as any,
        ],
      });

      const res = useGmaoStore.getState().handleReviewNeedRequest('NR-AT-1', {
        decision: 'APPROVISIONNEMENT',
        canal_appro: 'ATELIER',
        notes_superviseur: 'Usinage atelier',
      });
      expect(res.valid).toBe(false);
      expect(useGmaoStore.getState().needRequests[0].statut).toBe('REVUE_SUPERVISEUR');
      expect(useGmaoStore.getState().workshopOrders).toHaveLength(0);

      // Active machine succeeds and links created workshop order atomically
      useGmaoStore.setState({
        needRequests: [
          {
            id: 'NR-AT-OK',
            code_demande: 'ND-2026-100',
            id_machine: 'M-ACT',
            material_class: 'PART',
            quantite: 1,
            description_besoin: 'Bague bronze',
            statut: 'REVUE_SUPERVISEUR',
            timestamps: {},
          } as any,
        ],
      });
      const okRes = useGmaoStore.getState().handleReviewNeedRequest('NR-AT-OK', {
        decision: 'APPROVISIONNEMENT',
        canal_appro: 'ATELIER',
        notes_superviseur: 'Usinage validé',
      });
      expect(okRes.valid).toBe(true);
      expect(okRes.workshopOrder?.id).toBeTruthy();
      expect(okRes.needRequest?.id_workshop_order).toBe(okRes.workshopOrder?.id);
    });

    it('blocks RESPONSABLE_MAGASIN from RCA/stream and requires supervisor/ADMIN to clear an existing RCA', () => {
      useGmaoStore.setState({
        correctiveInterventions: [
          {
            id: 'BT-RCA-1',
            num_bt: 'BT-RCA-1',
            code_machine: 'M-ACT',
            statut: 'EN_COURS',
            technical_report: { fields: { root_cause_detail: 'Roulement HS' }, extraRcaRows: [], updatedAt: '' },
          } as any,
        ],
      });

      setSignedSession('RESPONSABLE_MAGASIN', 'MAG-1', 'Magasinier');
      expect(
        useGmaoStore.getState().handleSaveInterventionReport('BT-RCA-1', {
          fields: { root_cause_detail: 'Test' },
          extraRcaRows: [],
          updatedAt: new Date().toISOString(),
        }).valid
      ).toBe(false);
      expect(
        useGmaoStore.getState().handleAppendWorkOrderStreamEntry('BT-RCA-1', {
          type: 'COMMENT',
          body: 'Note',
        }).valid
      ).toBe(false);

      setSignedSession('TECHNICIEN', 'TECH-01', 'Karim');
      // Technician cannot delete/clear existing RCA
      expect(useGmaoStore.getState().handleSaveInterventionReport('BT-RCA-1', null).valid).toBe(false);
    });
  });

  // =========================================================================
  // G4-08: Field-Ledger Return Route RBAC for RESPONSABLE_MAGASIN
  // =========================================================================
  describe('G4-08 — Field-Ledger Server Route Blocks RESPONSABLE_MAGASIN from Approving PM/CM', () => {
    it('ignores correctiveInterventions and preventiveExecutions when RESPONSABLE_MAGASIN submits Field-Ledger return', async () => {
      const dbState = {
        version: 1,
        updatedAt: new Date().toISOString(),
        zones: [],
        machines: [{ id: 'M-ACT', id_machine_registered: 'M-ACT', designation: 'Presse', status: 'ACTIVE' }],
        rawStock: [{ id: 'STK-1', ref: 'FILT-01', designation: 'Filtre', stockInitial: 10 }],
        mouvements: [],
        correctiveInterventions: [],
        preventiveExecutions: [],
        sortieDemands: [],
        technicians: [],
        auditEvents: [],
      } as unknown as GmaoDbState;

      const app = express();
      app.use(express.json());
      app.use((req: any, _res, next) => {
        req.resolvedServerActor = {
          actorId: 'MAG-01',
          actorName: 'Magasinier Principal',
          effectiveRole: 'RESPONSABLE_MAGASIN',
          sessionVerified: true,
          identityStatus: 'VERIFIED',
        };
        next();
      });
      mountFieldLedgerRoutes(app, {
        dbState,
        persistState: async () => {
          dbState.version += 1;
        },
        withStateMutationLock: async (fn) => fn(),
      });

      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });

      try {
        const addr = server.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        const resp = await fetch(`http://127.0.0.1:${port}/api/gmao/field-ledger/return`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
            envelopeId: 'ENV-MAG-TEST-1',
            exportedAt: new Date().toISOString(),
            source: 'FIELD_LEDGER',
            operator: { fullName: 'Magasinier Principal', employeeId: 'MAG-01', role: 'RESPONSABLE_MAGASIN' },
            zones: [],
            machines: [{ id: 'M-ACT', code: 'M-ACT', name: 'Presse', operatingHours: 1000 }],
            records: [
              {
                id: 'REC-MAG-C1',
                refNumber: 'BT-MAG-1',
                machineId: 'M-ACT',
                machineCode: 'M-ACT',
                type: 'corrective',
                date: '2026-12-01',
                title: 'Tentative magasinier',
                status: 'Opérationnel',
                technician: 'Magasinier Principal',
                actions: 'Clôture non autorisée',
              },
              {
                id: 'REC-MAG-P1',
                refNumber: 'PM-MAG-1',
                machineId: 'M-ACT',
                machineCode: 'M-ACT',
                type: 'preventive',
                date: '2026-12-01',
                title: 'Contrôle préventif non autorisé',
                status: 'Opérationnel',
                technician: 'Magasinier Principal',
              },
            ],
            stockMovements: [],
          }),
        });
        expect(resp.status).toBe(201);
        const body = await resp.json();
        expect(body.summary.correctiveAdded).toBe(0);
        expect(body.summary.preventiveAdded).toBe(0);
        expect(dbState.correctiveInterventions).toHaveLength(0);
        expect(dbState.preventiveExecutions).toHaveLength(0);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    });
  });

  // =========================================================================
  // G4-11: Technician Scope Dual Attribution & ANNULE Exclusion
  // =========================================================================
  describe('G4-11 — Technician Scope Dual Attribution & Cancelled Work Order Exclusion', () => {
    it('matches proxy-recorded work orders via executed_by_id/executed_by_name and excludes ANNULE from openCorrective', () => {
      const user = { id: 'TECH-05', personnelId: 'TECH-05', personnelName: 'Omar Benali', role: 'TECHNICIEN' };
      const proxyBt = {
        id: 'BT-PROXY-1',
        statut: 'EN_COURS',
        submitted_by_id: 'RESP-01',
        submitted_by_name: 'Chef Equipe',
        executed_by_id: 'TECH-05',
        executed_by_name: 'Omar Benali',
      };
      const cancelledBt = {
        id: 'BT-CANCEL-2',
        statut: 'ANNULE',
        executed_by_id: 'TECH-05',
      };

      expect(matchesTechnicianRecord(proxyBt, user, [])).toBe(true);
      const scope = buildTechnicianDashboardScope({
        user,
        technicians: [],
        preventiveTasks: [],
        correctiveInterventions: [proxyBt, cancelledBt],
        preventiveExecutions: [],
        mouvements: [],
      });
      expect(scope.openCorrective).toHaveLength(1);
      expect(scope.openCorrective[0].id).toBe('BT-PROXY-1');
    });
  });
});
