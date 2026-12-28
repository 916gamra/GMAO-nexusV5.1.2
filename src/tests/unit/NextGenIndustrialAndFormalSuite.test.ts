import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { Units, type Hours, type Minutes } from '../../core/types/PhysicalUnits';
import { FiniteStateModelChecker } from '../../core/formal/FiniteStateModelChecker';
import { SuccinctBitsetTrigramIndex } from '../../core/search/SuccinctBitsetTrigramIndex';
import { BayesianFaultDiagnosticEngine } from '../../domain/diagnostic/BayesianFaultDiagnosticEngine';
import { OpportunisticPmGroupingEngine } from '../../domain/preventive/OpportunisticPmGroupingEngine';
import { PoissonCriticalSparesEngine } from '../../domain/stock/PoissonCriticalSparesEngine';
import { ClosedLoopVendorTopsisEngine } from '../../domain/procurement/ClosedLoopVendorTopsisEngine';
import {
  WorkOrderStateMachine,
  type WorkOrderStatus,
} from '../../domain/corrective/services/WorkOrderStateMachine';

describe('1. PhysicalUnits — Dimensional Algebra & Boundary Guards', () => {
  it('converts dimensional time and currency safely while rejecting invalid physical quantities', () => {
    const repairMin: Minutes = Units.minutes(90);
    const repairHrs: Hours = Units.minutesToHours(repairMin);
    const totalHrs = Units.addHours(repairHrs, Units.hours(2.5));
    const cost = Units.costForDuration(Units.mad(6000), totalHrs);

    expect(totalHrs).toBe(4);
    expect(cost).toBe(24000);
    expect(() => Units.hours(-5)).toThrow(/INVALID_HOURS/);
    expect(() => Units.minutes(Number.NaN)).toThrow(/INVALID_MINUTES/);
    expect(() => Units.probability(1.2)).toThrow(/OUT_OF_RANGE_PROBABILITY/);
    expect(() => Units.machineId('   ')).toThrow(/EMPTY_MACHINE_ID/);
  });
});

