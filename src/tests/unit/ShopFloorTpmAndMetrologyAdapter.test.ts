import { beforeEach, describe, expect, it } from 'vitest';
import {
  computeShopFloorTpmKpis,
  ShopFloorTpmAndMetrologyAdapter,
} from '../../application/services/workshop/ShopFloorTpmAndMetrologyAdapter';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';

describe('ShopFloorTpmAndMetrologyAdapter', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('starts strictly empty on clean factory storage with zero fake Fuguai or metrology items', () => {
    const tags = ShopFloorTpmAndMetrologyAdapter.loadFuguaiTags();
    const instruments = ShopFloorTpmAndMetrologyAdapter.loadInstruments();
    const measurements = ShopFloorTpmAndMetrologyAdapter.loadMeasurements();
    const kpis = computeShopFloorTpmKpis(tags, instruments, measurements, 1_700_000_000_000);

    expect(tags).toHaveLength(0);
    expect(instruments).toHaveLength(0);
    expect(measurements).toHaveLength(0);
    expect(kpis.openTagsCount).toBe(0);
    expect(kpis.totalGaugesCount).toBe(0);
    expect(kpis.totalMeasurementsCount).toBe(0);
  });

  it('enforces TPM Fuguai lifecycle: create -> rollback block -> escalate to Red BT -> short countermeasure error -> resolve', () => {
    const opened = ShopFloorTpmAndMetrologyAdapter.createFuguaiTag({
      machineId: 'MAC-INJ-01',
      color: 'WHITE_OPERATOR_AUTONOMOUS',
      category: 'FLUID_LEAK',
      description: 'Suintement huile bloc distributeur',
      reportedById: 'Opérateur Ali',
      nowEpochMs: 1_700_000_000_000,
    });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const tagId = opened.tag.tagId;
    expect(opened.tag.status).toBe('OPEN');
    expect(opened.tag.color).toBe('WHITE_OPERATOR_AUTONOMOUS');

    // Clock rollback must fail cleanly
    const rollbackRes = ShopFloorTpmAndMetrologyAdapter.escalateFuguaiTagToRedBt({
      tagId,
      linkedWorkOrderId: 'BT-2026-101',
      nowEpochMs: 1_699_999_999_000,
    });
    expect(rollbackRes.ok).toBe(false);

    // Valid escalation transitions OPEN white tag -> ESCALATED_TO_BT red tag
    const escalated = ShopFloorTpmAndMetrologyAdapter.escalateFuguaiTagToRedBt({
      tagId,
      linkedWorkOrderId: 'BT-2026-101',
      nowEpochMs: 1_700_000_060_000,
    });
    expect(escalated.ok).toBe(true);
    if (!escalated.ok) return;
    expect(escalated.tag.status).toBe('ESCALATED_TO_BT');
    expect(escalated.tag.color).toBe('RED_MAINTENANCE_SPECIALIST');

    // Countermeasure < 5 chars must be rejected
    const tooShort = ShopFloorTpmAndMetrologyAdapter.resolveFuguaiTag({
      tagId,
      resolvedById: 'Tech Karim',
      rootCountermeasure: 'OK',
      nowEpochMs: 1_700_000_120_000,
    });
    expect(tooShort.ok).toBe(false);
    if ('error' in tooShort) {
      expect(tooShort.error).toContain('5 caractères');
    }

    // Valid resolution persists to storage
    const resolved = ShopFloorTpmAndMetrologyAdapter.resolveFuguaiTag({
      tagId,
      resolvedById: 'Tech Karim',
      rootCountermeasure: 'Remplacement joint torique Viton + serrage 42 Nm',
      nowEpochMs: 1_700_000_180_000,
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.tag.status).toBe('RESOLVED');

    const persisted = storageService.getItem(STORAGE_KEYS.TPM_FUGUAI_TAGS, []);
    expect(persisted).toHaveLength(1);
    expect((persisted[0] as { status: string }).status).toBe('RESOLVED');
  });

  it('enforces CalibrationMetrologyGate: rejects expired/quarantined instruments and flags ISO 14253-1 guard band & TUR', () => {
    const now = 1_750_000_000_000;
    const activeSave = ShopFloorTpmAndMetrologyAdapter.saveInstrument({
      serialNumber: 'CAL-TORQ-88',
      designation: 'Clé dynamométrique digitale 10-100 Nm',
      unit: 'Nm',
      status: 'ACTIVE_CALIBRATED',
      calibrationExpiryEpochMs: now + 30 * 86_400_000,
      expandedUncertainty: 0.5,
    });
    expect(activeSave.ok).toBe(true);
    if (!activeSave.ok) return;

    const expiredSave = ShopFloorTpmAndMetrologyAdapter.saveInstrument({
      serialNumber: 'MIC-EXP-09',
      designation: 'Micromètre extérieur 0-25 mm',
      unit: 'mm',
      status: 'ACTIVE_CALIBRATED',
      calibrationExpiryEpochMs: now - 86_400_000,
      expandedUncertainty: 0.005,
    });
    expect(expiredSave.ok).toBe(true);
    if (!expiredSave.ok) return;

    // Expired instrument measurement must be logged as REJECTED (CALIBRATION_EXPIRED)
    const expiredCheck = ShopFloorTpmAndMetrologyAdapter.evaluateAndRecordMeasurement({
      instrumentId: expiredSave.instrument.instrumentId,
      measuredValue: 12.0,
      lowerSpecLimit: 11.95,
      upperSpecLimit: 12.05,
      operatorName: 'Atelier Méca',
      recordedAtEpochMs: now,
    });
    expect(expiredCheck.ok).toBe(true);
    if (!expiredCheck.ok) return;
    expect(expiredCheck.record.verdict.accepted).toBe(false);
    if ('rejectionCode' in expiredCheck.record.verdict) {
      expect(expiredCheck.record.verdict.rejectionCode).toBe('CALIBRATION_EXPIRED');
    }

    // Active instrument near upper boundary (54.7 in [45, 55] with ±0.5) => guard band warning + TUR = 10 >= 4
    const guardCheck = ShopFloorTpmAndMetrologyAdapter.evaluateAndRecordMeasurement({
      instrumentId: activeSave.instrument.instrumentId,
      measuredValue: 54.7,
      lowerSpecLimit: 45,
      upperSpecLimit: 55,
      machineCode: 'MAC-INJ-01',
      workOrderId: 'BT-2026-101',
      operatorName: 'Atelier Méca',
      recordedAtEpochMs: now,
    });
    expect(guardCheck.ok).toBe(true);
    if (!guardCheck.ok) return;
    expect(guardCheck.record.verdict.accepted).toBe(true);
    if (guardCheck.record.verdict.accepted) {
      expect(guardCheck.record.verdict.withinToleranceBand).toBe(true);
      expect(guardCheck.record.verdict.inGuardBandWarningZone).toBe(true);
      expect(guardCheck.record.verdict.testUncertaintyRatioTur).toBe(10);
      expect(guardCheck.record.verdict.metrologyGradeAdequate).toBe(true);
    }

    const kpis = computeShopFloorTpmKpis(
      [],
      ShopFloorTpmAndMetrologyAdapter.loadInstruments(),
      ShopFloorTpmAndMetrologyAdapter.loadMeasurements(),
      now
    );
    expect(kpis.activeValidGaugesCount).toBe(1);
    expect(kpis.blockedOrExpiredGaugesCount).toBe(1);
    expect(kpis.acceptedMeasurementsCount).toBe(1);
    expect(kpis.rejectedMeasurementsCount).toBe(1);
    expect(kpis.guardBandWarningsCount).toBe(1);
  });
});
