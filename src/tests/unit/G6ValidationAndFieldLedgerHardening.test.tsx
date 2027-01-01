import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import AuthContext from '../../context/AuthContext';
import { useGmaoStore } from '../../store/useGmaoStore';
import {
  clampMakerCheckerRecordForRole,
  clampMakerCheckerCollectionForRole,
} from '../../core/security/serverRbacPolicy';
import { isPartAlreadyDeductedByStoreBon } from '../../store/slices/storeBootstrapSlice';
import {
  createOutboxEntry,
  shouldInvalidateSessionOnAuthError,
  transitionOutboxEntryOnResult,
} from '../../../solo-field-ledger/src/domain/nexusLanSyncLogic';
import {
  formatPlantLocalIsoDate,
  selectValidationCenterQueues,
} from '../../core/security/validationReconciliation';
import ValidationStatusBadge, {
  getValidationStatusMeta,
} from '../../presentation/components/common/ValidationStatusBadge';
import DetailedTaskListView from '../../presentation/pages/preventive/components/DetailedTaskListView';
import PreventiveExecutionsHistoryView from '../../presentation/pages/preventive/components/PreventiveExecutionsHistoryView';
import ValidationCenterView from '../../presentation/pages/validation/ValidationCenterView';

function resetG6StoreFixture() {
  if (typeof window !== 'undefined' && window.sessionStorage) {
    window.sessionStorage.removeItem('gmao_session_v2');
  }
  const store = useGmaoStore.getState();
  store.setRawStock([
    {
      ref: 'PDR-6205',
      designation: 'Roulement SKF 6205-2RS',
      stockInitial: 10,
      stockActuel: 10,
      prix: 120,
      prixUnitaire: 120,
      unite: 'Pièce',
    },
    {
      ref: 'PDR-JNT-10',
      designation: 'Joint Torique NBR 10',
      stockInitial: 20,
      stockActuel: 20,
      prix: 15,
      prixUnitaire: 15,
      unite: 'Pièce',
    },
  ]);
  store.setMouvements([]);
  useGmaoStore.setState({
    auditEvents: [],
    sortieDemands: [],
    preventiveExecutions: [],
    preventiveTasks: [
      {
        id: 'PM-TASK-G6',
        code: 'PM-G6-01',
        id_machine: 'MCH-01',
        nom_machine: 'Presse 01',
        id_zone: 'Z-01',
        action_code: 'G',
        composant: 'Palier Principal',
        frequence: 'Mensuelle',
        etat: 'À faire',
        prochaine_echeance: '2026-05-01',
      } as any,
    ],
    machines: [
      {
        id: 'MCH-01',
        id_machine_registered: 'MCH-01',
        code_machine: 'MCH-01',
        designation: 'Presse 01',
        id_zone_default: 'Z-01',
        compteur_actuel: 1000,
        status: 'ACTIVE',
      } as any,
    ],
    technicians: [
      {
        id: 'TECH-01',
        id_technician: 'TECH-01',
        nom: 'Karim Terrain',
        role: 'TECHNICIEN',
        is_active: true,
      } as any,
    ],
    correctiveInterventions: [
      {
        id: 'BT-G6-001',
        num_bt: 'BT-2026-G6-001',
        code_machine: 'MCH-01',
        nom_machine: 'Presse 01',
        statut: 'EN_COURS',
        action_fermee: 'NON',
        anomalie: 'Vibration anormale palier',
        intervenant: 'Karim Terrain',
        date_debut: '2026-04-10',
        heure_debut: '08:00',
      },
    ],
  });
}