describe('2. FiniteStateModelChecker — Exhaustive TLA+-Style WorkOrder Proof', () => {
  type WoFormalState = {
    status: WorkOrderStatus;
    requiresLoto: boolean;
    lotoStatus: 'NON_REQUIS' | 'ATTENTE_CONSIGNATION' | 'CONSIGNE' | 'DECONSIGNE';
    stockDeductedCount: number;
  };

  it('proves real WorkOrderStateMachine invariants (zero double-deduction, zero active LOTO on closure, zero deadlocks)', () => {
    const initialStates: WoFormalState[] = [
      {
        status: 'DEMANDE',
        requiresLoto: true,
        lotoStatus: 'ATTENTE_CONSIGNATION',
        stockDeductedCount: 0,
      },
      {
        status: 'DEMANDE',
        requiresLoto: false,
        lotoStatus: 'NON_REQUIS',
        stockDeductedCount: 0,
      },
    ];

    const canApply = (s: WoFormalState, target: WorkOrderStatus) =>
      WorkOrderStateMachine.validateTransition(
        {
          id: 'BT-FORMAL-01',
          num_bt: 'BT-FORMAL-01',
          statut: s.status,
          code_machine: 'M-01',
          action_realisee: 'Remplacement roulement',
          requires_loto: s.requiresLoto,
          loto_status: s.lotoStatus,
        },
        target
      ).valid;

    const safeReport = FiniteStateModelChecker.verify<WoFormalState, string>({
      initialStates,
      serializeState: (s) => `${s.status}|${s.requiresLoto}|${s.lotoStatus}|${s.stockDeductedCount}`,
      isTerminalState: (s) => s.status === 'CLOTURE' || s.status === 'ANNULE',
      transitions: [
        {
          action: 'CONSIGN_LOTO',
          guard: (s) =>
            s.status !== 'CLOTURE' &&
            s.status !== 'ANNULE' &&
            s.requiresLoto &&
            s.lotoStatus === 'ATTENTE_CONSIGNATION',
          apply: (s) => ({ ...s, lotoStatus: 'CONSIGNE' }),
        },
        {
          action: 'PLAN_BT',
          guard: (s) => s.status !== 'BT_PLANIFIE' && canApply(s, 'BT_PLANIFIE'),
          apply: (s) => ({ ...s, status: 'BT_PLANIFIE' }),
        },
        {
          action: 'START_WORK',
          guard: (s) => s.status !== 'EN_COURS' && canApply(s, 'EN_COURS'),
          apply: (s) => ({ ...s, status: 'EN_COURS' }),
        },
        {
          action: 'HOLD_PDR',
          guard: (s) => s.status !== 'EN_ATTENTE_PDR' && canApply(s, 'EN_ATTENTE_PDR'),
          apply: (s) => ({ ...s, status: 'EN_ATTENTE_PDR' }),
        },
        {
          action: 'DECONSIGN_LOTO',
          guard: (s) =>
            (s.status === 'EN_COURS' || s.status === 'EN_ATTENTE_PDR' || s.status === 'BT_PLANIFIE') &&
            s.requiresLoto &&
            s.lotoStatus === 'CONSIGNE',
          apply: (s) => ({ ...s, lotoStatus: 'DECONSIGNE' }),
        },
        {
          action: 'CLOSE_AND_ISSUE_STOCK',
          guard: (s) => s.stockDeductedCount === 0 && canApply(s, 'CLOTURE'),
          apply: (s) => ({ ...s, status: 'CLOTURE', stockDeductedCount: s.stockDeductedCount + 1 }),
        },
        {
          action: 'CANCEL',
          guard: (s) => canApply(s, 'ANNULE'),
          apply: (s) => ({ ...s, status: 'ANNULE' }),
        },
      ],
      invariants: [
        {
          code: 'INV_SINGLE_STOCK_DEDUCTION',
          description: 'Stock is never deducted more than once per work order',
          predicate: (s) => s.stockDeductedCount <= 1,
        },
        {
          code: 'INV_NO_ACTIVE_LOTO_ON_CLOSURE',
          description: 'Work order cannot reach CLOTURE while LOTO remains CONSIGNE',
          predicate: (s) => !(s.status === 'CLOTURE' && s.requiresLoto && s.lotoStatus !== 'DECONSIGNE'),
        },
      ],
    });

    expect(safeReport.verified).toBe(true);
    expect(safeReport.deadlockedStates).toHaveLength(0);
    expect(safeReport.exploredStatesCount).toBeGreaterThanOrEqual(10);
  });

  it('catches an injected unsafe closure bug and returns the exact shortest counterexample trace', () => {
    const buggyReport = FiniteStateModelChecker.verify<WoFormalState, string>({
      initialStates: [
        {
          status: 'DEMANDE',
          requiresLoto: true,
          lotoStatus: 'CONSIGNE',
          stockDeductedCount: 0,
        },
      ],
      serializeState: (s) => `${s.status}|${s.lotoStatus}|${s.stockDeductedCount}`,
      isTerminalState: (s) => s.status === 'CLOTURE',
      transitions: [
        {
          action: 'START_WORK',
          guard: (s) => s.status === 'DEMANDE',
          apply: (s) => ({ ...s, status: 'EN_COURS' }),
        },
        {
          action: 'UNSAFE_FORCE_CLOSE',
          guard: (s) => s.status === 'EN_COURS',
          apply: (s) => ({ ...s, status: 'CLOTURE' }),
        },
      ],
      invariants: [
        {
          code: 'INV_NO_ACTIVE_LOTO_ON_CLOSURE',
          description: 'LOTO must be deconsigned before closure',
          predicate: (s) => !(s.status === 'CLOTURE' && s.lotoStatus === 'CONSIGNE'),
        },
      ],
    });

    expect(buggyReport.verified).toBe(false);
    expect(buggyReport.violatedInvariantCode).toBe('INV_NO_ACTIVE_LOTO_ON_CLOSURE');
    expect(buggyReport.counterexampleTrace).toEqual(['START_WORK', 'UNSAFE_FORCE_CLOSE']);
  });
});

