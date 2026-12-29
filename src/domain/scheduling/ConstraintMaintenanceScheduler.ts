/**
 * @file ConstraintMaintenanceScheduler.ts
 * @module domain/scheduling/ConstraintMaintenanceScheduler
 * @description
 * Deterministic Constraint-Based Maintenance Auto-Scheduler (TypeScript Strict Tier-3).
 * Combines Risk-Weighted Greedy construction (RPN density) with deterministic Mulberry32
 * Simulated Annealing to allocate work orders across technicians and shutdown windows
 * while strictly enforcing skill certification, shift capacity, kit readiness, and shutdown bounds.
 */

export type SkillCode = 'MECH' | 'ELEC' | 'HYDR' | 'AUTO' | 'HVAC';

export interface SchedulableWorkOrder {
  readonly id: string;
  readonly rpnScore: number; // RCM Risk Priority Number
  readonly durationMinutes: number;
  readonly requiredSkill: SkillCode;
  readonly requiresShutdown: boolean;
  readonly kitReady: boolean;
}

export interface TechnicianShift {
  readonly technicianId: string;
  readonly skills: ReadonlySet<SkillCode>;
  readonly availableMinutes: number;
}

export interface ShutdownWindow {
  readonly windowId: string;
  readonly durationMinutes: number;
}

export interface ScheduledAssignment {
  readonly workOrderId: string;
  readonly technicianId: string;
  readonly shutdownWindowId: string | null;
}

export interface ScheduleOptimizationResult {
  readonly assignments: readonly ScheduledAssignment[];
  readonly deferredWorkOrderIds: readonly string[];
  readonly totalRiskMitigated: number;
  readonly utilizationByTech: Readonly<Record<string, number>>;
}

export class ConstraintMaintenanceScheduler {
  /** Deterministic Mulberry32 PRNG guaranteeing 100% reproducible scheduling & tests */
  private static createSeededRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  private static findQualifiedTechnician(
    wo: SchedulableWorkOrder,
    techs: readonly TechnicianShift[],
    techRemaining: ReadonlyMap<string, number>
  ): { tech: TechnicianShift; maxRem: number } | null {
    let chosenTech: TechnicianShift | null = null;
    let maxRem = -1;
    for (const tech of techs) {
      const rem = techRemaining.get(tech.technicianId) ?? 0;
      if (tech.skills.has(wo.requiredSkill) && rem >= wo.durationMinutes && rem > maxRem) {
        chosenTech = tech;
        maxRem = rem;
      }
    }
    return chosenTech ? { tech: chosenTech, maxRem } : null;
  }

  private static allocateShutdownWindow(
    wo: SchedulableWorkOrder,
    shutdownWindows: readonly ShutdownWindow[],
    windowRemaining: Map<string, number>
  ): { allocated: boolean; windowId: string | null } {
    if (!wo.requiresShutdown) {
      return { allocated: true, windowId: null };
    }
    for (const w of shutdownWindows) {
      const wRem = windowRemaining.get(w.windowId) ?? 0;
      if (wRem >= wo.durationMinutes) {
        windowRemaining.set(w.windowId, wRem - wo.durationMinutes);
        return { allocated: true, windowId: w.windowId };
      }
    }
    return { allocated: false, windowId: null };
  }

  private static evaluateOrder(
    orderedTasks: readonly SchedulableWorkOrder[],
    techs: readonly TechnicianShift[],
    shutdownWindows: readonly ShutdownWindow[]
  ): ScheduleOptimizationResult {
    const techRemaining = new Map<string, number>();
    const techTotal = new Map<string, number>();
    for (const t of techs) {
      const cap = Math.max(0, t.availableMinutes);
      techRemaining.set(t.technicianId, cap);
      techTotal.set(t.technicianId, cap);
    }

    const windowRemaining = new Map<string, number>();
    for (const w of shutdownWindows) {
      windowRemaining.set(w.windowId, Math.max(0, w.durationMinutes));
    }

    const assignments: ScheduledAssignment[] = [];
    const deferred: string[] = [];
    let totalRiskMitigated = 0;

    for (const wo of orderedTasks) {
      if (!wo.kitReady || !Number.isFinite(wo.durationMinutes) || wo.durationMinutes <= 0) {
        deferred.push(wo.id);
        continue;
      }

      const techMatch = this.findQualifiedTechnician(wo, techs, techRemaining);
      if (!techMatch) {
        deferred.push(wo.id);
        continue;
      }

      const windowResult = this.allocateShutdownWindow(wo, shutdownWindows, windowRemaining);
      if (!windowResult.allocated) {
        deferred.push(wo.id);
        continue;
      }

      techRemaining.set(techMatch.tech.technicianId, techMatch.maxRem - wo.durationMinutes);
      assignments.push({
        workOrderId: wo.id,
        technicianId: techMatch.tech.technicianId,
        shutdownWindowId: windowResult.windowId,
      });
      totalRiskMitigated += Number.isFinite(wo.rpnScore) ? wo.rpnScore : 0;
    }

    const utilizationByTech: Record<string, number> = {};
    for (const [techId, total] of techTotal.entries()) {
      const rem = techRemaining.get(techId) ?? 0;
      utilizationByTech[techId] = total > 0 ? Number((((total - rem) / total) * 100).toFixed(2)) : 0;
    }

    return { assignments, deferredWorkOrderIds: deferred, totalRiskMitigated, utilizationByTech };
  }

  public static optimize(
    workOrders: readonly SchedulableWorkOrder[],
    techs: readonly TechnicianShift[],
    shutdownWindows: readonly ShutdownWindow[],
    iterations = 400,
    seed = 20260513
  ): ScheduleOptimizationResult {
    // Initial ordering by risk density (RPN per minute of work)
    let currentOrder = [...workOrders].sort(
      (a, b) =>
        b.rpnScore / Math.max(1, b.durationMinutes) - a.rpnScore / Math.max(1, a.durationMinutes)
    );

    let currentEval = this.evaluateOrder(currentOrder, techs, shutdownWindows);
    let bestEval = currentEval;

    if (currentOrder.length < 2 || iterations <= 0) return bestEval;

    const rng = this.createSeededRng(seed);
    let temp = 150.0;
    const coolingRate = 0.985;

    for (let step = 0; step < iterations; step++) {
      const idxA = Math.floor(rng() * currentOrder.length);
      const idxB = Math.floor(rng() * currentOrder.length);
      if (idxA === idxB) continue;

      const candidate = [...currentOrder];
      const itemA = candidate[idxA];
      const itemB = candidate[idxB];
      if (!itemA || !itemB) continue;

      candidate[idxA] = itemB;
      candidate[idxB] = itemA;

      const candidateEval = this.evaluateOrder(candidate, techs, shutdownWindows);
      const delta = candidateEval.totalRiskMitigated - currentEval.totalRiskMitigated;

      if (delta > 0 || Math.exp(delta / temp) > rng()) {
        currentOrder = candidate;
        currentEval = candidateEval;
        if (currentEval.totalRiskMitigated > bestEval.totalRiskMitigated) {
          bestEval = currentEval;
        }
      }
      temp *= coolingRate;
    }

    return bestEval;
  }
}
