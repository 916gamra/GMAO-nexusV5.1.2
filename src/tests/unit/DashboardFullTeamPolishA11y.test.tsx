import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Package } from 'lucide-react';
import GmaoKpiCard from '../../presentation/components/common/GmaoKpiCard';
import { DashboardExecutiveAndQuickNav } from '../../presentation/pages/dashboard/components/DashboardExecutiveAndQuickNav';
import { DashboardWatchlistAndFeed } from '../../presentation/pages/dashboard/components/DashboardWatchlistAndFeed';
import { DashboardTrustAndRadarStrip } from '../../presentation/pages/dashboard/components/DashboardTrustAndRadarStrip';
import {
  DashboardFormulasModal,
  DashboardPurchaseOrderModal,
  type DashboardOrderFormState,
} from '../../presentation/pages/dashboard/components/DashboardModals';
import {
  buildAdminValidationRadar,
  selectValidationCenterQueues,
} from '../../core/security/validationReconciliation';

const mockT = (key: string, params?: Record<string, string | number>) => {
  if (key === 'dashboard.watchlist.moreCriticalItems') {
    if (params?.count !== undefined) {
      return `+${params.count} autres articles sous seuil critique`;
    }
    return '+{{count}} autres articles sous seuil critique';
  }
  return key;
};

