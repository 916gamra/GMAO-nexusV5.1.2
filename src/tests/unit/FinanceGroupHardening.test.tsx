// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { ROLES } from '../../core/security/Roles';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { storageService } from '../../utils/storageService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import {
  EMPTY_FISCAL_BUDGET,
  type HistoricalExchangeRate,
} from '../../domain/finance/entities/FinancialBudget';
import FinanceView from '../../presentation/pages/finance/FinanceView';
import {
  FinanceBudgetEditModal,
  FinanceFormulasModal,
} from '../../presentation/pages/finance/components/FinanceModals';
import { FinanceCurrencyMatrixSubTab } from '../../presentation/pages/finance/components/FinanceSubTabs';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface MockUser {
  id: string;
  name: string;
  nom: string;
  role: string;
  matricule: string;
}

let mockCurrentUser: MockUser | null = {
  id: 'ADM-01',
  name: 'Directeur Financier',
  nom: 'Directeur Financier',
  role: ROLES.ADMIN,
  matricule: 'DAF-01',
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockCurrentUser,
  }),
}));

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => {
    root.render(<I18nProvider>{ui}</I18nProvider>);
  });
}

function setSessionUser(user: MockUser | null) {
  mockCurrentUser = user;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    if (user) {
      window.sessionStorage.setItem('gmao_session_v2', JSON.stringify(user));
    } else {
      window.sessionStorage.removeItem('gmao_session_v2');
    }
  }
}

function pressEscape() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

function renderDefaultFinanceView() {
  render(
    <FinanceView
      machines={[{ id_machine_registered: 'M-01', nom: 'Presse Hydraulique 01' }]}
      stockItems={[]}
      mouvements={[]}
      correctiveInterventions={[]}
      preventiveExecutions={[]}
      sortiesExterne={[]}
    />
  );
}

