/**
 * @file AdvancedEngineeringEngines.test.ts
 * @description
 * Mathematical & Property-Based Verification Suite (Vitest + fast-check)
 * for the 5 Next-Gen APM/EAM Zero-Dependency Engineering Engines:
 * 1. WeibullReliabilityEngine (Bernard Median Ranks RRY, Lanczos Gamma, Failure Regimes)
 * 2. ConstraintMaintenanceScheduler (Hard Constraints, Determinism, RPN Optimization)
 * 3. AssetDependencyGraphEngine (Kahn Cycle Rejection, Diamond-Safe LOTO BFS, LCA Root Cause)
 * 4. CRDT Offline Multi-Device Sync (HLC Skew Resilience, PN-Counter Commutativity/Idempotence, LWW-Map)
 * 5. MonteCarloLifecycleSimulator (ISO 55000 EAC, P95 VaR, Wear-Out Replacement Sensitivity)
 */

import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { WeibullReliabilityEngine } from '../../domain/reliability/WeibullReliabilityEngine';
import {
  ConstraintMaintenanceScheduler,
  type SchedulableWorkOrder,
  type TechnicianShift,
  type ShutdownWindow,
  type SkillCode,
} from '../../domain/scheduling/ConstraintMaintenanceScheduler';
import {
  AssetDependencyGraphEngine,
  type DependencyEdge,
} from '../../domain/graph/AssetDependencyGraphEngine';
import {
  HybridLogicalClock,
  DistributedStockPnCounter,
  WorkOrderCrdtDocument,
} from '../../infrastructure/crdt/WorkOrderCrdtDocument';
import {
  MonteCarloLifecycleSimulator,
  type AssetLifecycleSimulationParams,
} from '../../domain/finance/MonteCarloLifecycleSimulator';

