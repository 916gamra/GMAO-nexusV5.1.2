import * as XLSX from 'xlsx';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { SecurityService } from '../../core/security/SecurityService';
import { storageService } from '../../utils/storageService';
import { PENDING_DELETED_IDS_KEY } from '../../store/slices/storeBootstrapSlice';
import { FinanceRepo } from '../../application/repositories/FinanceRepo';
import { PermissionError } from '../../core/errors/ApplicationError';
import { FinancialCalculationService } from '../../application/services/FinancialCalculationService';
import {
  MonthlyReportCalculationService,
  isExcludedCancelledOrSkippedRecord,
} from '../../application/services/MonthlyReportCalculationService';
import { buildShiftOrWeeklyReport } from '../../application/services/ShiftWeeklyReportEngine';
import { ShopFloorTpmAndMetrologyAdapter } from '../../application/services/workshop/ShopFloorTpmAndMetrologyAdapter';
import { ExecutiveOeeAndBusFactorAdapter } from '../../application/services/executive/ExecutiveOeeAndBusFactorAdapter';
import {
  canRoleMutateEntity,
  sanitizeBulkStateForRole,
} from '../../core/security/serverRbacPolicy';
import {
  sanitizeCsvCell,
  sanitizeSpreadsheetCell,
} from '../../utils/spreadsheetSanitize';
import { performanceService } from '../../services/performanceService';
import { runUnifiedImportPipeline } from '../../services/import/unifiedImportPipeline';
import { parseTypeAExcelWorkbook } from '../../services/import/typeAExcelBridge';
import { Units } from '../../core/types/PhysicalUnits';

function setSignedSession(role: string, userId = 'U-G5', name = 'G5 Actor') {
  SecurityService.saveSessionSecure('gmao_session_v2', {
    payload: {
      userId,
      id: userId,
      username: userId.toLowerCase(),
      nom: name,
      name,
      role,
    },
  });
}

function clearSignedSession() {
  sessionStorage.clear();
  localStorage.removeItem('gmao_active_user');
}

