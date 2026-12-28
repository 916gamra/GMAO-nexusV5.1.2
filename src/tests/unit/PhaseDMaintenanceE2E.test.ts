import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { SecurityService } from '../../core/security/SecurityService';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import {
  computeEmpiricalMtbfDays,
  CorrectiveCalculationService,
} from '../../domain/corrective/services/CorrectiveCalculationService';
import { parseDurationMinutes } from '../../application/services/preventive/ExecutionService';
import { resolveMachineAndTechnicianForBt } from '../../store/slices/corrective/correctiveHelpers';
import { computeTaskCycleStatus } from '../../domain/preventive/preventiveScheduleEngine';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';

function setSession(userId: string, nom: string, role: string) {
  SecurityService.saveSessionSecure('gmao_session_v2', { userId, nom, role });
}

function resetStore() {
  localStorage.clear();
  sessionStorage.clear();
  SecurityService.removeSecure('gmao_session_v2');
  useGmaoStore.setState({
    machines: [],
    technicians: [],
    technicianHabilitations: [],
    rawStock: [],
    mouvements: [],
    correctiveInterventions: [],
    workshopOrders: [],
    needRequests: [],
    sortiesExterne: [],
    preventiveTasks: [],
    preventiveExecutions: [],
    meterReadings: [],
    machineElementsLedger: [],
    auditEvents: [],
    activeLiveInterventionId: null,
  });
}

