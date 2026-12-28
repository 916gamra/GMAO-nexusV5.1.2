export interface MeasuringInstrument {
  readonly instrumentId: string;
  readonly serialNumber: string;
  readonly designation: string;
  readonly status: 'ACTIVE_CALIBRATED' | 'OUT_OF_TOLERANCE_QUARANTINED' | 'LOST';
  readonly calibrationExpiryEpochMs: number;
  readonly expandedUncertainty: number; // عدم اليقين الموسع ±U بنفس وحدة القياس
}

export interface MeasurementSubmission {
  readonly instrumentId: string;
  readonly measuredValue: number;
  readonly lowerSpecLimit: number; // LSL
  readonly upperSpecLimit: number; // USL
  readonly recordedAtEpochMs: number;
}

export type MetrologyGateVerdict =
  | {
      readonly accepted: false;
      readonly rejectionCode:
        | 'INSTRUMENT_NOT_FOUND'
        | 'INSTRUMENT_QUARANTINED_OR_LOST'
        | 'CALIBRATION_EXPIRED'
        | 'INVALID_SPEC_LIMITS';
      readonly reasonAr: string;
    }
  | {
      readonly accepted: true;
      readonly withinToleranceBand: boolean;
      readonly inGuardBandWarningZone: boolean; // منطقة الشك قرب الحدود بسبب ±U (ISO 14253-1)
      readonly testUncertaintyRatioTur: number;
      readonly metrologyGradeAdequate: boolean; // TUR >= 4.0
    };

export class CalibrationMetrologyGate {
  public static validateMeasurement(
    submission: MeasurementSubmission,
    instrument: MeasuringInstrument | undefined
  ): MetrologyGateVerdict {
    if (!instrument) {
      return {
        accepted: false,
        rejectionCode: 'INSTRUMENT_NOT_FOUND',
        reasonAr: 'جهاز القياس غير مسجل في سجل المترولوجيا المعتمد.',
      };
    }

    if (instrument.status !== 'ACTIVE_CALIBRATED') {
      return {
        accepted: false,
        rejectionCode: 'INSTRUMENT_QUARANTINED_OR_LOST',
        reasonAr: `الجهاز (${instrument.serialNumber}) محجور مترولوجياً ولا يُسمح بالقياس به.`,
      };
    }

    if (submission.recordedAtEpochMs > instrument.calibrationExpiryEpochMs) {
      return {
        accepted: false,
        rejectionCode: 'CALIBRATION_EXPIRED',
        reasonAr: `انتهت شهادة معايرة الجهاز (${instrument.serialNumber})؛ القراءة مرفوضة قانونياً.`,
      };
    }

    const toleranceSpan = submission.upperSpecLimit - submission.lowerSpecLimit;
    if (toleranceSpan <= 0 || instrument.expandedUncertainty < 0) {
      return {
        accepted: false,
        rejectionCode: 'INVALID_SPEC_LIMITS',
        reasonAr: 'حدود القبول الهندسية (USL / LSL) غير صالحة رياضياً.',
      };
    }

    const u = instrument.expandedUncertainty;
    const val = submission.measuredValue;

    const withinToleranceBand =
      val >= submission.lowerSpecLimit && val <= submission.upperSpecLimit;

    // فحص نطاق الحراسة ISO 14253-1: القراءة داخل الحدود لكنها قريبة من الحافة بأقل من هامش عدم اليقين ±U
    const strictlyInsideGuardBand =
      val >= submission.lowerSpecLimit + u && val <= submission.upperSpecLimit - u;

    const inGuardBandWarningZone = withinToleranceBand && !strictlyInsideGuardBand;

    // نسبة دقة القياس TUR = (USL - LSL) / (2 * U)
    const tur = u > 1e-12 ? toleranceSpan / (2 * u) : 9999;

    return {
      accepted: true,
      withinToleranceBand,
      inGuardBandWarningZone,
      testUncertaintyRatioTur: Number(tur.toFixed(2)),
      metrologyGradeAdequate: tur >= 4.0,
    };
  }
}