describe('Group Coûts & Budgets (Finance) Hardening — RBAC, WCAG 2.2 AA, Modal Placement & SOLO/TEAM Parity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.clearCache();
    storageService.removeItem(STORAGE_KEYS.FINANCIAL_BUDGETS);
    storageService.removeItem(STORAGE_KEYS.CURRENCY_CONFIG);
    applyWorkspacePreset('TEAM_FULL');
    setSessionUser({
      id: 'ADM-01',
      name: 'Directeur Financier',
      nom: 'Directeur Financier',
      role: ROLES.ADMIN,
      matricule: 'DAF-01',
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
    vi.restoreAllMocks();
  });

  it('enforces fail-closed RBAC access denied screen for unauthorized role (TECHNICIEN) and unauthenticated user', () => {
    setSessionUser({
      id: 'TECH-01',
      name: 'Technicien Terrain',
      nom: 'Technicien Terrain',
      role: ROLES.TECHNICIEN,
      matricule: 'T-01',
    });
    renderDefaultFinanceView();

    const denied = container.querySelector('[data-testid="finance-access-denied"]');
    expect(denied).not.toBeNull();
    expect(container.textContent).toContain('Accès réservé au Pilotage Financier');
    expect(container.querySelector('[data-testid="finance-edit-budget-btn"]')).toBeNull();
    expect(container.querySelector('[data-testid="finance-export-excel-btn"]')).toBeNull();

    setSessionUser(null);
    renderDefaultFinanceView();
    expect(container.querySelector('[data-testid="finance-access-denied"]')).not.toBeNull();
  });

  it('exposes authorized controls with Type B export marker and toggles SOLO_EXPERT badge accurately', () => {
    applyWorkspacePreset('SOLO_EXPERT');
    renderDefaultFinanceView();

    const soloBadge = container.querySelector('[data-testid="solo-expert-badge"]');
    expect(soloBadge).not.toBeNull();
    expect(soloBadge?.textContent).toContain('Mode Solo Expert');

    const editBtn = container.querySelector('[data-testid="finance-edit-budget-btn"]');
    expect(editBtn).not.toBeNull();

    const exportBtn = container.querySelector('[data-testid="finance-export-excel-btn"]');
    expect(exportBtn).not.toBeNull();
    expect(exportBtn?.getAttribute('data-export-type')).toBe('type_b');
    expect(exportBtn?.getAttribute('aria-label')).toContain('Type B');

    applyWorkspacePreset('TEAM_FULL');
    renderDefaultFinanceView();
    expect(container.querySelector('[data-testid="solo-expert-badge"]')).toBeNull();
  });

  it('exposes semantic tablist/tab/aria-selected navigation and aria-pressed currency & period toggles', () => {
    renderDefaultFinanceView();

    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist).not.toBeNull();
    const tabs = Array.from(tablist!.querySelectorAll('[role="tab"]')) as HTMLButtonElement[];
    expect(tabs).toHaveLength(7);
    expect(tabs.filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);

    // Switch to Simulation ISO 55000 & Weibull tab and verify panel mounts cleanly
    const apmTab = tabs.find((t) => t.textContent?.includes('Simulation ISO 55000'));
    expect(apmTab).toBeDefined();
    act(() => {
      apmTab!.click();
    });
    expect(apmTab!.getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('[data-testid="finance-apm-lifecycle-panel"]')).not.toBeNull();

    // Switch to Valorisation PDR tab and confirm aria-selected updates
    const invTab = tabs.find((t) => t.textContent?.includes('Valorisation PDR'));
    expect(invTab).toBeDefined();
    act(() => {
      invTab!.click();
    });
    expect(invTab!.getAttribute('aria-selected')).toBe('true');

    // Return to default budgets tab to verify period toggle group
    act(() => {
      tabs[0].click();
    });
    const periodGroup = container.querySelector('[role="group"][aria-label="Mode de période budgétaire"]');
    expect(periodGroup).not.toBeNull();
    const periodBtns = Array.from(periodGroup!.querySelectorAll('button[aria-pressed]')) as HTMLButtonElement[];
    expect(periodBtns).toHaveLength(3);

    const monthlyBtn = periodBtns.find((b) => /Mensuel/i.test(b.textContent || ''));
    expect(monthlyBtn).toBeDefined();
    act(() => {
      monthlyBtn!.click();
    });
    expect(monthlyBtn!.getAttribute('aria-pressed')).toBe('true');

    // Verify currency toggle exposes aria-pressed and switches cleanly
    const eurBtn = Array.from(container.querySelectorAll('button[aria-pressed]')).find(
      (b) => (b.textContent || '').includes('EUR (€ Euro)')
    ) as HTMLButtonElement | undefined;
    expect(eurBtn).toBeDefined();
    act(() => {
      eurBtn!.click();
    });
    expect(eurBtn!.getAttribute('aria-pressed')).toBe('true');
  });

  it('mounts FinanceBudgetEditModal outside AnimatedPage container when opened from FinanceView', () => {
    renderDefaultFinanceView();

    const editBtn = container.querySelector('[data-testid="finance-edit-budget-btn"]') as HTMLButtonElement;
    expect(editBtn).not.toBeNull();
    act(() => {
      editBtn.click();
    });

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();

    // AnimatedPage wrapper is container.children[0]; modal backdrop must be its sibling (not nested inside AnimatedPage)
    const animatedRoot = container.children[0];
    expect(animatedRoot.contains(dialog)).toBe(false);
    expect(container.contains(dialog)).toBe(true);

    // Pressing Escape dismisses the modal via useModalDialogA11y
    pressEscape();
    expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeNull();
  });

  it('FinanceBudgetEditModal fails closed when canManage=false, binds labels, closes on Escape/backdrop, and saves when authorized', () => {
    const onClose = vi.fn();
    const onSave = vi.fn();

    // Fail-closed: returns null when canManage=false
    render(
      <FinanceBudgetEditModal
        open={true}
        canManage={false}
        editBudgetDraft={EMPTY_FISCAL_BUDGET}
        setEditBudgetDraft={vi.fn()}
        onClose={onClose}
        onSave={onSave}
      />
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // Authorized rendering
    render(
      <FinanceBudgetEditModal
        open={true}
        canManage={true}
        editBudgetDraft={EMPTY_FISCAL_BUDGET}
        setEditBudgetDraft={vi.fn()}
        onClose={onClose}
        onSave={onSave}
      />
    );

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    const labelledBy = dialog!.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).not.toBeNull();

    // Verify all 8 form controls have matching htmlFor/id bindings
    const labels = Array.from(dialog!.querySelectorAll('label[for]'));
    expect(labels.length).toBeGreaterThanOrEqual(8);
    for (const label of labels) {
      const targetId = label.getAttribute('for');
      expect(targetId).toBeTruthy();
      expect(document.getElementById(targetId!)).not.toBeNull();
    }

    // Save button invokes onSave + onClose
    const saveBtn = container.querySelector('[data-testid="finance-budget-save-btn"]') as HTMLButtonElement;
    expect(saveBtn).not.toBeNull();
    act(() => {
      saveBtn.click();
    });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    // Backdrop click closes modal via semantic dismiss button
    const backdrop = container.querySelector('[data-testid="modal-backdrop-dismiss"]') as HTMLButtonElement;
    expect(backdrop).not.toBeNull();
    act(() => {
      backdrop.click();
    });
    expect(onClose).toHaveBeenCalledTimes(2);

    // Escape closes modal
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('FinanceFormulasModal exposes WCAG dialog attributes and dismisses on Escape and backdrop click', () => {
    const onClose = vi.fn();
    render(
      <FinanceFormulasModal
        open={true}
        onClose={onClose}
        formulas={[
          { title: 'TCO', formula: 'PDR + MO + Ext', description: 'Coût total de possession' },
        ]}
      />
    );

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();
    const labelledBy = dialog!.getAttribute('aria-labelledby');
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).not.toBeNull();

    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);

    const backdrop = container.querySelector('[data-testid="modal-backdrop-dismiss"]') as HTMLButtonElement;
    expect(backdrop).not.toBeNull();
    act(() => {
      backdrop.click();
    });
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('FinanceCurrencyMatrixSubTab hides mutation controls when canManage=false and allows guarded delete when canManage=true', () => {
    const rates: HistoricalExchangeRate[] = [
      {
        id: 'RATE-EUR-1',
        sourceCurrency: 'EUR',
        targetCurrency: 'MAD',
        rate: 10.85,
        date: '2026-06-01',
        note: 'Cours officiel BAM',
      },
      {
        id: 'RATE-EUR-2',
        sourceCurrency: 'EUR',
        targetCurrency: 'MAD',
        rate: 10.92,
        date: '2026-06-15',
        note: 'Révision mensuelle',
      },
    ];
    const onAdd = vi.fn();
    const onDelete = vi.fn();

    render(
      <FinanceCurrencyMatrixSubTab
        exchangeRates={rates}
        symbol="DH"
        baseCurrencyCode="MAD"
        canManage={false}
        onAddExchangeRate={onAdd}
        onDeleteExchangeRate={onDelete}
      />
    );
    expect(container.querySelector('[data-testid="finance-exchange-rate-form"]')).toBeNull();
    expect(container.querySelector('button[aria-label*="Supprimer le taux"]')).toBeNull();

    render(
      <FinanceCurrencyMatrixSubTab
        exchangeRates={rates}
        symbol="DH"
        baseCurrencyCode="MAD"
        canManage={true}
        onAddExchangeRate={onAdd}
        onDeleteExchangeRate={onDelete}
      />
    );
    expect(container.querySelector('[data-testid="finance-exchange-rate-form"]')).not.toBeNull();

    const deleteBtn = container.querySelector('button[aria-label*="Supprimer le taux"]') as HTMLButtonElement;
    expect(deleteBtn).not.toBeNull();
    act(() => {
      deleteBtn.click();
    });
    expect(onDelete).toHaveBeenCalledWith('RATE-EUR-1');
  });
});