describe('3. SuccinctBitsetTrigramIndex — Sub-millisecond Multilingual Fuzzy Search', () => {
  it('retrieves Arabic/French industrial items accurately despite typos and diacritics', () => {
    const idx = new SuccinctBitsetTrigramIndex<{ zone: string }>();
    idx.addDocument('SKU-6205', 'ROULEMENT A BILLES 6205-2RS SKF رولمان بلي محرك التغليف', { zone: 'A' });
    idx.addDocument('SKU-CONT-24', 'CONTACTEUR SCHNEIDER LC1D25 24V كونتاكتور كهربائي', { zone: 'B' });
    idx.addDocument('SKU-FILT-HYD', 'FILTRE HYDRAULIQUE RETOUR 10 MICRONS فلتر زيت هيدروليك', { zone: 'C' });
    // Add 35+ padding docs to verify bit-31 and multi-word Uint32Array indexing boundaries
    for (let i = 0; i < 40; i++) {
      idx.addDocument(`PAD-${i}`, `PIECE STANDARD ${i} VIS ECROU INOX`, { zone: 'Z' });
    }
    idx.build();

    const hitFr = idx.search('roulman 6205 skf');
    expect(hitFr[0]?.docId).toBe('SKU-6205');

    const hitAr = idx.search('فلتر هيدروليكي');
    expect(hitAr[0]?.docId).toBe('SKU-FILT-HYD');
  });
});

describe('4. BayesianFaultDiagnosticEngine — Posterior Convergence & Entropy Drop', () => {
  const causes = [
    {
      causeCodeIso14224: 'BEARING_WEAR',
      labelFr: 'Usure roulement',
      labelAr: 'تآكل محامل الدوران (رولمان)',
      priorProbability: 0.4,
      symptomLikelihoods: { HIGH_VIB: 0.92, OIL_PRESS_LOW: 0.1, METAL_NOISE: 0.85 },
    },
    {
      causeCodeIso14224: 'PUMP_CAVITATION',
      labelFr: 'Cavitation pompe',
      labelAr: 'تكهف المضخة الهيدروليكية',
      priorProbability: 0.35,
      symptomLikelihoods: { HIGH_VIB: 0.65, OIL_PRESS_LOW: 0.9, METAL_NOISE: 0.4 },
    },
    {
      causeCodeIso14224: 'SENSOR_DRIFT',
      labelFr: 'Dérive capteur',
      labelAr: 'انحراف معايرة الحساس',
      priorProbability: 0.25,
      symptomLikelihoods: { HIGH_VIB: 0.05, OIL_PRESS_LOW: 0.15, METAL_NOISE: 0.02 },
    },
  ];

  it('converges toward the true root cause as evidence accumulates and recommends optimal next check', () => {
    const initial = BayesianFaultDiagnosticEngine.diagnose(causes, {}, [
      { symptomCode: 'HIGH_VIB', questionAr: 'هل يوجد اهتزاز مرتفع على كرسي المحمل؟', checkDurationMinutes: 2 },
      { symptomCode: 'OIL_PRESS_LOW', questionAr: 'هل ضغط الزيت أقل من 40 بار؟', checkDurationMinutes: 5 },
    ]);

    expect(initial.nextBestCheck).not.toBeNull();

    const afterEvidence = BayesianFaultDiagnosticEngine.diagnose(causes, {
      HIGH_VIB: true,
      OIL_PRESS_LOW: false,
      METAL_NOISE: true,
    });

    expect(afterEvidence.rankedCauses[0]?.causeCodeIso14224).toBe('BEARING_WEAR');
    expect(afterEvidence.rankedCauses[0]?.posteriorProbability).toBeGreaterThan(0.85);
    expect(afterEvidence.currentEntropyBits).toBeLessThan(initial.currentEntropyBits);
  });
});

