import { type MoneyMAD, type SkuId } from '../../core/types/PhysicalUnits';

export type AbcClass = 'A' | 'B' | 'C';
export type XyzClass = 'X' | 'Y' | 'Z';
export type ErgonomicShelfZone =
  | 'GOLDEN_WAIST_NEAR_DOOR' // أقرب لباب الورشة + ارتفاع الخصر (للقطع السريعة AX/AY/BX)
  | 'FLOOR_HEAVY_PALLET'     // مستوى الأرض للقطع الثقيلة (>= 15 كجم) حماية للعمود الفقري
  | 'MIDDLE_AISLE_STANDARD'  // الممرات المتوسطة
  | 'UPPER_OR_DEEP_ARCHIVE'; // الرفوف العلوية أو العميقة للقطع النادرة الخفيفة (CZ)

export interface SkuSlottingProfile {
  readonly skuId: SkuId;
  readonly unitCostMad: MoneyMAD;
  readonly weightKg: number;
  readonly monthlyIssuesLast12Months: readonly number[]; // سحوبات آخر 12 شهراً
}

export interface SlottingRecommendation {
  readonly skuId: SkuId;
  readonly abcClass: AbcClass;
  readonly xyzClass: XyzClass;
  readonly matrixCode: `${AbcClass}${XyzClass}`;
  readonly annualConsumptionValueMad: number;
  readonly totalPickFrequency: number;
  readonly demandCoefficientOfVariation: number;
  readonly recommendedZone: ErgonomicShelfZone;
  readonly travelPriorityRank: number;
}

export class WarehouseSlottingEngine {
  public static readonly HEAVY_THRESHOLD_KG = 15.0;

  private static computeMeanAndCv(samples: readonly number[]): {
    readonly sum: number;
    readonly cv: number;
  } {
    const n = samples.length;
    if (n === 0) return { sum: 0, cv: Number.POSITIVE_INFINITY };

    let sum = 0;
    for (const val of samples) {
      sum += Math.max(0, val);
    }
    const mean = sum / n;
    if (mean <= 1e-9) return { sum: 0, cv: Number.POSITIVE_INFINITY };

    let varianceSum = 0;
    for (const val of samples) {
      const diff = Math.max(0, val) - mean;
      varianceSum += diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / n);
    return { sum, cv: stdDev / mean };
  }

  private static assignErgonomicZone(
    weightKg: number,
    abc: AbcClass,
    xyz: XyzClass
  ): ErgonomicShelfZone {
    if (weightKg >= this.HEAVY_THRESHOLD_KG) {
      return 'FLOOR_HEAVY_PALLET';
    }
    if ((abc === 'A' && (xyz === 'X' || xyz === 'Y')) || (abc === 'B' && xyz === 'X')) {
      return 'GOLDEN_WAIST_NEAR_DOOR';
    }
    if (abc === 'C' && xyz === 'Z') {
      return 'UPPER_OR_DEEP_ARCHIVE';
    }
    return 'MIDDLE_AISLE_STANDARD';
  }

  public static optimizeSlotting(
    catalog: readonly SkuSlottingProfile[]
  ): readonly SlottingRecommendation[] {
    if (catalog.length === 0) return [];

    // 1. حساب القيمة الاستهلاكية السنوية ومعامل التذبذب CV لكل قطعة
    const intermediate = catalog.map((item) => {
      const { sum, cv } = this.computeMeanAndCv(item.monthlyIssuesLast12Months);
      const annualValue = sum * Math.max(0, item.unitCostMad);

      let xyz: XyzClass = 'Z';
      if (sum > 0 && cv <= 0.5) xyz = 'X';
      else if (sum > 0 && cv <= 1.0) xyz = 'Y';

      return {
        item,
        totalPicks: sum,
        cv: Number.isFinite(cv) ? Number(cv.toFixed(4)) : 99.9999,
        annualValue,
        xyz,
      };
    });

    // 2. ترتيب تنازلي حسب القيمة المالية السنوية لتصنيف باريتو ABC
    const sortedByValue = [...intermediate].sort((a, b) => b.annualValue - a.annualValue);
    const grandTotalValue = sortedByValue.reduce((acc, x) => acc + x.annualValue, 0);

    let cumulativeValue = 0;
    const classified = sortedByValue.map((entry) => {
      cumulativeValue += entry.annualValue;
      const ratio = grandTotalValue > 0 ? cumulativeValue / grandTotalValue : 1;

      let abc: AbcClass = 'C';
      if (grandTotalValue > 0) {
        if (ratio <= 0.8 || cumulativeValue === entry.annualValue) abc = 'A';
        else if (ratio <= 0.95) abc = 'B';
      }

      // 3. التخصيص الإرغونومي الصارم (السلامة أولاً ثم سرعة السحب)
      const zone = this.assignErgonomicZone(entry.item.weightKg, abc, entry.xyz);

      return { ...entry, abc, zone };
    });

    // 4. ترتيب مسار السير الأقصر حسب وتيرة السحب الميداني الفعلي
    classified.sort((a, b) => b.totalPicks - a.totalPicks || b.annualValue - a.annualValue);

    return classified.map((c, idx) => ({
      skuId: c.item.skuId,
      abcClass: c.abc,
      xyzClass: c.xyz,
      matrixCode: `${c.abc}${c.xyz}`,
      annualConsumptionValueMad: Number(c.annualValue.toFixed(2)),
      totalPickFrequency: c.totalPicks,
      demandCoefficientOfVariation: c.cv,
      recommendedZone: c.zone,
      travelPriorityRank: idx + 1,
    }));
  }
}
