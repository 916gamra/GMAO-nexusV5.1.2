/**
 * @module PoissonCriticalSparesEngine
 * @description
 * Palm's Theorem & iterative Poisson CDF/EBO base-stock optimizer for slow-moving,
 * high-criticality repairable or consumable spare parts (METRIC family).
 */

export interface CriticalSpareOptimizationInput {
  readonly skuCode: string;
  readonly installedPopulationCount: number;
  readonly singleUnitMtbfHours: number;
  readonly assetDailyOperatingHours: number;
  readonly replenishmentLeadTimeDays: number;
  readonly unitPurchasePriceMad: number;
  readonly annualHoldingCostRate: number;
  readonly stockoutPenaltyPerEventMad: number;
  readonly targetServiceFillRate: number;
}

export interface StockLevelEvaluation {
  readonly baseStockLevel: number;
  readonly fillRateProbability: number;
  readonly expectedBackorders: number;
  readonly expectedAnnualTotalCostMad: number;
}

export interface CriticalSparePolicyResult {
  readonly skuCode: string;
  readonly expectedLeadTimeDemandLambda: number;
  readonly minStockForTargetFillRate: number;
  readonly economicOptimalBaseStock: number;
  readonly achievedFillRateAtOptimal: number;
  readonly curve: readonly StockLevelEvaluation[];
}

export class PoissonCriticalSparesEngine {
  public static computeOptimalPolicy(
    input: CriticalSpareOptimizationInput,
    maxSearchStock = 25
  ): CriticalSparePolicyResult {
    const safeMax = Math.max(0, Math.min(200, Math.floor(maxSearchStock)));
    const pop = Math.max(0, input.installedPopulationCount);
    const dailyHrs = Math.max(0, input.assetDailyOperatingHours);
    const leadDays = Math.max(0, input.replenishmentLeadTimeDays);

    const totalOperatingHoursDuringLeadTime = pop * dailyHrs * leadDays;
    const lambda =
      input.singleUnitMtbfHours > 0
        ? totalOperatingHoursDuringLeadTime / input.singleUnitMtbfHours
        : 0;

    const annualDemandFailures =
      input.singleUnitMtbfHours > 0
        ? (pop * dailyHrs * 365) / input.singleUnitMtbfHours
        : 0;

    const annualUnitHoldingMad =
      Math.max(0, input.unitPurchasePriceMad) * Math.max(0, input.annualHoldingCostRate);
    const penaltyMad = Math.max(0, input.stockoutPenaltyPerEventMad);
    const targetFill = Math.min(1, Math.max(0, input.targetServiceFillRate));

    // Guard against Math.exp(-lambda) underflow when lambda is unusually large.
    let pmf = lambda <= 700 ? Math.exp(-lambda) : 0;
    let cdf = pmf;
    let expectedBackorders = lambda;

    const curve: StockLevelEvaluation[] = [];
    let minStockForTarget: number | null = null;
    let bestEconomicStock = 0;
    let lowestAnnualCost = Number.POSITIVE_INFINITY;

    for (let s = 0; s <= safeMax; s++) {
      const fillRate = Math.min(1, Math.max(0, cdf));
      const holdingCost = s * annualUnitHoldingMad;
      const priorCdf = s > 0 ? Math.max(0, cdf - pmf) : 0;
      const expectedShortageEventsPerYear = annualDemandFailures * Math.max(0, 1 - priorCdf);
      const totalAnnualCost = holdingCost + expectedShortageEventsPerYear * penaltyMad;

      curve.push({
        baseStockLevel: s,
        fillRateProbability: Number(fillRate.toFixed(5)),
        expectedBackorders: Number(Math.max(0, expectedBackorders).toFixed(5)),
        expectedAnnualTotalCostMad: Number(totalAnnualCost.toFixed(2)),
      });

      if (minStockForTarget === null && fillRate >= targetFill) {
        minStockForTarget = s;
      }

      if (totalAnnualCost < lowestAnnualCost) {
        lowestAnnualCost = totalAnnualCost;
        bestEconomicStock = s;
      }

      // EBO(s + 1) = EBO(s) - (1 - CDF(s)); PMF(s + 1) = PMF(s) * lambda / (s + 1)
      expectedBackorders = Math.max(0, expectedBackorders - (1 - cdf));
      pmf = lambda === 0 ? 0 : (pmf * lambda) / (s + 1);
      cdf = Math.min(1, cdf + pmf);
    }

    const chosenEval = curve[bestEconomicStock];

    return {
      skuCode: input.skuCode,
      expectedLeadTimeDemandLambda: Number(lambda.toFixed(4)),
      minStockForTargetFillRate: minStockForTarget ?? safeMax,
      economicOptimalBaseStock: bestEconomicStock,
      achievedFillRateAtOptimal: chosenEval?.fillRateProbability ?? 1,
      curve,
    };
  }
}
