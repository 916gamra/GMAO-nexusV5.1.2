import { beforeEach, describe, expect, it } from 'vitest';
import {
  ExecutiveOeeAndBusFactorAdapter,
  type IluoPolyvalenceMatrixState,
} from '../../application/services/executive/ExecutiveOeeAndBusFactorAdapter';
import type { IMachine, ITechnician } from '../../types/domain';
import type { PreventiveExecutionRecord } from '../../types/preventive';
import type { ITechnicianHabilitation } from '../../types/complianceGovernance';

describe('ExecutiveOeeAndBusFactorAdapter', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('extracts monthly availability losses exclusively from approved production BT and PM records', () => {
    const machines: IMachine[] = [
      {
        id_machine_registered: 'PRH-01',
        designation: 'Presse Hydraulique 250T',
        asset_class: 'PRODUCTION',
        status: 'En Service',
        cout_arret_horaire: 1200,
      },
      {
        id_machine_registered: 'COMP-01',
        designation: 'Compresseur Air Atelier',
        asset_class: 'SYSTEM_GENERAL',
        status: 'En Service',
      },
      {
        id_machine_registered: 'PRH-OLD',
        designation: 'Ancienne Presse',
        asset_class: 'PRODUCTION',
        status: 'ARCHIVEE',
        is_active: false,
      },
    ];

    const correctiveInterventions = [
      {
        id: 'BT-1',
        code_machine: 'PRH-01',
        date_cloture: '2026-05-10',
        downtimeHours: 4, // 240 min approved
        validation_status: 'APPROVED',
      },
      {
        id: 'BT-PENDING',
        code_machine: 'PRH-01',
        date_cloture: '2026-05-12',
        downtimeHours: 10, // must be ignored under Maker-Checker
        validation_status: 'PENDING_VALIDATION',
      },
      {
        id: 'BT-UTIL',
        code_machine: 'COMP-01',
        date_cloture: '2026-05-15',
        downtimeHours: 5, // SYSTEM_GENERAL must not pollute PRODUCTION availability
        validation_status: 'APPROVED',
      },
    ];

    const preventiveExecutions: PreventiveExecutionRecord[] = [
      {
        id: 'PEXEC-1',
        taskId: 'PM-1',
        machineCode: 'PRH-01',
        executedAt: '2026-05-20T10:00:00Z',
        periodMonth: '2026-05',
        executorName: 'Rachid',
        durationMinutes: 60,
        status: 'ON_TIME',
      },
    ];

    const telemetry = ExecutiveOeeAndBusFactorAdapter.extractMonthlyAvailabilityTelemetry({
      selectedMonth: '2026-05',
      machineScope: 'ALL',
      machines,
      correctiveInterventions,
      preventiveExecutions,
    });

    expect(telemetry.activeProductionMachinesCount).toBe(1);
    expect(telemetry.breakdownMinutesFromBt).toBe(240);
    expect(telemetry.breakdownCountFromBt).toBe(1);
    expect(telemetry.preventiveStopMinutesFromPm).toBe(60);
    expect(telemetry.preventiveCountFromPm).toBe(1);
    expect(telemetry.averageHourlyDowntimeCostMad).toBe(1200);
    expect(telemetry.defaultPlannedMinutes).toBe(10560);
    expect(telemetry.measuredAvailabilityRatio).toBeCloseTo((10560 - 300) / 10560, 4);
  });

  it('persists OEE shift logs computed by OeeSixBigLossesEngine and enforces A * P * Q identity', () => {
    const { record, logs } = ExecutiveOeeAndBusFactorAdapter.saveOeeShiftLog({
      month: '2026-05',
      machineScope: 'PRH-01',
      shiftLabel: 'Poste Matin PRH-01',
      plannedProductionMinutes: 480,
      unplannedBreakdownMinutes: 48,
      setupAndChangeoverMinutes: 32,
      minorStopsMinutes: 20,
      idealCycleTimeMinutesPerUnit: 0.5,
      totalProducedUnits: 720,
      startupRejectUnits: 12,
      inProcessDefectUnits: 8,
      grossMarginPerGoodUnitMad: 15,
    });

    expect(logs).toHaveLength(1);
    expect(ExecutiveOeeAndBusFactorAdapter.loadOeeShiftLogs()).toHaveLength(1);
    expect(record.report.availabilityRatio).toBeCloseTo(400 / 480, 4);
    expect(record.report.oeeRatio).toBeCloseTo(
      record.report.availabilityRatio *
        record.report.performanceRatio *
        record.report.qualityRatio,
      3
    );
    expect(record.report.financialWaterfallMad.totalFinancialLossMad).toBeGreaterThan(0);

    const remaining = ExecutiveOeeAndBusFactorAdapter.deleteOeeShiftLog(record.id);
    expect(remaining).toHaveLength(0);
  });

  it('builds ILUO polyvalence matrix, detects SPOF/Zero-Coverage and pairs Mentor with best Trainee', () => {
    const technicians: ITechnician[] = [
      { id_technician: 'TECH-01', nom: 'Rachid', id_zone: 'Z1', specialite: 'Mécanique' },
      { id_technician: 'TECH-02', nom: 'Youssef', id_zone: 'Z1', specialite: 'Hydraulique' },
      { id_technician: 'TECH-OLD', nom: 'Ancien', is_active: false },
    ];

    const machines: IMachine[] = [
      {
        id_machine_registered: 'PRH-01',
        designation: 'Presse Hydraulique 250T',
        asset_class: 'PRODUCTION',
        status: 'En Service',
        criticite: 'A',
      },
    ];

    const habilitations: ITechnicianHabilitation[] = [
      {
        id: 'HAB-1',
        technicianId: 'TECH-01',
        category: 'ELECTRIQUE',
        code: 'B2V / BR',
        label: 'Habilitation BT',
        issuedDate: '2025-01-01',
        expiryDate: '2028-01-01',
        createdBy: 'Admin',
        createdAt: '2025-01-01T00:00:00Z',
        updatedAt: '2025-01-01T00:00:00Z',
      },
    ];

    const matrixState: IluoPolyvalenceMatrixState = {
      levelsByTech: {
        'TECH-01': { MECA: 4, HYDR: 3, ELEC: 1 },
        'TECH-02': { MECA: 2, HYDR: 3, ELEC: 0 },
      },
      requiredSkillsByMachine: {
        'PRH-01': ['MECA', 'HYDR', 'ELEC'],
      },
      criticalityByMachine: {
        'PRH-01': 'A',
      },
    };

    ExecutiveOeeAndBusFactorAdapter.saveIluoMatrixState(matrixState);
    const loaded = ExecutiveOeeAndBusFactorAdapter.loadIluoMatrixState();
    expect(loaded.levelsByTech['TECH-01']?.MECA).toBe(4);

    const summary = ExecutiveOeeAndBusFactorAdapter.buildPlantPolyvalenceAnalysis({
      technicians,
      machines,
      habilitations,
      matrixState: loaded,
      todayYmdStr: '2026-05-01',
    });

    expect(summary.technicians).toHaveLength(2);
    expect(summary.technicians[0]?.validHabilitationsCount).toBe(1);
    expect(summary.atRiskMachinesCount).toBe(1);
    expect(summary.plantMinimumBusFactor).toBe(0); // ELEC has 0 autonomous techs
    expect(summary.zeroCoverageAlertsCount).toBe(1); // ELEC
    expect(summary.spofAlertsCount).toBe(1); // MECA has Bus Factor 1 < 2 for criticality A
    expect(summary.readyToPairCount).toBe(1); // MECA: TECH-01 (Level 4) -> TECH-02 (Level 2)

    const mecaRec = summary.machineCards[0]?.report.trainingRecommendations.find(
      (r) => r.skillCode === 'MECA'
    );
    expect(mecaRec?.mentorTechnicianId).toBe('TECH-01');
    expect(mecaRec?.traineeTechnicianId).toBe('TECH-02');
  });
});
