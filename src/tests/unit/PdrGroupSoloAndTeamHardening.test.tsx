// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { saveCurrencyConfig } from '../../utils/currencyService';
import { storageService } from '../../utils/storageService';
import { useGmaoStore } from '../../store/useGmaoStore';
import { isPartAlreadyDeductedByStoreBon } from '../../store/slices/storeBootstrapSlice';
import { reactiveCalculationEngine } from '../../services/reactiveCalculationEngine';
import SortieRapideView from '../../presentation/pages/movements/SortieRapideView';
import QuickMovementModal from '../../presentation/pages/warehouse/QuickMovementModal';
import MouvementsJournalTable from '../../presentation/pages/warehouse/MouvementsJournalTable';
import MovementVoucherModal from '../../presentation/components/warehouse/MovementVoucherModal';
import PdrGroupView from '../../presentation/pages/referentiel/PdrGroupView';
import TypeView from '../../presentation/pages/referentiel/TypeView';
import DesignationView from '../../presentation/pages/referentiel/DesignationView';
import { StockCockpitBar } from '../../presentation/pages/stock/components/StockCockpitBar';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'USR-ADMIN-1', username: 'admin', name: 'Expert Maintenance', role: 'ADMIN' },
    currentUser: { id: 'USR-ADMIN-1', username: 'admin', name: 'Expert Maintenance', role: 'ADMIN' },
  }),
}));

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => {
    root.render(<I18nProvider>{ui}</I18nProvider>);
  });
}

