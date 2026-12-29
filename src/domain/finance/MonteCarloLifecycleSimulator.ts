/**
 * @file MonteCarloLifecycleSimulator.ts
 * @module domain/finance/MonteCarloLifecycleSimulator
 * @description
 * ISO 55000 Asset Lifecycle & Replacement Monte Carlo Simulator (TypeScript Strict Tier-3).
 * Samples conditional Weibull failure intervals across deterministic Mulberry32 trials
 * to compute Equivalent Annual Cost (EAC), P95 Value-at-Risk maintenance cost,
 * annual budget breach probability, and optimal economic replacement year.
 */

export interface AssetLifecycleSimulationParams {
  readonly replacementCapex: number; // New machine purchase & installation CAPEX
  readonly salvageValueInitial: number; // Initial resale/salvage value
  readonly salvageDecayRatePerYear: number; // Annual exponential market value decay (e.g. 0.18)
  readonly discountRate: number; // Annual financial discount rate (e.g. 0.08)
  readonly annualOperatingHours: number; // Operating hours per year (e.g. 4000)
  readonly currentAgeHours: number; // Current machine operating meter hours
  readonly weibullBeta: number; // Weibull shape parameter β
  readonly weibullEtaHours: number; // Weibull characteristic life η (hours)
  readonly costPerRepairMean: number; // Mean parts + labor cost per corrective failure
  readonly downtimeCostPerFailure: number; // Production downtime loss per unplanned failure
  readonly annualPmFixedCost: number; // Annual fixed preventive maintenance cost
  readonly annualBudgetCeiling: number; // Annual budget ceiling for breach risk
}

export interface YearlyReplacementMetrics {
  readonly horizonYear: number;
  readonly expectedAnnualizedCostEac: number;
  readonly p95AnnualMaintenanceCost: number;
  readonly budgetBreachProbability: number; // 0 to 1
  readonly expectedFailuresInYear: number;
}

export interface LifecycleDecisionReport {
  readonly optimalReplacementYear: number;
  readonly minimumEac: number;
  readonly replaceImmediatelyRecommended: boolean;
  readonly horizonCurve: readonly YearlyReplacementMetrics[];
}

