import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import {
  applyWorkspacePreset,
  isTabVisibleInWorkspace,
  refreshWorkspaceProfileCache,
  updateWorkspaceModuleVisibility,
} from '../../core/workspace/workspaceProfile';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { useGmaoStore } from '../../store/useGmaoStore';
import {
  MonthlyReportCalculationService,
  buildShiftOrWeeklyReport,
} from '../../application/services/MonthlyReportCalculationService';
import { MonthlyReportExportService } from '../../services/monthlyReportExportService';
import ValidationCenterView from '../../presentation/pages/validation/ValidationCenterView';
import ShiftWeeklyReportView from '../../presentation/components/views/ShiftWeeklyReportView';
import MonthlyExecutiveReportView from '../../presentation/components/views/MonthlyExecutiveReportView';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'ADM-SOLO',
      name: 'Expert Solo',
      nom: 'Expert Solo',
      role: 'ADMIN',
      matricule: 'EXP-01',
    },
  }),
}));

function getTodayYMD(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

describe('Step 2 — SOLO_EXPERT Adaptation across Validation Center, Shift/Weekly Report, Monthly Report & Finance', () => {
  let container: HTMLDivElement;
  let root: Root;

  const today = getTodayYMD();
  const currentMonth = today.slice(0, 7);

  const sampleMachines = [
    {
      id_machine_registered: 'M-PROD-01',
      code_machine: 'M-PROD-01',
      designation: 'Presse Hydraulique 100T',
      statut: 'Active',
      asset_class: 'PRODUCTION',
    },
  ];

  const sampleStockItems = [
    {
      ref: 'ROUL-6308',
      designation: 'Roulement 6308-2RS',
      stockInitial: 2,
      stockActuel: 0,
      seuil: 5,
      prix_unitaire: 250,
      unite: 'pcs',
    },
  ];

  const sampleMouvements = [
    {
      id: 'MV-01',
      type: 'SORTIE',
      ref: 'ROUL-6308',
      designation: 'Roulement 6308-2RS',
      quantite: 3,
      prix_unitaire: 250,
      unite: 'pcs',
      date: today,
      code_machine: 'M-PROD-01',
      validation_status: 'APPROVED',
    },
  ];

  const sampleCorrectives = [
    {
      id: 'BT-01',
      code_machine: 'M-PROD-01',
      machine: 'Presse Hydraulique 100T',
      statut: 'CLOTURE',
      validation_status: 'APPROVED',
      date_demande: today,
      date_cloture: today,
      temps_arret_minutes: 120,
      pdr_cost: 750,
      intervenant: 'Expert Solo',
    },
  ];

  const samplePreventiveTasks = [
    {
      id: 'PM-01',
      code_machine: 'M-PROD-01',
      tache: 'Graissage glissières',
      prochaine_echeance: today,
      statut: 'Planifié',
      active: true,
    },
  ];

  const samplePreventiveExecutions = [
    {
      id: 'PMEX-01',
      taskId: 'PM-01',
      machineCode: 'M-PROD-01',
      executedAt: today,
      periodMonth: currentMonth,
      durationMinutes: 60,
      validation_status: 'APPROVED',
      technicianName: 'Expert Solo',
      pdrCost: 120,
    },
  ];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();

    useGmaoStore.setState({
      machines: sampleMachines as any[],
      rawStock: sampleStockItems as any[],
      mouvements: sampleMouvements as any[],
      correctiveInterventions: sampleCorrectives as any[],
      preventiveTasks: samplePreventiveTasks as any[],
      preventiveExecutions: samplePreventiveExecutions as any[],
      sortieDemands: [],
      sortiesExterne: [],
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    vi.restoreAllMocks();
  });

  it('keeps finance hidden by default in SOLO_EXPERT while keeping validation_center, shift_weekly_report, and executive_report accessible', () => {
    const activated = applyWorkspacePreset('SOLO_EXPERT');
    expect(activated.ok).toBe(true);
    expect(isTabVisibleInWorkspace('finance', activated.profile)).toBe(false);
    expect(isTabVisibleInWorkspace('validation_center', activated.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('shift_weekly_report', activated.profile)).toBe(true);
    expect(isTabVisibleInWorkspace('executive_report', activated.profile)).toBe(true);

    // Modular Settings toggle can re-enable Finance without data loss
    const reenabled = updateWorkspaceModuleVisibility({ showFinance: true });
    expect(isTabVisibleInWorkspace('finance', reenabled)).toBe(true);
  });

  it('adapts ValidationCenterView for SOLO_EXPERT: shows Solo Direct guidance, hides virtual stock reservations & (Dispo: X) picker balances', () => {
    applyWorkspacePreset('SOLO_EXPERT');

    const pendingDemand = {
      id: 'DEM-99',
      id_machine_registered: 'M-PROD-01',
      items: [{ ref: 'ROUL-6308', designation: 'Roulement 6308-2RS', quantite: 1 }],
      validation_status: 'PENDING_VALIDATION',
      submitted_by_id: 'TECH-LEGACY',
      submitted_by_name: 'Technicien Hérité',
      date: today,
    };

    useGmaoStore.setState({
      sortieDemands: [pendingDemand as any],
    });

    act(() => {
      root.render(<ValidationCenterView onNavigateToTab={vi.fn()} showToast={vi.fn()} />);
    });

    expect(container.querySelector('[data-testid="vc-solo-mode-badge"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="vc-solo-direct-info"]')).not.toBeNull();
    // Virtual stock reservation button/panel is hidden when showStockInventory === false
    expect(container.textContent).not.toContain('Réservations PDR');
    expect(container.textContent).not.toContain('Net Dispo');

    // Open SortieDemand review modal directly via its data-testid -> PDR dropdown must NOT leak "(Dispo: ...)"
    const reviewBtn = container.querySelector(
      '[data-testid="vc-open-sortie-review-DEM-99"]'
    ) as HTMLButtonElement | null;
    expect(reviewBtn).not.toBeNull();
    act(() => {
      reviewBtn?.click();
    });

    expect(container.textContent).toContain('Catalogue PDR');
    expect(container.textContent).not.toContain('Dispo:');
  });

  it('adapts ShiftWeeklyReportView for SOLO_EXPERT: hides financial costs, hides C3 reorder alerts, hides empty Maker-Checker banner, keeps PDR qty & MTBF/MTTR', () => {
    applyWorkspacePreset('SOLO_EXPERT');

    act(() => {
      root.render(
        <ShiftWeeklyReportView
          stockItems={sampleStockItems}
          mouvements={sampleMouvements}
          correctiveInterventions={sampleCorrectives}
          preventiveTasks={samplePreventiveTasks}
          preventiveExecutions={samplePreventiveExecutions}
          sortieDemands={[]}
          sortiesExterne={[]}
          machines={sampleMachines}
          onNavigateToTab={vi.fn()}
          showToast={vi.fn()}
        />
      );
    });

    // Solo Expert badge rendered
    expect(container.querySelector('[data-testid="shift-solo-badge"]')).not.toBeNull();
    // Maker-Checker banner hidden when 0 pending items in SOLO_DIRECT
    expect(container.querySelector('[data-testid="shift-maker-checker-banner"]')).toBeNull();
    // Warehouse reorder alert C3 section hidden when showStockInventory === false
    expect(container.querySelector('[data-testid="c3-report-reorder-alert-section"]')).toBeNull();
    // Financial columns hidden
    expect(container.textContent).not.toContain('Total Officiel');
    expect(container.textContent).not.toContain('Coût BT');
    expect(container.textContent).not.toContain('Coût Total');
    // Technical truth preserved: withdrawn PDR ref + quantity + machine + MTBF/MTTR
    expect(container.textContent).toContain('ROUL-6308');
    expect(container.textContent).toContain('3 pcs');
    expect(container.textContent).toContain('M-PROD-01');
    expect(container.textContent).toContain('MTBF Prod');
  });

  it('adapts MonthlyExecutiveReportView for SOLO_EXPERT: hides stock valuation & shortage list, shows B3 PM compliance card, hides unit/total costs, keeps withdrawn PDR qty', () => {
    applyWorkspacePreset('SOLO_EXPERT');

    act(() => {
      root.render(
        <MonthlyExecutiveReportView
          stockItems={sampleStockItems}
          mouvements={sampleMouvements}
          correctiveInterventions={sampleCorrectives}
          preventiveTasks={samplePreventiveTasks}
          preventiveExecutions={samplePreventiveExecutions}
          sortiesExterne={[]}
          machines={sampleMachines}
          onNavigateToTab={vi.fn()}
          showToast={vi.fn()}
        />
      );
    });

    expect(container.querySelector('[data-testid="monthly-solo-badge"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="monthly-solo-pm-compliance-card"]')).not.toBeNull();

    // Financial & warehouse-balance sections omitted
    expect(container.textContent).not.toContain('Budget & Valorisation Stock');
    expect(container.textContent).not.toContain('Urgences Réapprovisionnement');
    expect(container.textContent).not.toContain('Liste d’Achat Prioritaire');
    expect(container.textContent).not.toContain('Coût Total');
    expect(container.textContent).not.toContain('Total Officiel (C1)');

    // Technical data preserved
    expect(container.textContent).toContain('1. Sorties PDR du Mois');
    expect(container.textContent).toContain('ROUL-6308');
    expect(container.textContent).toContain('3 pcs');
    expect(container.textContent).toContain('M-PROD-01');
    expect(container.textContent).toContain('MTBF');
  });

  it('exports clean technical Excel workbooks when includeFinancials=false and includeStockBalances=false while keeping TEAM_FULL default unchanged', () => {
    const capturedWorkbooks: Array<{ fileName: string; sheets: string[] }> = [];
    vi.spyOn(XLSX, 'writeFile').mockImplementation((wb: XLSX.WorkBook, fileName: string) => {
      capturedWorkbooks.push({ fileName, sheets: [...wb.SheetNames] });
    });

    const comparison = MonthlyReportCalculationService.calculateMonthOverMonthComparison({
      month: currentMonth,
      stockItems: sampleStockItems,
      mouvements: sampleMouvements,
      correctiveInterventions: sampleCorrectives,
      preventiveTasks: samplePreventiveTasks,
      preventiveExecutions: samplePreventiveExecutions,
      machines: sampleMachines,
    });

    // 1. SOLO_EXPERT Monthly Technical Export
    const soloMonthlyFile = MonthlyReportExportService.exportMonthlyReportToExcel(comparison, {
      mouvements: sampleMouvements,
      correctiveInterventions: sampleCorrectives,
      preventiveExecutions: samplePreventiveExecutions,
      includeFinancials: false,
      includeStockBalances: false,
    });
    expect(soloMonthlyFile).toContain('Technique');
    expect(capturedWorkbooks[0]?.sheets).toContain('Synthese_Technique');
    expect(capturedWorkbooks[0]?.sheets).toContain('Activite_Machines_C1');
    expect(capturedWorkbooks[0]?.sheets).not.toContain('Ruptures_et_Alertes');

    // 2. TEAM_FULL Monthly Export (defaults)
    const teamMonthlyFile = MonthlyReportExportService.exportMonthlyReportToExcel(comparison, {
      mouvements: sampleMouvements,
      correctiveInterventions: sampleCorrectives,
      preventiveExecutions: samplePreventiveExecutions,
    });
    expect(teamMonthlyFile).toContain('Rapport_Mensuel_Direction');
    expect(capturedWorkbooks[1]?.sheets).toContain('Synthese_Direction');
    expect(capturedWorkbooks[1]?.sheets).toContain('Couts_Machines_C1');
    expect(capturedWorkbooks[1]?.sheets).toContain('Ruptures_et_Alertes');

    // 3. SOLO_EXPERT Shift/Weekly Technical Export
    const shiftReport = buildShiftOrWeeklyReport({
      from: today,
      to: today,
      stockItems: sampleStockItems,
      mouvements: sampleMouvements,
      correctiveInterventions: sampleCorrectives,
      preventiveTasks: samplePreventiveTasks,
      preventiveExecutions: samplePreventiveExecutions,
      machines: sampleMachines,
    });

    const soloShiftFile = MonthlyReportExportService.exportShiftWeeklyReportToExcel(
      shiftReport,
      undefined,
      { includeFinancials: false, includeStockBalances: false }
    );
    expect(soloShiftFile).toContain('Journal_Technique');
    expect(capturedWorkbooks[2]?.sheets).toContain('Synthese_Exploitation');
    expect(capturedWorkbooks[2]?.sheets).toContain('Activite_Machines_C1');
    expect(capturedWorkbooks[2]?.sheets).not.toContain('Alertes_Reappro_C3');
  });
});