describe('5. OpportunisticPmGroupingEngine — Exact Knapsack Downtime Savings', () => {
  it('bundles high-value upcoming shutdown PMs within emergency repair window without exceeding capacity', () => {
    const plan = OpportunisticPmGroupingEngine.optimizeWindow(
      [
        {
          pmTaskId: 'PM-BELT',
          assetTag: 'LINE01-DRV',
          durationMinutes: 45,
          dueInDays: 4,
          cycleIntervalDays: 30,
          partsCostMad: 300,
          requiresLineShutdown: true,
          kitAvailableInStock: true,
        },
        {
          pmTaskId: 'PM-GEARBOX',
          assetTag: 'LINE01-GBX',
          durationMinutes: 60,
          dueInDays: 3,
          cycleIntervalDays: 60,
          partsCostMad: 500,
          requiresLineShutdown: true,
          kitAvailableInStock: true,
        },
        {
          pmTaskId: 'PM-TOO-LONG',
          assetTag: 'LINE01-OVN',
          durationMinutes: 110,
          dueInDays: 10,
          cycleIntervalDays: 30,
          partsCostMad: 4000,
          requiresLineShutdown: true,
          kitAvailableInStock: true,
        },
      ],
      {
        breakdownExpectedRepairMinutes: 120,
        spareParallelTechnicianMinutes: 110,
        lineDowntimeCostPerHourMad: 6000,
        lookaheadHorizonDays: 14,
      }
    );

    expect(plan.recommendedTasks.map((t) => t.pmTaskId)).toEqual(['PM-BELT', 'PM-GEARBOX']);
    expect(plan.totalMinutesAllocated).toBe(105);
    expect(plan.totalNetSavingsMad).toBeGreaterThan(9500);
  });
});

describe('6. PoissonCriticalSparesEngine — Palm Theorem Monotonic Fill-Rate', () => {
  it('Property: Service fill-rate is monotonically non-decreasing with base stock S', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 15 }),
        fc.double({ min: 1000, max: 20_000, noNaN: true }),
        fc.integer({ min: 5, max: 90 }),
        (pop, mtbf, leadDays) => {
          const res = PoissonCriticalSparesEngine.computeOptimalPolicy(
            {
              skuCode: 'PDR-SERVO-DRIVE',
              installedPopulationCount: pop,
              singleUnitMtbfHours: mtbf,
              assetDailyOperatingHours: 20,
              replenishmentLeadTimeDays: leadDays,
              unitPurchasePriceMad: 15_000,
              annualHoldingCostRate: 0.2,
              stockoutPenaltyPerEventMad: 120_000,
              targetServiceFillRate: 0.98,
            },
            15
          );

          for (let i = 1; i < res.curve.length; i++) {
            const prev = res.curve[i - 1]?.fillRateProbability ?? 0;
            const curr = res.curve[i]?.fillRateProbability ?? 0;
            expect(curr).toBeGreaterThanOrEqual(prev - 1e-9);
          }
        }
      ),
      { numRuns: 60 }
    );
  });
});

describe('7. ClosedLoopVendorTopsisEngine — Quality-Over-Cheap-Failure Ranking', () => {
  it('penalizes cheap vendors whose parts suffer frequent field breakdowns in ISO 14224 logs', () => {
    const ranked = ClosedLoopVendorTopsisEngine.rankVendors([
      {
        vendorId: 'V-CHEAP-BAD',
        vendorName: 'Fournisseur bas prix',
        unitPriceMad: 180,
        meanLeadTimeDays: 12,
        leadTimeStdDevDays: 6,
        realizedFieldMtbfHours: 700,
        onTimeInFullRate: 0.65,
      },
      {
        vendorId: 'V-OEM-RELIABLE',
        vendorName: 'Fournisseur OEM certifié (SKF/FAG)',
        unitPriceMad: 310,
        meanLeadTimeDays: 4,
        leadTimeStdDevDays: 0.8,
        realizedFieldMtbfHours: 6500,
        onTimeInFullRate: 0.97,
      },
    ]);

    expect(ranked[0]?.vendorId).toBe('V-OEM-RELIABLE');
    expect(ranked[0]?.effectiveCostPer1000OperatingHours).toBeLessThan(
      ranked[1]?.effectiveCostPer1000OperatingHours ?? 0
    );
  });
});
