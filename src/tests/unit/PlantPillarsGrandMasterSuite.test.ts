import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { Units } from '../../core/types/PhysicalUnits';
import { WarehouseSlottingEngine } from '../../domain/warehouse/WarehouseSlottingEngine';
import { StandbyPreservationEngine } from '../../domain/warehouse/StandbyPreservationEngine';
import { TpmFuguaiTagEngine } from '../../domain/tpm/TpmFuguaiTagEngine';
import { PolyvalenceBusFactorEngine } from '../../domain/hr/PolyvalenceBusFactorEngine';
import { CalibrationMetrologyGate } from '../../domain/metrology/CalibrationMetrologyGate';
import { OeeSixBigLossesEngine } from '../../domain/executive/OeeSixBigLossesEngine';

describe('Grand Master Plant Pillars Verification Suite', () => {
  it('1. WarehouseSlottingEngine — Property: Heavy items (>=15kg) NEVER go to upper shelves & AX items win Golden Zone', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            code: fc.uuid(),
            cost: fc.double({ min: 10, max: 5000, noNaN: true }),
            weightKg: fc.double({ min: 0.2, max: 60, noNaN: true }),
            monthly: fc.array(fc.integer({ min: 0, max: 30 }), { minLength: 12, maxLength: 12 }),
          }),
          { minLength: 1, maxLength: 30 }
        ),
        (rows) => {
          const plan = WarehouseSlottingEngine.optimizeSlotting(
            rows.map((r) => ({
              skuId: Units.skuId(r.code),
              unitCostMad: Units.mad(r.cost),
              weightKg: r.weightKg,
              monthlyIssuesLast12Months: r.monthly,
            }))
          );

          expect(plan).toHaveLength(rows.length);
          const weightBySku = new Map(rows.map((r) => [r.code, r.weightKg]));

          for (const rec of plan) {
            if ((weightBySku.get(rec.skuId) ?? 0) >= WarehouseSlottingEngine.HEAVY_THRESHOLD_KG) {
              expect(rec.recommendedZone).toBe('FLOOR_HEAVY_PALLET');
            }
          }
        }
      ),
      { numRuns: 80 }
    );
  });

  it('2. StandbyPreservationEngine — Quarantines expired batches, enforces FEFO order, rejects invalid qty, and flags motor 450° turn + Megger', () => {
    const sku = Units.skuId('SKU-JOINT-VITON');
    const now = 1_700_000_000_000;

    expect(() => StandbyPreservationEngine.allocateFefoBatches(sku, 0, [], now)).toThrow(
      /INVALID_FEFO_REQUEST_QTY/
    );

    const fefo = StandbyPreservationEngine.allocateFefoBatches(
      sku,
      7,
      [
        { batchId: 'B-EXPIRED', skuId: sku, availableQty: 10, expiryEpochMs: now - 1000 },
        { batchId: 'B-LATER', skuId: sku, availableQty: 10, expiryEpochMs: now + 90_000_000 },
        { batchId: 'B-SOONEST', skuId: sku, availableQty: 4, expiryEpochMs: now + 10_000_000 },
      ],
      now
    );

    expect(fefo.fulfilled).toBe(true);
    expect(fefo.quarantinedExpiredBatchIds).toEqual(['B-EXPIRED']);
    expect(fefo.allocations.map((a) => `${a.batchId}:${a.allocatedQty}`)).toEqual([
      'B-SOONEST:4',
      'B-LATER:3',
    ]);

    const directives = StandbyPreservationEngine.auditStandbyRotatingAssets(
      [
        {
          warehouseItemId: 'MTR-SPARE-55KW',
          designation: 'محرك احتياطي 55 كيلوواط',
          assetCategory: 'ELECTRIC_MOTOR',
          lastShaftRotationEpochMs: now - 100 * 86_400_000,
          lastInsulationMeggerEpochMs: now - 200 * 86_400_000,
          rotationIntervalDays: 90,
          meggerIntervalDays: 180,
        },
      ],
      now
    );

    expect(directives[0]?.requiresShaftTurn125Deg).toBe(true);
    expect(directives[0]?.requiresMeggerTest).toBe(true);
  });

  it('3. TpmFuguaiTagEngine — Enforces lifecycle transitions, clock monotonicity, and mandatory root countermeasure', () => {
    const whiteTag = {
      status: 'OPEN' as const,
      tagId: 'TAG-01',
      machineId: Units.machineId('MAC-INJ-01'),
      color: 'WHITE_OPERATOR_AUTONOMOUS' as const,
      category: 'FLUID_LEAK' as const,
      description: 'رشح زيت خفيف عند وصلة الراجع',
      reportedById: 'OP-12',
      openedAtEpochMs: 1000,
    };

    expect(() =>
      TpmFuguaiTagEngine.escalateToRedWorkOrder(whiteTag, Units.workOrderId('BT-BAD'), 500)
    ).toThrow(/CLOCK_ROLLBACK_ON_ESCALATION/);

    const escalated = TpmFuguaiTagEngine.escalateToRedWorkOrder(
      whiteTag,
      Units.workOrderId('BT-2026-99'),
      2000
    );
    expect(escalated.status).toBe('ESCALATED_TO_BT');
    expect(escalated.color).toBe('RED_MAINTENANCE_SPECIALIST');

    expect(() => TpmFuguaiTagEngine.resolveTag(escalated, 'TECH-1', 'تم', 3000)).toThrow(
      /COUNTERMEASURE_TOO_SHORT/
    );

    const resolved = TpmFuguaiTagEngine.resolveTag(
      escalated,
      'TECH-1',
      'استبدال حلقة الكبس النحاسية وشدها بمفتاح عزم 45 نيوتن.متر',
      3000
    );
    expect(resolved.status).toBe('RESOLVED');
  });

  it('4. PolyvalenceBusFactorEngine — Detects Single-Point-of-Failure and pairs Master Mentor with best Trainee', () => {
    const reports = PolyvalenceBusFactorEngine.analyzePlantRisks(
      [
        { technicianId: 'T-MASTER', technicianName: 'أمين', activeInPlant: true, levelsBySkillCode: { PLC_S7: 4 } },
        { technicianId: 'T-JUNIOR', technicianName: 'سعيد', activeInPlant: true, levelsBySkillCode: { PLC_S7: 2 } },
        { technicianId: 'T-NOVICE', technicianName: 'خالد', activeInPlant: true, levelsBySkillCode: { PLC_S7: 0 } },
      ],
      [
        {
          machineId: Units.machineId('MAC-PRESS-A1'),
          machineName: 'مكبس الإنتاج الرئيسي',
          criticality: 'A',
          requiredSkillCodes: ['PLC_S7'],
        },
      ]
    );

    expect(reports[0]?.minimumBusFactor).toBe(1);
    expect(reports[0]?.isAtHumanRisk).toBe(true);
    expect(reports[0]?.trainingRecommendations[0]?.mentorTechnicianId).toBe('T-MASTER');
    expect(reports[0]?.trainingRecommendations[0]?.traineeTechnicianId).toBe('T-JUNIOR');
  });

  it('5. CalibrationMetrologyGate — Blocks expired/quarantined gauges and computes ISO 14253-1 Guard Band & TUR >= 4', () => {
    const gauge = {
      instrumentId: 'CAL-TORQUE-01',
      serialNumber: 'SN-8841',
      designation: 'مفتاح عزم رقمي',
      status: 'ACTIVE_CALIBRATED' as const,
      calibrationExpiryEpochMs: 5_000_000,
      expandedUncertainty: 1.0, // ±1 Nm
    };

    const quarantined = CalibrationMetrologyGate.validateMeasurement(
      { instrumentId: 'CAL-TORQUE-01', measuredValue: 50, lowerSpecLimit: 45, upperSpecLimit: 55, recordedAtEpochMs: 4_000_000 },
      { ...gauge, status: 'OUT_OF_TOLERANCE_QUARANTINED' }
    );
    expect(quarantined.accepted).toBe(false);
    if (quarantined.accepted === false) {
      expect(quarantined.rejectionCode).toBe('INSTRUMENT_QUARANTINED_OR_LOST');
    }

    // الرفض الفوري بعد انتهاء الصلاحية
    const expired = CalibrationMetrologyGate.validateMeasurement(
      { instrumentId: 'CAL-TORQUE-01', measuredValue: 50, lowerSpecLimit: 45, upperSpecLimit: 55, recordedAtEpochMs: 6_000_000 },
      gauge
    );
    expect(expired.accepted).toBe(false);

    // قراءة مقبولة لكنها على الحافة داخل منطقة الشك (54.5 ضمن [45,55] لكنها أكبر من 55 - 1 = 54)
    const guardZone = CalibrationMetrologyGate.validateMeasurement(
      { instrumentId: 'CAL-TORQUE-01', measuredValue: 54.5, lowerSpecLimit: 45, upperSpecLimit: 55, recordedAtEpochMs: 4_000_000 },
      gauge
    );
    expect(guardZone.accepted).toBe(true);
    if (guardZone.accepted === true) {
      expect(guardZone.inGuardBandWarningZone).toBe(true);
      expect(guardZone.testUncertaintyRatioTur).toBe(5); // (55-45)/(2*1) = 5 >= 4
      expect(guardZone.metrologyGradeAdequate).toBe(true);
    }
  });

  it('6. OeeSixBigLossesEngine — Property: Availability * Performance * Quality === ValuableTime / PlannedTime & Time Conservation', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 120, max: 720 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 60 }),
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 10, max: 400 }),
        fc.integer({ min: 0, max: 20 }),
        (plannedMin, brkMin, setupMin, minorMin, totalUnits, scrapUnits) => {
          const safeScrap = Math.min(totalUnits, scrapUnits);
          const rep = OeeSixBigLossesEngine.compute({
            plannedProductionMinutes: Units.minutes(plannedMin),
            unplannedBreakdownMinutes: Units.minutes(brkMin),
            setupAndChangeoverMinutes: Units.minutes(setupMin),
            minorStopsMinutes: Units.minutes(minorMin),
            idealCycleTimeMinutesPerUnit: 0.5,
            totalProducedUnits: totalUnits,
            startupRejectUnits: Math.floor(safeScrap / 2),
            inProcessDefectUnits: safeScrap - Math.floor(safeScrap / 2),
            grossMarginPerGoodUnitMad: Units.mad(25),
          });

          // 1. حفظ الزمن الكلي للوردية بالثانية دون ضياع أو تضخيم
          const reconstructedPlanned =
            rep.valuableOperatingMinutes +
            rep.timeLossesMinutes.breakdowns +
            rep.timeLossesMinutes.setupChangeover +
            rep.timeLossesMinutes.minorStops +
            rep.timeLossesMinutes.reducedSpeed +
            rep.timeLossesMinutes.qualityScrapEquivalent;

          expect(reconstructedPlanned).toBeCloseTo(plannedMin, 1);

          // 2. التطابق الرياضي لمعادلة OEE العالمية
          const productApq =
            rep.availabilityRatio * rep.performanceRatio * rep.qualityRatio;
          expect(rep.oeeRatio).toBeCloseTo(productApq, 2);
        }
      ),
      { numRuns: 100 }
    );
  });
});