describe('Phase D — Maintenance E2E Hardening & Regression Suite', () => {
  beforeEach(() => {
    resetStore();
    useGmaoStore.setState({
      machines: [
        {
          id_machine_registered: 'M-LINE-1',
          code_machine: 'M-LINE-1',
          designation: 'Presse Hydraulique 200T',
          id_zone_default: 'Z-PROD',
          status: 'OPERATIONNELLE',
          is_active: true,
          compteur_heures: 1000,
          compteur_actuel: 1000,
          cout_arret_horaire: 500,
        } as any,
        {
          id_machine_registered: 'M-ARCH-9',
          code_machine: 'M-ARCH-9',
          designation: 'Ancienne Cisaille',
          id_zone_default: 'Z-PROD',
          status: 'ARCHIVEE',
          is_active: false,
        } as any,
      ],
      technicians: [
        {
          id: 'T-KARIM',
          id_technician: 'TECH-01',
          nom: 'Karim Bennani',
          specialite: 'Electromécanique',
          taux_horaire: 120,
          is_active: true,
        } as any,
        {
          id: 'T-OMAR',
          id_technician: 'TECH-02',
          nom: 'Omar El Idrissi',
          specialite: 'Hydraulique',
          taux_horaire: 80,
          is_active: true,
        } as any,
      ],
      rawStock: [
        {
          id: 'PDR-RLT-6205',
          ref: 'RLT-6205',
          reference: 'RLT-6205',
          designation: 'Roulement 6205-2RS',
          stockInitial: 10,
          stockMin: 2,
          prix_unitaire: 50,
          unite: 'pcs',
        } as any,
      ],
      machineElementsLedger: [
        {
          id: 'LED-1',
          id_machine_registered: 'M-LINE-1',
          ref: 'RLT-6205',
          designation: 'Roulement 6205-2RS',
          date_installation: '2025-01-01',
          compteur_installation: 200,
          status: 'MONTE',
        } as any,
      ],
    });
  });

  afterEach(() => {
    resetStore();
  });

  it('D-01: blocks ALL status-alias CLOTURE bypasses in handleUpdateCorrectiveIntervention', () => {
    setSession('ADM-1', 'Responsable Maintenance', 'ADMIN');
    useGmaoStore.setState({
      correctiveInterventions: [
        {
          id: 'BT-ALIAS-1',
          num_bt: 'BT-2026-001',
          code_machine: 'M-LINE-1',
          statut: 'EN_COURS',
          action_realisee: 'Remplacement joint',
        } as CorrectiveInterventionItem,
      ],
    });

    for (const alias of ['CLOTURE', 'CLOSED', 'FERME', 'CLÔTURÉ', 'CLOTUREE', 'TERMINE']) {
      const ok = useGmaoStore
        .getState()
        .handleUpdateCorrectiveIntervention('BT-ALIAS-1', { statut: alias });
      expect(ok, `alias "${alias}" must be blocked`).toBe(false);
    }

    const bt = useGmaoStore
      .getState()
      .correctiveInterventions.find((i) => i.id === 'BT-ALIAS-1');
    expect(bt?.statut).toBe('EN_COURS');
  });

  it('D-02: handleStartLiveIntervention refuses ANNULE, CLOTURE, alias terminal states, and missing machine code', () => {
    setSession('ADM-1', 'Admin', 'ADMIN');
    useGmaoStore.setState({
      correctiveInterventions: [
        { id: 'BT-ANN', num_bt: 'BT-2026-101', code_machine: 'M-LINE-1', statut: 'ANNULE' } as any,
        { id: 'BT-CAN', num_bt: 'BT-2026-102', code_machine: 'M-LINE-1', statut: 'CANCELLED' } as any,
        { id: 'BT-CLO', num_bt: 'BT-2026-103', code_machine: 'M-LINE-1', statut: 'CLOSED' } as any,
        { id: 'BT-NOMACH', num_bt: 'BT-2026-104', code_machine: '', statut: 'BT_PLANIFIE' } as any,
        { id: 'BT-OK', num_bt: 'BT-2026-105', code_machine: 'M-LINE-1', statut: 'BT_PLANIFIE' } as any,
      ],
    });

    const store = useGmaoStore.getState();
    store.handleStartLiveIntervention('BT-ANN');
    store.handleStartLiveIntervention('BT-CAN');
    store.handleStartLiveIntervention('BT-CLO');
    store.handleStartLiveIntervention('BT-NOMACH');
    store.handleStartLiveIntervention('BT-OK');

    const map = new Map(
      useGmaoStore.getState().correctiveInterventions.map((i) => [i.id, i.statut])
    );
    expect(map.get('BT-ANN')).toBe('ANNULE');
    expect(map.get('BT-CAN')).toBe('CANCELLED');
    expect(map.get('BT-CLO')).toBe('CLOSED');
    expect(map.get('BT-NOMACH')).toBe('BT_PLANIFIE');
    expect(map.get('BT-OK')).toBe('EN_COURS');
  });

  it('D-03: handleDeleteCorrectiveIntervention removes orphan BS-BT-<num_bt> and -<n> movements without deleting prefix-colliding bons', () => {
    setSession('ADM-1', 'Admin', 'ADMIN');
    useGmaoStore.setState({
      correctiveInterventions: [
        {
          id: 'DI-INTERNAL-1',
          num_bt: 'BT-2026-001',
          code_machine: 'M-LINE-1',
          statut: 'CLOTURE',
        } as CorrectiveInterventionItem,
      ],
      mouvements: [
        { id: 'M-1', code_bon: 'BS-BT-BT-2026-001', ref: 'RLT-6205', quantite: 1, type: 'Sortie Interne' } as any,
        { id: 'M-2', code_bon: 'BS-BT-BT-2026-001-1', ref: 'RLT-6205', quantite: 2, type: 'Sortie Interne' } as any,
        { id: 'M-3', code_bon: 'BS-BT-BT-2026-0010', ref: 'RLT-6205', quantite: 1, type: 'Sortie Interne' } as any,
        { id: 'M-4', code_bon: 'BS-OTHER-99', ref: 'RLT-6205', quantite: 1, type: 'Sortie Interne' } as any,
      ],
    });

    const deleted = useGmaoStore.getState().handleDeleteCorrectiveIntervention('DI-INTERNAL-1');
    expect(deleted).toBe(true);
    expect(useGmaoStore.getState().mouvements.map((m) => m.id)).toEqual(['M-3', 'M-4']);
  });

  it('D-04: resolveMachineAndTechnicianForBt matches dual-attributed executed_by_id/name for exact TCO labor rate', () => {
    const { machine, technician } = resolveMachineAndTechnicianForBt(
      {
        code_machine: 'M-LINE-1',
        executed_by_id: 'TECH-01',
        executed_by_name: 'Karim Bennani',
        intervenant: 'Coordinateur Saisie',
      },
      useGmaoStore.getState().machines,
      useGmaoStore.getState().technicians
    );
    expect(machine?.id_machine_registered).toBe('M-LINE-1');
    expect(technician?.id_technician).toBe('TECH-01');
    expect(technician?.taux_horaire).toBe(120);
  });

  it('Corrective E2E: DI -> BT -> LOTO -> Workshop/Need guards -> Deconsign -> Maker-Checker -> SoD -> Approval & Ledger Reset', () => {
    // 1. Archived machine DI rejected
    setSession('OP-1', 'Opérateur', 'OPERATEUR');
    expect(
      useGmaoStore.getState().handleAddDemandeIntervention({
        code_machine: 'M-ARCH-9',
        anomalie: 'Fuite hydraulique',
      } as any)
    ).toBeNull();

    // 2. Active machine DI created
    const di = useGmaoStore.getState().handleAddDemandeIntervention({
      code_machine: 'M-LINE-1',
      anomalie: 'Bruit anormal palier moteur',
      type_panne: 'Mécanique',
      priorite: 'CRITIQUE',
      requires_loto: true,
    } as any);
    expect(di).not.toBeNull();
    expect(di.statut).toBe('DEMANDE');
    expect(di.loto_status).toBe('ATTENTE_CONSIGNATION');

    // 3. Supervisor converts DI -> BT (sequential BT number, stays BT_PLANIFIE because LOTO required)
    setSession('SUP-1', 'Chef Maintenance', 'RESPONSABLE_MAINTENANCE');
    const bt = useGmaoStore.getState().handleConvertToBt(di.id, {
      intervenant: 'Karim Bennani',
      requires_loto: true,
    });
    expect(bt).not.toBeNull();
    expect(bt?.statut).toBe('BT_PLANIFIE');
    expect(bt?.num_bt).toMatch(/^BT-\d{4}-001$/);

    // 4. Attempting EN_COURS while ATTENTE_CONSIGNATION is blocked
    useGmaoStore.getState().handleStartLiveIntervention(bt!.id);
    expect(
      useGmaoStore.getState().correctiveInterventions.find((i) => i.id === bt!.id)?.statut
    ).toBe('BT_PLANIFIE');

    // 5. Technician Karim consigns LOTO (padlock + energy + VAT) -> can start EN_COURS
    setSession('TECH-01', 'Karim Bennani', 'TECHNICIEN');
    const consign = useGmaoStore.getState().handleConsignInterventionLoto(bt!.id, {
      num_cadenas: 'CAD-K01',
      energy_types: ['ELECTRIQUE', 'HYDRAULIQUE'],
      vat_verified: true,
      consignateur_id: 'TECH-01',
      consignateur_name: 'Karim Bennani',
    });
    expect(consign.valid).toBe(true);
    useGmaoStore.getState().handleStartLiveIntervention(bt!.id);
    expect(
      useGmaoStore.getState().correctiveInterventions.find((i) => i.id === bt!.id)?.statut
    ).toBe('EN_COURS');

    // 6. Attach active WorkshopOrder & NeedRequest -> blocks closure even after submission
    setSession('SUP-1', 'Chef Maintenance', 'RESPONSABLE_MAINTENANCE');
    const wo = useGmaoStore.getState().handleCreateWorkshopOrder({
      type_demande: 'REPARATION',
      id_machine: 'M-LINE-1',
      id_bt: bt!.id,
      description_travaux: 'Usinage logement roulement',
    } as any);
    expect(wo).not.toBeNull();

    const need = useGmaoStore.getState().handleCreateNeedRequest({
      id_machine: 'M-LINE-1',
      id_bt: bt!.id,
      material_class: 'PDR',
      id_ref_pdr: 'RLT-6205',
      designation_pdr: 'Roulement 6205-2RS',
      quantite: 2,
      description_besoin: 'Remplacement palier',
    } as any);
    expect(need).not.toBeNull();

    // 7. Personal lock-holder rule: Omar (different TECH) cannot remove Karim's padlock
    setSession('TECH-02', 'Omar El Idrissi', 'TECHNICIEN');
    const blockedDeconsign = useGmaoStore.getState().handleDeconsignInterventionLoto(bt!.id, {
      deconsignateur_id: 'TECH-02',
      deconsignateur_name: 'Omar El Idrissi',
      zone_cleared: true,
    });
    expect(blockedDeconsign.valid).toBe(false);

    // 8. Karim submits for validation -> PENDING_VALIDATION, ZERO stock deduction
    setSession('TECH-01', 'Karim Bennani', 'TECHNICIEN');
    const submitted = useGmaoStore.getState().handleClotureIntervention(bt!.id, {
      date_debut: '2026-06-01',
      heure_debut: '08:00',
      date_fin: '2026-06-01',
      heure_fin: '10:00',
      action_realisee: 'Remplacement roulement 6205',
      arret_machine: true,
      temps_arret: '01:00',
      pdr_utilisees: [{ ref: 'RLT-6205', designation: 'Roulement 6205-2RS', quantite: 2 }],
    });
    expect(submitted?.validation_status).toBe('PENDING_VALIDATION');
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);

    // 9. SoD: Karim cannot approve his own claim
    expect(
      useGmaoStore.getState().handleReviewInterventionValidation(bt!.id, {
        decision: 'APPROVED',
        validated_by_id: 'TECH-01',
        validated_by_name: 'Karim Bennani',
        actorRole: 'RESPONSABLE_MAINTENANCE',
      })
    ).toBeNull();

    // 10. Supervisor cannot approve while WorkshopOrder, NeedRequest & LOTO CONSIGNE are open
    setSession('SUP-1', 'Chef Maintenance', 'RESPONSABLE_MAINTENANCE');
    expect(
      useGmaoStore.getState().handleReviewInterventionValidation(bt!.id, {
        decision: 'APPROVED',
      })
    ).toBeNull();

    // 11. Advance WorkshopOrder to terminal, fast-track NeedRequest to CLOTURE_FIELD, and supervisor break-lock LOTO
    expect(
      useGmaoStore.getState().handleTransitionWorkshopOrderStatus(wo!.id, 'EN_COURS_FABRICATION')
        .valid
    ).toBe(true);
    expect(
      useGmaoStore.getState().handleTransitionWorkshopOrderStatus(wo!.id, 'PRET_LIVRAISON')
        .valid
    ).toBe(true);
    expect(
      useGmaoStore
        .getState()
        .handleTransitionWorkshopOrderStatus(wo!.id, 'RECEPTIONNE_MONTAGE', 'OK', {
          heures_atelier: 1,
          cout_atelier: 200,
        }).valid
    ).toBe(true);
    expect(
      useGmaoStore.getState().handleFastTrackNeedRequest(need!.id, {
        actorRole: 'ADMIN',
        closeFieldImmediately: true,
      }).valid
    ).toBe(true);
    expect(
      useGmaoStore.getState().handleDeconsignInterventionLoto(bt!.id, {
        deconsignateur_id: 'SUP-1',
        deconsignateur_name: 'Chef Maintenance',
        zone_cleared: true,
        supervisor_override_reason: 'Fin de quart - remise en route',
      }).valid
    ).toBe(true);

    // 12. Now Supervisor approval succeeds with SINGLE stock deduction, exact TCO, and ledger wear reset
    const approved = useGmaoStore.getState().handleReviewInterventionValidation(bt!.id, {
      decision: 'APPROVED',
      date_fin: '2026-06-01',
      heure_fin: '10:00',
    });
    expect(approved).not.toBeNull();
    expect(approved?.statut).toBe('CLOTURE');
    expect(approved?.validation_status).toBe('APPROVED');
    expect(approved?.cout_pdr).toBe(100); // 2 * 50
    expect(approved?.cout_atelier).toBe(200);
    expect(approved?.cout_total).toBe(300);
    expect(approved?.taux_horaire).toBe(120); // Karim Bennani via dual-attribution
    expect(approved?.cout_main_oeuvre).toBe(240); // 2h * 120
    expect(approved?.cout_arret_production).toBe(500); // 1h * 500
    expect(approved?.cout_total_tco).toBe(1040); // 100 + 200 + 240 + 500

    expect(useGmaoStore.getState().mouvements).toHaveLength(1);
    const liveStock = StockCalculationService.calculateStockActuel(
      useGmaoStore.getState().rawStock[0],
      useGmaoStore.getState().mouvements
    );
    expect(liveStock).toBe(8); // 10 - 2

    // Ledger element wear reset to machine counter 1000
    expect(useGmaoStore.getState().machineElementsLedger[0].compteur_installation).toBe(1000);
  });

  it('computes empirical MTBF -> PM cadence (0.8 * MTBF) and excludes non-approved/cancelled records from KPIs', () => {
    const mtbf = computeEmpiricalMtbfDays(['2026-01-01', '2026-01-21', '2026-02-10']);
    // Intervals: 20d, 20d -> MTBF = 20d -> 0.8 * 20 = 16d -> snaps to 2S (Bimensuel, 14d)
    expect(mtbf?.empiricalMtbfDays).toBe(20);
    expect(mtbf?.recommendedIntervalDays).toBe(16);
    expect(mtbf?.standardFrequency.code).toBe('2S');

    const kpis = CorrectiveCalculationService.computeKpis([
      {
        code_machine: 'M-LINE-1',
        statut: 'CLOTURE',
        arret_machine: true,
        temps_intervention_mins: 60,
        temps_arret_minutes: 60,
        cout_total: 100,
      },
      {
        code_machine: 'M-LINE-1',
        statut: 'ANNULE',
        arret_machine: true,
        temps_intervention_mins: 999,
        cout_total: 9999,
      },
      {
        code_machine: 'M-LINE-1',
        statut: 'CLOTURE',
        validation_status: 'PENDING_VALIDATION',
        arret_machine: true,
        temps_intervention_mins: 999,
        cout_total: 9999,
      },
      {
        code_machine: 'M-LINE-1',
        statut: 'CLOTURE',
        validation_status: 'REJECTED',
        arret_machine: true,
        temps_intervention_mins: 999,
        cout_total: 9999,
      },
    ]);
    expect(kpis.totalInterventions).toBe(1);
    expect(kpis.cloturesCount).toBe(1);
    expect(kpis.totalDowntimeMinutes).toBe(60);
    expect(kpis.totalRepairMinutes).toBe(60);
    expect(kpis.mttrMinutes).toBe('60.0');

    const pareto = CorrectiveCalculationService.computePareto(
      [
        { code_machine: 'M-LINE-1', statut: 'CLOTURE', type_panne: 'M' },
        { code_machine: 'M-LINE-1', statut: 'ANNULE', type_panne: 'E' },
        { code_machine: 'M-LINE-1', statut: 'CLOTURE', validation_status: 'PENDING_VALIDATION', type_panne: 'H' },
        { code_machine: 'M-LINE-1', statut: 'CLOTURE', validation_status: 'REJECTED', type_panne: 'P' },
      ],
      'type_panne'
    );
    expect(pareto).toEqual([
      { name: 'M', count: 1, percentage: 100, cumulativePercentage: 100 },
    ]);
  });

  it('D-05: parseDurationMinutes parses compound hour+minute and clock durations accurately', () => {
    expect(parseDurationMinutes('1h30')).toBe(90);
    expect(parseDurationMinutes('1h 30m')).toBe(90);
    expect(parseDurationMinutes('1h30min')).toBe(90);
    expect(parseDurationMinutes('2h 15')).toBe(135);
    expect(parseDurationMinutes('1.5h')).toBe(90);
    expect(parseDurationMinutes('1,5 h')).toBe(90);
    expect(parseDurationMinutes('01:30')).toBe(90);
    expect(parseDurationMinutes('45min')).toBe(45);
    expect(parseDurationMinutes('30')).toBe(30);
    expect(parseDurationMinutes(25)).toBe(25);
    expect(parseDurationMinutes('', 20)).toBe(20);
    expect(parseDurationMinutes('0h0', 15)).toBe(15);
  });

  it('Preventive E2E (D-06/D-07/D-08): Maker-Checker -> SoD -> Approval -> Auto-DI -> Sibling Counter Trigger -> Delete Rollback', () => {
    useGmaoStore.setState({
      preventiveTasks: [
        {
          id: 'PM-500H',
          code: 'PM-LINE1-500H',
          id_machine: 'M-LINE-1',
          id_zone: 'Z-PROD',
          composant: 'Centrale Hydraulique',
          action_code: 'R',
          frequence: 'Mensuel',
          type_declencheur: 'HYBRIDE',
          compteur_seuil_intervalle: 500,
          compteur_dernier_declenchement: 1000,
          compteur_prochain_declenchement: 1500,
          compteur_actuel: 1000,
          prochaine_echeance: '2026-07-01',
          etat: 'À faire',
          duree_estimee: '1h30min',
          checklist_items: [
            { id: 'CHK-1', label: 'Niveau huile hydraulique', type: 'PASS_FAIL', required: true, autoDiOnFail: true },
          ],
        } as PreventiveTaskItem,
        {
          id: 'PM-SIBLING-1000H',
          code: 'PM-LINE1-SIB',
          id_machine: 'M-LINE-1',
          id_zone: 'Z-PROD',
          composant: 'Filtre Retour',
          action_code: 'R',
          frequence: 'Trimestriel',
          type_declencheur: 'COMPTEUR',
          compteur_seuil_intervalle: 1000,
          compteur_dernier_declenchement: 500,
          compteur_prochain_declenchement: 1500,
          compteur_actuel: 1000,
          etat: 'Fait',
        } as PreventiveTaskItem,
      ],
    });

    // 1. Technician submits PM with NOK checklist + 1h30min + spare + meter reading 1550
    setSession('TECH-01', 'Karim Bennani', 'TECHNICIEN');
    const pendingExec = useGmaoStore.getState().handleMarkTaskDone('PM-500H', {
      date_realisation: '2026-06-10',
      duree_reelle: '1h30min',
      compteur_releve: 1550,
      sparesProposed: [{ ref: 'RLT-6205', qty: 1, unitPrice: 50 }],
      checklist_results: [{ itemId: 'CHK-1', status: 'NOK', note: 'Fuite raccord' }],
      createFollowUpDi: true,
    });
    expect(pendingExec).toBeTruthy();
    if (!pendingExec) return;
    expect(pendingExec.validation_status).toBe('PENDING_VALIDATION');
    expect(pendingExec.durationMinutes).toBe(90); // D-05 proven in full flow!
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);
    // Sibling counter must NOT change while pending validation
    expect(
      useGmaoStore.getState().preventiveTasks.find((t) => t.id === 'PM-SIBLING-1000H')?.etat
    ).toBe('Fait');

    // 2. SoD: Karim cannot approve his own PM execution
    expect(
      useGmaoStore.getState().handleReviewPreventiveExecutionValidation(pendingExec.id, {
        decision: 'APPROVED',
        validated_by_id: 'TECH-01',
        validated_by_name: 'Karim Bennani',
        actorRole: 'ADMIN',
      })
    ).toBeNull();

    // 3. Supervisor approves -> SINGLE deduction, exact dual-attributed labor cost (1.5h * 120 = 180 + 50 = 230),
    //    immutable dated execution, meter advancement (1550 + 500 = 2050), Auto-DI created, sibling flipped to En retard
    setSession('SUP-1', 'Chef Maintenance', 'RESPONSABLE_MAINTENANCE');
    const approved = useGmaoStore
      .getState()
      .handleReviewPreventiveExecutionValidation(pendingExec.id, {
        decision: 'APPROVED',
      });
    expect(approved).not.toBeNull();
    expect(approved?.validation_status).toBe('APPROVED');
    expect(approved?.periodMonth).toBe('2026-06');
    expect(approved?.laborRate).toBe(120); // D-06 dual-attribution rate
    expect(approved?.laborCost).toBe(180);
    expect(approved?.sparesCost).toBe(50);
    expect(approved?.totalCost).toBe(230);
    expect(approved?.generated_di_id).toBeTruthy();

    // Auto-DI created for the failed checklist checkpoint
    expect(
      useGmaoStore
        .getState()
        .correctiveInterventions.some((d) => d.id === approved?.generated_di_id)
    ).toBe(true);

    // Single movement emitted
    expect(useGmaoStore.getState().mouvements).toHaveLength(1);

    // Target task advanced to 1550 + 500 = 2050
    const pmAfter = useGmaoStore.getState().preventiveTasks.find((t) => t.id === 'PM-500H');
    expect(pmAfter?.etat).toBe('Fait');
    expect(pmAfter?.compteur_prochain_declenchement).toBe(2050);

    // D-08: Sibling counter task (target 1500 <= 1550) immediately updated from 'Fait' to 'En retard'
    const siblingAfter = useGmaoStore
      .getState()
      .preventiveTasks.find((t) => t.id === 'PM-SIBLING-1000H');
    expect(siblingAfter?.compteur_actuel).toBe(1550);
    expect(siblingAfter?.etat).toBe('En retard');

    // D-07: Deleting the execution rolls back stock movement, resets cost, AND clears stale lastExecutedAt
    useGmaoStore.getState().handleDeletePreventiveExecution(approved!.id);
    expect(useGmaoStore.getState().mouvements).toHaveLength(0);
    const pmAfterDelete = useGmaoStore.getState().preventiveTasks.find((t) => t.id === 'PM-500H');
    expect(pmAfterDelete?.cout_cumule).toBe(0);
    expect(pmAfterDelete?.derniere_realisation).toBe('');
    expect(pmAfterDelete?.lastExecutedAt).toBe('');
    expect(
      computeTaskCycleStatus(pmAfterDelete, { today: '2026-06-10' }).effectiveEtat
    ).toBe('À faire');
  });
});