describe('G5 — Grand Master Hardening: Finance, Plant Pillars, Compliance/Ops, RBAC & Ingestion', () => {

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
    useGmaoStore.setState({
      machines: [
        {
          id: 'M-ACT',
          id_machine_registered: 'M-ACT',
          code: 'M-ACT',
          designation: 'Presse Active G5',
          status: 'ACTIVE',
          id_zone_default: 'Z1',
          asset_class: 'PRODUCTION',
        } as any,
        {
          id: 'M-ARC',
          id_machine_registered: 'M-ARC',
          code: 'M-ARC',
          designation: 'Presse Archivée G5',
          status: 'ARCHIVEE',
          is_active: false,
          id_zone_default: 'Z1',
          asset_class: 'PRODUCTION',
        } as any,
      ],
      regulatoryControls: [],
      supplierContracts: [],
      technicianHabilitations: [],
      atelierNotes: [],
      shiftHandovers: [],
      plantLayout2D: { positions: {} },
      machineDocuments: [],
      auditEvents: [],
    });
  });

  afterEach(() => {
    clearSignedSession();
  });

  // =========================================================================
  // G5-01: complianceGovernanceSlice RBAC, invariants, reserveId & tombstones
  // =========================================================================
  describe('G5-01 — complianceGovernanceSlice RBAC, invariants, archived-machine guards & tombstones', () => {
    it('blocks VIEWER, TECHNICIEN, OPERATEUR, and RESPONSABLE_MAGASIN from mutating compliance registries', () => {
      for (const role of ['VIEWER', 'TECHNICIEN', 'OPERATEUR', 'RESPONSABLE_MAGASIN']) {
        setSignedSession(role, `U-${role}`);
        const st = useGmaoStore.getState();

        expect(
          st.handleAddRegulatoryControl({
            title: 'VGP Pont Roulant',
            controlType: 'VGP_LEVAGE',
            machineCode: 'M-ACT',
            organism: 'Apave',
            periodicityMonths: 12,
            lastControlDate: '2026-01-10',
            result: 'CONFORME',
          })
        ).toBeNull();

        expect(
          st.handleAddSupplierContract({
            supplierName: 'Fournisseur Test',
            category: 'SOUS_TRAITANT',
            contractType: 'ASTREINTE_SLA',
            startDate: '2026-01-01',
            endDate: '2026-12-31',
            slaResponseHours: 4,
            slaResolutionHours: 24,
          })
        ).toBeNull();

        expect(
          st.handleAddTechnicianHabilitation({
            technicianId: 'TECH-01',
            category: 'ELECTRIQUE',
            code: 'BR',
            label: 'Habilitation BR',
            issuedDate: '2026-01-01',
            expiryDate: '2029-01-01',
          })
        ).toBeNull();

        expect(
          st.handleUpdateMachineWarranty('M-ACT', {
            date_fin_garantie: '2028-01-01',
            fournisseur_garantie: 'OEM',
            duree_garantie_mois: 24,
          })
        ).toBe(false);
      }
    });

    it('enforces archived-machine guard, date/cost coherence, reserveId validation, and delete tombstones for ADMIN', () => {
      setSignedSession('ADMIN', 'ADM-1', 'Admin G5');
      const st = useGmaoStore.getState();

      // Archived machine blocked on regulatory control & warranty update
      expect(
        st.handleAddRegulatoryControl({
          title: 'VGP Archived',
          controlType: 'VGP_LEVAGE',
          machineCode: 'M-ARC',
          organism: 'Bureau Veritas',
          periodicityMonths: 12,
          lastControlDate: '2026-01-10',
          result: 'CONFORME',
        })
      ).toBeNull();

      expect(
        st.handleUpdateMachineWarranty('M-ARC', {
          date_fin_garantie: '2028-01-01',
          duree_garantie_mois: 24,
        })
      ).toBe(false);

      // Invalid dates & negative cost blocked
      expect(
        st.handleAddRegulatoryControl({
          title: 'VGP Bad Dates',
          controlType: 'VGP_LEVAGE',
          machineCode: 'M-ACT',
          organism: 'Apave',
          periodicityMonths: 12,
          lastControlDate: '2026-06-01',
          nextDueDate: '2026-05-01',
          result: 'CONFORME',
        })
      ).toBeNull();

      expect(
        st.handleAddRegulatoryControl({
          title: 'VGP Neg Cost',
          controlType: 'VGP_LEVAGE',
          machineCode: 'M-ACT',
          organism: 'Apave',
          periodicityMonths: 12,
          lastControlDate: '2026-01-01',
          result: 'CONFORME',
          cost: -500,
        })
      ).toBeNull();

      expect(
        st.handleAddSupplierContract({
          supplierName: 'Bad Dates Contract',
          category: 'CONSTRUCTEUR_OEM',
          contractType: 'PREVENTIF_CONSTRUCTEUR',
          startDate: '2026-08-01',
          endDate: '2026-02-01',
          slaResponseHours: 4,
          slaResolutionHours: 12,
        })
      ).toBeNull();

      expect(
        st.handleAddTechnicianHabilitation({
          technicianId: 'TECH-01',
          category: 'ELECTRIQUE',
          code: 'B2V',
          label: 'B2V',
          issuedDate: '2026-05-01',
          expiryDate: '2025-05-01',
        })
      ).toBeNull();

      // Valid regulatory control + non-existent reserveId check
      const created = st.handleAddRegulatoryControl({
        title: 'VGP Valide',
        controlType: 'VGP_LEVAGE',
        machineCode: 'M-ACT',
        organism: 'Apave',
        periodicityMonths: 12,
        lastControlDate: '2026-01-01',
        result: 'CONFORME',
        initialReserveDescription: 'Câble usé',
        cost: 2500,
      });
      expect(created).not.toBeNull();

      const auditBeforeBogusReserve = useGmaoStore.getState().auditEvents.length;
      expect(
        useGmaoStore.getState().handleLiftRegulatoryReserve(created!.id, 'RES-NONEXISTENT')
      ).toBeNull();
      expect(
        useGmaoStore
          .getState()
          .handleLinkRegulatoryReserveToDI(created!.id, 'RES-NONEXISTENT', 'DI-001')
      ).toBeNull();
      expect(useGmaoStore.getState().auditEvents.length).toBe(auditBeforeBogusReserve);

      // Delete records tombstones in PENDING_DELETED_IDS_KEY
      expect(useGmaoStore.getState().handleDeleteRegulatoryControl(created!.id)).toBe(true);
      const tombstones = storageService.getItem<Record<string, string[]>>(PENDING_DELETED_IDS_KEY, {});
      expect(tombstones.regulatoryControls).toContain(created!.id);
    });
  });

  // =========================================================================
  // G5-02: operationalExcellenceSlice RBAC, audit ordering fix & tombstones
  // =========================================================================
  describe('G5-02 — operationalExcellenceSlice RBAC, reset audit ordering & tombstones', () => {
    it('blocks VIEWER on notes/handovers and blocks TECHNICIEN from deleting notes or mutating plantLayout2D', () => {
      setSignedSession('ADMIN', 'ADM-1', 'Admin G5');
      const note = useGmaoStore.getState().handleAddAtelierNote({
        title: 'Fuite vérin',
        priority: 'URGENT',
        machineCode: 'M-ACT',
      });
      expect(note).not.toBeNull();

      setSignedSession('VIEWER', 'V-1', 'Viewer');
      expect(
        useGmaoStore.getState().handleAddAtelierNote({ title: 'Blocked', priority: 'MOYEN' })
      ).toBeNull();
      expect(useGmaoStore.getState().handleUpdateAtelierNote(note!.id, { status: 'ARCHIVEE' })).toBeNull();
      expect(
        useGmaoStore.getState().handleAddShiftHandover({
          dateYmd: '2026-04-01',
          shift: 'MATIN',
          handoverNotes: 'Blocked handover',
        })
      ).toBeNull();

      setSignedSession('TECHNICIEN', 'T-1', 'Tech');
      expect(useGmaoStore.getState().handleDeleteAtelierNote(note!.id)).toBe(false);
      useGmaoStore.getState().handleSaveMachinePlantPosition('M-ACT', 25, 40, 'Z1');
      expect(useGmaoStore.getState().plantLayout2D.positions['M-ACT']).toBeUndefined();
    });

    it('captures before.customCount accurately before resetting plantLayout2D and tracks deleted note tombstones', () => {
      setSignedSession('ADMIN', 'ADM-1', 'Admin G5');
      useGmaoStore.getState().handleSaveMachinePlantPosition('M-ACT', 30, 50, 'Z1');
      useGmaoStore.getState().handleSaveMachinePlantPosition('M-2', 60, 70, 'Z1');
      expect(Object.keys(useGmaoStore.getState().plantLayout2D.positions)).toHaveLength(2);

      useGmaoStore.getState().handleResetPlantLayout2D();
      expect(Object.keys(useGmaoStore.getState().plantLayout2D.positions)).toHaveLength(0);

      const resetEvent = useGmaoStore
        .getState()
        .auditEvents.find((e) => e.actionType === 'PLANT_LAYOUT_2D_RESET');
      expect(resetEvent).toBeDefined();
      expect((resetEvent?.before as any)?.customCount).toBe(2);
      expect((resetEvent?.after as any)?.customCount).toBe(0);

      const note = useGmaoStore.getState().handleAddAtelierNote({
        title: 'Note à supprimer',
        priority: 'FAIBLE',
      });
      expect(useGmaoStore.getState().handleDeleteAtelierNote(note!.id)).toBe(true);
      const tombstones = storageService.getItem<Record<string, string[]>>(PENDING_DELETED_IDS_KEY, {});
      expect(tombstones.atelierNotes).toContain(note!.id);
    });
  });

  // =========================================================================
  // G5-04: UnifiedImportPipeline anti-spoofing & MERGE RBAC enforcement
  // =========================================================================
  describe('G5-04 — UnifiedImportPipeline RBAC & actorRole anti-spoofing', () => {
    it('blocks VIEWER and TECHNICIEN from MERGE even when spoofing actorRole: ADMIN', () => {
      const refParcPayload = {
        bundleType: 'REF_PARC' as const,
        zones: [{ code_zone: 'Z-G5', libelle: 'Zone G5' }],
      };

      for (const role of ['VIEWER', 'TECHNICIEN', 'OPERATEUR']) {
        setSignedSession(role, `U-${role}`);
        const res = runUnifiedImportPipeline(refParcPayload, {
          mode: 'MERGE',
          actorRole: 'ADMIN', // Spoofed escalation attempt
        });
        expect(res.success).toBe(false);
        expect(res.rejected.some((e) => e.code === 'RBAC_DENIED')).toBe(true);
      }
    });

    it('restricts RESPONSABLE_MAGASIN to REF_PDR/ENTREPOT_BOM MERGE only and denies REF_PARC or REPLACE_CATALOG', () => {
      setSignedSession('RESPONSABLE_MAGASIN', 'MAG-1');

      const deniedParc = runUnifiedImportPipeline(
        {
          bundleType: 'REF_PARC',
          zones: [{ code_zone: 'Z-MAG', libelle: 'Blocked' }],
        },
        { mode: 'MERGE', actorRole: 'ADMIN' }
      );
      expect(deniedParc.success).toBe(false);
      expect(deniedParc.rejected.some((e) => e.code === 'RBAC_DENIED')).toBe(true);

      const deniedReplace = runUnifiedImportPipeline(
        {
          bundleType: 'REF_PDR',
          stock_items: [],
        },
        { mode: 'REPLACE_CATALOG', actorRole: 'ADMIN' }
      );
      expect(deniedReplace.success).toBe(false);
      expect(deniedReplace.rejected.some((e) => e.code === 'RBAC_DENIED')).toBe(true);

      const allowedPdrDryRun = runUnifiedImportPipeline(
        {
          bundleType: 'REF_PDR',
          groups: [{ code_group: 'ROUL', libelle: 'Roulements', is_active: true }],
          types: [{ code_type: 'TYP-ROUL', code_group: 'ROUL', libelle: 'Roulements billes', is_active: true }],
          items: [
            {
              ref: 'PDR-G5-01',
              designation: 'Joint Torique G5',
              code_type: 'TYP-ROUL',
              code_group: 'ROUL',
              stockInitial: 10,
              seuil: 2,
              prix_unitaire: 45,
            },
          ],
        },
        { mode: 'MERGE', dryRun: true }
      );
      expect(allowedPdrDryRun.success).toBe(true);
    });
  });

  // =========================================================================
  // G5-05: FinanceRepo RBAC, NaN/Infinity sanitization & audit anti-spoofing
  // =========================================================================
  describe('G5-05 — FinanceRepo RBAC, numeric sanitization & audit role anti-spoofing', () => {
    it('blocks non-supervisor sessions from saving budgets or mutating exchange rates', () => {
      for (const role of ['VIEWER', 'TECHNICIEN', 'OPERATEUR', 'RESPONSABLE_MAGASIN']) {
        setSignedSession(role, `U-${role}`);
        expect(() =>
          FinanceRepo.saveFinancialBudget(
            {
              fiscalYear: 2026,
              allocatedPreventive: 10000,
              allocatedCorrective: 10000,
              allocatedExternal: 5000,
              allocatedSparesStock: 5000,
              technicianHourlyRate: 55,
              productionDowntimeCostPerHour: 2500,
              berThresholdPercent: 70,
              defaultVatRate: 20,
              updatedAt: new Date().toISOString(),
            },
            { id: 'SPOOF', name: 'Spoofer', role: 'ADMIN' }
          )
        ).toThrow(PermissionError);

        expect(() =>
          FinanceRepo.saveExchangeRate({
            sourceCurrency: 'EUR',
            rate: 10.9,
            date: '2026-01-01',
          })
        ).toThrow(PermissionError);

        expect(() => FinanceRepo.deleteExchangeRate('FX-1')).toThrow(PermissionError);
      }
    });

    it('sanitizes NaN, Infinity, and negative values on saveFinancialBudget for ADMIN', () => {
      setSignedSession('ADMIN', 'ADM-FIN', 'Admin Finance');
      const saved = FinanceRepo.saveFinancialBudget({
        fiscalYear: 2026,
        allocatedPreventive: Number.NaN,
        allocatedCorrective: Number.POSITIVE_INFINITY,
        allocatedExternal: -5000,
        allocatedSparesStock: 12000,
        technicianHourlyRate: Number.NaN,
        productionDowntimeCostPerHour: -100,
        berThresholdPercent: Number.NaN,
        burnWarningPercent: 999,
        defaultVatRate: -10,
        monthlyAllocations: {
          preventive: [Number.NaN, -50, Number.POSITIVE_INFINITY, 100, 0, 0, 0, 0, 0, 0, 0, 0],
          corrective: Array(12).fill(0),
          external: Array(12).fill(0),
          spares: Array(12).fill(0),
        },
        updatedAt: new Date().toISOString(),
      });

      expect(saved.allocatedPreventive).toBe(0);
      expect(saved.allocatedCorrective).toBe(0);
      expect(saved.allocatedExternal).toBe(0);
      expect(saved.allocatedSparesStock).toBe(12000);
      expect(saved.technicianHourlyRate).toBe(55);
      expect(saved.productionDowntimeCostPerHour).toBe(2500);
      expect(saved.berThresholdPercent).toBe(70);
      expect(saved.burnWarningPercent).toBe(100);
      expect(saved.defaultVatRate).toBe(0);
      expect(saved.monthlyAllocations?.preventive.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
    });
  });

  // =========================================================================
  // G5-06 & G5-12: ShopFloorTpmAndMetrologyAdapter & ExecutiveOeeAndBusFactorAdapter
  // =========================================================================
  describe('G5-06 & G5-12 — Plant Pillars adapters RBAC, NaN guards & cancelled telemetry exclusion', () => {
    it('enforces ShopFloorTpmAndMetrologyAdapter RBAC and rejects invalid expiry epochs', () => {
      setSignedSession('ADMIN', 'ADM-1');
      const invalidExpiry = ShopFloorTpmAndMetrologyAdapter.saveInstrument({
        serialNumber: 'MIC-BAD',
        designation: 'Micromètre Bad',
        unit: 'mm',
        status: 'ACTIVE_CALIBRATED',
        calibrationExpiryEpochMs: Number.NaN,
        expandedUncertainty: 0.01,
      });
      expect(invalidExpiry.ok).toBe(false);

      const validGauge = ShopFloorTpmAndMetrologyAdapter.saveInstrument({
        serialNumber: 'MIC-01',
        designation: 'Micromètre 0-25mm',
        unit: 'mm',
        status: 'ACTIVE_CALIBRATED',
        calibrationExpiryEpochMs: Date.now() + 86400_000 * 30,
        expandedUncertainty: 0.005,
      });
      expect(validGauge.ok).toBe(true);
      if (!validGauge.ok) throw new Error('Expected valid gauge');

      // OPERATEUR cannot save instruments or record metrology measurements, but can log TPM Fuguai tag
      setSignedSession('OPERATEUR', 'OP-1');
      expect(
        ShopFloorTpmAndMetrologyAdapter.saveInstrument({
          serialNumber: 'MIC-OP',
          designation: 'Unauthorized',
          unit: 'mm',
          status: 'ACTIVE_CALIBRATED',
          calibrationExpiryEpochMs: Date.now() + 86400_000,
          expandedUncertainty: 0.01,
        }).ok
      ).toBe(false);

      expect(
        ShopFloorTpmAndMetrologyAdapter.evaluateAndRecordMeasurement({
          instrumentId: validGauge.instrument.instrumentId,
          measuredValue: 10.0,
          lowerSpecLimit: 9.5,
          upperSpecLimit: 10.5,
          operatorName: 'Op',
        }).ok
      ).toBe(false);

      // VIEWER cannot create Fuguai tags
      setSignedSession('VIEWER', 'V-1');
      expect(
        ShopFloorTpmAndMetrologyAdapter.createFuguaiTag({
          machineId: 'M-ACT',
          color: 'WHITE_OPERATOR_AUTONOMOUS',
          category: 'CONTAMINATION_SOURCE',
          description: 'Fuite huile',
          reportedById: 'V-1',
        }).ok
      ).toBe(false);
    });

    it('enforces ExecutiveOeeAndBusFactorAdapter RBAC, sanitizes NaN OEE logs, and excludes ANNULE/SKIPPED telemetry', () => {
      setSignedSession('VIEWER', 'V-1');
      expect(() =>
        ExecutiveOeeAndBusFactorAdapter.saveOeeShiftLog({
          month: '2026-04',
          machineScope: 'M-ACT',
          shiftLabel: 'Matin',
          plannedProductionMinutes: 480,
          unplannedBreakdownMinutes: 10,
          setupAndChangeoverMinutes: 5,
          minorStopsMinutes: 0,
          idealCycleTimeMinutesPerUnit: 0.2,
          totalProducedUnits: 1000,
          startupRejectUnits: 2,
          inProcessDefectUnits: 5,
          grossMarginPerGoodUnitMad: 15,
        })
      ).toThrow(PermissionError);

      setSignedSession('RESPONSABLE_MAGASIN', 'MAG-1');
      expect(() =>
        ExecutiveOeeAndBusFactorAdapter.saveOeeShiftLog({
          month: '2026-04',
          machineScope: 'M-ACT',
          shiftLabel: 'Matin',
          plannedProductionMinutes: 480,
          unplannedBreakdownMinutes: 0,
          setupAndChangeoverMinutes: 0,
          minorStopsMinutes: 0,
          idealCycleTimeMinutesPerUnit: 0.2,
          totalProducedUnits: 500,
          startupRejectUnits: 0,
          inProcessDefectUnits: 0,
          grossMarginPerGoodUnitMad: 10,
        })
      ).toThrow(PermissionError);

      setSignedSession('TECHNICIEN', 'T-1');
      expect(() =>
        ExecutiveOeeAndBusFactorAdapter.saveIluoMatrixState({ entries: {} } as any)
      ).toThrow(PermissionError);

      setSignedSession('ADMIN', 'ADM-1');
      const { record: savedLog } = ExecutiveOeeAndBusFactorAdapter.saveOeeShiftLog({
        month: '2026-04',
        machineScope: 'M-ACT',
        shiftLabel: 'Poste NaN',
        plannedProductionMinutes: Number.NaN,
        unplannedBreakdownMinutes: -50,
        setupAndChangeoverMinutes: Number.POSITIVE_INFINITY,
        minorStopsMinutes: -5,
        idealCycleTimeMinutesPerUnit: 0,
        totalProducedUnits: -10,
        startupRejectUnits: -3,
        inProcessDefectUnits: Number.NaN,
        grossMarginPerGoodUnitMad: Number.NaN,
      });
      expect(savedLog.plannedProductionMinutes).toBe(1);
      expect(savedLog.unplannedBreakdownMinutes).toBe(0);
      expect(savedLog.setupAndChangeoverMinutes).toBe(0);
      expect(savedLog.idealCycleTimeMinutesPerUnit).toBe(0.01);
      expect(savedLog.totalProducedUnits).toBe(0);
      expect(Number.isFinite(savedLog.report.oeeRatio)).toBe(true);

      // G5-12: extractMonthlyAvailabilityTelemetry excludes ANNULE corrective & SKIPPED preventive
      const telemetry = ExecutiveOeeAndBusFactorAdapter.extractMonthlyAvailabilityTelemetry({
        selectedMonth: '2026-04',
        machines: [{ id_machine_registered: 'M-ACT', designation: 'Presse Active', status: 'ACTIVE', asset_class: 'PRODUCTION' } as any],
        correctiveInterventions: [
          {
            id: 'BT-OK',
            code_machine: 'M-ACT',
            date_demande: '2026-04-05',
            statut: 'CLOTURE',
            temps_arret_minutes: 60,
          },
          {
            id: 'BT-CANCEL',
            code_machine: 'M-ACT',
            date_demande: '2026-04-06',
            statut: 'ANNULE',
            temps_arret_minutes: 300,
          },
        ],
        preventiveExecutions: [
          {
            id: 'EX-OK',
            taskId: 'PM-1',
            machineCode: 'M-ACT',
            executedAt: '2026-04-05T10:00:00Z',
            periodMonth: '2026-04',
            durationMinutes: 30,
            status: 'COMPLETED',
          } as any,
          {
            id: 'EX-SKIP',
            taskId: 'PM-2',
            machineCode: 'M-ACT',
            executedAt: '2026-04-06T10:00:00Z',
            periodMonth: '2026-04',
            durationMinutes: 180,
            status: 'SKIPPED',
          } as any,
        ],
      });
      expect(telemetry.breakdownMinutesFromBt).toBe(60);
      expect(telemetry.preventiveStopMinutesFromPm).toBe(30);
    });
  });

  // =========================================================================
  // G5-07: serverRbacPolicy G5 single-entity vs bulk-state parity
  // =========================================================================
  describe('G5-07 — serverRbacPolicy G5 entity DELETE and role parity', () => {
    it('enforces supervisor-only DELETE on G5 entities and blocks OPERATEUR/MAGASIN mismatches', () => {
      const g5DeleteEntities = [
        'atelierNotes',
        'shiftHandovers',
        'oeeShiftLogs',
        'tpmFuguaiTags',
        'metrologyMeasurements',
      ];
      for (const entity of g5DeleteEntities) {
        expect(canRoleMutateEntity('ADMIN', entity, 'DELETE').allowed).toBe(true);
        expect(canRoleMutateEntity('RESPONSABLE_MAINTENANCE', entity, 'DELETE').allowed).toBe(true);
        expect(canRoleMutateEntity('TECHNICIEN', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('OPERATEUR', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', entity, 'DELETE').allowed).toBe(false);
        expect(canRoleMutateEntity('VIEWER', entity, 'DELETE').allowed).toBe(false);
      }

      // OPERATEUR cannot mutate metrologyMeasurements; RESPONSABLE_MAGASIN cannot mutate oeeShiftLogs or metrologyMeasurements
      expect(canRoleMutateEntity('OPERATEUR', 'metrologyMeasurements', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'oeeShiftLogs', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('RESPONSABLE_MAGASIN', 'metrologyMeasurements', 'POST').allowed).toBe(false);
      expect(canRoleMutateEntity('TECHNICIEN', 'metrologyMeasurements', 'POST').allowed).toBe(true);
    });
  });

  // =========================================================================
  // G5-08: Financial, Monthly & Shift/Weekly Report NaN/negative/ANNULE hardening
  // =========================================================================
  describe('G5-08 — Financial, Monthly & Shift/Weekly calculation hardening', () => {
    it('excludes ANNULE/ANNULÉ/CANCELLED/SKIPPED records and clamps NaN/negative costs cleanly', () => {
      expect(isExcludedCancelledOrSkippedRecord({ statut: 'ANNULE' })).toBe(true);
      expect(isExcludedCancelledOrSkippedRecord({ statut: 'ANNULÉ' })).toBe(true);
      expect(isExcludedCancelledOrSkippedRecord({ status: 'SKIPPED' })).toBe(true);
      expect(isExcludedCancelledOrSkippedRecord({ statut: 'CLOTURE' })).toBe(false);

      const machines = [
        {
          id_machine_registered: 'M-ACT',
          designation: 'Presse Active',
          status: 'ACTIVE',
          asset_class: 'PRODUCTION',
          valeur_a_neuf: 100000,
        },
      ];

      const monthly = MonthlyReportCalculationService.calculateMonthlyReport({
        month: '2026-04',
        machines,
        correctiveInterventions: [
          {
            id: 'BT-1',
            code_machine: 'M-ACT',
            statut: 'CLOTURE',
            date_cloture: '2026-04-10',
            pdr_cost: 500,
            downtimeHours: 2,
          },
          {
            id: 'BT-CANCEL',
            code_machine: 'M-ACT',
            statut: 'ANNULÉ',
            date_cloture: '2026-04-11',
            pdr_cost: 9999,
            downtimeHours: 20,
          },
          {
            id: 'BT-NAN',
            code_machine: 'M-ACT',
            statut: 'CLOTURE',
            date_cloture: '2026-04-12',
            pdr_cost: Number.NaN,
            cout_atelier: -500,
            downtimeHours: Number.NaN,
          },
        ],
        preventiveExecutions: [
          {
            id: 'PM-EX-1',
            taskId: 'T-1',
            machineCode: 'M-ACT',
            executedAt: '2026-04-10T08:00:00Z',
            periodMonth: '2026-04',
            totalCost: 200,
            durationMinutes: 60,
            status: 'COMPLETED',
          } as any,
          {
            id: 'PM-EX-SKIP',
            taskId: 'T-2',
            machineCode: 'M-ACT',
            executedAt: '2026-04-11T08:00:00Z',
            periodMonth: '2026-04',
            totalCost: 5000,
            durationMinutes: 120,
            status: 'SKIPPED',
          } as any,
          {
            id: 'PM-EX-NEG',
            taskId: 'T-3',
            machineCode: 'M-ACT',
            executedAt: '2026-04-12T08:00:00Z',
            periodMonth: '2026-04',
            totalCost: -400,
            durationMinutes: -30,
            status: 'COMPLETED',
          } as any,
        ],
        sortiesExterne: [
          {
            id: 'SE-1',
            id_machine: 'M-ACT',
            date_expedition: '2026-04-15',
            cout_bobinage: 300,
            statut: 'RECU',
          },
          {
            id: 'SE-CANCEL',
            id_machine: 'M-ACT',
            date_expedition: '2026-04-16',
            cout_bobinage: 7000,
            statut: 'ANNULE',
          },
          {
            id: 'SE-NEG',
            id_machine: 'M-ACT',
            date_expedition: '2026-04-17',
            cout_bobinage: -150,
            statut: 'RECU',
          },
        ],
      });

      expect(monthly.correctiveCount).toBe(2); // BT-1 + BT-NAN (BT-CANCEL excluded)
      expect(monthly.correctiveSparesCost).toBe(500);
      expect(monthly.preventiveExecutedCount).toBe(2); // PM-EX-1 + PM-EX-NEG (SKIPPED excluded)
      expect(monthly.preventiveTotalCost).toBe(200);
      expect(monthly.externalBobinageCount).toBe(2); // SE-1 + SE-NEG (ANNULE excluded)
      expect(monthly.externalBobinageCost).toBe(300);
      expect(monthly.totalOfficialMaintenanceCost).toBe(1000);
      expect(Number.isFinite(monthly.totalOfficialMaintenanceCost)).toBe(true);

      const shiftReport = buildShiftOrWeeklyReport({
        from: '2026-04-01',
        to: '2026-04-30',
        machines,
        correctiveInterventions: [
          { id: 'BT-1', code_machine: 'M-ACT', statut: 'CLOTURE', date_cloture: '2026-04-10', pdr_cost: 500 },
          { id: 'BT-CANCEL', code_machine: 'M-ACT', statut: 'ANNULE', date_cloture: '2026-04-11', pdr_cost: 9999 },
        ],
        preventiveExecutions: [
          {
            id: 'PM-1',
            taskId: 'T-1',
            machineCode: 'M-ACT',
            executedAt: '2026-04-10T08:00:00Z',
            totalCost: 250,
            durationMinutes: 30,
            status: 'COMPLETED',
          } as any,
          {
            id: 'PM-SKIP',
            taskId: 'T-2',
            machineCode: 'M-ACT',
            executedAt: '2026-04-10T08:00:00Z',
            totalCost: 4000,
            durationMinutes: 90,
            status: 'SKIPPED',
          } as any,
        ],
        sortiesExterne: [
          { id: 'SE-CANCEL', id_machine: 'M-ACT', date_expedition: '2026-04-12', cout_bobinage: 8000, statut: 'CANCELLED' },
        ],
      });

      expect(shiftReport.correctiveTotalInPeriodCount).toBe(1);
      expect(shiftReport.preventiveExecutedInPeriodCount).toBe(1);
      expect(shiftReport.externalBobinageCount).toBe(0);
      expect(shiftReport.totalOfficialMaintenanceCost).toBe(750);
    });
  });

  // =========================================================================
  // G5-09: Spreadsheet & CSV Formula Injection Neutralization
  // =========================================================================
  describe('G5-09 — spreadsheetSanitize & performanceService.convertToCSV formula neutralization', () => {
    it('neutralizes leading newline, NBSP, tab, and classic formula triggers while preserving dashes', () => {
      expect(sanitizeSpreadsheetCell('=CMD|\' /C calc\'!A0')).toMatch(/^'/);
      expect(sanitizeSpreadsheetCell('\n=SUM(A1:A10)')).toMatch(/^'/);
      expect(sanitizeSpreadsheetCell('\u00A0=HYPERLINK("http://evil")')).toMatch(/^'/);
      expect(sanitizeSpreadsheetCell('\t+1+1')).toMatch(/^'/);
      expect(sanitizeSpreadsheetCell('-')).toBe('-');
      expect(sanitizeSpreadsheetCell('—')).toBe('—');
      expect(sanitizeSpreadsheetCell(42)).toBe(42);

      const csv = performanceService.convertToCSV([
        {
          name: '=CMD|\' /C calc\'!A0,"injected"',
          stats: { avg: 12.5, min: 5, max: 20, p95: 19, count: 4, errors: 0 },
        },
      ]);
      const dataLine = csv.split('\n')[1];
      expect(dataLine.startsWith('"\'=CMD')).toBe(true);
    });
  });

  // =========================================================================
  // G5-10: typeAExcelBridge prototype pollution neutralization
  // =========================================================================
  describe('G5-10 — typeAExcelBridge prototype pollution stripping', () => {
    it('strips __proto__, constructor, and prototype keys from Type A Excel rows and JSON cells', () => {
      const wb = XLSX.utils.book_new();
      const readme = XLSX.utils.aoa_to_sheet([
        ['key', 'value'],
        ['contract', 'TYPE_A_BUNDLE_ROUND_TRIP'],
        ['bundleType', 'REF_PARC'],
      ]);
      XLSX.utils.book_append_sheet(wb, readme, 'README_TYPE_A');

      const zonesSheet = XLSX.utils.aoa_to_sheet([
        ['code_zone', 'libelle', '__proto__', 'constructor', 'prototype'],
        ['Z-SAFE', 'Atelier Propre', '{"polluted":true}', 'bad', 'bad'],
      ]);
      XLSX.utils.book_append_sheet(wb, zonesSheet, 'ZONES');

      const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
      const parsed = parseTypeAExcelWorkbook(buf);
      expect(parsed.ok).toBe(true);
      const zones = (parsed.payload as any)?.zones as Array<Record<string, unknown>>;
      expect(zones).toHaveLength(1);
      expect(Object.prototype.hasOwnProperty.call(zones[0], '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(zones[0], 'constructor')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(zones[0], 'prototype')).toBe(false);
      expect(({} as any).polluted).toBeUndefined();
    });
  });

  // =========================================================================
  // GRAND MASTER PROPERTY-BASED TESTS (fast-check PBT)
  // =========================================================================
  describe('Grand Master PBT (fast-check) — Conservation Laws, Injection Safety & RBAC Monotonicity', () => {
    it('PBT-1: FinancialCalculationService conservation & finiteness laws hold under arbitrary & adversarial inputs', () => {
      const weirdNumberArb = fc.oneof(
        fc.double({ min: -1e5, max: 1e6, noNaN: false, noDefaultInfinity: false }),
        fc.constant(Number.NaN),
        fc.constant(Number.POSITIVE_INFINITY),
        fc.constant(Number.NEGATIVE_INFINITY),
        fc.constant(0)
      );

      fc.assert(
        fc.property(
          fc.record({
            allocatedPreventive: weirdNumberArb,
            allocatedCorrective: weirdNumberArb,
            allocatedExternal: weirdNumberArb,
            allocatedSparesStock: weirdNumberArb,
            technicianHourlyRate: weirdNumberArb,
            productionDowntimeCostPerHour: weirdNumberArb,
            berThresholdPercent: weirdNumberArb,
            burnWarningPercent: weirdNumberArb,
            defaultVatRate: weirdNumberArb,
          }),
          fc.array(
            fc.record({
              code_machine: fc.constantFrom('M-ACT', 'M-2'),
              statut: fc.constantFrom('CLOTURE', 'EN_COURS', 'ANNULE', 'ANNULÉ', 'SKIPPED'),
              date_cloture: fc.constant('2026-04-10'),
              cout_pieces: weirdNumberArb,
              duree_intervention_min: weirdNumberArb,
            }),
            { maxLength: 10 }
          ),
          (budgetPatch, corrective) => {
            const synth = FinancialCalculationService.computeFinancialSynthesis({
              budget: {
                fiscalYear: 2026,
                updatedAt: '2026-04-01T00:00:00Z',
                ...budgetPatch,
              },
              machines: [
                {
                  id_machine_registered: 'M-ACT',
                  designation: 'Presse',
                  status: 'ACTIVE',
                  valeur_a_neuf: 100000,
                },
              ],
              correctiveInterventions: corrective,
            });

            expect(Number.isFinite(synth.totalAllocated)).toBe(true);
            expect(Number.isFinite(synth.totalActual)).toBe(true);
            expect(Number.isFinite(synth.totalVariance)).toBe(true);
            expect(Number.isFinite(synth.totalBurnRate)).toBe(true);
            expect(Number.isFinite(synth.spendCorrective)).toBe(true);
            expect(Number.isFinite(synth.spendPreventive)).toBe(true);
            expect(Number.isFinite(synth.spendExternal)).toBe(true);
            expect(Number.isFinite(synth.stockValuationPMP_MAD)).toBe(true);
            expect(synth.totalAllocated).toBeGreaterThanOrEqual(0);
            expect(synth.totalActual).toBeGreaterThanOrEqual(0);
            expect(synth.totalVariance).toBe(synth.totalAllocated - synth.totalActual);
          }
        ),
        { numRuns: 60 }
      );
    });

    it('PBT-2: Monthly & Shift/Weekly totalOfficialMaintenanceCost conservation & ANNULE/SKIPPED invariance', () => {
      const posCostArb = fc.integer({ min: 0, max: 50000 }).map((n) => n / 10);

      fc.assert(
        fc.property(
          fc.array(posCostArb, { maxLength: 6 }),
          fc.array(posCostArb, { maxLength: 6 }),
          fc.array(posCostArb, { maxLength: 6 }),
          fc.array(posCostArb, { minLength: 1, maxLength: 4 }),
          (corrCosts, prevCosts, extCosts, cancelledCosts) => {
            const baseCorr = corrCosts.map((c, i) => ({
              id: `BT-${i}`,
              code_machine: 'M-ACT',
              statut: 'CLOTURE',
              date_cloture: '2026-04-10',
              pdr_cost: c,
            }));
            const basePrev = prevCosts.map((c, i) => ({
              id: `PM-${i}`,
              taskId: `T-${i}`,
              machineCode: 'M-ACT',
              executedAt: '2026-04-10T08:00:00Z',
              periodMonth: '2026-04',
              totalCost: c,
              durationMinutes: 30,
              status: 'COMPLETED',
            })) as any[];
            const baseExt = extCosts.map((c, i) => ({
              id: `SE-${i}`,
              id_machine: 'M-ACT',
              date_expedition: '2026-04-10',
              cout_bobinage: c,
              statut: 'RECU',
            }));

            const noiseCorr = cancelledCosts.map((c, i) => ({
              id: `BT-C-${i}`,
              code_machine: 'M-ACT',
              statut: i % 2 === 0 ? 'ANNULE' : 'CANCELLED',
              date_cloture: '2026-04-12',
              pdr_cost: c,
            }));
            const noisePrev = cancelledCosts.map((c, i) => ({
              id: `PM-S-${i}`,
              taskId: `TS-${i}`,
              machineCode: 'M-ACT',
              executedAt: '2026-04-12T08:00:00Z',
              periodMonth: '2026-04',
              totalCost: c,
              durationMinutes: 60,
              status: 'SKIPPED',
            })) as any[];

            const rBase = MonthlyReportCalculationService.calculateMonthlyReport({
              month: '2026-04',
              correctiveInterventions: baseCorr,
              preventiveExecutions: basePrev,
              sortiesExterne: baseExt,
            });
            const rWithNoise = MonthlyReportCalculationService.calculateMonthlyReport({
              month: '2026-04',
              correctiveInterventions: [...baseCorr, ...noiseCorr],
              preventiveExecutions: [...basePrev, ...noisePrev],
              sortiesExterne: baseExt,
            });

            // Conservation law
            const expectedTotal = Number(
              (rBase.correctiveSparesCost + rBase.preventiveTotalCost + rBase.externalBobinageCost).toFixed(2)
            );
            expect(rBase.totalOfficialMaintenanceCost).toBeCloseTo(expectedTotal, 2);
            // Cancellation/Skipped invariance
            expect(rWithNoise.totalOfficialMaintenanceCost).toBe(rBase.totalOfficialMaintenanceCost);
            expect(rWithNoise.correctiveCount).toBe(rBase.correctiveCount);
            expect(rWithNoise.preventiveExecutedCount).toBe(rBase.preventiveExecutedCount);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('PBT-3: sanitizeSpreadsheetCell neutralizes every arbitrary formula-prefixed payload (including NBSP/newline)', () => {
      const prefixArb = fc.constantFrom('', ' ', '\t', '\r', '\n', '\u00A0', '  \u00A0');
      const triggerArb = fc.constantFrom('=', '+', '-', '@');

      fc.assert(
        fc.property(prefixArb, triggerArb, fc.string({ minLength: 1, maxLength: 30 }), (prefix, trigger, tail) => {
          const payload = `${prefix}${trigger}${tail}`;
          const sanitized = String(sanitizeSpreadsheetCell(payload));
          expect(sanitized.startsWith("'")).toBe(true);

          const csvCell = sanitizeCsvCell(payload);
          const unquoted = csvCell.startsWith('"') && csvCell.endsWith('"') ? csvCell.slice(1, -1) : csvCell;
          expect(unquoted.startsWith("'")).toBe(true);
        }),
        { numRuns: 100 }
      );
    });

    it('PBT-4: serverRbacPolicy single-entity POST parity matches sanitizeBulkStateForRole across all roles and G5 entities', () => {
      const roleArb = fc.constantFrom(
        'ADMIN',
        'RESPONSABLE_MAINTENANCE',
        'RESPONSABLE_MAGASIN',
        'TECHNICIEN',
        'OPERATEUR',
        'VIEWER'
      );
      const entityArb = fc.constantFrom(
        'atelierNotes',
        'shiftHandovers',
        'plantLayout2D',
        'machineDocuments',
        'regulatoryControls',
        'supplierContracts',
        'technicianHabilitations',
        'oeeShiftLogs',
        'iluoPolyvalenceMatrix',
        'tpmFuguaiTags',
        'metrologyInstruments',
        'metrologyMeasurements',
        'financialBudgets',
        'currencyConfig'
      );

      fc.assert(
        fc.property(roleArb, entityArb, (role, entity) => {
          const singlePostAllowed = canRoleMutateEntity(role, entity, 'POST').allowed;
          const bulk = sanitizeBulkStateForRole(role, { [entity]: [{ id: '1' }] });
          const bulkAllowed =
            bulk.allowed && Object.prototype.hasOwnProperty.call(bulk.sanitizedState, entity);
          expect(singlePostAllowed).toBe(bulkAllowed);
        }),
        { numRuns: 100 }
      );
    });
  });

  it('sanity: Units helper remains intact and typed', () => {
    expect(Units.minutes(30)).toBe(30);
  });
});
