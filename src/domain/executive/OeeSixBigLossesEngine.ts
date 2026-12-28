import { type Minutes, type MoneyMAD, Units } from '../../core/types/PhysicalUnits';

export interface OeeShiftInput {
  readonly plannedProductionMinutes: Minutes;   // وقت الوردية المخطط بعد طرح الاستراحات المجدولة
  readonly unplannedBreakdownMinutes: Minutes;  // الخسارة 1: الأعطال المفاجئة
  readonly setupAndChangeoverMinutes: Minutes;  // الخسارة 2: تبديل القوالب والضبط (SMED)
  readonly minorStopsMinutes: Minutes;          // الخسارة 3: التوقفات الصغرى (< 5 دقائق)
  readonly idealCycleTimeMinutesPerUnit: number;// الزمن المثالي لإنتاج القطعة الواحدة بالدقائق
  readonly totalProducedUnits: number;          // إجمالي القطع المنتجة في الوردية
  readonly startupRejectUnits: number;          // الخسارة 5: تالف بدء التشغيل والتسخين
  readonly inProcessDefectUnits: number;        // الخسارة 6: تالف أثناء الإنتاج المستقر
  readonly grossMarginPerGoodUnitMad: MoneyMAD; // الربح الحدي لكل قطعة سليمة لتسعير الخسائر بالدرهم
}

export interface SixBigLossesFinancialBreakdown {
  readonly loss1BreakdownsMad: number;
  readonly loss2SetupChangeoverMad: number;
  readonly loss3MinorStopsMad: number;
  readonly loss4ReducedSpeedMad: number;
  readonly loss5StartupRejectsMad: number;
  readonly loss6ProcessDefectsMad: number;
  readonly totalFinancialLossMad: number;
}

export interface OeeExecutiveReport {
  readonly availabilityRatio: number;
  readonly performanceRatio: number;
  readonly qualityRatio: number;
  readonly oeeRatio: number;
  readonly valuableOperatingMinutes: number;
  readonly timeLossesMinutes: {
    readonly breakdowns: number;
    readonly setupChangeover: number;
    readonly minorStops: number;
    readonly reducedSpeed: number;
    readonly qualityScrapEquivalent: number;
  };
  readonly financialWaterfallMad: SixBigLossesFinancialBreakdown;
}

export class OeeSixBigLossesEngine {
  public static compute(input: OeeShiftInput): OeeExecutiveReport {
    if (input.plannedProductionMinutes <= 0 || input.idealCycleTimeMinutesPerUnit <= 0) {
      throw new Error('INVALID_OEE_BASELINE_PARAMETERS');
    }

    const planned = Number(input.plannedProductionMinutes);
    const loss1 = Math.min(planned, Number(input.unplannedBreakdownMinutes));
    const loss2 = Math.min(planned - loss1, Number(input.setupAndChangeoverMinutes));

    // وقت التشغيل الفعلي (Run Time)
    const runTime = Math.max(0, planned - loss1 - loss2);

    // الوقت الصافي النظري للإنتاج الكلي بالسرعة المثالية
    const idealTimeForAllUnits = Math.max(0, input.totalProducedUnits) * input.idealCycleTimeMinutesPerUnit;

    // مجموع خسائر الأداء (توقفات صغرى + بطء السرعة)
    const totalPerformanceLossMin = Math.max(0, runTime - idealTimeForAllUnits);
    const loss3 = Math.min(totalPerformanceLossMin, Number(input.minorStopsMinutes));
    const loss4ReducedSpeed = Math.max(0, totalPerformanceLossMin - loss3);

    const netRunTime = Math.min(runTime, idealTimeForAllUnits);

    const totalDefects = Math.min(
      Math.max(0, input.totalProducedUnits),
      Math.max(0, input.startupRejectUnits) + Math.max(0, input.inProcessDefectUnits)
    );
    const goodUnits = Math.max(0, input.totalProducedUnits - totalDefects);
    const valuableOperatingMinutes = Math.min(
      netRunTime,
      goodUnits * input.idealCycleTimeMinutesPerUnit
    );
    const qualityLossMin = Math.max(0, netRunTime - valuableOperatingMinutes);

    const availability = planned > 0 ? runTime / planned : 0;
    const performance = runTime > 0 ? netRunTime / runTime : 0;
    const quality = netRunTime > 0 ? valuableOperatingMinutes / netRunTime : 0;
    const oee = planned > 0 ? valuableOperatingMinutes / planned : 0;

    // القيمة المالية لكل دقيقة إنتاج مثالية ضائعة
    const valuePerIdealMinute =
      Number(input.grossMarginPerGoodUnitMad) / input.idealCycleTimeMinutesPerUnit;

    const l1Mad = Number(Units.scaleMoney(Units.mad(valuePerIdealMinute), loss1).toFixed(2));
    const l2Mad = Number(Units.scaleMoney(Units.mad(valuePerIdealMinute), loss2).toFixed(2));
    const l3Mad = Number(Units.scaleMoney(Units.mad(valuePerIdealMinute), loss3).toFixed(2));
    const l4Mad = Number(
      Units.scaleMoney(Units.mad(valuePerIdealMinute), loss4ReducedSpeed).toFixed(2)
    );
    const l5Mad = Number(
      (Math.max(0, input.startupRejectUnits) * Number(input.grossMarginPerGoodUnitMad)).toFixed(2)
    );
    const l6Mad = Number(
      (Math.max(0, input.inProcessDefectUnits) * Number(input.grossMarginPerGoodUnitMad)).toFixed(2)
    );

    const totalFinancialLossMad = Number((l1Mad + l2Mad + l3Mad + l4Mad + l5Mad + l6Mad).toFixed(2));

    return {
      availabilityRatio: Number(availability.toFixed(4)),
      performanceRatio: Number(performance.toFixed(4)),
      qualityRatio: Number(quality.toFixed(4)),
      oeeRatio: Number(oee.toFixed(4)),
      valuableOperatingMinutes: Number(valuableOperatingMinutes.toFixed(2)),
      timeLossesMinutes: {
        breakdowns: Number(loss1.toFixed(2)),
        setupChangeover: Number(loss2.toFixed(2)),
        minorStops: Number(loss3.toFixed(2)),
        reducedSpeed: Number(loss4ReducedSpeed.toFixed(2)),
        qualityScrapEquivalent: Number(qualityLossMin.toFixed(2)),
      },
      financialWaterfallMad: {
        loss1BreakdownsMad: l1Mad,
        loss2SetupChangeoverMad: l2Mad,
        loss3MinorStopsMad: l3Mad,
        loss4ReducedSpeedMad: l4Mad,
        loss5StartupRejectsMad: l5Mad,
        loss6ProcessDefectsMad: l6Mad,
        totalFinancialLossMad,
      },
    };
  }
}
