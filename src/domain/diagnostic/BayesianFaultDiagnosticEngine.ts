/**
 * @module BayesianFaultDiagnosticEngine
 * @description
 * Log-space sequential Naive Bayes posterior updater with Shannon entropy
 * value-of-information (delta-H / minute) ranking for ISO 14224 fault diagnosis.
 */

export interface FaultCauseProfile {
  readonly causeCodeIso14224: string;
  readonly labelAr: string;
  readonly labelFr?: string;
  readonly priorProbability: number;
  /** Likelihood P(Symptom = true | Cause) */
  readonly symptomLikelihoods: Readonly<Record<string, number>>;
}

export interface DiagnosticCheckMetadata {
  readonly symptomCode: string;
  readonly questionAr: string;
  readonly questionFr?: string;
  readonly checkDurationMinutes: number;
}

export interface RankedCauseHypothesis {
  readonly causeCodeIso14224: string;
  readonly labelAr: string;
  readonly labelFr?: string;
  readonly posteriorProbability: number;
}

export interface NextBestCheckRecommendation {
  readonly symptomCode: string;
  readonly questionAr: string;
  readonly questionFr?: string;
  readonly expectedInformationGainBits: number;
  readonly efficiencyBitsPerMinute: number;
}

export interface BayesianDiagnosticResult {
  readonly rankedCauses: readonly RankedCauseHypothesis[];
  readonly currentEntropyBits: number;
  readonly nextBestCheck: NextBestCheckRecommendation | null;
}

export class BayesianFaultDiagnosticEngine {
  private static readonly EPSILON = 1e-9;

  private static shannonEntropy(probs: readonly number[]): number {
    let h = 0;
    for (const p of probs) {
      if (p > 1e-12) {
        h -= p * Math.log2(p);
      }
    }
    return h;
  }

  private static computePosteriors(
    causes: readonly FaultCauseProfile[],
    observedSymptoms: Readonly<Record<string, boolean>>
  ): number[] {
    const logWeights: number[] = [];
    let maxLogWeight = Number.NEGATIVE_INFINITY;

    for (const c of causes) {
      let logWeight = Math.log(Math.max(this.EPSILON, c.priorProbability));

      for (const [symCode, isPresent] of Object.entries(observedSymptoms)) {
        const rawLikelihood = c.symptomLikelihoods[symCode] ?? 0.5;
        const pSymGivenCause = Math.min(
          1 - this.EPSILON,
          Math.max(this.EPSILON, rawLikelihood)
        );
        const likelihood = isPresent ? pSymGivenCause : 1 - pSymGivenCause;
        logWeight += Math.log(likelihood);
      }

      logWeights.push(logWeight);
      if (logWeight > maxLogWeight) {
        maxLogWeight = logWeight;
      }
    }

    // Log-sum-exp shift prevents underflow when many symptoms are observed sequentially.
    let totalWeight = 0;
    const shiftedWeights = logWeights.map((lw) => {
      const w = Math.exp(lw - maxLogWeight);
      totalWeight += w;
      return w;
    });

    if (!Number.isFinite(totalWeight) || totalWeight <= 0) {
      const uniform = 1 / Math.max(1, causes.length);
      return causes.map(() => uniform);
    }
    return shiftedWeights.map((w) => w / totalWeight);
  }

  public static diagnose(
    causes: readonly FaultCauseProfile[],
    observedSymptoms: Readonly<Record<string, boolean>>,
    availableChecks: readonly DiagnosticCheckMetadata[] = []
  ): BayesianDiagnosticResult {
    if (causes.length === 0) {
      return { rankedCauses: [], currentEntropyBits: 0, nextBestCheck: null };
    }

    const posteriors = this.computePosteriors(causes, observedSymptoms);
    const currentEntropyBits = this.shannonEntropy(posteriors);

    const rankedCauses: RankedCauseHypothesis[] = causes
      .map((c, idx) => ({
        causeCodeIso14224: c.causeCodeIso14224,
        labelAr: c.labelAr,
        ...(c.labelFr ? { labelFr: c.labelFr } : {}),
        posteriorProbability: Number((posteriors[idx] ?? 0).toFixed(4)),
      }))
      .sort((a, b) => b.posteriorProbability - a.posteriorProbability);

    let bestCheck: NextBestCheckRecommendation | null = null;
    let bestEfficiency = -1;

    for (const chk of availableChecks) {
      if (Object.prototype.hasOwnProperty.call(observedSymptoms, chk.symptomCode)) {
        continue;
      }

      let pSymTrue = 0;
      for (let i = 0; i < causes.length; i++) {
        const pCause = posteriors[i] ?? 0;
        const pGiven = causes[i]?.symptomLikelihoods[chk.symptomCode] ?? 0.5;
        pSymTrue += pCause * pGiven;
      }
      const pSymFalse = Math.max(0, 1 - pSymTrue);

      const postIfTrue = this.computePosteriors(causes, {
        ...observedSymptoms,
        [chk.symptomCode]: true,
      });
      const postIfFalse = this.computePosteriors(causes, {
        ...observedSymptoms,
        [chk.symptomCode]: false,
      });

      const expectedPosteriorEntropy =
        pSymTrue * this.shannonEntropy(postIfTrue) +
        pSymFalse * this.shannonEntropy(postIfFalse);

      const infoGain = Math.max(0, currentEntropyBits - expectedPosteriorEntropy);
      const duration = Math.max(0.5, chk.checkDurationMinutes);
      const efficiency = infoGain / duration;

      if (infoGain > 1e-4 && efficiency > bestEfficiency) {
        bestEfficiency = efficiency;
        bestCheck = {
          symptomCode: chk.symptomCode,
          questionAr: chk.questionAr,
          ...(chk.questionFr ? { questionFr: chk.questionFr } : {}),
          expectedInformationGainBits: Number(infoGain.toFixed(4)),
          efficiencyBitsPerMinute: Number(efficiency.toFixed(4)),
        };
      }
    }

    return {
      rankedCauses,
      currentEntropyBits: Number(currentEntropyBits.toFixed(4)),
      nextBestCheck: bestCheck,
    };
  }
}