export class MonteCarloLifecycleSimulator {
  private static createRng(seed: number): () => number {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Conditional Inverse Transform sampling from a left-truncated Weibull distribution
   * at `currentAge` (Minimal Repair / As-Good-As-Old renewal process).
   */
  private static sampleNextFailureDeltaHours(
    currentAge: number,
    beta: number,
    eta: number,
    u: number
  ): number {
    const safeAge = Math.max(0, currentAge);
    const safeBeta = Math.max(0.1, beta);
    const safeEta = Math.max(1, eta);
    const clampedU = Math.min(1 - 1e-12, Math.max(1e-12, u));
    const currentHazardTerm = Math.pow(safeAge / safeEta, safeBeta);
    const nextAge = safeEta * Math.pow(currentHazardTerm - Math.log(1 - clampedU), 1 / safeBeta);
    return Math.max(1, nextAge - safeAge);
  }

  /** Capital Recovery Factor: converts Net Present Value (NPV) into Equivalent Annual Cost (EAC) */
  private static capitalRecoveryFactor(rate: number, years: number): number {
    if (rate <= 1e-9) return 1 / years;
    const factor = Math.pow(1 + rate, years);
    return (rate * factor) / (factor - 1);
  }

  private static runYearlyOpexTrials(
    params: AssetLifecycleSimulationParams,
    safeHorizon: number,
    safeTrials: number,
    safeOperatingHours: number,
    rng: () => number
  ): { yearlyOpexSamples: number[][]; yearlyFailureCounts: number[] } {
    const yearlyOpexSamples: number[][] = Array.from({ length: safeHorizon }, () => []);
    const yearlyFailureCounts: number[] = new Array<number>(safeHorizon).fill(0);
    const MAX_FAILURES_PER_YEAR = 365;

    for (let trial = 0; trial < safeTrials; trial++) {
      let virtualAge = Math.max(0, params.currentAgeHours);

      for (let y = 0; y < safeHorizon; y++) {
        let remainingHours = safeOperatingHours;
        let failuresThisYear = 0;

        while (remainingHours > 0 && failuresThisYear < MAX_FAILURES_PER_YEAR) {
          const deltaToFail = this.sampleNextFailureDeltaHours(
            virtualAge,
            params.weibullBeta,
            params.weibullEtaHours,
            rng()
          );

          if (deltaToFail <= remainingHours) {
            failuresThisYear += 1;
            virtualAge += deltaToFail;
            remainingHours -= deltaToFail;
          } else {
            virtualAge += remainingHours;
            remainingHours = 0;
          }
        }

        if (remainingHours > 0) {
          virtualAge += remainingHours;
        }

        const costJitter = 0.8 + 0.4 * rng();
        const opex =
          params.annualPmFixedCost +
          failuresThisYear * (params.costPerRepairMean * costJitter + params.downtimeCostPerFailure);

        yearlyOpexSamples[y]?.push(opex);
        yearlyFailureCounts[y] = (yearlyFailureCounts[y] ?? 0) + failuresThisYear;
      }
    }

    return { yearlyOpexSamples, yearlyFailureCounts };
  }

  private static summarizeYearlyOpex(
    rawSamples: readonly number[],
    annualBudgetCeiling: number
  ): { meanOpex: number; p95Cost: number; breachProb: number } {
    const samples = [...rawSamples].sort((a, b) => a - b);
    const sampleCount = Math.max(1, samples.length);
    let sumOpex = 0;
    let breaches = 0;
    for (const val of samples) {
      sumOpex += val;
      if (val > annualBudgetCeiling) breaches++;
    }
    const meanOpex = sumOpex / sampleCount;
    const p95Index = Math.min(sampleCount - 1, Math.floor(0.95 * sampleCount));
    return {
      meanOpex,
      p95Cost: samples[p95Index] ?? meanOpex,
      breachProb: breaches / sampleCount,
    };
  }

  public static simulate(
    params: AssetLifecycleSimulationParams,
    horizonYears = 10,
    trials = 1500,
    seed = 916513
  ): LifecycleDecisionReport {
    const safeHorizon = Math.max(1, Math.floor(horizonYears));
    const safeTrials = Math.max(1, Math.floor(trials));
    const safeOperatingHours = Math.max(0, params.annualOperatingHours);
    const rng = this.createRng(seed);

    const { yearlyOpexSamples, yearlyFailureCounts } = this.runYearlyOpexTrials(
      params,
      safeHorizon,
      safeTrials,
      safeOperatingHours,
      rng
    );

    const horizonCurve: YearlyReplacementMetrics[] = [];
    let cumulativePvOpex = 0;
    let optimalYear = 1;
    let minimumEac = Number.POSITIVE_INFINITY;

    for (let y = 0; y < safeHorizon; y++) {
      const yearNum = y + 1;
      const { meanOpex, p95Cost, breachProb } = this.summarizeYearlyOpex(
        yearlyOpexSamples[y] ?? [],
        params.annualBudgetCeiling
      );

      cumulativePvOpex += meanOpex / Math.pow(1 + params.discountRate, yearNum);
      const salvageAtYear =
        params.salvageValueInitial * Math.exp(-params.salvageDecayRatePerYear * yearNum);
      const pvNetCapex =
        params.replacementCapex - salvageAtYear / Math.pow(1 + params.discountRate, yearNum);

      const eac = (pvNetCapex + cumulativePvOpex) * this.capitalRecoveryFactor(params.discountRate, yearNum);
      if (eac < minimumEac) {
        minimumEac = eac;
        optimalYear = yearNum;
      }

      horizonCurve.push({
        horizonYear: yearNum,
        expectedAnnualizedCostEac: Number(eac.toFixed(2)),
        p95AnnualMaintenanceCost: Number(p95Cost.toFixed(2)),
        budgetBreachProbability: Number(breachProb.toFixed(4)),
        expectedFailuresInYear: Number(((yearlyFailureCounts[y] ?? 0) / safeTrials).toFixed(2)),
      });
    }

    return {
      optimalReplacementYear: optimalYear,
      minimumEac: Number(minimumEac.toFixed(2)),
      replaceImmediatelyRecommended: optimalYear === 1,
      horizonCurve,
    };
  }
}