describe('G6 — Validation Center (Maker-Checker), Audit Diffs, Idempotency & UI Badges', () => {
  beforeEach(() => {
    resetG6StoreFixture();
  });

  afterEach(() => {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem('gmao_session_v2');
    }
  });

  it('G6-C1: clampMakerCheckerRecordForRole & Collection keep already-APPROVED server records immutable against TECHNICIEN tampering', () => {
    const serverApprovedBt = {
      id: 'BT-APPROVED-1',
      num_bt: 'BT-2026-900',
      statut: 'CLOTURE',
      action_fermee: 'OUI',
      validation_status: 'APPROVED',
      stock_deducted: true,
      action_realisee: 'Remplacement validé par responsable',
      pieces_utilisees: [{ ref: 'PDR-6205', quantite: 2 }],
      cout_total: 240,
      validated_by_name: 'Rachid Responsable',
    };

    const tamperedBt = {
      ...serverApprovedBt,
      statut: 'EN_COURS',
      action_fermee: 'NON',
      validation_status: 'PENDING_VALIDATION',
      stock_deducted: false,
      action_realisee: 'Falsification terrain',
      pieces_utilisees: [],
      cout_total: 0,
    };

    const clampedSingle = clampMakerCheckerRecordForRole(
      'TECHNICIEN',
      'correctiveInterventions',
      tamperedBt,
      serverApprovedBt
    );
    expect(clampedSingle.validation_status).toBe('APPROVED');
    expect(clampedSingle.statut).toBe('CLOTURE');
    expect(clampedSingle.stock_deducted).toBe(true);
    expect(clampedSingle.action_realisee).toBe('Remplacement validé par responsable');
    expect(clampedSingle.cout_total).toBe(240);

    const clampedCollection = clampMakerCheckerCollectionForRole(
      'OPERATEUR',
      'correctiveInterventions',
      [tamperedBt],
      [serverApprovedBt]
    );
    expect(clampedCollection[0].validation_status).toBe('APPROVED');
    expect(clampedCollection[0].action_realisee).toBe('Remplacement validé par responsable');
    expect(clampedCollection[0].stock_deducted).toBe(true);
  });

  it('G6-C2: rejects unrecognized decisions in handleReviewSortieDemandValidation without deducting stock', () => {
    const store = useGmaoStore.getState();
    const demand = store.handleSubmitSortieDemand({
      actorRole: 'TECHNICIEN',
      actorId: 'TECH-01',
      actorName: 'Karim Terrain',
      code_bon_tech: 'BS-TECH-G6-01',
      id_machine_registered: 'MCH-01',
      items: [{ ref: 'PDR-6205', designation: 'Roulement SKF 6205-2RS', quantite: 2 }],
    });
    expect(demand).toBeTruthy();
    expect(demand!.validation_status).toBe('PENDING_VALIDATION');
    expect(demand!.stock_deducted).toBe(false);
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);

    // Unrecognized decision must NOT fall through into APPROVED branch
    const invalidRes = useGmaoStore.getState().handleReviewSortieDemandValidation(demand!.id, {
      actorRole: 'ADMIN',
      decision: 'CANCELLED_TYPO' as any,
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(invalidRes).toBeNull();
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);
    expect(useGmaoStore.getState().sortieDemands[0].validation_status).toBe('PENDING_VALIDATION');
  });

  it('G6-C2: enforces single stock deduction path and idempotency on Approve retry for BT, Preventive, and Sortie Demand', () => {
    // 1. Corrective BT
    const store = useGmaoStore.getState();
    store.handleSubmitInterventionForValidation('BT-G6-001', {
      actorRole: 'TECHNICIEN',
      actorId: 'TECH-01',
      actorName: 'Karim Terrain',
      intervention_nature: 'REPLACE',
      action_realisee: 'Remplacement roulement',
      pieces_proposees: [{ ref: 'PDR-6205', quantite: 2 }],
    });
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);

    const btApproved1 = useGmaoStore.getState().handleReviewInterventionValidation('BT-G6-001', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(btApproved1?.validation_status).toBe('APPROVED');
    expect(btApproved1?.stock_deducted).toBe(true);
    expect(useGmaoStore.getState().mouvements).toHaveLength(1);

    // Retry approve must be strictly idempotent (returns null, zero duplicate movement)
    const btApproved2 = useGmaoStore.getState().handleReviewInterventionValidation('BT-G6-001', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(btApproved2).toBeNull();
    expect(useGmaoStore.getState().mouvements).toHaveLength(1);

    // 2. Sortie Demand
    const demand = useGmaoStore.getState().handleSubmitSortieDemand({
      actorRole: 'TECHNICIEN',
      actorId: 'TECH-01',
      actorName: 'Karim Terrain',
      code_bon_tech: 'BS-TECH-G6-02',
      id_machine_registered: 'MCH-01',
      items: [{ ref: 'PDR-JNT-10', designation: 'Joint Torique NBR 10', quantite: 3 }],
    });
    expect(demand).toBeTruthy();

    const sdApproved1 = useGmaoStore.getState().handleReviewSortieDemandValidation(demand!.id, {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(sdApproved1?.validation_status).toBe('APPROVED');
    expect(sdApproved1?.stock_deducted).toBe(true);
    expect(useGmaoStore.getState().mouvements).toHaveLength(2);

    // Retry approve returns null
    const sdApproved2 = useGmaoStore.getState().handleReviewSortieDemandValidation(demand!.id, {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(sdApproved2).toBeNull();
    expect(useGmaoStore.getState().mouvements).toHaveLength(2);

    // 3. Preventive Execution + isPartAlreadyDeductedByStoreBon source_preventive_execution_id dedup
    useGmaoStore.setState({
      preventiveExecutions: [
        {
          id: 'PM-EXEC-G6-1',
          taskId: 'PM-TASK-G6',
          taskCode: 'PM-G6-01',
          machineCode: 'MCH-01',
          machineName: 'Presse 01',
          zone: 'Z-01',
          organe: 'Palier Principal',
          actionCode: 'G',
          executedAt: '2026-04-10',
          periodMonth: '2026-04',
          executorName: 'Karim Terrain',
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim Terrain',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          sparesProposed: [{ ref: 'PDR-JNT-10', designation: 'Joint', qty: 1, unitPrice: 15 }],
        } as any,
      ],
    });

    const pmApproved1 = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('PM-EXEC-G6-1', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(pmApproved1?.validation_status).toBe('APPROVED');
    expect(pmApproved1?.stock_deducted).toBe(true);
    expect(useGmaoStore.getState().mouvements).toHaveLength(3);

    const pmApproved2 = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('PM-EXEC-G6-1', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(pmApproved2).toBeNull();
    expect(useGmaoStore.getState().mouvements).toHaveLength(3);

    // Helper dedupes directly by source_preventive_execution_id & source_demand_id even when numBonSaisi is empty
    const currentMovements = useGmaoStore.getState().mouvements;
    expect(isPartAlreadyDeductedByStoreBon(currentMovements, '', 'PDR-JNT-10', 'PM-EXEC-G6-1')).toBe(true);
    expect(isPartAlreadyDeductedByStoreBon(currentMovements, '', 'PDR-JNT-10', demand!.id)).toBe(true);
  });

  it('G6-H4: records validated_with_edits and full before/after audit diffs when Admin edits BT, PM, or Sortie Demand before approving', () => {
    const store = useGmaoStore.getState();

    // 1. Corrective BT edited (action_realisee + intervention_nature + pieces_utilisees)
    store.handleSubmitInterventionForValidation('BT-G6-001', {
      actorRole: 'TECHNICIEN',
      actorId: 'TECH-01',
      actorName: 'Karim Terrain',
      intervention_nature: 'REPLACE',
      action_realisee: 'Remplacement 3 roulements',
      pieces_proposees: [{ ref: 'PDR-6205', quantite: 3 }],
    });

    const btApproved = useGmaoStore.getState().handleReviewInterventionValidation('BT-G6-001', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      intervention_nature: 'REPAIR',
      action_realisee: 'Remplacement 1 seul roulement après inspection',
      pieces_utilisees: [{ ref: 'PDR-6205', quantite: 1 }],
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
      validation_note: 'Ajusté après vérification magasin',
    });

    expect(btApproved?.validated_with_edits).toBe(true);
    expect(btApproved?.pieces_claimed?.[0]?.quantite).toBe(3);
    expect(btApproved?.pieces_utilisees?.[0]?.quantite).toBe(1);

    const btAudit = useGmaoStore
      .getState()
      .auditEvents.find((e) => e.actionType === 'VALIDATION_APPROVED' && e.entityType === 'CORRECTIVE_BT');
    expect(btAudit).toBeTruthy();
    expect((btAudit?.before as any)?.action_realisee).toBe('Remplacement 3 roulements');
    expect((btAudit?.before as any)?.pieces_claimed).toEqual([{ ref: 'PDR-6205', quantite: 3 }]);
    expect((btAudit?.after as any)?.validated_with_edits).toBe(true);
    expect((btAudit?.after as any)?.action_realisee).toBe('Remplacement 1 seul roulement après inspection');
    expect((btAudit?.after as any)?.pieces_utilisees).toEqual([{ ref: 'PDR-6205', quantite: 1 }]);

    // 2. Preventive Execution edited before approve
    useGmaoStore.setState({
      preventiveExecutions: [
        {
          id: 'PM-EXEC-G6-EDIT',
          taskId: 'PM-TASK-G6',
          taskCode: 'PM-G6-01',
          machineCode: 'MCH-01',
          zone: 'Z-01',
          organe: 'Palier',
          actionCode: 'G',
          executedAt: '2026-04-10',
          periodMonth: '2026-04',
          executorName: 'Karim Terrain',
          submitted_by_id: 'TECH-01',
          submitted_by_name: 'Karim Terrain',
          validation_status: 'PENDING_VALIDATION',
          stock_deducted: false,
          sparesProposed: [{ ref: 'PDR-JNT-10', designation: 'Joint', qty: 4, unitPrice: 15 }],
        } as any,
      ],
    });
    const pmApproved = useGmaoStore.getState().handleReviewPreventiveExecutionValidation('PM-EXEC-G6-EDIT', {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      approvedSpares: [{ ref: 'PDR-JNT-10', designation: 'Joint', qty: 2, unitPrice: 15 }],
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(pmApproved?.validated_with_edits).toBe(true);
    const pmAudit = useGmaoStore
      .getState()
      .auditEvents.find((e) => e.actionType === 'VALIDATION_APPROVED' && e.entityType === 'PREVENTIVE_EXECUTION');
    expect((pmAudit?.before as any)?.sparesProposed).toEqual([{ ref: 'PDR-JNT-10', qty: 4 }]);
    expect((pmAudit?.after as any)?.sparesUsed).toEqual([{ ref: 'PDR-JNT-10', qty: 2 }]);
    expect((pmAudit?.after as any)?.validated_with_edits).toBe(true);

    // 3. Sortie Demand edited before approve
    const demand = useGmaoStore.getState().handleSubmitSortieDemand({
      actorRole: 'TECHNICIEN',
      actorId: 'TECH-01',
      actorName: 'Karim Terrain',
      code_bon_tech: 'BS-TECH-G6-EDIT',
      id_machine_registered: 'MCH-01',
      items: [{ ref: 'PDR-JNT-10', designation: 'Joint', quantite: 5 }],
    });
    const sdApproved = useGmaoStore.getState().handleReviewSortieDemandValidation(demand!.id, {
      actorRole: 'ADMIN',
      decision: 'APPROVED',
      approvedItems: [{ ref: 'PDR-JNT-10', designation: 'Joint', quantite: 2 }],
      validated_by_id: 'ADM-01',
      validated_by_name: 'Admin GMAO',
    });
    expect(sdApproved?.validated_with_edits).toBe(true);
    expect(sdApproved?.items_claimed?.[0]?.quantite).toBe(5);
    expect(sdApproved?.items?.[0]?.quantite).toBe(2);
    const sdAudit = useGmaoStore
      .getState()
      .auditEvents.find((e) => e.actionType === 'VALIDATION_APPROVED' && e.entityType === 'SORTIE_DEMAND');
    expect((sdAudit?.before as any)?.items).toEqual([{ ref: 'PDR-JNT-10', quantite: 5 }]);
    expect((sdAudit?.after as any)?.items).toEqual([{ ref: 'PDR-JNT-10', quantite: 2 }]);
    expect((sdAudit?.after as any)?.validated_with_edits).toBe(true);
  });

  it('G6-H2 (Client): shouldInvalidateSessionOnAuthError clears cached LAN session on 403 ACTOR_ARCHIVED', () => {
    expect(shouldInvalidateSessionOnAuthError(403, 'ACTOR_ARCHIVED')).toBe(true);
    expect(shouldInvalidateSessionOnAuthError(403, 'SERVER_SESSION_REQUIRED')).toBe(true);
    expect(shouldInvalidateSessionOnAuthError(403, 'FORBIDDEN_ROLE')).toBe(false);
    expect(shouldInvalidateSessionOnAuthError(401, 'UNAUTHORIZED')).toBe(true);
  });

  it('G6-H5 (Check #6): renders explicit pending, approved, and rejected badges on Corrective & Preventive lists', () => {
    // 1. Corrective badges via ValidationStatusBadge
    const pendingMeta = getValidationStatusMeta({ validation_status: 'PENDING_VALIDATION', statut: 'EN_COURS' });
    const approvedMeta = getValidationStatusMeta({ validation_status: 'APPROVED', statut: 'CLOTURE' });
    const rejectedMeta = getValidationStatusMeta({ validation_status: 'REJECTED', statut: 'EN_COURS' });
    expect(pendingMeta.status).toBe('PENDING_VALIDATION');
    expect(approvedMeta.status).toBe('APPROVED');
    expect(rejectedMeta.status).toBe('REJECTED');

    const renderIntoHtml = (node: React.ReactElement): string => {
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root = createRoot(container);
      try {
        act(() => {
          root.render(<I18nProvider>{node}</I18nProvider>);
        });
        return container.textContent || '';
      } finally {
        act(() => {
          root.unmount();
        });
        container.remove();
      }
    };

    const badgesText = renderIntoHtml(
      <div>
        <ValidationStatusBadge record={{ validation_status: 'PENDING_VALIDATION', statut: 'EN_COURS' }} />
        <ValidationStatusBadge record={{ validation_status: 'APPROVED', statut: 'CLOTURE' }} />
        <ValidationStatusBadge record={{ validation_status: 'REJECTED', statut: 'EN_COURS' }} />
      </div>
    );
    expect(badgesText).toMatch(/À VALIDER/i);
    expect(badgesText).toMatch(/VALIDÉ/i);
    expect(badgesText).toMatch(/REJETÉ/i);

    // 2. Preventive task list renders Rejeté (NOT À faire) + À valider
    const listText = renderIntoHtml(
      <DetailedTaskListView
        initialGroupByMachine={false}
        tasks={[
          {
            id: 'T-REJ',
            code: 'PM-REJ',
            id_machine: 'MCH-01',
            nom_machine: 'Presse 01',
            action_code: 'G',
            composant: 'Palier',
            frequence: 'Mensuelle',
            etat: 'Rejeté',
            validation_status: 'REJECTED',
            prochaine_echeance: '2026-05-01',
          },
          {
            id: 'T-PEND',
            code: 'PM-PEND',
            id_machine: 'MCH-01',
            nom_machine: 'Presse 01',
            action_code: 'V',
            composant: 'Réducteur',
            frequence: 'Mensuelle',
            etat: 'En attente validation',
            validation_status: 'PENDING_VALIDATION',
            prochaine_echeance: '2026-05-01',
          },
        ]}
      />
    );
    expect(listText).toContain('Rejeté');
    expect(listText).toContain('À valider');

    // 3. Preventive execution history surfaces Rejetées pill & REJETÉ / À VALIDER / APPROUVÉ badges
    const historyText = renderIntoHtml(
      <PreventiveExecutionsHistoryView
        executions={[
          {
            id: 'EX-PEND',
            taskId: 'T-1',
            taskCode: 'PM-1',
            machineCode: 'MCH-01',
            machineName: 'Presse 01',
            organe: 'Palier',
            actionCode: 'G',
            executedAt: '2026-04-15',
            periodMonth: '2026-04',
            periodWeek: 'S16',
            executorName: 'Karim',
            durationMinutes: 20,
            totalCost: 0,
            validation_status: 'PENDING_VALIDATION',
          },
          {
            id: 'EX-REJ',
            taskId: 'T-2',
            taskCode: 'PM-2',
            machineCode: 'MCH-01',
            machineName: 'Presse 01',
            organe: 'Courroie',
            actionCode: 'R',
            executedAt: '2026-04-15',
            periodMonth: '2026-04',
            periodWeek: 'S16',
            executorName: 'Karim',
            durationMinutes: 15,
            totalCost: 0,
            validation_status: 'REJECTED',
          },
          {
            id: 'EX-APP',
            taskId: 'T-3',
            taskCode: 'PM-3',
            machineCode: 'MCH-01',
            machineName: 'Presse 01',
            organe: 'Filtre',
            actionCode: 'V',
            executedAt: '2026-04-15',
            periodMonth: '2026-04',
            periodWeek: 'S16',
            executorName: 'Karim',
            durationMinutes: 30,
            totalCost: 50,
            validation_status: 'APPROVED',
          },
        ] as any}
      />
    );
    expect(historyText).toMatch(/Rejetées \(1\)/i);
    expect(historyText).toContain('À VALIDER');
    expect(historyText).toContain('REJETÉ');
    expect(historyText).toContain('VALIDÉ');
  });

  it('G6-M1: persists structured stockViolations[] on outbox conflict and clears on ack', () => {
    const base = createOutboxEntry(
      {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-G6-M1-01',
        exportedAt: '2026-04-21T10:00:00.000Z',
        source: 'FIELD_LEDGER',
        operator: { fullName: 'Karim' },
        zones: [],
        machines: [],
        records: [],
        stockMovements: [],
      },
      '2026-04-21T10:00:00.000Z'
    );

    const conflicted = transitionOutboxEntryOnResult(
      base,
      {
        kind: 'conflict',
        httpStatus: 409,
        code: 'STOCK_NEGATIVE_PREVENTED',
        message: 'Solde négatif bloqué',
        violations: [
          { ref: 'PDR-6205', projectedStock: -3, available: 2 },
          { ref: 'PDR-JNT-10', projectedStock: -1, available: 0 },
        ],
      },
      Date.parse('2026-04-21T10:01:00.000Z')
    );

    expect(conflicted.status).toBe('conflict');
    expect(conflicted.stockViolations).toEqual([
      { ref: 'PDR-6205', projectedStock: -3, available: 2 },
      { ref: 'PDR-JNT-10', projectedStock: -1, available: 0 },
    ]);

    const acked = transitionOutboxEntryOnResult(
      conflicted,
      {
        kind: 'acked',
        httpStatus: 201,
        envelopeId: 'ENV-G6-M1-01',
        alreadyIngested: false,
      },
      Date.parse('2026-04-21T10:05:00.000Z')
    );
    expect(acked.stockViolations).toBeUndefined();
  });

  it('G6-M3: evaluates approvedToday against plant-local timezone boundary rather than raw UTC prefix', () => {
    // 2026-04-21T23:30:00.000Z is 2026-04-22 01:30 in Europe/Paris (UTC+2 CEST)
    // and still 2026-04-21 19:30 in America/New_York (UTC-4 EDT).
    const lateUtcStamp = '2026-04-21T23:30:00.000Z';
    expect(formatPlantLocalIsoDate(lateUtcStamp, 'Europe/Paris')).toBe('2026-04-22');
    expect(formatPlantLocalIsoDate(lateUtcStamp, 'America/New_York')).toBe('2026-04-21');
    // Date-only strings stay untouched regardless of timezone
    expect(formatPlantLocalIsoDate('2026-04-21', 'America/New_York')).toBe('2026-04-21');

    const parisNow = new Date('2026-04-22T08:00:00.000Z'); // 2026-04-22 in Paris
    const parisQueues = selectValidationCenterQueues({
      correctiveInterventions: [
        { id: 'BT-LATE', validation_status: 'APPROVED', validated_at: lateUtcStamp },
      ],
      timeZone: 'Europe/Paris',
      now: parisNow,
    });
    expect(parisQueues.approvedTodayCorrective).toBe(1);
    expect(parisQueues.totalApprovedToday).toBe(1);

    const nyQueues = selectValidationCenterQueues({
      correctiveInterventions: [
        { id: 'BT-LATE', validation_status: 'APPROVED', validated_at: lateUtcStamp },
      ],
      timeZone: 'America/New_York',
      now: parisNow, // 04:00 EDT on 2026-04-22 in New York -> lateUtcStamp was 2026-04-21 EDT
    });
    expect(nyQueues.approvedTodayCorrective).toBe(0);
    expect(nyQueues.totalApprovedToday).toBe(0);
  });

  it('G6-L1: ValidationCenterView exposes a direct Rejetés filter toggle button in the filter bar', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <I18nProvider>
          <AuthContext.Provider
            value={{
              user: { id: 'USR-ADMIN', name: 'Admin', role: 'ADMIN' },
            }}
          >
            <ValidationCenterView
              correctiveInterventions={[
                {
                  id: 'BT-PEND-L1',
                  num_bt: 'BT-PEND-L1',
                  code_machine: 'MCH-01',
                  nom_machine: 'Presse 01',
                  anomalie: 'Fuite vérin',
                  statut: 'EN_ATTENTE_VALIDATION',
                  validation_status: 'PENDING_VALIDATION',
                  submitted_by_name: 'Karim',
                },
                {
                  id: 'BT-REJ-L1',
                  num_bt: 'BT-REJ-L1',
                  code_machine: 'MCH-01',
                  nom_machine: 'Presse 01',
                  anomalie: 'Déclaration doublon rejetée',
                  statut: 'EN_COURS',
                  validation_status: 'REJECTED',
                  validation_note: 'Doublon confirmé',
                  submitted_by_name: 'Karim',
                },
              ] as any}
              preventiveExecutions={[]}
              sortieDemands={[]}
              stockItems={[]}
              mouvements={[]}
              machines={[{ id: 'MCH-01', code: 'MCH-01', nom: 'Presse 01' } as any]}
            />
          </AuthContext.Provider>
        </I18nProvider>
      );
    });

    const rejectedBtn = container.querySelector(
      '[data-testid="vc-filter-rejected-btn"]'
    ) as HTMLButtonElement | null;
    expect(rejectedBtn).not.toBeNull();
    expect(rejectedBtn?.textContent).toContain('Rejetés (1)');
    expect(rejectedBtn?.getAttribute('aria-pressed')).toBe('false');
    // Rejected BT hidden by default in active queue
    expect(container.textContent).not.toContain('BT-REJ-L1');

    act(() => {
      rejectedBtn?.click();
    });

    expect(rejectedBtn?.getAttribute('aria-pressed')).toBe('true');
    expect(container.textContent).toContain('BT-REJ-L1');

    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