describe('Dashboard Full Team — Phase 1 & 2 Visual Polish & WCAG 2.1 AA Accessibility', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  });

  it('GmaoKpiCard exposes role="button", tabIndex=0, and activates via Enter and Space keys', async () => {
    const onClick = vi.fn();
    await act(async () => {
      root.render(
        <GmaoKpiCard
          id="kpi-test-card"
          title="Articles"
          value={42}
          icon={Package}
          color="blue"
          progressBarPercent={75}
          onClick={onClick}
        />
      );
    });

    const card = container.querySelector('#kpi-test-card') as HTMLElement | null;
    expect(card).not.toBeNull();
    expect(card?.getAttribute('role')).toBe('button');
    expect(card?.getAttribute('tabindex')).toBe('0');

    await act(async () => {
      card?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      card?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('DashboardExecutiveAndQuickNav renders semantic <button type="button"> for interactive Executive Pulse cards', async () => {
    const onPrev = vi.fn();
    const onCorr = vi.fn();
    const onSortie = vi.fn();

    await act(async () => {
      root.render(
        <DashboardExecutiveAndQuickNav
          t={mockT}
          executiveMaintenanceSummary={{
            pmTotalCount: 10,
            pmDoneCount: 8,
            pmOverdueCount: 1,
            pmComplianceRate: 80,
            openDiCount: 2,
            plannedBtCount: 3,
            liveBtCount: 1,
            activeCorrectiveTotal: 6,
            closedBtCount: 12,
            mttrDisplay: '45 min',
          }}
          machineHealth={{ enService: 9, total: 10, availabilityRate: 90 }}
          pendingOrdersCount={2}
          pendingExternalRepairsCount={1}
          canAccessPreventiveTab={true}
          canAccessCorrectiveTab={true}
          canAccessCorrectiveDiTab={true}
          canAccessCorrectiveBtTab={true}
          canAccessCorrectiveLiveTab={true}
          canAccessCorrectiveClotureTab={true}
          canAccessCorrectiveAnalyticsTab={true}
          canAccessSortieTab={true}
          canAccessStockTab={true}
          canAccessMachinesTab={true}
          canAccessEntrepotTab={true}
          canAccessZonesTab={true}
          canAccessUsersTab={true}
          canAccessSettingsTab={true}
          onNavigateToPreventive={onPrev}
          onNavigateToCorrective={onCorr}
          onNavigateToSortie={onSortie}
        />
      );
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.length).toBeGreaterThanOrEqual(4);
    for (const btn of buttons) {
      expect(btn.getAttribute('type')).toBe('button');
    }

    const complianceBtn = buttons.find((b) =>
      b.textContent?.includes('dashboard.execPulse.preventiveCompliance')
    );
    expect(complianceBtn).toBeDefined();
    await act(async () => {
      complianceBtn?.click();
    });
    expect(onPrev).toHaveBeenCalledTimes(1);
  });

  it('DashboardWatchlistAndFeed uses semantic th[scope="col"] and displays overflow CTA when > 8 critical items exist', async () => {
    const onNavigateToStock = vi.fn();
    const items = Array.from({ length: 11 }, (_, idx) => ({
      ref: `PDR-${idx + 1}`,
      designation: `Pièce critique ${idx + 1}`,
      stockActuel: idx === 0 ? 0 : 1,
      seuil: 5,
      alerte: idx === 0 ? 'RUPTURE' : 'ALERTE',
      emplacement: `A-${idx + 1}`,
    }));

    await act(async () => {
      root.render(
        <DashboardWatchlistAndFeed
          t={mockT}
          alertAndRuptureItems={items}
          isWatchlistReady={true}
          mouvements={[]}
          stockItems={items}
          isReadOnlyUser={false}
          canCreateMovement={true}
          canAccessStockTab={true}
          canAccessSortieTab={true}
          onNavigateToStock={onNavigateToStock}
          onOpenOrderForArticle={vi.fn()}
          onQuickSortie={vi.fn()}
        />
      );
    });

    const headers = Array.from(container.querySelectorAll('thead th'));
    expect(headers).toHaveLength(7);
    for (const th of headers) {
      expect(th.getAttribute('scope')).toBe('col');
    }

    const rows = container.querySelectorAll('tbody tr');
    expect(rows).toHaveLength(8);
    expect(container.textContent).toContain('+3 autres articles sous seuil critique');
  });

  it('DashboardTrustAndRadarStrip exposes aria-expanded on Field Radar and Retry button on sync error', async () => {
    const onRetry = vi.fn();
    const validationQueues = selectValidationCenterQueues({
      correctiveInterventions: [
        {
          id: 'WO-PEND-1',
          code_machine: 'MCH-01',
          num_bt: 'BT-PEND-1',
          anomalie: 'Fuite vérin',
          statut: 'EN_ATTENTE_VALIDATION',
          validation_status: 'PENDING_VALIDATION',
        },
      ],
      preventiveExecutions: [],
      sortieDemands: [],
    });
    const validationRadar = buildAdminValidationRadar({
      correctiveInterventions: validationQueues.pendingCorrective,
      preventiveExecutions: [],
      sortieDemands: [],
      mouvements: [],
      stockItems: [],
    });

    await act(async () => {
      root.render(
        <DashboardTrustAndRadarStrip
          t={mockT}
          syncTrust={{
            lastSyncAt: null,
            lastServerVersion: null,
            localModifiedAt: null,
            lastSyncStatus: 'ERROR',
            lastSyncError: 'Connection refused',
            lastSyncAttemptAt: '2026-06-15T10:00:00Z',
            hasUnresolvedConflict: false,
            unresolvedConflict: null,
          }}
          isSyncBusy={false}
          canSyncLan={true}
          canAccessSettingsTab={true}
          canAccessValidationCenterTab={true}
          canAccessCorrectiveBtTab={true}
          canAccessPreventiveTab={true}
          canAccessSortieTab={true}
          referentialAudit={{ summary: { totalFindings: 0 } }}
          validationQueues={validationQueues}
          validationRadar={validationRadar}
          isRadarExpanded={false}
          onToggleRadar={vi.fn()}
          onOpenConflictModal={vi.fn()}
          onQuickLanMerge={onRetry}
          onNavigateToSettings={vi.fn()}
          onNavigateToValidationCenter={vi.fn()}
        />
      );
    });

    const alertBanner = container.querySelector('[role="alert"]');
    expect(alertBanner).not.toBeNull();
    expect(alertBanner?.textContent).toContain('Connection refused');

    const retryBtn = Array.from(alertBanner?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('dashboard.radar.retrySyncBtn')
    );
    expect(retryBtn).toBeDefined();
    await act(async () => {
      retryBtn?.click();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);

    const radarToggle = container.querySelector(
      '[aria-controls="v4-admin-validation-radar-panel"]'
    ) as HTMLButtonElement | null;
    expect(radarToggle).not.toBeNull();
    expect(radarToggle?.getAttribute('aria-expanded')).toBe('false');
  });

  it('DashboardPurchaseOrderModal and DashboardFormulasModal expose dialog ARIA, label associations, no emojis, and close on Escape', async () => {
    const onCloseOrder = vi.fn();
    const orderForm: DashboardOrderFormState = {
      ref: 'ROUL-6204',
      designation: 'Roulement',
      quantite: 4,
      order_nature: 'STOCK_PERMANENT',
      fournisseur: 'SKF',
      technicien: '',
      id_zone: '',
      id_machine_registered: '',
      commentaire: '',
      code_bon: 'CMD-2026-001',
    };

    await act(async () => {
      root.render(
        <DashboardPurchaseOrderModal
          open={true}
          selectedArticleForOrder={null}
          orderForm={orderForm}
          setOrderForm={vi.fn()}
          stockItems={[]}
          activeTechnicians={[]}
          activeOperationsChefs={[]}
          onClose={onCloseOrder}
          onSubmit={vi.fn()}
        />
      );
    });

    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const titleId = dialog?.getAttribute('aria-labelledby');
    expect(titleId).toBeTruthy();
    expect(document.getElementById(titleId!)).not.toBeNull();

    // No raw emojis in order nature buttons
    expect(dialog?.textContent).not.toContain('📦');
    expect(dialog?.textContent).not.toContain('⚡');

    // Every label must reference an existing form control via htmlFor -> id
    const labels = Array.from(dialog?.querySelectorAll('label') ?? []);
    expect(labels.length).toBeGreaterThanOrEqual(7);
    for (const label of labels) {
      const targetId = label.getAttribute('for');
      expect(targetId).toBeTruthy();
      expect(document.getElementById(targetId!)).not.toBeNull();
    }

    // Pressing Escape closes modal
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onCloseOrder).toHaveBeenCalledTimes(1);

    // Now test Formulas modal tablist & Escape
    const onCloseFormulas = vi.fn();
    await act(async () => {
      root.render(
        <DashboardFormulasModal
          open={true}
          formulaTab="stock"
          setFormulaTab={vi.fn()}
          onClose={onCloseFormulas}
        />
      );
    });

    const formulasDialog = document.body.querySelector('[role="dialog"]');
    expect(formulasDialog).not.toBeNull();
    expect(formulasDialog?.querySelector('[role="tablist"]')).not.toBeNull();
    const tabs = Array.from(formulasDialog?.querySelectorAll('[role="tab"]') ?? []);
    expect(tabs).toHaveLength(3);
    expect(tabs[0].getAttribute('aria-selected')).toBe('true');

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onCloseFormulas).toHaveBeenCalledTimes(1);
  });
});
