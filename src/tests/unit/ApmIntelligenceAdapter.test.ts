/**
 * @file ApmIntelligenceAdapter.test.ts
 * @description
 * Integration & Unit tests verifying ApmIntelligenceAdapter + lanCrdtBridge
 * across populated factory data, sparse/empty factory states (zero seed invention),
 * and Maker-Checker CRDT lifecycle safety.
 */

import { describe, it, expect } from 'vitest';
import {
  analyzeFleetWeibull,
  buildMonteCarloParamsForMachine,
  buildPlantDependencyGraph,
  optimizeMaintenanceScheduleFromStore,
  previewLotoIsolation,
  simulateMachineLifecycle,
} from '../../application/services/apm/ApmIntelligenceAdapter';
import {
  createDeviceHlc,
  mergeWorkOrderReplicasWithGuard,
  reconcileOfflineStockPnCounters,
} from '../../infrastructure/crdt/lanCrdtBridge';
import {
  DistributedStockPnCounter,
  WorkOrderCrdtDocument,
} from '../../infrastructure/crdt/WorkOrderCrdtDocument';
import type { WorkOrderCrdtPayload } from '../../infrastructure/crdt/lanCrdtBridge';

describe('ApmIntelligenceAdapter — Live GMAO SSOT Integration', () => {
  it('handles empty factory state gracefully with zero synthetic data injection', () => {
    expect(analyzeFleetWeibull([], [])).toEqual([]);

    const sched = optimizeMaintenanceScheduleFromStore([], [], [], []);
    expect(sched.totalCandidateCount).toBe(0);
    expect(sched.enrichedAssignments).toEqual([]);
    expect(sched.riskCoveragePercent).toBe(0);

    const graphSnap = buildPlantDependencyGraph([], []);
    expect(graphSnap.edges).toEqual([]);
    expect(graphSnap.providerTags).toEqual([]);
  });

  it('extracts Weibull profiles from closed corrective interventions and flags sparse machines cleanly', () => {
    const machines = [
      { id_machine_registered: 'MAC-01', designation: 'Presse Hydraulique 1', id_zone_default: 'Z1', compteur_actuel: 3500 },
      { id_machine_registered: 'MAC-02', designation: 'Convoyeur 2', id_zone_default: 'Z1', compteur_actuel: 1200 },
    ];
    const interventions = [
      { id: '1', code_machine: 'MAC-01', statut: 'CLOTURE', date_fin: '2026-01-01', cout_total: 4000, temps_intervention: '2h' },
      { id: '2', code_machine: 'MAC-01', statut: 'CLOTURE', date_fin: '2026-02-05', cout_total: 6000, temps_intervention: '3h' },
      { id: '3', code_machine: 'MAC-01', statut: 'CLOTURE', date_fin: '2026-03-10', cout_total: 5000, temps_intervention: '2h' },
      { id: '4', code_machine: 'MAC-01', statut: 'CLOTURE', date_fin: '2026-04-02', cout_total: 7000, temps_intervention: '4h' },
      { id: '5', code_machine: 'MAC-02', statut: 'CLOTURE', date_fin: '2026-01-15', cout_total: 1200 },
    ];

    const profiles = analyzeFleetWeibull(machines, interventions);
    expect(profiles).toHaveLength(2);

    const mac01 = profiles.find((p) => p.machineCode === 'MAC-01');
    const mac02 = profiles.find((p) => p.machineCode === 'MAC-02');
    expect(mac01?.sufficientData).toBe(true);
    expect(mac01?.analysis?.beta).toBeGreaterThan(0);
    expect(mac01?.nextHorizonFailureProb).not.toBeNull();
    expect(mac02?.sufficientData).toBe(false);
    expect(mac02?.analysis).toBeNull();

    // Wire directly into Monte Carlo ISO 55000 simulator
    const params = buildMonteCarloParamsForMachine(machines[0] ?? null, mac01 ?? null, null);
    const report = simulateMachineLifecycle(params, 6, 300, 1001);
    expect(report.horizonCurve).toHaveLength(6);
    expect(report.optimalReplacementYear).toBeGreaterThanOrEqual(1);
    expect(report.optimalReplacementYear).toBeLessThanOrEqual(6);
  });

  it('optimizes live preventive & corrective tasks honoring technician skills, shift capacity, and stock kits', () => {
    const preventiveTasks = [
      { id: 'T1', id_machine: 'MAC-01', composant: 'Variateur électrique', etat: 'EN RETARD', duree_estimee: '60 min', pdr_requises: [{ ref: 'PDR-OK', quantite: 1 }] },
      { id: 'T2', id_machine: 'MAC-01', composant: 'Pompe hydraulique', etat: 'A FAIRE', duree_estimee: '90 min', pdr_requises: [{ ref: 'PDR-OUT', quantite: 2 }] },
    ];
    const correctiveInterventions = [
      { id: 'C1', num_bt: 'BT-101', code_machine: 'MAC-01', statut: 'EN_COURS', arret_machine: true, type_panne: 'Mécanique', anomalie: 'Roulement cassé', temps_estime: '120 min' },
    ];
    const technicians = [
      { id_technician: 'TECH-1', nom: 'Youssef Elec', specialite: 'Electricien', is_active: true },
      { id_technician: 'TECH-2', nom: 'Karim Meca', specialite: 'Mécanicien', is_active: true },
    ];
    const stockItems = [
      { ref: 'PDR-OK', stockActuel: 5 },
      { ref: 'PDR-OUT', stockActuel: 0 },
    ];

    const report = optimizeMaintenanceScheduleFromStore(
      preventiveTasks,
      correctiveInterventions,
      technicians,
      stockItems,
      { shiftMinutesPerTech: 360 }
    );

    expect(report.totalCandidateCount).toBe(3);
    expect(report.enrichedAssignments.map((a) => a.workOrderId)).toEqual(
      expect.arrayContaining(['PM-T1', 'BT-BT-101'])
    );
    expect(report.enrichedDeferred).toHaveLength(1);
    expect(report.enrichedDeferred[0]?.workOrderId).toBe('PM-T2');
    expect(report.enrichedDeferred[0]?.reason).toBe('KIT_NOT_READY');
  });

  it('builds a cycle-safe IEC 81346 dependency DAG for LOTO Blast Radius and Root Cause inference', () => {
    const machines = [
      { id_machine_registered: 'COMP-01', designation: 'Compresseur Air Principal', asset_class: 'SYSTEM_GENERAL', id_zone_default: 'Z1' },
      { id_machine_registered: 'LINE-A', designation: 'Ligne Extrusion A', asset_class: 'PRODUCTION', id_zone_default: 'Z1' },
      { id_machine_registered: 'EXT-A1', designation: 'Extrudeuse A1', asset_class: 'PRODUCTION', id_zone_default: 'Z1', parent_id: 'LINE-A' },
      { id_machine_registered: 'EXT-A2', designation: 'Extrudeuse A2', asset_class: 'PRODUCTION', id_zone_default: 'Z1', parent_id: 'LINE-A' },
    ];
    const openInterventions = [
      { id: 'I1', code_machine: 'EXT-A1', statut: 'EN_COURS' },
      { id: 'I2', code_machine: 'EXT-A2', statut: 'DEMANDE' },
    ];

    const snap = buildPlantDependencyGraph(machines, openInterventions);
    const blast = previewLotoIsolation(snap, 'COMP-01');
    expect(blast.totalImpactedCount).toBe(3);
    expect(blast.transitivelyImpacted).toEqual(expect.arrayContaining(['LINE-A', 'EXT-A1', 'EXT-A2']));

    // Both EXT-A1 and EXT-A2 failed -> nearest common ancestor is LINE-A or COMP-01 (LINE-A is closer via parent_id + COMP-01 is also distance 1 -> verify valid feeder)
    const rootCause = snap.engine.inferCommonRootCause(snap.currentlyFailingTags);
    expect(['LINE-A', 'COMP-01']).toContain(rootCause);
  });

  it('preserves Maker-Checker CLOTURE/APPROVED monotonicity during CRDT merge and reconciles stock PN-Counters', () => {
    const hlcTech = createDeviceHlc('MOBILE-TECH');
    const hlcSup = createDeviceHlc('DESKTOP-SUP');

    const localDoc = new WorkOrderCrdtDocument<WorkOrderCrdtPayload>();
    const remoteDoc = new WorkOrderCrdtDocument<WorkOrderCrdtPayload>();

    // Supervisor closes and approves BT at t=1000
    localDoc.setField('id', 'BT-500', hlcSup.now(1000));
    localDoc.setField('statut', 'CLOTURE', hlcSup.now(1001));
    localDoc.setField('validation_status', 'APPROVED', hlcSup.now(1002));

    // Technician's stale offline device pushes an open status with a drifted future wall clock (t=9000)
    remoteDoc.setField('id', 'BT-500', hlcTech.now(9000));
    remoteDoc.setField('statut', 'EN_COURS', hlcTech.now(9001));
    remoteDoc.setField('diagnostic', 'Joint torique remplacé', hlcTech.now(9002));

    const { merged, terminalGuardApplied } = mergeWorkOrderReplicasWithGuard(localDoc, remoteDoc);
    expect(terminalGuardApplied).toBe(true);
    expect(merged.statut).toBe('CLOTURE');
    expect(merged.validation_status).toBe('APPROVED');
    expect(merged.diagnostic).toBe('Joint torique remplacé');

    // Stock PN-Counter convergence
    const cA = new DistributedStockPnCounter(20);
    cA.recordEntry('DESKTOP', 10);
    cA.recordIssue('DESKTOP', 4);
    const cB = new DistributedStockPnCounter(20);
    cB.recordIssue('MOBILE-1', 6);

    const reconciled = reconcileOfflineStockPnCounters(20, cA.exportState(), cB.exportState());
    expect(reconciled.stockActuel).toBe(20); // 20 + 10 - 4 - 6
  });
});
