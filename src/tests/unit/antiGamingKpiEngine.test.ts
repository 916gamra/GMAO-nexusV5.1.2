import { describe, it, expect } from 'vitest';
import { computeAntiGamingKpiReport } from '../../domain/reliability/antiGamingKpiEngine';

describe('Anti-Gaming KPI Cross-Validation Engine (Goodhart Law + EN 13306 + ISO 14224)', () => {
  const activeMachines = [
    {
      id_machine_registered: 'PRESS-01',
      designation: 'Presse Hydraulique 250T',
      asset_class: 'PRODUCTION',
      status: 'En service',
    },
    {
      id_machine_registered: 'COMP-02',
      designation: 'Compresseur Air 90kW',
      asset_class: 'SYSTEM_GENERAL',
      status: 'En service',
    },
    {
      id_machine_registered: 'OLD-99',
      designation: 'Presse Archivée',
      asset_class: 'PRODUCTION',
      status: 'ARCHIVEE',
      archived: true,
    },
  ];

  const stockItems = [
    { ref: 'ROUL-6205', designation: 'Roulement SKF 6205', prixUnitaire: 120 },
    { ref: 'JOINT-VITON', designation: 'Joint Torique VITON', prixUnitaire: 45 },
  ];

  const technicians = [
    { id_technician: 'T1', nom: 'Ahmed', capacite_journaliere_min: 480, is_active: true },
    { id_technician: 'T2', nom: 'Karim', capacite_journaliere_min: 480, is_active: true },
  ];

  it('handles an empty factory cleanly with zero NaN, null rates, and 100 integrity score', () => {
    const report = computeAntiGamingKpiReport({
      machines: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      mouvements: [],
      technicians: [],
      referenceDate: '2026-12-11',
      rollingMonthsCount: 6,
    });

    expect(report.integrityScore).toBe(100);
    expect(report.integrityBand).toBe('FIABLE');
    expect(report.rework.reworkRatePct).toBeNull();
    expect(report.rework.firstTimeFixRatePct).toBeNull();
    expect(report.ghostFailures.ghostRatePct).toBeNull();
    expect(report.pmIntegrity.pmYieldPct).toBeNull();
    expect(report.pmIntegrity.verdict).toBe('INSUFFICIENT_DATA');
    expect(report.backlog.totalBacklogHours).toBe(0);
    expect(report.backlog.totalBacklogWeeks).toBe(0);
    expect(report.backlog.weeklyCapacityHours).toBe(40); // solo baseline
    expect(report.rollingTrend.points).toHaveLength(6);
    expect(report.alerts).toHaveLength(0);
  });

  it('detects PATCHWORK_REPAIR_TRAP when fast MTTR repairs trigger repeat breakdowns within 14 days on the same organ', () => {
    const report = computeAntiGamingKpiReport({
      machines: activeMachines,
      technicians,
      referenceDate: '2026-12-11',
      correctiveInterventions: [
        {
          id: 'BT-1',
          num_bt: 'BT-2026-001',
          code_machine: 'PRESS-01',
          nom_composant: 'Distributeur Hydraulique',
          anomalie: 'Fuite distributeur',
          date_debut: '2026-11-20',
          temps_intervention_mins: 30,
          temps_arret_minutes: 30,
          statut: 'CLOTURE',
        },
        {
          id: 'BT-2',
          num_bt: 'BT-2026-002',
          code_machine: 'PRESS-01',
          nom_composant: 'Distributeur Hydraulique',
          anomalie: 'Fuite distributeur (récidive)',
          date_debut: '2026-11-25', // +5 days -> rework!
          temps_intervention_mins: 25,
          temps_arret_minutes: 25,
          statut: 'CLOTURE',
        },
        {
          id: 'BT-3',
          num_bt: 'BT-2026-003',
          code_machine: 'PRESS-01',
          nom_composant: 'Distributeur Hydraulique',
          anomalie: 'Fuite distributeur (3e fois)',
          date_debut: '2026-12-02', // +7 days -> rework!
          temps_intervention_mins: 35,
          temps_arret_minutes: 35,
          statut: 'CLOTURE',
        },
        // Unapproved field claim -> MUST be excluded from official rework & MTTR
        {
          id: 'BT-PENDING',
          num_bt: 'BT-2026-999',
          code_machine: 'PRESS-01',
          nom_composant: 'Distributeur Hydraulique',
          date_debut: '2026-12-03',
          temps_intervention_mins: 10,
          statut: 'CLOTURE',
          validation_status: 'PENDING_VALIDATION',
        },
      ],
    });

    expect(report.rework.evaluatedClosuresCount).toBe(3);
    expect(report.rework.reworkCount).toBe(2);
    expect(report.rework.reworkRatePct).toBeCloseTo(66.7, 1);
    expect(report.rework.firstTimeFixRatePct).toBeCloseTo(33.3, 1);
    expect(report.rework.incidents[0].daysBetween).toBe(5);
    expect(report.alerts.some((a) => a.code === 'PATCHWORK_REPAIR_TRAP')).toBe(true);
    expect(report.integrityScore).toBeLessThan(80);
  });

  it('detects GHOST_FAILURES_MTBF_INFLATION when machine PDR sorties lack matching BT or PM records', () => {
    const report = computeAntiGamingKpiReport({
      machines: activeMachines,
      stockItems,
      technicians,
      referenceDate: '2026-12-11',
      correctiveInterventions: [
        {
          id: 'BT-10',
          num_bt: 'BT-2026-010',
          code_machine: 'PRESS-01',
          date_debut: '2026-11-10',
          temps_intervention_mins: 60,
          statut: 'CLOTURE',
        },
      ],
      mouvements: [
        // Legitimate sortie matching BT-10 within ±2 days -> NOT ghost
        {
          id: 'MOV-OK',
          code_bon: 'BS-001',
          type: 'Sortie',
          action_id: 'CORRECTIVE',
          id_machine_registered: 'PRESS-01',
          ref: 'JOINT-VITON',
          quantite: 2,
          date: '2026-11-11',
        },
        // Untracked machine sortie (no BT or PM around 2026-11-28) -> GHOST!
        {
          id: 'MOV-GHOST-1',
          code_bon: 'BS-002',
          type: 'Sortie',
          action_id: 'CORRECTIVE',
          id_machine_registered: 'PRESS-01',
          ref: 'ROUL-6205',
          quantite: 2,
          date: '2026-11-28',
          technicien: 'Ahmed',
        },
        // Second untracked sortie -> GHOST!
        {
          id: 'MOV-GHOST-2',
          code_bon: 'BS-003',
          type: 'Sortie',
          action_id: 'USAGE',
          id_machine_registered: 'PRESS-01',
          ref: 'JOINT-VITON',
          quantite: 4,
          date: '2026-12-06',
          technicien: 'Karim',
        },
        // Preventive sortie -> excluded from ghost corrective detection
        {
          id: 'MOV-PM',
          code_bon: 'BS-004',
          type: 'Sortie',
          action_id: 'PREVENTIVE',
          id_machine_registered: 'PRESS-01',
          ref: 'ROUL-6205',
          quantite: 1,
          date: '2026-12-08',
        },
      ],
    });

    expect(report.ghostFailures.evaluatedMachineSortiesCount).toBe(3);
    expect(report.ghostFailures.ghostFailureCount).toBe(2);
    expect(report.ghostFailures.ghostRatePct).toBeCloseTo(66.7, 1);
    expect(report.ghostFailures.ghostEstimatedCost).toBe(2 * 120 + 4 * 45);
    expect(report.alerts.some((a) => a.code === 'GHOST_FAILURES_MTBF_INFLATION')).toBe(true);
  });

  it('detects PAPER_PM_DUSTING_TRAP when many PM executions find 0 anomalies while corrective breakdowns persist', () => {
    const cleanPmExecs = Array.from({ length: 8 }, (_, idx) => ({
      id: `PM-EX-${idx + 1}`,
      machineCode: 'PRESS-01',
      executedAt: `2026-11-0${idx + 1}`,
      status: 'DONE',
      notes: 'RAS nettoyage effectué',
      hasAnomaly: false,
    }));

    const breakdowns = [
      { id: 'BT-A', code_machine: 'PRESS-01', date_debut: '2026-11-05', statut: 'CLOTURE', temps_intervention_mins: 90 },
      { id: 'BT-B', code_machine: 'PRESS-01', date_debut: '2026-11-18', statut: 'CLOTURE', temps_intervention_mins: 120 },
      { id: 'BT-C', code_machine: 'PRESS-01', date_debut: '2026-12-02', statut: 'CLOTURE', temps_intervention_mins: 75 },
    ];

    const report = computeAntiGamingKpiReport({
      machines: activeMachines,
      technicians,
      referenceDate: '2026-12-11',
      preventiveExecutions: cleanPmExecs,
      correctiveInterventions: breakdowns,
    });

    expect(report.pmIntegrity.pmExecutionsCount).toBe(8);
    expect(report.pmIntegrity.pmAnomaliesDetectedCount).toBe(0);
    expect(report.pmIntegrity.pmYieldPct).toBe(0);
    expect(report.pmIntegrity.verdict).toBe('PAPER_PM_SUSPECTED');
    expect(report.alerts.some((a) => a.code === 'PAPER_PM_DUSTING_TRAP')).toBe(true);
  });

  it('computes True Backlog in weeks, separates Ready vs EN 13306 Waiting (MLD), and buckets aging accurately', () => {
    const report = computeAntiGamingKpiReport({
      machines: activeMachines,
      technicians: [{ id_technician: 'T1', nom: 'Solo', capacite_journaliere_min: 480, is_active: true }], // 40h/week
      referenceDate: '2026-12-11',
      correctiveInterventions: [
        // Ready BT: 10h, age = 10 days
        {
          id: 'BT-R1',
          num_bt: 'BT-READY-1',
          code_machine: 'PRESS-01',
          date_demande: '2026-12-01',
          duree_prevue_mins: 600,
          statut: 'BT_PLANIFIE',
        },
        // Waiting PDR BT (MLD): 120h, age = 75 days (>60d!)
        {
          id: 'BT-W1',
          num_bt: 'BT-WAIT-PDR',
          code_machine: 'PRESS-01',
          date_demande: '2026-09-27',
          duree_prevue_mins: 7200,
          statut: 'EN_ATTENTE_PDR',
        },
        // Waiting Workshop BT: 60h, age = 40 days (31..60d)
        {
          id: 'BT-W2',
          num_bt: 'BT-WAIT-WS',
          code_machine: 'PRESS-01',
          date_demande: '2026-11-01',
          duree_prevue_mins: 3600,
          statut: 'EN_ATTENTE_ATELIER',
        },
      ],
      preventiveTasks: [
        // Due PM task: 10h, overdue by 20 days (15..30d)
        {
          id: 'PM-T1',
          code: 'PM-DUE-1',
          id_machine_registered: 'PRESS-01',
          prochaine_echeance: '2026-11-21',
          duree_estimee_min: 600,
          etat: 'À faire',
        },
      ],
    });

    // Ready = 10h + 10h = 20h; Waiting = 120h + 60h = 180h; Total = 200h; Capacity = 40h/wk => 5.0 weeks
    expect(report.backlog.weeklyCapacityHours).toBe(40);
    expect(report.backlog.readyBacklogHours).toBe(20);
    expect(report.backlog.waitingBacklogHours).toBe(180);
    expect(report.backlog.totalBacklogHours).toBe(200);
    expect(report.backlog.readyBacklogWeeks).toBe(0.5);
    expect(report.backlog.totalBacklogWeeks).toBe(5);
    expect(report.backlog.waitingSharePct).toBe(90);
    expect(report.backlog.aging).toEqual({
      age0to14d: 1,
      age15to30d: 1,
      age31to60d: 1,
      ageOver60d: 1,
    });
    expect(report.backlog.oldestOpenDays).toBe(75);
    expect(report.backlog.oldestOpenRef).toBe('BT-WAIT-PDR');
    expect(report.alerts.some((a) => a.code === 'BACKLOG_OVERLOAD_OR_AGING')).toBe(true);
    expect(report.alerts.some((a) => a.code === 'BACKLOG_MLD_BOTTLENECK')).toBe(true);
  });

  it('scopes cleanly to a single machine and builds a chronological 12-month rolling trend', () => {
    const report = computeAntiGamingKpiReport({
      machines: activeMachines,
      technicians,
      machineCode: 'PRESS-01',
      referenceDate: '2026-12-11',
      rollingMonthsCount: 12,
      correctiveInterventions: [
        { id: 'BT-P1', code_machine: 'PRESS-01', date_debut: '2026-07-10', statut: 'CLOTURE', temps_intervention_mins: 60, temps_arret_minutes: 120 },
        { id: 'BT-P2', code_machine: 'PRESS-01', date_debut: '2026-11-15', statut: 'CLOTURE', temps_intervention_mins: 90, temps_arret_minutes: 180 },
        // Another machine -> must be strictly excluded in MACHINE scope
        { id: 'BT-C1', code_machine: 'COMP-02', date_debut: '2026-11-16', statut: 'CLOTURE', temps_intervention_mins: 240, temps_arret_minutes: 240 },
      ],
    });

    expect(report.scope).toBe('MACHINE');
    expect(report.machineCode).toBe('PRESS-01');
    expect(report.primarySnapshot.correctiveCount).toBe(2);
    expect(report.rollingTrend.points).toHaveLength(12);
    expect(report.rollingTrend.points[0].month).toBe('2026-01');
    expect(report.rollingTrend.points[11].month).toBe('2026-12');
    const novPoint = report.rollingTrend.points.find((p) => p.month === '2026-11');
    expect(novPoint?.correctiveCount).toBe(1);
    expect(novPoint?.downtimeHours).toBe(3);
  });
});