// ============================================================================
// 1. WEIBULL RELIABILITY ANALYSIS ENGINE TESTS
// ============================================================================
describe('1. WeibullReliabilityEngine — Statistical & Reliability Proofs', () => {
  it('returns null when fewer than 3 valid positive failure times are provided', () => {
    expect(WeibullReliabilityEngine.fit([])).toBeNull();
    expect(WeibullReliabilityEngine.fit([100, 200])).toBeNull();
    expect(WeibullReliabilityEngine.fit([-50, 0, Number.NaN, 120, 250])).toBeNull();
  });

  it('recovers exact Weibull parameters (β = 3.0, η = 1000) for Wear-Out regime', () => {
    // Generate synthetic exact quantiles from Weibull(beta=3.0, eta=1000)
    const trueBeta = 3.0;
    const trueEta = 1000;
    const n = 20;
    const syntheticFailures = Array.from({ length: n }, (_, i) => {
      const f = (i + 1 - 0.3) / (n + 0.4);
      return trueEta * Math.pow(-Math.log(1 - f), 1 / trueBeta);
    });

    const result = WeibullReliabilityEngine.fit(syntheticFailures);
    expect(result).not.toBeNull();
    if (!result) return;

    expect(result.beta).toBeCloseTo(trueBeta, 3);
    expect(result.eta).toBeCloseTo(trueEta, 1);
    expect(result.rSquared).toBeGreaterThan(0.999);
    expect(result.regime).toBe('WEAR_OUT');
    expect(result.pmRecommended).toBe(true);
    // Theoretical B10 = 1000 * (-ln(0.9))^(1/3) ≈ 472.31
    expect(result.b10Life).toBeCloseTo(472.31, 0);
    // Theoretical MTTF = 1000 * Gamma(1 + 1/3) ≈ 892.98
    expect(result.mttf).toBeCloseTo(892.98, 0);
  });

  it('diagnoses INFANT_MORTALITY (β < 0.9) and rejects scheduled time-based PM', () => {
    const trueBeta = 0.6;
    const trueEta = 500;
    const n = 15;
    const failures = Array.from({ length: n }, (_, i) => {
      const f = (i + 1 - 0.3) / (n + 0.4);
      return trueEta * Math.pow(-Math.log(1 - f), 1 / trueBeta);
    });

    const result = WeibullReliabilityEngine.fit(failures);
    expect(result).not.toBeNull();
    expect(result?.regime).toBe('INFANT_MORTALITY');
    expect(result?.pmRecommended).toBe(false);
  });

  it('diagnoses RANDOM_FAILURE (β ≈ 1.0) and confirms memoryless property', () => {
    const trueBeta = 1.0;
    const trueEta = 2000;
    const n = 15;
    const failures = Array.from({ length: n }, (_, i) => {
      const f = (i + 1 - 0.3) / (n + 0.4);
      return trueEta * Math.pow(-Math.log(1 - f), 1 / trueBeta);
    });

    const result = WeibullReliabilityEngine.fit(failures);
    expect(result?.regime).toBe('RANDOM_FAILURE');
    expect(result?.pmRecommended).toBe(false);

    // Memoryless property for exponential (β = 1): P(fail in next 200h) is identical at age 0 and age 5000
    const pAt0 = WeibullReliabilityEngine.conditionalFailureProbability(1.0, 2000, 0, 200);
    const pAt5000 = WeibullReliabilityEngine.conditionalFailureProbability(1.0, 2000, 5000, 200);
    expect(pAt0).toBeCloseTo(pAt5000, 6);
  });

  it('[Property] conditionalFailureProbability is strictly monotonic increasing with age for Wear-Out (β > 1)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1.5, max: 5.0, noNaN: true }),
        fc.double({ min: 500, max: 10000, noNaN: true }),
        fc.double({ min: 0, max: 5000, noNaN: true }),
        fc.double({ min: 10, max: 500, noNaN: true }),
        (beta, eta, age, delta) => {
          const pYoung = WeibullReliabilityEngine.conditionalFailureProbability(beta, eta, age, delta);
          const pOlder = WeibullReliabilityEngine.conditionalFailureProbability(
            beta,
            eta,
            age + 100,
            delta
          );
          expect(pYoung).toBeGreaterThanOrEqual(0);
          expect(pOlder).toBeLessThanOrEqual(1);
          expect(pOlder).toBeGreaterThanOrEqual(pYoung - 1e-12);
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ============================================================================
// 2. CONSTRAINT-BASED MAINTENANCE AUTO-SCHEDULER TESTS
// ============================================================================
describe('2. ConstraintMaintenanceScheduler — Combinatorial Hard Constraints', () => {
  const skillsList: readonly SkillCode[] = ['MECH', 'ELEC', 'HYDR', 'AUTO', 'HVAC'];

  it('strictly defers work orders whose spare-parts kit is not ready (kitReady: false)', () => {
    const wos: SchedulableWorkOrder[] = [
      { id: 'WO-1', rpnScore: 900, durationMinutes: 60, requiredSkill: 'MECH', requiresShutdown: false, kitReady: false },
      { id: 'WO-2', rpnScore: 200, durationMinutes: 60, requiredSkill: 'MECH', requiresShutdown: false, kitReady: true },
    ];
    const techs: TechnicianShift[] = [
      { technicianId: 'T1', skills: new Set(['MECH']), availableMinutes: 480 },
    ];

    const res = ConstraintMaintenanceScheduler.optimize(wos, techs, []);
    expect(res.assignments.map((a) => a.workOrderId)).toEqual(['WO-2']);
    expect(res.deferredWorkOrderIds).toEqual(['WO-1']);
    expect(res.totalRiskMitigated).toBe(200);
  });

  it('is 100% deterministic for identical inputs and seed', () => {
    const wos: SchedulableWorkOrder[] = [
      { id: 'W1', rpnScore: 150, durationMinutes: 120, requiredSkill: 'ELEC', requiresShutdown: true, kitReady: true },
      { id: 'W2', rpnScore: 300, durationMinutes: 180, requiredSkill: 'ELEC', requiresShutdown: true, kitReady: true },
      { id: 'W3', rpnScore: 220, durationMinutes: 90, requiredSkill: 'MECH', requiresShutdown: false, kitReady: true },
      { id: 'W4', rpnScore: 180, durationMinutes: 100, requiredSkill: 'ELEC', requiresShutdown: false, kitReady: true },
    ];
    const techs: TechnicianShift[] = [
      { technicianId: 'TECH-A', skills: new Set(['ELEC', 'MECH']), availableMinutes: 300 },
      { technicianId: 'TECH-B', skills: new Set(['MECH']), availableMinutes: 240 },
    ];
    const windows: ShutdownWindow[] = [{ windowId: 'SH-SUN-AM', durationMinutes: 200 }];

    const run1 = ConstraintMaintenanceScheduler.optimize(wos, techs, windows, 300, 424242);
    const run2 = ConstraintMaintenanceScheduler.optimize(wos, techs, windows, 300, 424242);
    expect(run1).toEqual(run2);
  });

  it('[Property] NEVER violates technician skill certification, shift capacity, kitReady, or shutdown window limits', () => {
    const woArb = fc.record<SchedulableWorkOrder>({
      id: fc.uuid(),
      rpnScore: fc.integer({ min: 10, max: 1000 }),
      durationMinutes: fc.integer({ min: 15, max: 240 }),
      requiredSkill: fc.constantFrom(...skillsList),
      requiresShutdown: fc.boolean(),
      kitReady: fc.boolean(),
    });

    const techArb = fc
      .record({
        technicianId: fc.uuid(),
        skillsArr: fc.uniqueArray(fc.constantFrom(...skillsList), { minLength: 1, maxLength: 3 }),
        availableMinutes: fc.integer({ min: 60, max: 480 }),
      })
      .map<TechnicianShift>((t) => ({
        technicianId: t.technicianId,
        skills: new Set(t.skillsArr),
        availableMinutes: t.availableMinutes,
      }));

    const windowArb = fc.record<ShutdownWindow>({
      windowId: fc.uuid(),
      durationMinutes: fc.integer({ min: 30, max: 360 }),
    });

    fc.assert(
      fc.property(
        fc.array(woArb, { minLength: 1, maxLength: 20 }),
        fc.array(techArb, { minLength: 1, maxLength: 6 }),
        fc.array(windowArb, { minLength: 0, maxLength: 3 }),
        (wos, techs, windows) => {
          const result = ConstraintMaintenanceScheduler.optimize(wos, techs, windows, 80, 999);

          const woMap = new Map(wos.map((w) => [w.id, w]));
          const techMap = new Map(techs.map((t) => [t.technicianId, t]));
          const winMap = new Map(windows.map((w) => [w.windowId, w]));

          const techLoad = new Map<string, number>();
          const winLoad = new Map<string, number>();

          // Every WO is either assigned once or deferred once (total partition)
          expect(result.assignments.length + result.deferredWorkOrderIds.length).toBe(wos.length);

          for (const a of result.assignments) {
            const wo = woMap.get(a.workOrderId);
            const tech = techMap.get(a.technicianId);
            expect(wo).toBeDefined();
            expect(tech).toBeDefined();
            if (!wo || !tech) continue;

            // Hard Invariant 1: Kit must be ready
            expect(wo.kitReady).toBe(true);
            // Hard Invariant 2: Technician must hold the exact required skill
            expect(tech.skills.has(wo.requiredSkill)).toBe(true);

            // Accumulate technician load
            techLoad.set(tech.technicianId, (techLoad.get(tech.technicianId) ?? 0) + wo.durationMinutes);

            // Hard Invariant 3: Shutdown requirement must map to a valid shutdown window
            if (wo.requiresShutdown) {
              expect(a.shutdownWindowId).not.toBeNull();
              if (a.shutdownWindowId) {
                winLoad.set(
                  a.shutdownWindowId,
                  (winLoad.get(a.shutdownWindowId) ?? 0) + wo.durationMinutes
                );
              }
            }
          }

          // Hard Invariant 4: No technician exceeds shift capacity
          for (const [techId, load] of techLoad.entries()) {
            const cap = techMap.get(techId)?.availableMinutes ?? 0;
            expect(load).toBeLessThanOrEqual(cap);
          }

          // Hard Invariant 5: No shutdown window exceeds its duration
          for (const [winId, load] of winLoad.entries()) {
            const cap = winMap.get(winId)?.durationMinutes ?? 0;
            expect(load).toBeLessThanOrEqual(cap);
          }
        }
      ),
      { numRuns: 50 }
    );
  });
});

// ============================================================================
// 3. ASSET DEPENDENCY GRAPH & LOTO BLAST RADIUS ENGINE TESTS
// ============================================================================
describe('3. AssetDependencyGraphEngine — DAG Integrity, LOTO Blast Radius & Root Cause', () => {
  const plantEdges: DependencyEdge[] = [
    { providerTag: 'TRANSFO-HT-01', consumerTag: 'TGBT-PRINCIPAL', medium: 'ELECTRICAL' },
    { providerTag: 'TGBT-PRINCIPAL', consumerTag: 'COMP-AIR-MAIN', medium: 'ELECTRICAL' },
    { providerTag: 'TGBT-PRINCIPAL', consumerTag: 'LINE-EXTR-01', medium: 'ELECTRICAL' },
    { providerTag: 'COMP-AIR-MAIN', consumerTag: 'VALVE-PNEU-A', medium: 'PNEUMATIC' },
    { providerTag: 'COMP-AIR-MAIN', consumerTag: 'VALVE-PNEU-B', medium: 'PNEUMATIC' },
    { providerTag: 'VALVE-PNEU-A', consumerTag: 'ENSACHEUSE-01', medium: 'PNEUMATIC' },
    { providerTag: 'VALVE-PNEU-B', consumerTag: 'ENSACHEUSE-01', medium: 'PNEUMATIC' }, // Diamond DAG convergence
  ];

  it('rejects self-loops and cyclic dependencies via Kahn algorithm', () => {
    expect(
      () =>
        new AssetDependencyGraphEngine([
          { providerTag: 'M1', consumerTag: 'M1', medium: 'ELECTRICAL' },
        ])
    ).toThrow(/DAG_SELF_LOOP_FORBIDDEN/);

    expect(
      () =>
        new AssetDependencyGraphEngine([
          { providerTag: 'A', consumerTag: 'B', medium: 'ELECTRICAL' },
          { providerTag: 'B', consumerTag: 'C', medium: 'PNEUMATIC' },
          { providerTag: 'C', consumerTag: 'A', medium: 'HYDRAULIC' },
        ])
    ).toThrow(/DAG_CYCLE_DETECTED/);
  });

  it('computes accurate LOTO Blast Radius without double-counting diamond DAG nodes', () => {
    const graph = new AssetDependencyGraphEngine(plantEdges);
    const report = graph.computeLotoBlastRadius('COMP-AIR-MAIN');

    expect(report.directlyImpacted).toEqual(expect.arrayContaining(['VALVE-PNEU-A', 'VALVE-PNEU-B']));
    expect(report.transitivelyImpacted).toEqual(
      expect.arrayContaining(['VALVE-PNEU-A', 'VALVE-PNEU-B', 'ENSACHEUSE-01'])
    );
    // ENSACHEUSE-01 is reached by two paths (A and B) but must be counted once
    expect(report.totalImpactedCount).toBe(3);
  });

  it('infers the nearest common root feeder for simultaneous multi-machine breakdowns', () => {
    const graph = new AssetDependencyGraphEngine(plantEdges);

    // Both pneumatic valves failed -> nearest common root cause is COMP-AIR-MAIN (not TRANSFO-HT-01)
    expect(graph.inferCommonRootCause(['VALVE-PNEU-A', 'VALVE-PNEU-B'])).toBe('COMP-AIR-MAIN');

    // Extrusion line + Packing machine failed simultaneously -> common root cause is TGBT-PRINCIPAL
    expect(graph.inferCommonRootCause(['LINE-EXTR-01', 'ENSACHEUSE-01'])).toBe('TGBT-PRINCIPAL');

    // Single failure has no multi-asset correlation
    expect(graph.inferCommonRootCause(['VALVE-PNEU-A'])).toBeNull();
  });
});

// ============================================================================
// 4. CRDT OFFLINE MULTI-DEVICE SYNC PRIMITIVES TESTS
// ============================================================================
describe('4. CRDT Sync (HLC + Stock PN-Counter + WorkOrder LWW-Map) — Algebraic Proofs', () => {
  it('HLC maintains strict monotonic causal order even when device physical clock drifts backwards', () => {
    const clockA = new HybridLogicalClock('PHONE-TECH-01');
    const clockB = new HybridLogicalClock('TABLET-SUP-02');

    const t1 = clockA.now(1_700_000_000_000);
    // Simulate device clock jumping backwards by 1 hour
    const t2 = clockA.now(1_699_996_400_000);
    expect(HybridLogicalClock.compare(t2, t1)).toBeGreaterThan(0);

    // Remote clock B receives t2 while its own clock is behind
    const t3 = clockB.receive(t2, 1_699_990_000_000);
    expect(HybridLogicalClock.compare(t3, t2)).toBeGreaterThan(0);
  });

  it('[Property] DistributedStockPnCounter is strictly Commutative, Associative, Idempotent and matches SSOT Stock Equation', () => {
    const opArb = fc.record({
      nodeId: fc.constantFrom('DESKTOP-ADMIN', 'MOBILE-TECH-1', 'MOBILE-MAG-2'),
      type: fc.constantFrom('ENTRY', 'ISSUE'),
      qty: fc.integer({ min: 1, max: 50 }),
    });

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.array(opArb, { maxLength: 15 }),
        fc.array(opArb, { maxLength: 15 }),
        (stockInitial, opsA, opsB) => {
          const replicaA = new DistributedStockPnCounter(stockInitial);
          const replicaB = new DistributedStockPnCounter(stockInitial);

          let expectedEntries = 0;
          let expectedIssues = 0;

          // Keep nodeIds disjoint per offline replica (each device mutates its own slot)
          for (const op of opsA) {
            const node = `A-${op.nodeId}`;
            if (op.type === 'ENTRY') {
              replicaA.recordEntry(node, op.qty);
              expectedEntries += op.qty;
            } else {
              replicaA.recordIssue(node, op.qty);
              expectedIssues += op.qty;
            }
          }

          for (const op of opsB) {
            const node = `B-${op.nodeId}`;
            if (op.type === 'ENTRY') {
              replicaB.recordEntry(node, op.qty);
              expectedEntries += op.qty;
            } else {
              replicaB.recordIssue(node, op.qty);
              expectedIssues += op.qty;
            }
          }

          // Merge A <- B and B <- A (Commutativity)
          const cloneA = new DistributedStockPnCounter(stockInitial);
          cloneA.merge(replicaA);
          cloneA.merge(replicaB);

          const cloneB = new DistributedStockPnCounter(stockInitial);
          cloneB.merge(replicaB);
          cloneB.merge(replicaA);

          const expectedFinalStock = stockInitial + expectedEntries - expectedIssues;
          expect(cloneA.value()).toBe(expectedFinalStock);
          expect(cloneB.value()).toBe(expectedFinalStock);

          // Duplicate replay of replicaB into cloneA must NOT double-deduct (Idempotence)
          cloneA.merge(replicaB);
          cloneA.merge(replicaB);
          expect(cloneA.value()).toBe(expectedFinalStock);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('WorkOrderCrdtDocument merges independent offline field edits without lost updates', () => {
    type WoShape = {
      status: string;
      diagnosticNote: string;
      hoursSpent: number;
    };

    const clockPhone = new HybridLogicalClock('PHONE-1');
    const clockDesktop = new HybridLogicalClock('DESKTOP-1');

    const docA = new WorkOrderCrdtDocument<WoShape>();
    const docB = new WorkOrderCrdtDocument<WoShape>();

    // Initial synced state
    const t0 = clockDesktop.now(1000);
    docA.setField('status', 'EN_COURS', t0);
    docB.merge(docA);

    // Offline concurrent edits on different fields
    docA.setField('diagnosticNote', 'Roulement 6205 grippé', clockPhone.now(2000));
    docA.setField('hoursSpent', 2.5, clockPhone.now(2005));
    docB.setField('status', 'EN_ATTENTE_PDR', clockDesktop.now(2010));

    // Bidirectional merge in both orders -> identical final state
    const replica1 = new WorkOrderCrdtDocument<WoShape>();
    replica1.merge(docA);
    replica1.merge(docB);

    const replica2 = new WorkOrderCrdtDocument<WoShape>();
    replica2.merge(docB);
    replica2.merge(docA);

    expect(replica1.snapshot()).toEqual({
      status: 'EN_ATTENTE_PDR',
      diagnosticNote: 'Roulement 6205 grippé',
      hoursSpent: 2.5,
    });
    expect(replica1.snapshot()).toEqual(replica2.snapshot());
  });
});

// ============================================================================
// 5. MONTE CARLO ISO 55000 LIFECYCLE SIMULATOR TESTS
// ============================================================================
describe('5. MonteCarloLifecycleSimulator — ISO 55000 Financial & Risk Bounds', () => {
  const baseParams: AssetLifecycleSimulationParams = {
    replacementCapex: 500_000,
    salvageValueInitial: 150_000,
    salvageDecayRatePerYear: 0.2,
    discountRate: 0.08,
    annualOperatingHours: 4000,
    currentAgeHours: 12_000,
    weibullBeta: 2.6,
    weibullEtaHours: 8000,
    costPerRepairMean: 12_000,
    downtimeCostPerFailure: 18_000,
    annualPmFixedCost: 15_000,
    annualBudgetCeiling: 90_000,
  };

  it('produces reproducible deterministic reports with bounded probabilities and valid EAC curve', () => {
    const r1 = MonteCarloLifecycleSimulator.simulate(baseParams, 8, 600, 7777);
    const r2 = MonteCarloLifecycleSimulator.simulate(baseParams, 8, 600, 7777);

    expect(r1).toEqual(r2);
    expect(r1.horizonCurve).toHaveLength(8);
    expect(r1.optimalReplacementYear).toBeGreaterThanOrEqual(1);
    expect(r1.optimalReplacementYear).toBeLessThanOrEqual(8);

    const minInCurve = Math.min(...r1.horizonCurve.map((y) => y.expectedAnnualizedCostEac));
    expect(r1.minimumEac).toBeCloseTo(minInCurve, 2);

    for (const yr of r1.horizonCurve) {
      expect(yr.budgetBreachProbability).toBeGreaterThanOrEqual(0);
      expect(yr.budgetBreachProbability).toBeLessThanOrEqual(1);
      expect(yr.p95AnnualMaintenanceCost).toBeGreaterThanOrEqual(baseParams.annualPmFixedCost);
      expect(yr.expectedFailuresInYear).toBeGreaterThanOrEqual(0);
    }
  });

  it('recommends immediate replacement (Year 1) when an aging asset suffers severe wear-out and prohibitive downtime', () => {
    const severeWearOutParams: AssetLifecycleSimulationParams = {
      ...baseParams,
      replacementCapex: 120_000,
      salvageValueInitial: 40_000,
      currentAgeHours: 35_000,
      weibullBeta: 3.4,
      weibullEtaHours: 9_000,
      costPerRepairMean: 25_000,
      downtimeCostPerFailure: 60_000,
      annualBudgetCeiling: 100_000,
    };

    const report = MonteCarloLifecycleSimulator.simulate(severeWearOutParams, 6, 500, 12345);
    expect(report.replaceImmediatelyRecommended).toBe(true);
    expect(report.optimalReplacementYear).toBe(1);
    expect(report.horizonCurve[0]?.budgetBreachProbability).toBeGreaterThan(0.5);
  });
});
