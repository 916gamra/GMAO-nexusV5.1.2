/**
 * @module OpportunisticPmGroupingEngine
 * @description
 * Exact 0/1 Knapsack dynamic programming optimizer (Float64Array) selecting
 * upcoming shutdown-requiring preventive maintenance tasks to bundle inside an
 * active emergency breakdown window.
 */

export interface CandidatePmTask {
  readonly pmTaskId: string;
  readonly assetTag: string;
  readonly taskTitle?: string;
  readonly durationMinutes: number;
  readonly dueInDays: number;
  readonly cycleIntervalDays: number;
  readonly partsCostMad: number;
  readonly requiresLineShutdown: boolean;
  readonly kitAvailableInStock: boolean;
}

export interface OpportunisticWindowContext {
  readonly breakdownExpectedRepairMinutes: number;
  readonly spareParallelTechnicianMinutes: number;
  readonly lineDowntimeCostPerHourMad: number;
  readonly lookaheadHorizonDays: number;
}

export interface SelectedOpportunisticTask {
  readonly pmTaskId: string;
  readonly assetTag: string;
  readonly taskTitle?: string;
  readonly durationMinutes: number;
  readonly netEconomicSavingsMad: number;
  readonly downtimeSavedMad: number;
  readonly earlyExecutionPenaltyMad: number;
}

export interface OpportunisticGroupingPlan {
  readonly recommendedTasks: readonly SelectedOpportunisticTask[];
  readonly totalNetSavingsMad: number;
  readonly totalMinutesAllocated: number;
}

export class OpportunisticPmGroupingEngine {
  /** Guard against unbounded DP memory allocation if extreme repair windows are passed. */
  private static readonly MAX_WINDOW_MINUTES = 2_880; // 48 hours

  private static collectProfitableTasks(
    candidates: readonly CandidatePmTask[],
    maxWindowMinutes: number,
    ctx: OpportunisticWindowContext
  ): Array<{
    readonly weightMin: number;
    readonly savingsCents: number;
    readonly detail: SelectedOpportunisticTask;
  }> {
    const profitable: Array<{
      readonly weightMin: number;
      readonly savingsCents: number;
      readonly detail: SelectedOpportunisticTask;
    }> = [];

    for (const task of candidates) {
      const weightMin = Math.ceil(task.durationMinutes);
      const isEligible =
        task.requiresLineShutdown &&
        task.kitAvailableInStock &&
        Number.isFinite(task.dueInDays) &&
        task.dueInDays >= 0 &&
        task.dueInDays <= ctx.lookaheadHorizonDays &&
        Number.isFinite(weightMin) &&
        weightMin > 0 &&
        weightMin <= maxWindowMinutes;

      if (!isEligible) continue;

      const downtimeSavedMad = (task.durationMinutes / 60) * ctx.lineDowntimeCostPerHourMad;
      const wastedLifeRatio = Math.min(1, task.dueInDays / Math.max(1, task.cycleIntervalDays));
      const earlyExecutionPenaltyMad = Math.max(0, task.partsCostMad) * wastedLifeRatio;
      const netSavingsMad = downtimeSavedMad - earlyExecutionPenaltyMad;

      if (netSavingsMad > 0) {
        profitable.push({
          weightMin,
          savingsCents: Math.round(netSavingsMad * 100),
          detail: {
            pmTaskId: task.pmTaskId,
            assetTag: task.assetTag,
            ...(task.taskTitle ? { taskTitle: task.taskTitle } : {}),
            durationMinutes: weightMin,
            netEconomicSavingsMad: Number(netSavingsMad.toFixed(2)),
            downtimeSavedMad: Number(downtimeSavedMad.toFixed(2)),
            earlyExecutionPenaltyMad: Number(earlyExecutionPenaltyMad.toFixed(2)),
          },
        });
      }
    }

    return profitable;
  }

  private static runKnapsackDp(
    profitable: ReadonlyArray<{
      readonly weightMin: number;
      readonly savingsCents: number;
      readonly detail: SelectedOpportunisticTask;
    }>,
    maxWindowMinutes: number
  ): OpportunisticGroupingPlan {
    const n = profitable.length;
    const cols = maxWindowMinutes + 1;
    const dp = new Float64Array((n + 1) * cols);

    for (let i = 1; i <= n; i++) {
      const item = profitable[i - 1];
      if (!item) continue;
      const prevRowOffset = (i - 1) * cols;
      const currRowOffset = i * cols;

      for (let w = 0; w <= maxWindowMinutes; w++) {
        const withoutItem = dp[prevRowOffset + w] ?? 0;
        if (item.weightMin <= w) {
          const withItem = (dp[prevRowOffset + (w - item.weightMin)] ?? 0) + item.savingsCents;
          dp[currRowOffset + w] = Math.max(withoutItem, withItem);
        } else {
          dp[currRowOffset + w] = withoutItem;
        }
      }
    }

    const chosen: SelectedOpportunisticTask[] = [];
    let remW = maxWindowMinutes;
    let allocatedMin = 0;

    for (let i = n; i >= 1; i--) {
      const currVal = dp[i * cols + remW] ?? 0;
      const prevVal = dp[(i - 1) * cols + remW] ?? 0;
      const item = profitable[i - 1];
      if (currVal > prevVal && item) {
        chosen.push(item.detail);
        remW -= item.weightMin;
        allocatedMin += item.weightMin;
      }
    }

    chosen.reverse();
    const totalNetSavingsMad = Number(((dp[n * cols + maxWindowMinutes] ?? 0) / 100).toFixed(2));

    return {
      recommendedTasks: chosen,
      totalNetSavingsMad,
      totalMinutesAllocated: allocatedMin,
    };
  }

  public static optimizeWindow(
    candidates: readonly CandidatePmTask[],
    ctx: OpportunisticWindowContext
  ): OpportunisticGroupingPlan {
    const rawWindow = Math.floor(
      Math.min(ctx.breakdownExpectedRepairMinutes, ctx.spareParallelTechnicianMinutes)
    );
    const maxWindowMinutes = Math.min(this.MAX_WINDOW_MINUTES, rawWindow);

    if (
      !Number.isFinite(maxWindowMinutes) ||
      maxWindowMinutes <= 0 ||
      !Number.isFinite(ctx.lineDowntimeCostPerHourMad) ||
      ctx.lineDowntimeCostPerHourMad <= 0
    ) {
      return { recommendedTasks: [], totalNetSavingsMad: 0, totalMinutesAllocated: 0 };
    }

    const profitable = this.collectProfitableTasks(candidates, maxWindowMinutes, ctx);
    if (profitable.length === 0) {
      return { recommendedTasks: [], totalNetSavingsMad: 0, totalMinutesAllocated: 0 };
    }

    return this.runKnapsackDp(profitable, maxWindowMinutes);
  }
}
