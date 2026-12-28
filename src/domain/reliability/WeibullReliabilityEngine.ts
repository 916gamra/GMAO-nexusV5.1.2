/**
 * @file WeibullReliabilityEngine.ts
 * @module domain/reliability/WeibullReliabilityEngine
 * @description
 * Zero-dependency Weibull Reliability Analysis Engine (TypeScript Strict Tier-3).
 * Uses Bernard's Median Ranks with Rank Regression on Y (RRY) to estimate
 * shape (beta), characteristic life (eta), goodness-of-fit (R^2), Gamma-based MTTF,
 * B10 life, engineering failure regime, and conditional failure probability.
 */

export type FailureRegime = 'INFANT_MORTALITY' | 'RANDOM_FAILURE' | 'WEAR_OUT';

export interface WeibullAnalysisResult {
  readonly beta: number; // Shape Parameter (β)
  readonly eta: number; // Scale Parameter / Characteristic Life (η) in hours/days
  readonly rSquared: number; // Statistical goodness of fit (0 to 1)
  readonly mttf: number; // Mean Time To Failure via Gamma function
  readonly b10Life: number; // Life at which 10% of units fail
  readonly regime: FailureRegime; // Engineering failure regime diagnosis
  readonly pmRecommended: boolean; // Whether time-based PM is economically justified
}

export class WeibullReliabilityEngine {
  /** High-precision Lanczos approximation of the Gamma function for MTTF */
  private static gamma(z: number): number {
    if (z < 0.5) {
      return Math.PI / (Math.sin(Math.PI * z) * this.gamma(1 - z));
    }
    const p = [
      676.5203681218851, -1259.1392167224028, 771.32342877765313,
      -176.61502916214059, 12.507343278686905, -0.13857109526572012,
      9.9843695780195716e-6, 1.5056327351493116e-7,
    ];
    let x = 0.99999999999980993;
    const shifted = z - 1;
    for (let i = 0; i < p.length; i++) {
      const coeff = p[i];
      if (coeff !== undefined) {
        x += coeff / (shifted + i + 1);
      }
    }
    const t = shifted + p.length - 0.5;
    return Math.sqrt(2 * Math.PI) * Math.pow(t, shifted + 0.5) * Math.exp(-t) * x;
  }

  /**
   * Fits a 2-parameter Weibull distribution to positive Time-To-Failure observations
   * via Rank Regression on Y (RRY) with Bernard's Median Ranks.
   * Requires at least 3 valid failure times for statistically sound inference.
   */
  public static fit(timesToFailure: readonly number[]): WeibullAnalysisResult | null {
    const valid = timesToFailure.filter((t) => Number.isFinite(t) && t > 0).sort((a, b) => a - b);
    const n = valid.length;
    if (n < 3) return null;

    const xs: number[] = [];
    const ys: number[] = [];
    let sumX = 0;
    let sumY = 0;

    for (let i = 0; i < n; i++) {
      const t = valid[i];
      if (t === undefined) continue;
      // Bernard's median rank approximation: F(t_i) = (i + 1 - 0.3) / (n + 0.4)
      const medianRank = (i + 1 - 0.3) / (n + 0.4);
      const x = Math.log(t);
      const y = Math.log(-Math.log(1 - medianRank));
      xs.push(x);
      ys.push(y);
      sumX += x;
      sumY += y;
    }

    const meanX = sumX / n;
    const meanY = sumY / n;
    let sXX = 0;
    let sYY = 0;
    let sXY = 0;

    for (let i = 0; i < n; i++) {
      const dx = (xs[i] ?? 0) - meanX;
      const dy = (ys[i] ?? 0) - meanY;
      sXX += dx * dx;
      sYY += dy * dy;
      sXY += dx * dy;
    }

    if (sXX <= 1e-12 || sYY <= 1e-12) return null;

    const beta = sXY / sXX;
    if (!Number.isFinite(beta) || beta <= 0) return null;

    const intercept = meanY - beta * meanX;
    const eta = Math.exp(-intercept / beta);
    if (!Number.isFinite(eta) || eta <= 0) return null;

    const rSquared = Math.min(1, Math.max(0, (sXY * sXY) / (sXX * sYY)));
    const mttf = eta * this.gamma(1 + 1 / beta);
    const b10Life = eta * Math.pow(-Math.log(0.9), 1 / beta);

    let regime: FailureRegime = 'RANDOM_FAILURE';
    if (beta < 0.9) regime = 'INFANT_MORTALITY';
    else if (beta > 1.15) regime = 'WEAR_OUT';

    return {
      beta,
      eta,
      rSquared,
      mttf,
      b10Life,
      regime,
      pmRecommended: regime === 'WEAR_OUT' && rSquared >= 0.75,
    };
  }

  /**
   * Computes conditional failure probability over the next `deltaHours`
   * given survival up to `currentAgeHours`.
   */
  public static conditionalFailureProbability(
    beta: number,
    eta: number,
    currentAgeHours: number,
    deltaHours: number
  ): number {
    if (
      !Number.isFinite(beta) ||
      !Number.isFinite(eta) ||
      !Number.isFinite(currentAgeHours) ||
      !Number.isFinite(deltaHours) ||
      beta <= 0 ||
      eta <= 0 ||
      deltaHours <= 0
    ) {
      return 0;
    }
    const age = Math.max(0, currentAgeHours);
    const rNow = Math.exp(-Math.pow(age / eta, beta));
    if (rNow <= 1e-15) return 1;
    const rFuture = Math.exp(-Math.pow((age + deltaHours) / eta, beta));
    return Math.min(1, Math.max(0, 1 - rFuture / rNow));
  }
}