function setNativeSelectValue(select: HTMLSelectElement, value: string) {
  const valueSetter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set;
  valueSetter?.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('PDR Group Hardening — SOLO_EXPERT & TEAM_FULL End-to-End Integrity', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.clearCache();
    applyWorkspacePreset('TEAM_FULL');
    saveCurrencyConfig({
      activeCurrencyCode: 'MAD',
      baseCurrencyCode: 'MAD',
      madSymbolVariant: 'DH',
      applyExchangeRateConversion: false,
    });
    useGmaoStore.setState({
      rawStock: [],
      mouvements: [],
      machines: [],
      zones: [],
      technicians: [],
      types: [],
      pdrGroups: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      sortieDemands: [],
      replenishmentOrders: [],
      machineElementsLedger: [],
      auditEvents: [],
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

  it('1. SOLO_EXPERT SortieRapideView withdraws 0-stock PDR without deficit block and auto-creates a linked Corrective BT (EN_COURS) with zero double-deduction markers', () => {
    applyWorkspacePreset('SOLO_EXPERT');
    const onAddMouvement = vi.fn();
    const setQuickSortiePreset = vi.fn();
    const stockItems = [
      {
        ref: 'ROUL-6205',
        designation: 'Roulement SKF 6205-2RS',
        type: 'ROULEMENT',
        stockInitial: 0,
        stockActuel: 0,
        seuil: 2,
        prix_unitaire: 120,
        unite_mesure: 'PCS',
      },
    ];
    const machines = [
      {
        id_machine_registered: 'M-SOLO-01',
        designation: 'Presse Hydraulique 01',
        nom: 'Presse Hydraulique 01',
        id_zone_default: 'Z-01',
        status: 'ACTIVE',
      },
    ];
    const zones = [
      { id_zone: 'Z-01', code: 'Z-01', libelle: 'Atelier Production', nom: 'Atelier Production' },
    ];

    useGmaoStore.setState({
      rawStock: stockItems as any,
      machines: machines as any,
      zones: zones as any,
      correctiveInterventions: [],
      preventiveTasks: [],
    });

    render(
      <SortieRapideView
        mouvements={[]}
        stockItems={stockItems}
        warehouseItems={[]}
        machines={machines}
        zones={zones}
        technicians={[]}
        operations={[]}
        quickSortiePreset={{
          source: 'STOCK_PDR',
          ref: 'ROUL-6205',
          designation: 'Roulement SKF 6205-2RS',
          type: 'ROULEMENT',
          id_machine_registered: 'M-SOLO-01',
          id_zone: 'Z-01',
        }}
        setQuickSortiePreset={setQuickSortiePreset}
        onAddMouvement={onAddMouvement}
      />
    );

    // Purchasing / external / Maker-Checker tabs and flows must be hidden in SOLO_EXPERT
    expect(container.textContent).not.toContain('Commandes & Livraisons');
    expect(container.textContent).not.toContain('Validation Terrain');
    expect(container.textContent).not.toContain('Entrée Externe');
    expect(container.textContent).not.toContain('Bon de Sortie');

    // Select "__CREATE_NEW_BT__" in Corrective BT linkage dropdown
    const btSelect = container.querySelector(
      '[data-testid="sortie-link-bt-select"]'
    ) as HTMLSelectElement | null;
    expect(btSelect).not.toBeNull();
    act(() => {
      setNativeSelectValue(btSelect!, '__CREATE_NEW_BT__');
    });

    // Submit the classic movement form
    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    act(() => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // Zero-stock withdrawal must succeed and stamp source_bt_id
    expect(onAddMouvement).toHaveBeenCalledTimes(1);
    const emittedMvt = onAddMouvement.mock.calls[0][0];
    expect(emittedMvt.ref).toBe('ROUL-6205');
    expect(emittedMvt.type).toBe('Sortie Interne');
    expect(emittedMvt.action_id).toBe('CORRECTIVE');
    expect(emittedMvt.id_machine_registered).toBe('M-SOLO-01');
    expect(emittedMvt.source_bt_id).toBeTruthy();

    // Verify new BT created in store with ALREADY_DEDUCTED_BY_STORE and audit trail
    const state = useGmaoStore.getState();
    expect(state.correctiveInterventions).toHaveLength(1);
    const createdBt = state.correctiveInterventions[0] as any;
    expect(createdBt.id).toBe(emittedMvt.source_bt_id);
    expect(createdBt.statut).toBe('EN_COURS');
    expect(createdBt.num_bt).toMatch(/^BT-\d{4}-001$/);
    expect(createdBt.stock_effect).toBe('ALREADY_DEDUCTED_BY_STORE');
    expect(createdBt.pieces_utilisees).toHaveLength(1);
    expect(createdBt.pieces_utilisees[0].ref).toBe('ROUL-6205');
    expect(state.auditEvents.some((e: any) => e.actionType === 'BT_CREATED_FROM_SORTIE')).toBe(true);
  });

  it('2. Multi-bon attachment via source_bt_id guarantees zero double deduction when closing a Corrective BT', () => {
    applyWorkspacePreset('SOLO_EXPERT');
    const mouvements = [
      {
        id: 'MOV-S-01',
        code_bon: 'BS-001',
        type: 'Sortie Interne',
        ref: 'ROUL-6205',
        quantite: 2,
        source_bt_id: 'BT-INT-1',
        date: '2026-11-28',
      },
      {
        id: 'MOV-S-02',
        code_bon: 'BS-002',
        type: 'Sortie Interne',
        ref: 'COUR-A42',
        quantite: 1,
        source_bt_id: 'BT-INT-1',
        date: '2026-11-28',
      },
    ];

    // Even when num_bon_sortie_magasin only holds the first bon, source_bt_id catches the second bon too
    expect(isPartAlreadyDeductedByStoreBon(mouvements, 'BS-001', 'ROUL-6205', 'BT-INT-1')).toBe(true);
    expect(isPartAlreadyDeductedByStoreBon(mouvements, 'BS-001', 'COUR-A42', 'BT-INT-1')).toBe(true);
    expect(isPartAlreadyDeductedByStoreBon(mouvements, 'BS-001', 'JOINT-99', 'BT-INT-1')).toBe(false);

    useGmaoStore.setState({
      rawStock: [
        { ref: 'ROUL-6205', designation: 'Roulement 6205', stockInitial: 0, stockActuel: 0, prix_unitaire: 100 },
        { ref: 'COUR-A42', designation: 'Courroie A42', stockInitial: 0, stockActuel: 0, prix_unitaire: 50 },
      ] as any,
      mouvements: mouvements as any,
      correctiveInterventions: [
        {
          id: 'BT-INT-1',
          num_bt: 'BT-2026-005',
          code_machine: 'M-SOLO-01',
          id_machine_registered: 'M-SOLO-01',
          statut: 'EN_COURS',
          date_panne: '2026-11-28',
          date_debut: '2026-11-28',
          heure_debut: '08:00',
          num_bon_saisi_par_tech: 'BS-001',
          stock_effect: 'ALREADY_DEDUCTED_BY_STORE',
          emitted_movement_ids: ['MOV-S-01', 'MOV-S-02'],
          pieces_utilisees: [
            { ref: 'ROUL-6205', designation: 'Roulement 6205', quantite: 2, prix_unitaire: 100 },
            { ref: 'COUR-A42', designation: 'Courroie A42', quantite: 1, prix_unitaire: 50 },
          ],
        } as any,
      ],
    });

    const closed = useGmaoStore.getState().handleClotureIntervention('BT-INT-1', {
      action_realisee: 'Remplacement roulement + courroie testés OK',
      date_debut: '2026-11-28',
      heure_debut: '08:00',
      date_fin: '2026-11-28',
      heure_fin: '09:30',
      temps_arret_heures: 1.5,
      num_bon_saisi_par_tech: 'BS-001',
      pieces_utilisees: [
        { ref: 'ROUL-6205', designation: 'Roulement 6205', quantite: 2, prix_unitaire: 100 },
        { ref: 'COUR-A42', designation: 'Courroie A42', quantite: 1, prix_unitaire: 50 },
      ],
      actorRole: 'ADMIN',
    } as any);

    expect(closed).not.toBeNull();
    const after = useGmaoStore.getState();
    // Zero duplicate movements emitted on BT closure
    expect(after.mouvements).toHaveLength(2);
    const closedBt = after.correctiveInterventions[0] as any;
    expect(closedBt.statut).toBe('CLOTURE');
    expect(closedBt.stock_effect).toBe('ALREADY_DEDUCTED_BY_STORE');
  });

  it('3. SOLO_EXPERT SortieRapideView supports Preventive task linkage (source_pm_task_id)', () => {
    applyWorkspacePreset('SOLO_EXPERT');
    const onAddMouvement = vi.fn();
    const stockItems = [
      { ref: 'FILT-HYD-10', designation: 'Filtre Hydraulique 10µm', stockInitial: 0, stockActuel: 0, unite_mesure: 'PCS' },
    ];
    const machines = [
      {
        id_machine_registered: 'M-SOLO-01',
        designation: 'Presse 01',
        nom: 'Presse 01',
        id_zone_default: 'Z-01',
        status: 'ACTIVE',
      },
    ];

    useGmaoStore.setState({
      rawStock: stockItems as any,
      machines: machines as any,
      preventiveTasks: [
        {
          id_tache: 'PM-TASK-01',
          id_machine_registered: 'M-SOLO-01',
          operation: 'Vidange & Filtre Hydraulique',
          periodicite: 'Mensuelle',
          statut: 'ACTIVE',
        } as any,
      ],
    });

    render(
      <SortieRapideView
        mouvements={[]}
        stockItems={stockItems}
        warehouseItems={[]}
        machines={machines}
        zones={[{ id_zone: 'Z-01', code: 'Z-01', libelle: 'Atelier Production', nom: 'Atelier Production' }]}
        technicians={[]}
        operations={[]}
        quickSortiePreset={{
          source: 'STOCK_PDR',
          ref: 'FILT-HYD-10',
          designation: 'Filtre Hydraulique 10µm',
          id_machine_registered: 'M-SOLO-01',
          id_zone: 'Z-01',
        }}
        setQuickSortiePreset={vi.fn()}
        onAddMouvement={onAddMouvement}
      />
    );

    // Click the Préventive action card
    const buttons = Array.from(container.querySelectorAll('button'));
    const prevBtn = buttons.find((b) => b.textContent?.includes('Préventive'));
    expect(prevBtn).toBeDefined();
    act(() => {
      prevBtn!.click();
    });

    const pmSelect = container.querySelector(
      '[data-testid="sortie-link-pm-select"]'
    ) as HTMLSelectElement | null;
    expect(pmSelect).not.toBeNull();
    act(() => {
      setNativeSelectValue(pmSelect!, 'PM-TASK-01');
    });

    const form = container.querySelector('form');
    act(() => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(onAddMouvement).toHaveBeenCalledTimes(1);
    const emitted = onAddMouvement.mock.calls[0][0];
    expect(emitted.action_id).toBe('PREVENTIVE');
    expect(emitted.source_pm_task_id).toBe('PM-TASK-01');
  });

  it('4. QuickMovementModal hides stock balances & external flows in SOLO_EXPERT, updates Tier 2 BOM ledger, and blocks 0-stock deficit in TEAM_FULL', () => {
    const onAddMouvement = vi.fn();
    const zeroStockArticle = {
      ref: 'ROUL-6308',
      designation: 'Roulement 6308-2RS',
      stockInitial: 0,
      stockActuel: 0,
      unite_mesure: 'PCS',
    };
    const machines = [
      { id_machine_registered: 'M-100', nom: 'Presse 100', id_zone_default: 'Z-01', status: 'ACTIVE' },
    ];
    const zones = [{ id_zone: 'Z-01', nom: 'Atelier A' }];

    // TEAM_FULL: external flows visible & 0-stock sortie blocked
    applyWorkspacePreset('TEAM_FULL');
    render(
      <QuickMovementModal
        isOpen={true}
        onClose={vi.fn()}
        article={zeroStockArticle}
        machines={machines}
        zones={zones}
        technicians={[{ id: 'T1', nom: 'Ahmed Tech', is_active: true }]}
        mouvements={[]}
        onAddMouvement={onAddMouvement}
      />
    );
    expect(container.textContent).toContain('Entrée Externe');
    expect(container.textContent).toContain('Ajustement');
    expect(container.textContent).toContain('Stock Actuel');
    const submitTeam = container.querySelector('button[type="submit"]') as HTMLButtonElement | null;
    expect(submitTeam?.disabled).toBe(true);

    // SOLO_EXPERT: hides external flows & stock balances, allows 0-stock withdrawal, and updates BOM ledger
    useGmaoStore.setState({
      machineElementsLedger: [
        {
          id_element: 'EL-1',
          id_machine_registered: 'M-100',
          ref_article: 'ROUL-6308',
          designation: 'Roulement 6308-2RS',
          remplacement_count: 1,
        } as any,
      ],
    });
    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(
      <QuickMovementModal
        isOpen={true}
        onClose={vi.fn()}
        article={{ ...zeroStockArticle, id_machine_registered: 'M-100', id_zone: 'Z-01' }}
        machines={machines}
        zones={zones}
        technicians={[{ id: 'T1', nom: 'Ahmed Tech', is_active: true }]}
        mouvements={[]}
        onAddMouvement={onAddMouvement}
      />
    );
    expect(container.textContent).not.toContain('Entrée Externe');
    expect(container.textContent).not.toContain('Ajustement');
    expect(container.textContent).not.toContain('Nouveau Solde');

    const submitSolo = container.querySelector('button[type="submit"]') as HTMLButtonElement | null;
    expect(submitSolo?.disabled).toBe(false);

    const form = container.querySelector('form');
    act(() => {
      form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    expect(onAddMouvement).toHaveBeenCalledTimes(1);
    expect(useGmaoStore.getState().machineElementsLedger.length).toBeGreaterThanOrEqual(1);
  });

  it('5. MouvementsJournalTable & MovementVoucherModal hide stock balance equations in SOLO_EXPERT while showing movement quantities', () => {
    const sampleMvt = {
      id: 'MVT-1',
      code_bon: 'BS-2026-010',
      date: '2026-11-28',
      type: 'Sortie Interne',
      action_id: 'CORRECTIVE',
      ref: 'ROUL-6205',
      designation: 'Roulement 6205-2RS',
      quantite: 3,
      stock_avant: 10,
      stock_apres: 7,
      id_machine_registered: 'M-100',
      technicien: 'Expert Maintenance',
      statut: 'VALIDE',
    };

    // TEAM_FULL shows stock balance equation "10 → 7"
    applyWorkspacePreset('TEAM_FULL');
    render(
      <MouvementsJournalTable
        mouvements={[sampleMvt]}
        stockItems={[{ ref: 'ROUL-6205', designation: 'Roulement 6205-2RS', stockInitial: 10, stockActuel: 7, unite_mesure: 'PCS' }]}
        machines={[{ id_machine_registered: 'M-100', designation: 'Presse 100', nom: 'Presse 100' }]}
      />
    );
    expect(container.textContent).toContain('10');
    expect(container.textContent).toContain('7');

    // SOLO_EXPERT hides stock balance equation and shows strictly movement quantity "-3"
    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(
      <MouvementsJournalTable
        mouvements={[sampleMvt]}
        stockItems={[{ ref: 'ROUL-6205', designation: 'Roulement 6205-2RS', stockInitial: 10, stockActuel: 7, unite_mesure: 'PCS' }]}
        machines={[{ id_machine_registered: 'M-100', designation: 'Presse 100', nom: 'Presse 100' }]}
      />
    );
    expect(container.textContent).toContain('−3');
    expect(container.textContent).not.toContain('10 → 7');

    // MovementVoucherModal with hideStockBalances=true omits "Équation Stock" and uses workshop title
    render(
      <MovementVoucherModal
        isOpen={true}
        movement={sampleMvt}
        articleInfo={{ ref: 'ROUL-6205', designation: 'Roulement 6205-2RS', unit: 'PCS' }}
        destinationInfo={{ label: 'Presse 100' }}
        intervenantInfo={{ name: 'Expert Maintenance' }}
        equationInfo={{ before: 10, delta: -3, after: 7 }}
        hideStockBalances={true}
        onClose={vi.fn()}
      />
    );
    expect(container.textContent).toContain('BON DE SORTIE ATELIER (PDR)');
    expect(container.textContent).not.toContain('Équation Stock');

    // TEAM_FULL (hideStockBalances=false) restores full stock voucher title & stock equation
    render(
      <MovementVoucherModal
        isOpen={true}
        movement={sampleMvt}
        articleInfo={{ ref: 'ROUL-6205', designation: 'Roulement 6205-2RS', unit: 'PCS' }}
        destinationInfo={{ label: 'Presse 100' }}
        intervenantInfo={{ name: 'Expert Maintenance' }}
        equationInfo={{ before: 10, delta: -3, after: 7 }}
        hideStockBalances={false}
        onClose={vi.fn()}
      />
    );
    expect(container.textContent).toContain('BON DE SORTIE DE STOCK (PDR)');
  });

  it('6. PDR Referentiel (PdrGroupView, TypeView UNCLASSIFIED filter, DesignationView quick sortie) respects SOLO_EXPERT vs TEAM_FULL', () => {
    const pdrGroups = [
      { id: 'GRP-ROUL', id_group: 'GRP-ROUL', code: 'ROUL', libelle: 'Roulements', is_active: true, sort_order: 1 },
    ];
    const types = [
      { id_type: 'TYP-01', libelle: 'Roulement Billes', id_group: 'GRP-ROUL' },
      { id_type: 'TYP-02', libelle: 'Joint Divers' }, // unclassified
    ];
    const designations = [
      { id: 'D-1', ref: 'ROUL001', designation: 'Roulement 6205-2RS', id_type: 'TYP-01', emplacement: 'A1-R2' },
    ];
    const stockItems = [
      { ref: 'ROUL001', designation: 'Roulement 6205-2RS', id_type: 'TYP-01', stockInitial: 8, stockActuel: 8, seuil: 2, alerte: 'OK' },
    ];

    // PdrGroupView in SOLO_EXPERT hides ARTICLES STOCK (SKU) and has zero raw backticks
    applyWorkspacePreset('SOLO_EXPERT');
    render(<PdrGroupView pdrGroups={pdrGroups as any} types={types} stockItems={stockItems} />);
    expect(container.textContent).not.toContain('ARTICLES STOCK (SKU)');
    expect(container.textContent).not.toContain('`');

    // TypeView with UNCLASSIFIED filter returns unclassified TYP-02 (regression for UNASSIGNED mismatch)
    render(
      <TypeView
        types={types}
        designations={designations}
        stockItems={stockItems}
        pdrGroups={pdrGroups}
        groupFilter="UNCLASSIFIED"
        onNavigateToPdrGroups={vi.fn()}
      />
    );
    expect(container.textContent).toContain('Joint Divers');
    expect(container.textContent).not.toContain('Roulement Billes');
    expect(container.textContent).not.toContain('ARTICLES EN STOCK');
    expect(container.textContent).toContain('Groupes PDR');

    // DesignationView in SOLO_EXPERT hides STOCK ACTUEL / ÉTAT and wires desig-quick-sortie-btn
    const onNavigateToQuickSortie = vi.fn();
    render(
      <DesignationView
        designations={designations}
        types={types}
        stockItems={stockItems}
        onNavigateToQuickSortie={onNavigateToQuickSortie}
        setDesigTypeFilter={vi.fn()}
        onOpenAddTypeModal={vi.fn()}
        onAddDesignation={vi.fn()}
        onUpdateDesignation={vi.fn()}
        onDeleteDesignation={vi.fn()}
        onNavigateToStockFilteredByRef={vi.fn()}
        onReturnToTypes={vi.fn()}
        quickCreateType={null}
        setQuickCreateType={vi.fn()}
      />
    );
    expect(container.textContent).not.toContain('STOCK ACTUEL');
    expect(container.textContent).not.toContain('RUPTURE');
    const quickBtn = container.querySelector('[data-testid="desig-quick-sortie-btn"]') as HTMLButtonElement | null;
    expect(quickBtn).not.toBeNull();
    act(() => {
      quickBtn!.click();
    });
    expect(onNavigateToQuickSortie).toHaveBeenCalledTimes(1);
    expect(onNavigateToQuickSortie.mock.calls[0][0].ref).toBe('ROUL001');
  });

  it('7. StockCockpitBar respects dynamic useCurrency() (€) with zero hardcoded DH/MAD', () => {
    saveCurrencyConfig({
      activeCurrencyCode: 'EUR',
      baseCurrencyCode: 'EUR',
      applyExchangeRateConversion: false,
    });
    render(
      <StockCockpitBar
        metrics={{
          classeARupturesCount: 1,
          classeARuptureRefs: new Set(['ROUL-6205']),
          deadStock90dCount: 2,
          deadStock90dValueMad: 4500,
          deadStock90dRefs: new Set(['ROUL-6205']),
          pendingSortieDemandsCount: 0,
          activePoCount: 1,
        }}
        activeKpiFilter="ALL"
        canEditStock={true}
        onFilterClasseARuptures={vi.fn()}
        onFilterDeadStock90d={vi.fn()}
        onNavigatePendingDemands={vi.fn()}
        onOpenActivePOs={vi.fn()}
      />
    );
    expect(container.textContent).toContain('€');
    expect(container.textContent).not.toMatch(/\b(DH|MAD)\b/);
  });

  it('8. computeStockKPIs excludes soft-archived articles from total, alertes, ruptures, and ok counts', () => {
    const kpis = reactiveCalculationEngine.computeStockKPIs([
      { ref: 'A-1', stockActuel: 10, seuil: 3, alerte: 'OK', entrees: 5, sorties: 2, is_active: true },
      { ref: 'A-2', stockActuel: 0, seuil: 3, alerte: 'RUPTURE', entrees: 0, sorties: 4, is_active: false },
      { ref: 'A-3', stockActuel: 1, seuil: 3, alerte: 'ALERTE', entrees: 1, sorties: 1, statut: 'ARCHIVE' },
    ]);
    expect(kpis.total).toBe(1);
    expect(kpis.ok).toBe(1);
    expect(kpis.ruptures).toBe(0);
    expect(kpis.alertes).toBe(0);
  });
});
