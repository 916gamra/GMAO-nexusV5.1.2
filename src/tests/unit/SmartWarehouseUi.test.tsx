// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { saveCurrencyConfig } from '../../utils/currencyService';
import { storageService } from '../../utils/storageService';
import { useGmaoStore } from '../../store/useGmaoStore';
import EntrepotView from '../../presentation/pages/warehouse/EntrepotView';
import type { IMouvement, IStockItem, IWarehouseItem } from '../../types/domain';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: { id: 'ADMIN-1', nom: 'Admin Test', role: 'ADMIN', is_active: true },
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => {
    root.render(<I18nProvider>{ui}</I18nProvider>);
  });
}

describe('EntrepotView Smart Slotting & Preservation UI Integration', () => {
  beforeEach(() => {
    localStorage.clear();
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
      warehouseItems: [],
      mouvements: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      sortiesExterne: [],
      compFamilies: [],
      compTemplates: [],
      partGroups: [],
      partTypes: [],
      partDesignations: [],
      machines: [],
      zones: [],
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

  it('switches cleanly to Slotting & FEFO tab and renders honest empty states when store is empty', async () => {
    render(<EntrepotView warehouseItems={[]} stockItems={[]} mouvements={[]} />);

    const smartTabBtn = container.querySelector(
      '[data-testid="entrepot-tab-smart"]'
    ) as HTMLButtonElement | null;
    expect(smartTabBtn).not.toBeNull();

    await act(async () => {
      smartTabBtn!.click();
    });

    const smartView = container.querySelector('[data-testid="smart-warehouse-view"]');
    expect(smartView).not.toBeNull();
    expect(container.textContent).toContain('Aucune référence PDR ou pièce en stock à analyser');
    expect(container.textContent).toContain('Aucun moteur, pompe ou réducteur en réserve entrepôt');
    expect(container.textContent).toContain('Aucun lot avec date de péremption suivi actuellement');
  });

  it('displays ABC-XYZ recommendations, FEFO quarantine, and persists bin relocation & 450° shaft rotation', async () => {
    const onUpdateArticle = vi.fn().mockResolvedValue(true);
    const onUpdateWarehouseItem = vi.fn();
    const showToast = vi.fn();

    const todayIso = new Date().toISOString().slice(0, 10);
    const oldRotationIso = new Date(Date.now() - 120 * 86_400_000).toISOString();

    const stockItems: IStockItem[] = [
      {
        id: 'STK-HEAVY',
        ref: 'PAL-REDUC-30',
        designation: 'Réducteur Lourd 30kg',
        stockInitial: 5,
        stockActuel: 4,
        prixUnitaire: 2400,
        poids_kg: 30,
        emplacement: 'ARCH-HAUT-04',
      },
      {
        id: 'STK-JOINT',
        ref: 'JOINT-VITON',
        designation: 'Kit Joints Viton HT',
        stockInitial: 0,
        stockActuel: 8,
        prixUnitaire: 120,
        poids_kg: 0.2,
        emplacement: 'Z-OR-PORTE-N2',
      },
    ];

    const warehouseItems: IWarehouseItem[] = [
      {
        id_warehouse_item: 'MOT-RES-09',
        nature: 'COMPONENT',
        designation: 'Moteur Électrique Réserve 18.5kW',
        status: 'En stock (Disponible)',
        rattachement_type: 'ENTREPOT',
        emplacement: 'MAG-C1',
        last_shaft_rotation_at: oldRotationIso,
        last_megger_test_at: oldRotationIso,
      },
    ];

    const mouvements: IMouvement[] = [
      {
        id: 'MV-1',
        code_bon: 'BS-01',
        date: todayIso,
        ref: 'PAL-REDUC-30',
        quantite: 2,
        type: 'Sortie',
      },
      {
        id: 'MV-EXP',
        code_bon: 'BE-01',
        date: '2026-01-05',
        ref: 'JOINT-VITON',
        quantite: 3,
        type: 'Entrée Fournisseur',
        lot_number: 'LOT-VITON-EXP',
        date_peremption: '2020-01-01',
      },
      {
        id: 'MV-VALID',
        code_bon: 'BE-02',
        date: todayIso,
        ref: 'JOINT-VITON',
        quantite: 5,
        type: 'Entrée Fournisseur',
        lot_number: 'LOT-VITON-OK',
        date_peremption: '2030-12-31',
      },
    ];

    render(
      <EntrepotView
        warehouseItems={warehouseItems}
        stockItems={stockItems}
        mouvements={mouvements}
        onUpdateArticle={onUpdateArticle}
        onUpdateWarehouseItem={onUpdateWarehouseItem}
        showToast={showToast}
      />
    );

    const smartTabBtn = container.querySelector(
      '[data-testid="entrepot-tab-smart"]'
    ) as HTMLButtonElement;
    await act(async () => {
      smartTabBtn.click();
    });

    expect(container.textContent).toContain('PAL-REDUC-30');
    expect(container.textContent).toContain('Conflit ergo.');
    expect(container.textContent).toContain('LOT-VITON-EXP');
    expect(container.textContent).toContain('LOT-VITON-OK');
    expect(container.textContent).toContain('MOT-RES-09');
    expect(container.textContent).toContain('DH');

    // Click "Affecter SOL-PAL-01"
    const buttons = Array.from(container.querySelectorAll('button'));
    const assignBinBtn = buttons.find((b) => b.textContent?.includes('Affecter SOL-PAL-01'));
    expect(assignBinBtn).toBeDefined();
    await act(async () => {
      assignBinBtn!.click();
    });
    expect(onUpdateArticle).toHaveBeenCalledWith(
      'STK-HEAVY',
      expect.objectContaining({ emplacement: 'SOL-PAL-01' })
    );

    // Click "Valider rotation 450°"
    const rotateBtn = buttons.find((b) => b.textContent?.includes('Valider rotation 450°'));
    expect(rotateBtn).toBeDefined();
    await act(async () => {
      rotateBtn!.click();
    });
    expect(onUpdateWarehouseItem).toHaveBeenCalledWith(
      'MOT-RES-09',
      expect.objectContaining({
        id_warehouse_item: 'MOT-RES-09',
        last_shaft_rotation_turns: 1.25,
      })
    );

    // Verify SOLO_EXPERT hides currency consumption column while preserving physical telemetry
    await act(async () => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(
      <EntrepotView
        warehouseItems={warehouseItems}
        stockItems={stockItems}
        mouvements={mouvements}
        onUpdateArticle={onUpdateArticle}
        onUpdateWarehouseItem={onUpdateWarehouseItem}
        showToast={showToast}
      />
    );
    const smartTabSolo = container.querySelector(
      '[data-testid="entrepot-tab-smart"]'
    ) as HTMLButtonElement;
    await act(async () => {
      smartTabSolo.click();
    });
    expect(container.textContent).not.toContain('Conso. Annuelle');
    expect(container.textContent).toContain('30.0 kg');
  });
});
