import { describe, it, expect } from 'vitest';
import {
  computeNextDueDate,
  diffDaysYmd,
  evaluateHabilitationsRegistry,
  evaluateMachineWarranties,
  evaluateRegulatoryControl,
  evaluateRegulatoryRegistry,
  evaluateSupplierContracts,
} from '../../domain/compliance/regulatoryControlService';
import {
  computeAnnualPreventiveWorkload,
  computeMwtVsMttrReport,
  resolveAnnualOccurrences,
} from '../../domain/reliability/maintenanceWorkloadAndMwtService';
import type {
  IRegulatoryControl,
  ISupplierContract,
  ITechnicianHabilitation,
} from '../../types/complianceGovernance';
import type { IMachine, ITechnician } from '../../types/domain';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';

describe('Batch 2 — Industrial Compliance & Advanced Governance Engines', () => {
  const REF_DATE = '2026-06-15';

  describe('1. Regulatory Controls Registry (VGP / Q18 / Étalonnage + Réserves)', () => {
    it('computes calendar next due date cleanly including end-of-month clamping', () => {
      expect(computeNextDueDate('2026-01-31', 1)).toBe('2026-02-28');
      expect(computeNextDueDate('2026-06-15', 12)).toBe('2027-06-15');
      expect(diffDaysYmd('2026-06-20', REF_DATE)).toBe(5);
      expect(diffDaysYmd('2026-06-10', REF_DATE)).toBe(-5);
    });

    it('flags EXPIRE over RESERVE_OUVERTE and flags open reserves even when certificate is not expired', () => {
      const base: Omit<IRegulatoryControl, 'id' | 'nextDueDate' | 'result' | 'reserves'> = {
        title: 'VGP Pont Roulant 10T',
        controlType: 'VGP_LEVAGE',
        machineCode: 'PR-01',
        organism: 'APAVE',
        periodicityMonths: 6,
        lastControlDate: '2026-01-01',
        cost: 3500,
        createdBy: 'Admin',
        createdAt: '2026-01-01T08:00:00Z',
        updatedAt: '2026-01-01T08:00:00Z',
      };

      const expired: IRegulatoryControl = {
        ...base,
        id: 'REG-1',
        nextDueDate: '2026-06-01',
        result: 'CONFORME',
        reserves: [],
      };
      const withOpenReserve: IRegulatoryControl = {
        ...base,
        id: 'REG-2',
        nextDueDate: '2026-11-15',
        result: 'CONFORME_AVEC_RESERVES',
        reserves: [
          {
            id: 'RES-1',
            description: 'Fin de course haut hors tolérance',
            severity: 'CRITIQUE',
            status: 'OUVERTE',
            createdAt: '2026-05-15T09:00:00Z',
          },
        ],
      };
      const renewingSoon: IRegulatoryControl = {
        ...base,
        id: 'REG-3',
        nextDueDate: '2026-07-05',
        result: 'CONFORME',
        reserves: [
          {
            id: 'RES-2',
            description: 'Signalétique corrigée',
            severity: 'MINEURE',
            status: 'LEVEE',
            createdAt: '2026-02-01T09:00:00Z',
            liftedAt: '2026-02-10T10:00:00Z',
          },
        ],
      };
      const compliant: IRegulatoryControl = {
        ...base,
        id: 'REG-4',
        nextDueDate: '2026-12-01',
        result: 'CONFORME',
        reserves: [],
      };

      expect(evaluateRegulatoryControl(expired, REF_DATE).status).toBe('EXPIRE');
      expect(evaluateRegulatoryControl(withOpenReserve, REF_DATE).status).toBe('RESERVE_OUVERTE');
      expect(evaluateRegulatoryControl(renewingSoon, REF_DATE).status).toBe('A_RENOUVELER');
      expect(evaluateRegulatoryControl(compliant, REF_DATE).status).toBe('CONFORME');

      const summary = evaluateRegulatoryRegistry(
        [compliant, renewingSoon, withOpenReserve, expired],
        REF_DATE
      );
      expect(summary.total).toBe(4);
      expect(summary.expireCount).toBe(1);
      expect(summary.reserveOuverteCount).toBe(1);
      expect(summary.aRenouvelerCount).toBe(1);
      expect(summary.conformeCount).toBe(1);
      expect(summary.criticalOpenReserves).toBe(1);
      // 2 valid certificates (CONFORME + A_RENOUVELER) / 4 = 50%
      expect(summary.complianceRatePct).toBe(50);
      // Priority sort: EXPIRE first, then RESERVE_OUVERTE, A_RENOUVELER, CONFORME
      expect(summary.items.map((i) => i.control.id)).toEqual(['REG-1', 'REG-2', 'REG-3', 'REG-4']);
      // Annual budget: 4 controls * 3500 * (12 / 6) = 28,000
      expect(summary.annualBudgetEstimate).toBe(28000);
    });
  });

  describe('2. Technician Safety Habilitations (Élec / CACES / SST)', () => {
    it('classifies valid, expiring soon (<=30d), and expired habilitations accurately', () => {
      const techs: ITechnician[] = [
        { id: 'T1', id_technician: 'T1', nom: 'Youssef Benali', is_active: true },
        { id: 'T2', id_technician: 'T2', nom: 'Karim Tazi', is_active: true },
      ];
      const habs: ITechnicianHabilitation[] = [
        {
          id: 'HAB-1',
          technicianId: 'T1',
          category: 'ELECTRIQUE',
          code: 'B2V / BR',
          label: 'Habilitation Basse Tension',
          issuedDate: '2023-06-01',
          expiryDate: '2026-06-01', // Expired (-14d)
          createdBy: 'Admin',
          createdAt: '2023-06-01T00:00:00Z',
          updatedAt: '2023-06-01T00:00:00Z',
        },
        {
          id: 'HAB-2',
          technicianId: 'T1',
          category: 'CACES',
          code: 'R489 Cat 3',
          label: 'Chariot élévateur',
          issuedDate: '2021-07-01',
          expiryDate: '2026-07-01', // Expiring soon (+16d)
          createdBy: 'Admin',
          createdAt: '2021-07-01T00:00:00Z',
          updatedAt: '2021-07-01T00:00:00Z',
        },
        {
          id: 'HAB-3',
          technicianId: 'T2',
          category: 'SST',
          code: 'SST',
          label: 'Sauveteur Secouriste du Travail',
          issuedDate: '2025-01-10',
          expiryDate: '2027-01-10', // Valid
          createdBy: 'Admin',
          createdAt: '2025-01-10T00:00:00Z',
          updatedAt: '2025-01-10T00:00:00Z',
        },
      ];

      const summary = evaluateHabilitationsRegistry(habs, techs, REF_DATE);
      expect(summary.expiredCount).toBe(1);
      expect(summary.expiringSoonCount).toBe(1);
      expect(summary.validCount).toBe(1);
      expect(summary.coveredTechniciansCount).toBe(2);
      expect(summary.activeTechniciansCount).toBe(2);
      expect(summary.items[0].status).toBe('EXPIRE');
    });
  });

  describe('3. Suppliers & Maintenance SLA Contracts', () => {
    it('tracks expiration, annual commitment, and real SLA compliance against WOs', () => {
      const contracts: ISupplierContract[] = [
        {
          id: 'SUP-1',
          supplierName: 'Atlas Compresseurs',
          category: 'CONSTRUCTEUR_OEM',
          contractType: 'ASTREINTE_SLA',
          startDate: '2025-08-01',
          endDate: '2026-08-01', // +47d => A_RENOUVELER (<=60j)
          slaResponseHours: 4,
          slaResolutionHours: 24,
          annualCost: 48000,
          coveredMachineCodes: ['COMP-01'],
          isActive: true,
          createdBy: 'Admin',
          createdAt: '2025-08-01T00:00:00Z',
          updatedAt: '2025-08-01T00:00:00Z',
        },
        {
          id: 'SUP-2',
          supplierName: 'Bobinage Maghreb',
          category: 'ATELIER_EXTERNE',
          contractType: 'PONCTUEL',
          startDate: '2024-01-01',
          endDate: '2025-12-31', // EXPIRE
          slaResponseHours: 24,
          slaResolutionHours: 72,
          annualCost: 20000,
          coveredMachineCodes: [],
          isActive: true,
          createdBy: 'Admin',
          createdAt: '2024-01-01T00:00:00Z',
          updatedAt: '2024-01-01T00:00:00Z',
        },
      ];

      const interventions: CorrectiveInterventionItem[] = [
        {
          id: 'WO-1',
          prestataire_atelier: 'Atlas Compresseurs',
          temps_arret_minutes: 12 * 60, // 12h <= 24h SLA -> respected
        },
        {
          id: 'WO-2',
          prestataire_atelier: 'Atlas Compresseurs',
          temps_arret_minutes: 30 * 60, // 30h > 24h SLA -> breached
        },
      ];

      const summary = evaluateSupplierContracts(contracts, interventions, [], REF_DATE);
      expect(summary.expiringSoonCount).toBe(1);
      expect(summary.expiredCount).toBe(1);
      // Only active / renewing contracts counted in active annual commitment
      expect(summary.annualCommitmentTotal).toBe(48000);
      const atlas = summary.items.find((i) => i.contract.id === 'SUP-1')!;
      expect(atlas.status).toBe('A_RENOUVELER');
      expect(atlas.slaMeasuredCount).toBe(2);
      expect(atlas.slaRespectedCount).toBe(1);
      expect(atlas.slaCompliancePct).toBe(50);
    });
  });

  describe('4. Machine Warranty Expiration Radar', () => {
    it('evaluates active, expiring (<=90d), expired, and untracked machines while ignoring archived assets', () => {
      const machines: IMachine[] = [
        {
          id_machine_registered: 'M-1',
          designation: 'Compresseur Neuf',
          date_fin_garantie: '2027-03-01',
          status: 'ACTIVE',
        },
        {
          id_machine_registered: 'M-2',
          designation: 'Presse Hydraulique',
          date_mise_en_service: '2024-08-01',
          duree_garantie_mois: 24, // -> 2026-08-01 (+47d => EXPIRING_SOON)
          status: 'ACTIVE',
        },
        {
          id_machine_registered: 'M-3',
          designation: 'Tour CNC',
          date_fin_garantie: '2025-12-01',
          status: 'ACTIVE',
        },
        {
          id_machine_registered: 'M-4',
          designation: 'Convoyeur',
          status: 'ACTIVE',
        },
        {
          id_machine_registered: 'M-ARCH',
          designation: 'Ancienne Machine',
          date_fin_garantie: '2026-07-01',
          status: 'ARCHIVEE',
        },
      ];

      const radar = evaluateMachineWarranties(machines, REF_DATE);
      expect(radar.totalActiveMachines).toBe(4);
      expect(radar.activeWarrantyCount).toBe(1);
      expect(radar.expiringSoonCount).toBe(1);
      expect(radar.expiredCount).toBe(1);
      expect(radar.untrackedCount).toBe(1);
      expect(radar.items[0].machineCode).toBe('M-2');
    });
  });

  describe('5. EN 13306 MWT (Response) vs MTTR (Repair) Separation', () => {
    it('separates waiting time from active repair time and rejects negative inverted timestamps', () => {
      const interventions: CorrectiveInterventionItem[] = [
        {
          id: 'WO-1',
          code_machine: 'M-01',
          priorite: 'Critique',
          demande_date: '2026-06-10',
          demande_heure: '08:00',
          date_debut: '2026-06-10',
          heure_debut: '09:00', // MWT = 60m
          date_fin: '2026-06-10',
          heure_fin: '09:30', // MTTR = 30m
          temps_arret_minutes: 100, // MDT = 100m (10m logistic delay)
        },
        {
          id: 'WO-2',
          code_machine: 'M-01',
          priorite: 'Moyenne',
          demande_date: '2026-06-11',
          demande_heure: '10:00',
          date_debut: '2026-06-11',
          heure_debut: '12:00', // MWT = 120m
          temps_intervention_mins: 60, // MTTR = 60m
          temps_arret_minutes: 180, // MDT = 180m
        },
        {
          // Corrupted inverted clock — MWT must be ignored, never negative
          id: 'WO-BAD-CLOCK',
          code_machine: 'M-02',
          demande_date: '2026-06-12',
          demande_heure: '14:00',
          date_debut: '2026-06-12',
          heure_debut: '13:00',
          temps_intervention_mins: 45,
        },
        {
          // Rejected Maker-Checker claim — must be excluded completely
          id: 'WO-REJECTED',
          code_machine: 'M-02',
          validation_status: 'REJECTED',
          demande_date: '2026-06-12',
          demande_heure: '08:00',
          date_debut: '2026-06-12',
          heure_debut: '18:00',
          temps_intervention_mins: 600,
        },
      ];

      const report = computeMwtVsMttrReport(interventions);
      expect(report.totalAnalyzed).toBe(3);
      expect(report.mwtSampleCount).toBe(2);
      expect(report.avgMwtMinutes).toBe(90); // (60 + 120) / 2
      expect(report.avgMttrMinutes).toBe(45); // (30 + 60 + 45) / 3
      expect(report.waitingSharePct).toBe(67); // 90 / (90 + 45) = 66.7% -> 67%
      expect(report.diagnosis).toBe('REACTIVE_BOTTLENECK');
    });
  });

  describe('6. Annual Preventive Workload & FTE (ETP) Capacity Sizing', () => {
    it('maps all frequencies including Bimestriel (2M) and computes annual hours and ETP accurately', () => {
      expect(resolveAnnualOccurrences('Bimestriel')?.annualOccurrences).toBe(6);
      expect(resolveAnnualOccurrences('2M')?.annualOccurrences).toBe(6);
      expect(resolveAnnualOccurrences('Hebdomadaire')?.annualOccurrences).toBe(52);
      expect(resolveAnnualOccurrences('Trimestriel')?.annualOccurrences).toBe(4);

      const tasks: PreventiveTaskItem[] = [
        {
          id: 'PM-1',
          id_machine_registered: 'M-01',
          id_zone: 'Zone A',
          frequence: 'Hebdomadaire', // 52 * 60m = 52h
          duree_estimee: '1h',
          is_active: true,
        },
        {
          id: 'PM-2',
          id_machine_registered: 'M-01',
          id_zone: 'Zone A',
          frequence: 'Bimestriel', // 6 * 120m = 12h
          duree_estimee: '2h',
          is_active: true,
        },
        {
          id: 'PM-3',
          id_machine_registered: 'M-02',
          id_zone: 'Zone B',
          frequence: 'Mensuel', // 12 * 30m (default) = 6h
          is_active: true,
        },
        {
          id: 'PM-INACTIVE',
          id_machine_registered: 'M-02',
          frequence: 'Quotidien',
          duree_estimee: '2h',
          is_active: false,
        },
      ];

      const workload = computeAnnualPreventiveWorkload(tasks, [], { hoursPerFteYear: 1600 });
      expect(workload.activeTasksCount).toBe(3);
      expect(workload.annualExecutions).toBe(52 + 6 + 12);
      expect(workload.annualHours).toBe(70); // 52 + 12 + 6
      expect(workload.defaultedDurationCount).toBe(1);
      expect(workload.estimatedFte).toBe(0.04); // 70 / 1600 = 0.04375 -> 0.04
      expect(workload.byZone[0].zone).toBe('Zone A');
      expect(workload.byZone[0].annualHours).toBe(64);
    });
  });
});
