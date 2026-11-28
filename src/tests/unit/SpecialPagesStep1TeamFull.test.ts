import { beforeEach, describe, expect, it } from 'vitest';
import { FinanceRepo } from '../../application/repositories/FinanceRepo';
import { DataGateway } from '../../application/DataGateway';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { getCurrencyConfig } from '../../utils/currencyService';
import { MonthlyReportCalculationService } from '../../application/services/MonthlyReportCalculationService';
import { buildShiftOrWeeklyReport } from '../../application/services/ShiftWeeklyReportEngine';
import { FinancialCalculationService } from '../../application/services/FinancialCalculationService';
import { computeStockReorderAlerts } from '../../core/security/validationReconciliation';
import { EMPTY_FISCAL_BUDGET } from '../../domain/finance/entities/FinancialBudget';

describe('Special Governance/Reporting/Finance Pages — Step 1 TEAM_FULL Integrity', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  describe('1. FinanceRepo — Per-Year Budget Isolation & Historical Exchange Rates', () => {
    it('stores and retrieves independent budgets per fiscal year without leaking allocations to unconfigured years', () => {
      FinanceRepo.saveFinancialBudget(
        {
          ...EMPTY_FISCAL_BUDGET,
          fiscalYear: 2025,
          allocatedPreventive: 100000,
          allocatedCorrective: 50000,
          allocatedExternal: 25000,
          allocatedSparesStock: 40000,
          technicianHourlyRate: 75,
          productionDowntimeCostPerHour: 3000,
        },
        'resp-fin'
      );

      FinanceRepo.saveFinancialBudget(
        {
          ...EMPTY_FISCAL_BUDGET,
          fiscalYear: 2026,
          allocatedPreventive: 180000,
          allocatedCorrective: 60000,
          allocatedExternal: 30000,
          allocatedSparesStock: 50000,
          technicianHourlyRate: 85,
          productionDowntimeCostPerHour: 3500,
        },
        'resp-fin'
      );

      const b2025 = DataGateway.getFinancialBudget(2025);
      const b2026 = DataGateway.getFinancialBudget(2026);
      const b2027 = DataGateway.getFinancialBudget(2027);

      expect(b2025.fiscalYear).toBe(2025);
      expect(b2025.allocatedPreventive).toBe(100000);
      expect(b2025.technicianHourlyRate).toBe(75);

      expect(b2026.fiscalYear).toBe(2026);
      expect(b2026.allocatedPreventive).toBe(180000);
      expect(b2026.technicianHourlyRate).toBe(85);

      // Unconfigured year returns 0 allocations while carrying over costing rates
      expect(b2027.fiscalYear).toBe(2027);
      expect(b2027.allocatedPreventive).toBe(0);
      expect(b2027.allocatedCorrective).toBe(0);
      expect(b2027.technicianHourlyRate).toBe(85);
    });

    it('persists new exchange rates, syncs currencyService, records audit events, and allows safe deletion', () => {
      const updatedList = DataGateway.saveExchangeRate(
        {
          sourceCurrency: 'EUR',
          rate: 11.2,
          date: '2026-06-01',
          note: 'Bank Al-Maghrib Test',
        },
        'admin-1'
      );

      const saved = updatedList[0];
      expect(saved).toBeDefined();
      expect(saved.id).toBeTruthy();
      expect(saved.rate).toBe(11.2);

      const allRates = DataGateway.getExchangeRates();
      expect(allRates.some((r) => r.id === saved.id && r.rate === 11.2)).toBe(true);

      // CurrencyService must receive inverse 1 MAD = 1 / 11.2 EUR
      const curCfg = getCurrencyConfig();
      expect(curCfg.exchangeRates.EUR).toBeCloseTo(1 / 11.2, 4);

      // Audit event logged
      const auditsRaw = localStorage.getItem(STORAGE_KEYS.AUDIT_EVENTS);
      const audits = auditsRaw ? JSON.parse(auditsRaw) : [];
      expect(audits.some((ev: any) => ev.actionType === 'EXCHANGE_RATE_UPDATED')).toBe(true);

      // Delete the newly added rate (defaults remain so >=1 EUR rate stays intact)
      const afterDelete = DataGateway.deleteExchangeRate(saved.id, 'admin-1');
      expect(afterDelete.some((r) => r.id === saved.id)).toBe(false);
      expect(DataGateway.getExchangeRates().some((r) => r.id === saved.id)).toBe(false);
    });
  });

  describe('2. MonthlyReportCalculationService — Archived Stock, Seuil Zero, Case-Insensitive PDR & Pending Honesty', () => {
    it('excludes archived stock from valuation/alerts, avoids phantom seuil=5, merges case-insensitive parts, and tracks unapproved claims', () => {
      const report = MonthlyReportCalculationService.calculateMonthlyReport({
        month: '2026-04',
        machines: [
          { id_machine_registered: 'M-01', nom: 'Presse 01', asset_class: 'PRODUCTION', status: 'ACTIVE' },
        ],
        stockItems: [
          { ref: 'PDR-ACTIVE', designation: 'Roulement Actif', stockActuel: 3, seuil: 0, prix_unitaire: 100 },
          { ref: 'PDR-ARCHIVED', designation: 'Ancien Joint', stockActuel: 0, seuil: 5, prix_unitaire: 250, archived: true },
          { ref: 'PDR-ALERT', designation: 'Courroie', stockActuel: 2, seuil: 4, prix_unitaire: 50 },
        ],
        mouvements: [
          { id: 'MV-1', type: 'SORTIE', ref: 'pdr-active', designation: 'Roulement Actif', quantite: 2, prix_unitaire: 100, date: '2026-04-05', id_machine_registered: 'M-01' },
          { id: 'MV-2', type: 'SORTIE', ref: 'PDR-ACTIVE', designation: 'Roulement Actif', quantite: 2, prix_unitaire: 200, date: '2026-04-12', id_machine_registered: 'M-01' },
        ],
        correctiveInterventions: [
          { id: 'BT-OK', id_machine_registered: 'M-01', date_demande: '2026-04-10', date_cloture: '2026-04-10', statut: 'CLOTURE', validation_status: 'APPROVED', duree_arret_heures: 2 },
          { id: 'BT-PEND', id_machine_registered: 'M-01', date_demande: '2026-04-15', statut: 'EN_ATTENTE_VALIDATION', validation_status: 'PENDING_VALIDATION', duree_arret_heures: 5 },
        ],
        preventiveTasks: [],
        preventiveExecutions: [
          { id: 'EX-PEND', machineCode: 'M-01', taskId: 'T-1', date: '2026-04-18', periodMonth: '2026-04', status: 'DONE', validation_status: 'PENDING_VALIDATION' } as any,
        ],
        sortiesExterne: [],
      });

      // Archived item (stock=0, seuil=5) must NOT appear in counts, valuation, or ruptures
      expect(report.stockItemsCount).toBe(2);
      expect(report.stockValuationTotal).toBe(3 * 100 + 2 * 50); // 400
      expect(report.ruptureCount).toBe(0);
      // PDR-ACTIVE has stock=3 and seuil=0 -> must NOT trigger ALERTE (only PDR-ALERT triggers)
      expect(report.alerteCount).toBe(1);
      expect(report.alerteItems[0].ref).toBe('PDR-ALERT');

      // Case-insensitive merge + weighted average unitPrice = (2*100 + 2*200) / 4 = 150
      expect(report.topConsumedParts).toHaveLength(1);
      expect(report.topConsumedParts[0].quantity).toBe(4);
      expect(report.topConsumedParts[0].totalCost).toBe(600);
      expect(report.topConsumedParts[0].unitPrice).toBe(150);

      // Maker-checker unapproved honesty counter
      expect(report.excludedUnapprovedInMonth.correctiveCount).toBe(1);
      expect(report.excludedUnapprovedInMonth.preventiveCount).toBe(1);
      expect(report.excludedUnapprovedInMonth.totalExcludedCount).toBe(2);
    });
  });

  describe('3. ShiftWeeklyReportEngine — Empty Factory, Archived Machines & Overdue PM Parity', () => {
    it('returns productionMachinesCount=0 and scheduledProductionHours=0 on an empty factory', () => {
      const report = buildShiftOrWeeklyReport({
        from: '2026-04-10',
        to: '2026-04-10',
        machines: [],
        stockItems: [],
        mouvements: [],
        correctiveInterventions: [],
        preventiveTasks: [],
        preventiveExecutions: [],
      });

      expect(report.productionMachinesCount).toBe(0);
      expect(report.scheduledProductionHours).toBe(0);
    });

    it('excludes archived machines from failures and keeps overdueTasksSample synced with pmCompliance.overdueCount', () => {
      const report = buildShiftOrWeeklyReport({
        from: '2026-04-06',
        to: '2026-04-12',
        machines: [
          { id_machine_registered: 'M-LIVE', nom: 'Ligne 1', asset_class: 'PRODUCTION', status: 'ACTIVE' },
          { id_machine_registered: 'M-ARCH', nom: 'Ancienne Presse', asset_class: 'PRODUCTION', status: 'ARCHIVEE' },
        ],
        stockItems: [],
        mouvements: [
          { id: 'M1', type: 'SORTIE', ref: 'roulement-1', designation: 'Roulement', quantite: 1, prix_unitaire: 100, date: '2026-04-08', id_machine_registered: 'M-LIVE' },
          { id: 'M2', type: 'SORTIE', ref: 'ROULEMENT-1', designation: 'Roulement', quantite: 3, prix_unitaire: 200, date: '2026-04-09', id_machine_registered: 'M-LIVE' },
        ],
        correctiveInterventions: [
          { id: 'BT-ARCH', id_machine_registered: 'M-ARCH', date_demande: '2026-04-07', date_cloture: '2026-04-07', statut: 'CLOTURE', validation_status: 'APPROVED', duree_arret_heures: 4 },
          { id: 'BT-LIVE', id_machine_registered: 'M-LIVE', date_demande: '2026-04-08', date_cloture: '2026-04-08', statut: 'CLOTURE', validation_status: 'APPROVED', duree_arret_heures: 1 },
        ],
        preventiveTasks: [
          {
            id: 'PM-OVERDUE-1',
            id_machine_registered: 'M-LIVE',
            code_machine: 'M-LIVE',
            tache: 'Graissage Palier',
            frequence: 'MENSUEL',
            prochaine_echeance: '2026-03-01',
            statut: 'A_FAIRE',
          },
        ],
        preventiveExecutions: [],
      });

      expect(report.productionMachinesCount).toBe(1);
      // Historical volume includes both approved period interventions, while topFailingMachines excludes archived M-ARCH
      expect(report.correctiveTotalInPeriodCount).toBe(2);
      expect(report.topFailingMachines.map((m) => m.machineCode)).toEqual(['M-LIVE']);

      // Overdue snapshot synced with compliance engine
      expect(report.preventiveOverdueSnapshotCount).toBeGreaterThanOrEqual(1);
      expect(report.overdueTasksSample.length).toBe(report.preventiveOverdueSnapshotCount);
      expect(report.overdueTasksSample.some((t) => t.id === 'PM-OVERDUE-1')).toBe(true);

      // Weighted average unitPrice: (1*100 + 3*200) / 4 = 175
      expect(report.topConsumedParts).toHaveLength(1);
      expect(report.topConsumedParts[0].quantity).toBe(4);
      expect(report.topConsumedParts[0].unitPrice).toBe(175);
    });
  });

  describe('4. FinancialCalculationService & Reorder Alerts — Archived Stock Exclusion & qty Support', () => {
    it('excludes archived stock from PMP valuation and reorder alerts, and attributes pieces_utilisees[].qty', () => {
      const stockItems = [
        { ref: 'ACT-1', designation: 'Joint Actif', stockActuel: 10, seuil: 2, prix_unitaire: 50 },
        { ref: 'ARC-1', designation: 'Piece Archivee', stockActuel: 0, seuil: 5, prix_unitaire: 999, status: 'ARCHIVEE' },
      ];

      const alerts = computeStockReorderAlerts({ stockItems: stockItems as any });
      expect(alerts.items.some((a) => a.ref === 'ARC-1')).toBe(false);

      const synthesis = FinancialCalculationService.computeFinancialSynthesis({
        budget: { ...EMPTY_FISCAL_BUDGET, fiscalYear: 2026 },
        machines: [{ id_machine_registered: 'M-01', nom: 'Presse 01', status: 'ACTIVE' }],
        stockItems,
        mouvements: [],
        correctiveInterventions: [
          {
            id: 'BT-QTY',
            id_machine_registered: 'M-01',
            date_intervention: '2026-04-10',
            statut: 'CLOTURE',
            validation_status: 'APPROVED',
            pieces_utilisees: [{ ref: 'ACT-1', qty: 3, prix_unitaire: 50 } as any],
          },
        ],
        preventiveExecutions: [],
        sortiesExterne: [],
      });

      expect(synthesis.stockValuationPMP_MAD).toBe(500);
      expect(synthesis.spendCorrective).toBeGreaterThanOrEqual(150);
    });
  });
});
