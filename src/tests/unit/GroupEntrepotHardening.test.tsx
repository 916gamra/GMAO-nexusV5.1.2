// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { storageService } from '../../utils/storageService';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import { EntrepotHeaderAndKpis } from '../../presentation/pages/warehouse/components/EntrepotHeaderAndKpis';
import ComponentsTable from '../../presentation/pages/warehouse/components/ComponentsTable';
import PartsTable from '../../presentation/pages/warehouse/components/PartsTable';
import QuickMovementModal from '../../presentation/pages/warehouse/QuickMovementModal';
import CompGroupView from '../../presentation/pages/referentiel/CompGroupView';
import CompFamilyView from '../../presentation/pages/referentiel/CompFamilyView';
import CompTemplateView from '../../presentation/pages/referentiel/CompTemplateView';
import PartGroupView from '../../presentation/pages/referentiel/PartGroupView';
import PartTypeView from '../../presentation/pages/referentiel/PartTypeView';
import PartDesignationView from '../../presentation/pages/referentiel/PartDesignationView';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function render(ui: React.ReactElement) {
  act(() => {
    root.render(<I18nProvider>{ui}</I18nProvider>);
  });
}

function pressEscape() {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

describe('Group Entrepôt Hardening — WCAG 2.2 AA Dialogs, SOLO/TEAM Parity & RBAC', () => {
  beforeEach(() => {
    localStorage.clear();
    storageService.clearCache();
    applyWorkspacePreset('TEAM_FULL');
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

  it('EntrepotHeaderAndKpis renders Solo Expert badge in SOLO_EXPERT and hides it in TEAM_FULL', () => {
    const baseProps = {
      t: (_k: string, fb?: Record<string, unknown> | string) => (typeof fb === 'string' ? fb : _k),
      totalWarehouseCount: 17,
      activeWarehouseTab: 'COMPONENTS' as const,
      onTabSwitch: vi.fn(),
      canCreateStock: true,
      onOpenFormulas: vi.fn(),
      onOpenAddModal: vi.fn(),
      kpis: {
        total: 17,
        components: 5,
        parts: 12,
        enService: 4,
        enStock: 10,
        enRevision: 1,
      },
      activeKpiFilter: 'ALL',
      setActiveKpiFilter: vi.fn(),
      currentNatureFilter: 'ALL',
      changeNatureFilter: vi.fn(),
    };

    applyWorkspacePreset('TEAM_FULL');
    render(<EntrepotHeaderAndKpis {...baseProps} />);
    expect(container.querySelector('[data-testid="entrepot-solo-expert-badge"]')).toBeNull();

    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(<EntrepotHeaderAndKpis {...baseProps} />);
    expect(container.querySelector('[data-testid="entrepot-solo-expert-badge"]')).not.toBeNull();
  });

  it('ComponentsTable & PartsTable gate Entrée Réception / Ajustement Inventaire quick actions on showStockInventory (SOLO_EXPERT vs TEAM_FULL)', () => {
    const compItem = {
      id_warehouse_item: 'MOT-10',
      nature: 'COMPONENT',
      designation: 'Moteur 11kW',
      stockActuel: 2,
      status: 'En stock',
    };
    const partItem = {
      id_warehouse_item: 'PRT-10',
      nature: 'PART',
      designation: 'Palier UCF 206',
      stockActuel: 6,
      status: 'En stock',
    };

    // TEAM_FULL: Entrée Réception / Achat & Ajustement Inventaire visible when action menu is open
    applyWorkspacePreset('TEAM_FULL');
    render(
      <ComponentsTable
        displayedData={[compItem]}
        handleSort={vi.fn()}
        renderSortIcon={() => null}
        activeActionMenuId="MOT-10"
        setActiveActionMenuId={vi.fn()}
        handleOpenQuickModal={vi.fn()}
        setSelectedDetails={vi.fn()}
        handleOpenEditModal={vi.fn()}
        setToDelete={vi.fn()}
        onNavigateToFamily={vi.fn()}
        onNavigateToTemplate={vi.fn()}
        onNavigateToMachine={vi.fn()}
        onNavigateToZone={vi.fn()}
        handleOpenAddModal={vi.fn()}
      />
    );
    expect(container.textContent).toContain('Entrée Réception / Achat');
    expect(container.textContent).toContain('Ajustement Inventaire');

    // SOLO_EXPERT: stock-balance quick actions hidden cleanly
    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(
      <ComponentsTable
        displayedData={[compItem]}
        handleSort={vi.fn()}
        renderSortIcon={() => null}
        activeActionMenuId="MOT-10"
        setActiveActionMenuId={vi.fn()}
        handleOpenQuickModal={vi.fn()}
        setSelectedDetails={vi.fn()}
        handleOpenEditModal={vi.fn()}
        setToDelete={vi.fn()}
        onNavigateToFamily={vi.fn()}
        onNavigateToTemplate={vi.fn()}
        onNavigateToMachine={vi.fn()}
        onNavigateToZone={vi.fn()}
        handleOpenAddModal={vi.fn()}
      />
    );
    expect(container.textContent).not.toContain('Entrée Réception / Achat');
    expect(container.textContent).not.toContain('Ajustement Inventaire');

    render(
      <PartsTable
        displayedData={[partItem]}
        handleSort={vi.fn()}
        renderSortIcon={() => null}
        activeActionMenuId="PRT-10"
        setActiveActionMenuId={vi.fn()}
        handleOpenQuickModal={vi.fn()}
        setSelectedDetails={vi.fn()}
        handleOpenEditModal={vi.fn()}
        setToDelete={vi.fn()}
      />
    );
    expect(container.textContent).not.toContain('Entrée Réception / Achat');
    expect(container.textContent).not.toContain('Ajustement Inventaire');
  });

  it('QuickMovementModal exposes role="dialog" aria-modal="true" and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <QuickMovementModal
        isOpen={true}
        onClose={onClose}
        article={{ id_warehouse_item: 'MOT-01', designation: 'Moteur 5.5kW', stockActuel: 2 }}
        machines={[]}
        zones={[]}
        technicians={[]}
        mouvements={[]}
        onAddMouvement={vi.fn()}
      />
    );

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();

    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('opens and dismisses WCAG 2.2 AA dialogs via Escape across all 6 Referentiel pages and fixes REF_UNIQUE typo', () => {
    const pages: Array<{ name: string; ui: React.ReactElement; formulasButtonTitle: RegExp }> = [
      {
        name: 'CompGroupView',
        ui: <CompGroupView compGroups={[]} compFamilies={[]} compTemplates={[]} warehouseItems={[]} />,
        formulasButtonTitle: /Architecture Groupes Composants|Aide/i,
      },
      {
        name: 'CompFamilyView',
        ui: <CompFamilyView compGroups={[]} compFamilies={[]} compTemplates={[]} warehouseItems={[]} />,
        formulasButtonTitle: /Formules Excel/i,
      },
      {
        name: 'CompTemplateView',
        ui: <CompTemplateView compGroups={[]} compFamilies={[]} compTemplates={[]} warehouseItems={[]} />,
        formulasButtonTitle: /Formules Excel/i,
      },
      {
        name: 'PartGroupView',
        ui: <PartGroupView partGroups={[]} partTypes={[]} partDesignations={[]} warehouseItems={[]} />,
        formulasButtonTitle: /Architecture Groupes Parts|Aide/i,
      },
      {
        name: 'PartTypeView',
        ui: <PartTypeView partGroups={[]} partTypes={[]} partDesignations={[]} warehouseItems={[]} />,
        formulasButtonTitle: /Formules Excel/i,
      },
      {
        name: 'PartDesignationView',
        ui: (
          <PartDesignationView
            partGroups={[]}
            partTypes={[]}
            partDesignations={[]}
            warehouseItems={[]}
            onAddPartDesignation={vi.fn()}
            onUpdatePartDesignation={vi.fn()}
            onDeletePartDesignation={vi.fn()}
          />
        ),
        formulasButtonTitle: /Formules Excel/i,
      },
    ];

    for (const page of pages) {
      render(page.ui);
      const trigger = Array.from(container.querySelectorAll('button')).find((b) =>
        page.formulasButtonTitle.test(b.getAttribute('title') || '')
      );
      expect(trigger, `${page.name} should render formulas/help modal button`).toBeDefined();

      act(() => {
        trigger!.click();
      });

      const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
      expect(dialog, `${page.name} modal must expose role="dialog" aria-modal="true"`).not.toBeNull();

      if (page.name === 'PartDesignationView') {
        expect(container.textContent).toContain('REF_UNIQUE');
        expect(container.textContent).not.toContain('REF_UNIOUE');
      }

      pressEscape();
      expect(
        container.querySelector('[role="dialog"][aria-modal="true"]'),
        `${page.name} modal must dismiss on Escape`
      ).toBeNull();
    }
  });

  it('PartGroupView enforces fail-closed RBAC canDeleteStock and hides delete controls when unauthorized', () => {
    vi.spyOn(AuthorizationService, 'hasPermission').mockReturnValue(false);
    const onDelete = vi.fn();

    render(
      <PartGroupView
        partGroups={[{ id: 'GRP-PRT-01', id_group: 'GRP-PRT-01', code: 'MEC', libelle: 'Mécanique' }]}
        partTypes={[]}
        partDesignations={[]}
        warehouseItems={[]}
        onDeletePartGroup={onDelete}
      />
    );

    const moreBtn = container.querySelector('button[title="Actions et options du groupe"]') as HTMLButtonElement | null;
    expect(moreBtn).not.toBeNull();
    act(() => {
      moreBtn!.click();
    });
    expect(container.textContent).not.toContain('Supprimer / Archiver');
    expect(onDelete).not.toHaveBeenCalled();
  });
});
