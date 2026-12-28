/**
 * @module ClosedLoopVendorTopsisEngine
 * @description
 * Multi-criteria TOPSIS vendor ranking coupling commercial price and lead-time
 * stability with realized shopfloor field MTBF and OTIF compliance.
 */

export interface VendorReliabilityMetrics {
  readonly vendorId: string;
  readonly vendorName: string;
  readonly unitPriceMad: number;
  readonly meanLeadTimeDays: number;
  readonly leadTimeStdDevDays: number;
  readonly realizedFieldMtbfHours: number;
  readonly onTimeInFullRate: number; // 0..1
}

export interface TopsisCriterionWeights {
  readonly priceWeight: number;
  readonly leadTimeMeanWeight: number;
  readonly leadTimeStabilityWeight: number;
  readonly fieldMtbfQualityWeight: number;
  readonly otifWeight: number;
}

export interface RankedVendorScorecard {
  readonly vendorId: string;
  readonly vendorName: string;
  readonly topsisClosenessScore: number; // 0..1
  readonly effectiveCostPer1000OperatingHours: number;
  readonly rank: number;
}

export class ClosedLoopVendorTopsisEngine {
  public static readonly DEFAULT_INDUSTRIAL_WEIGHTS: TopsisCriterionWeights = {
    priceWeight: 0.2,
    leadTimeMeanWeight: 0.15,
    leadTimeStabilityWeight: 0.15,
    fieldMtbfQualityWeight: 0.35,
    otifWeight: 0.15,
  };

  public static rankVendors(
    vendors: readonly VendorReliabilityMetrics[],
    weights: TopsisCriterionWeights = this.DEFAULT_INDUSTRIAL_WEIGHTS
  ): readonly RankedVendorScorecard[] {
    if (vendors.length === 0) return [];

    if (vendors.length === 1) {
      const only = vendors[0];
      if (!only) return [];
      const effCost = (Math.max(0, only.unitPriceMad) / Math.max(1, only.realizedFieldMtbfHours)) * 1000;
      return [
        {
          vendorId: only.vendorId,
          vendorName: only.vendorName,
          topsisClosenessScore: 1,
          effectiveCostPer1000OperatingHours: Number(effCost.toFixed(2)),
          rank: 1,
        },
      ];
    }

    const rawWeights = [
      weights.priceWeight,
      weights.leadTimeMeanWeight,
      weights.leadTimeStabilityWeight,
      weights.fieldMtbfQualityWeight,
      weights.otifWeight,
    ];
    const weightSum = rawWeights.reduce((acc, w) => acc + Math.max(0, w), 0) || 1;
    const normWeights = rawWeights.map((w) => Math.max(0, w) / weightSum);

    // true = benefit criterion (higher is better), false = cost criterion (lower is better)
    const isBenefit = [false, false, false, true, true] as const;

    const matrix: number[][] = vendors.map((v) => [
      Math.max(0, v.unitPriceMad),
      Math.max(0, v.meanLeadTimeDays),
      Math.max(0, v.leadTimeStdDevDays),
      Math.max(1, v.realizedFieldMtbfHours),
      Math.min(1, Math.max(0, v.onTimeInFullRate)),
    ]);

    // 1. Euclidean vector normalization and weighting
    const colNorms: number[] = [0, 0, 0, 0, 0];
    for (let j = 0; j < 5; j++) {
      let sumSq = 0;
      for (const row of matrix) {
        const val = row[j] ?? 0;
        sumSq += val * val;
      }
      colNorms[j] = Math.sqrt(sumSq);
    }

    const weighted: number[][] = matrix.map((row) =>
      row.map((val, j) => {
        const denom = colNorms[j] ?? 0;
        const normalized = denom > 1e-12 ? val / denom : 0;
        return normalized * (normWeights[j] ?? 0);
      })
    );

    // 2. Positive Ideal Solution (PIS) and Negative Ideal Solution (NIS)
    const idealBest: number[] = [];
    const idealWorst: number[] = [];

    for (let j = 0; j < 5; j++) {
      const colVals = weighted.map((r) => r[j] ?? 0);
      const maxVal = Math.max(...colVals);
      const minVal = Math.min(...colVals);

      if (isBenefit[j]) {
        idealBest.push(maxVal);
        idealWorst.push(minVal);
      } else {
        idealBest.push(minVal);
        idealWorst.push(maxVal);
      }
    }

    // 3. Euclidean distances and relative closeness coefficient C_i*
    const scored = vendors.map((v, i) => {
      const row = weighted[i] ?? [];
      let distBestSq = 0;
      let distWorstSq = 0;

      for (let j = 0; j < 5; j++) {
        const val = row[j] ?? 0;
        const dBest = val - (idealBest[j] ?? 0);
        const dWorst = val - (idealWorst[j] ?? 0);
        distBestSq += dBest * dBest;
        distWorstSq += dWorst * dWorst;
      }

      const dBest = Math.sqrt(distBestSq);
      const dWorst = Math.sqrt(distWorstSq);
      const denom = dBest + dWorst;
      const closeness = denom > 1e-12 ? dWorst / denom : 0.5;
      const effCost = (Math.max(0, v.unitPriceMad) / Math.max(1, v.realizedFieldMtbfHours)) * 1000;

      return {
        vendorId: v.vendorId,
        vendorName: v.vendorName,
        topsisClosenessScore: Number(closeness.toFixed(4)),
        effectiveCostPer1000OperatingHours: Number(effCost.toFixed(2)),
      };
    });

    scored.sort((a, b) => b.topsisClosenessScore - a.topsisClosenessScore);

    return scored.map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
  }
}
