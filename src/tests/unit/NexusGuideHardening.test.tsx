// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { NexusModals, type NexusElementFormData } from '../../presentation/pages/system/components/NexusModals';
import { AssetSwapModal } from '../../presentation/pages/system/components/AssetSwapModal';
import { NexusFleetRadar } from '../../presentation/pages/system/components/NexusFleetRadar';
import { NexusTreeView } from '../../presentation/pages/system/components/NexusTreeView';
import NexusView from '../../presentation/pages/system/NexusView';
import GuideView, { MarkdownBodyRenderer } from '../../presentation/pages/system/GuideView';
import type { IMachine, IWarehouseItem } from '../../types/domain';
import type { BlueprintLedgerElement } from '../../core/domain/Blueprint';
import type { NexusFleetHealthRadar, NexusHierarchyTree, NexusSubsystemTree } from '../../core/domain';

const mockUser = {
  id: 'admin-1',
  username: 'admin',
  name: 'Admin Nexus',
  role: 'ADMIN',
};

const mockAuthState = {
  user: mockUser,
  currentUser: mockUser,
};

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

const sampleMachine: IMachine = {
  id: 'M-100',
  code: 'M-100',
  nom: 'Extrudeuse Principale',
  id_zone_default: 'Z-1',
  statut: 'ACTIVE',
  compteur_actuel: 1200,
} as unknown as IMachine;

const sampleElement: BlueprintLedgerElement = {
  id: 'el-1',
  id_machine: 'M-100',
  element_type: 'COMPONENT',
  ref_element: 'MOT-100',
  designation: 'Moteur Principal 75kW',
  qte_montee: 1,
  unite: 'U',
  criticalite: 'CRITIQUE',
  duree_vie_estimee_heures: 10000,
  heures_actuelles: 1500,
  date_installation: '2026-01-01',
  statut: 'INSTALLE',
  subsystem_code: 'SYS-PWR',
  functional_tag: 'M-100-PWR-01',
} as unknown as BlueprintLedgerElement;

const samplePart: BlueprintLedgerElement = {
  id: 'el-2',
  id_machine: 'M-100',
  element_type: 'PART',
  ref_element: 'BRG-6205',
  designation: 'Roulement SKF 6205',
  qte_montee: 2,
  unite: 'U',
  criticalite: 'HAUTE',
  duree_vie_estimee_heures: 5000,
  heures_actuelles: 4600,
  date_installation: '2026-01-01',
  statut: 'INSTALLE',
  parent_component_key: 'MOT-100',
  subsystem_code: 'SYS-MECH',
  functional_tag: 'M-100-MECH-01',
} as unknown as BlueprintLedgerElement;

const defaultFormData: NexusElementFormData = {
  element_type: 'COMPONENT',
  ref_element: 'MOT-100',
  designation: 'Moteur Principal 75kW',
  qte_montee: 1,
  unite: 'U',
  criticalite: 'CRITIQUE',
  duree_vie_estimee_heures: 10000,
  heures_actuelles: 1500,
  date_installation: '2026-01-01',
  emplacement_machine: 'Baie A',
  parent_component_key: '',
  subsystem_code: 'SYS-PWR',
  functional_tag: 'M-100-PWR-01',
  technicien: '',
  statut: 'INSTALLE',
  remarques: '',
};

describe('Batch 4 — Nexus Matrix & GuideView A11y, Dark Mode, Security & Export Hardening', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.setItem(STORAGE_KEYS.LANGUAGE, 'fr');
    mockAuthState.user = mockUser;
    mockAuthState.currentUser = mockUser;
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

  it('NexusModals exposes dialog semantics, labelled fields, and closes Gap & Add/Edit modals on Escape', async () => {
    const setIsGapModalOpen = vi.fn();
    const setIsAddModalOpen = vi.fn();

    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusModals
            isGapModalOpen={true}
            setIsGapModalOpen={setIsGapModalOpen}
            blueprintConformity={{
              blueprintId: 'BP-1',
              totalTheoretical: 2,
              mountedCount: 1,
              missingCount: 1,
              conformityRate: 50,
              missingEntries: [samplePart],
              matchedEntries: [sampleElement],
              extraEntries: [],
            }}
            activeMachine={sampleMachine}
            canManageNexus={true}
            handleInitializeFromBlueprint={vi.fn()}
            getPdrLiveStockStatus={() => ({
              isPdr: true,
              available: 4,
              status: 'OK',
              label: 'En stock (4)',
            })}
            handleMountSingleMissingEntry={vi.fn()}
            isAddModalOpen={true}
            setIsAddModalOpen={setIsAddModalOpen}
            editingElement={null}
            formData={defaultFormData}
            setFormData={vi.fn()}
            handleSaveElement={vi.fn()}
            referenceOptions={[{ ref: 'MOT-100', designation: 'Moteur 75kW', stock: 2 }]}
            machineOrganes={[sampleElement]}
            defaultMachineTechnician=""
            activeTechnicians={[]}
          />
        </I18nProvider>
      );
    });

    const dialogs = Array.from(container.querySelectorAll('[role="dialog"]'));
    expect(dialogs.length).toBe(2);
    for (const dialog of dialogs) {
      expect(dialog.getAttribute('aria-modal')).toBe('true');
      const labelledBy = dialog.getAttribute('aria-labelledby');
      expect(labelledBy).toBeTruthy();
      expect(document.getElementById(labelledBy!)).not.toBeNull();
    }

    const labels = Array.from(container.querySelectorAll('label[for]'));
    expect(labels.length).toBeGreaterThanOrEqual(10);
    for (const lbl of labels) {
      expect(document.getElementById(lbl.getAttribute('for')!)).not.toBeNull();
    }

    const closeBtns = container.querySelectorAll('button[aria-label]');
    expect(closeBtns.length).toBeGreaterThanOrEqual(2);

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    // Stack-safe hook closes ONLY the topmost dialog (Add/Edit) on the first Escape press
    expect(setIsAddModalOpen).toHaveBeenCalledWith(false);
    expect(setIsGapModalOpen).not.toHaveBeenCalled();

    // Once Add/Edit closes, the next Escape closes the underlying Gap modal
    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusModals
            isGapModalOpen={true}
            setIsGapModalOpen={setIsGapModalOpen}
            blueprintConformity={{
              blueprintId: 'BP-1',
              totalTheoretical: 2,
              mountedCount: 1,
              missingCount: 1,
              conformityRate: 50,
              missingEntries: [samplePart],
              matchedEntries: [sampleElement],
              extraEntries: [],
            }}
            activeMachine={sampleMachine}
            canManageNexus={true}
            handleInitializeFromBlueprint={vi.fn()}
            getPdrLiveStockStatus={() => ({
              isPdr: true,
              available: 4,
              status: 'OK',
              label: 'En stock (4)',
            })}
            handleMountSingleMissingEntry={vi.fn()}
            isAddModalOpen={false}
            setIsAddModalOpen={setIsAddModalOpen}
            editingElement={null}
            formData={defaultFormData}
            setFormData={vi.fn()}
            handleSaveElement={vi.fn()}
            referenceOptions={[{ ref: 'MOT-100', designation: 'Moteur 75kW', stock: 2 }]}
            machineOrganes={[sampleElement]}
            defaultMachineTechnician=""
            activeTechnicians={[]}
          />
        </I18nProvider>
      );
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(setIsGapModalOpen).toHaveBeenCalledWith(false);
  });

  it('AssetSwapModal exposes dialog semantics, form label bindings, and closes on Escape', async () => {
    const onClose = vi.fn();
    const spareMotor: IWarehouseItem = {
      id: 'WH-02',
      id_warehouse_item: 'WH-02',
      code: 'MOT-200',
      designation: 'Moteur Neuf 75kW',
      type: 'COMPONENT',
      statut: 'EN_STOCK',
    } as unknown as IWarehouseItem;

    await act(async () => {
      root.render(
        <I18nProvider>
          <AssetSwapModal
            isOpen={true}
            onClose={onClose}
            activeMachine={sampleMachine}
            outgoingElement={sampleElement}
            warehouseItems={[spareMotor]}
            allMachineElements={[sampleElement]}
            actorName="Admin Nexus"
            actorRole="ADMIN"
            onConfirmSwap={() => ({ ok: true } as any)}
          />
        </I18nProvider>
      );
    });

    const dialog = container.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog?.getAttribute('aria-labelledby');
    expect(labelledBy && document.getElementById(labelledBy)).not.toBeNull();

    const closeBtn = container.querySelector('button[aria-label="Fermer"]');
    expect(closeBtn).not.toBeNull();

    const labels = Array.from(container.querySelectorAll('label[for]'));
    expect(labels.length).toBeGreaterThanOrEqual(5);
    for (const lbl of labels) {
      expect(document.getElementById(lbl.getAttribute('for')!)).not.toBeNull();
    }

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('NexusFleetRadar exposes aria-expanded and accessible gap tablist when expanded', async () => {
    const radar = {
      isEmptyFleet: false,
      healthScore: 68,
      totalMachines: 2,
      machinesWithBom: 1,
      totalElements: 2,
      totalGapCount: 1,
      machinesWithoutBom: [{ machine: sampleMachine, reason: 'EMPTY' }],
      criticalElementsWithoutPm: [],
      machinesWithUndiscoveredHistory: [],
      orphanParentLinks: [],
      unlistedPdrElements: [],
    } as unknown as NexusFleetHealthRadar;

    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusFleetRadar
            radar={radar}
            showStockInventory={true}
            canManageNexus={true}
            canManagePreventive={true}
            onSelectMachine={vi.fn()}
            onCreatePreventiveForGap={vi.fn()}
            onRepairOrphanLink={vi.fn()}
          />
        </I18nProvider>
      );
    });

    const expandBtn = container.querySelector('button[aria-expanded]');
    expect(expandBtn).not.toBeNull();
    expect(expandBtn?.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      (expandBtn as HTMLButtonElement).click();
    });

    expect(expandBtn?.getAttribute('aria-expanded')).toBe('true');
    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist).not.toBeNull();
    const tabs = tablist!.querySelectorAll('[role="tab"]');
    expect(tabs.length).toBeGreaterThanOrEqual(4);
    expect(Array.from(tabs).some((tab) => tab.getAttribute('aria-selected') === 'true')).toBe(true);
  });

  it('NexusTreeView exposes aria-expanded on organe and IEC 81346 subsystem groups and aria-label on icon buttons', async () => {
    const tree = {
      organeGroups: [
        {
          groupKey: 'MOT-100',
          parentLabel: 'MOT-100',
          parentElement: sampleElement,
          children: [samplePart],
        },
      ],
      orphanParentGroups: [],
      standalonePdrs: [],
    } as unknown as NexusHierarchyTree;
    const subsystemTree = {
      subsystems: [
        {
          code: 'SYS-PWR',
          label: 'Énergie & Puissance',
          description: 'Moteurs et alimentation',
          totalElements: 1,
          tree,
        },
      ],
      totalElements: 1,
      assignedCount: 1,
    } as unknown as NexusSubsystemTree;

    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusTreeView
            tree={tree}
            subsystemTree={subsystemTree}
            groupBySubsystem={false}
            showStockInventory={true}
            canManageNexus={true}
            canSwapComponent={true}
            canReplaceViaSortie={true}
            canTriggerCorrective={true}
            canManagePreventive={true}
            activeMachinePreventiveRefs={new Set()}
            activeMachineOpenCorrectiveRefs={new Set()}
            computeEffectiveWearHours={() => ({ hours: 1500, isEstimated: false, source: 'METER' })}
            getPdrLiveStockStatus={() => ({
              isPdr: true,
              available: 3,
              status: 'OK',
              label: 'OK',
            })}
            onReplaceViaMouvement={vi.fn()}
            onTriggerCorrective={vi.fn()}
            onTriggerPreventive={vi.fn()}
            onEditElement={vi.fn()}
            onSwapComponent={vi.fn()}
          />
        </I18nProvider>
      );
    });

    const expandedToggles = container.querySelectorAll('button[aria-expanded="true"]');
    expect(expandedToggles.length).toBeGreaterThanOrEqual(1);

    const iconActionBtns = Array.from(container.querySelectorAll('button[aria-label]'));
    expect(iconActionBtns.length).toBeGreaterThanOrEqual(3);
    for (const btn of iconActionBtns) {
      expect(btn.getAttribute('aria-label')?.trim().length).toBeGreaterThan(0);
    }

    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusTreeView
            tree={tree}
            subsystemTree={subsystemTree}
            groupBySubsystem={true}
            showStockInventory={true}
            canManageNexus={true}
            canSwapComponent={true}
            canReplaceViaSortie={true}
            canTriggerCorrective={true}
            canManagePreventive={true}
            activeMachinePreventiveRefs={new Set()}
            activeMachineOpenCorrectiveRefs={new Set()}
            computeEffectiveWearHours={() => ({ hours: 1500, isEstimated: false, source: 'METER' })}
            getPdrLiveStockStatus={() => ({
              isPdr: true,
              available: 3,
              status: 'OK',
              label: 'OK',
            })}
            onReplaceViaMouvement={vi.fn()}
            onTriggerCorrective={vi.fn()}
            onTriggerPreventive={vi.fn()}
            onEditElement={vi.fn()}
            onSwapComponent={vi.fn()}
          />
        </I18nProvider>
      );
    });

    expect(container.querySelectorAll('button[aria-expanded="true"]').length).toBeGreaterThanOrEqual(1);
  });

  it('NexusView handles omitted array props safely, exposes type_b export, tablist, and aria-pressed toggles', async () => {
    await act(async () => {
      root.render(
        <I18nProvider>
          <NexusView
            machines={[sampleMachine]}
            machineElementsLedger={[sampleElement, samplePart]}
          />
        </I18nProvider>
      );
    });

    const typeBBtn = container.querySelector('[data-export-type="type_b"]');
    expect(typeBBtn).not.toBeNull();

    const tablist = container.querySelector('[role="tablist"]');
    expect(tablist).not.toBeNull();
    const tabs = tablist!.querySelectorAll('[role="tab"]');
    expect(tabs.length).toBeGreaterThanOrEqual(4);
    expect(Array.from(tabs).some((t) => t.getAttribute('aria-selected') === 'true')).toBe(true);

    const pressedBtns = container.querySelectorAll('button[aria-pressed]');
    expect(pressedBtns.length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.nexus-icon-box')).not.toBeNull();
  });

  it('GuideView exposes aria-pressed on audience filters, keyboard-ready roadmap cards, dark mode markdown, and safe links', async () => {
    await act(async () => {
      root.render(
        <I18nProvider>
          <GuideView />
        </I18nProvider>
      );
    });

    expect(container.querySelector('[data-testid="guide-active-workspace-badge"]')).not.toBeNull();

    const pressedButtons = Array.from(container.querySelectorAll('button[aria-pressed]'));
    expect(pressedButtons.length).toBeGreaterThanOrEqual(3);
    const activeFilter = pressedButtons.filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(activeFilter.length).toBe(1);

    const roadmapCards = Array.from(container.querySelectorAll('div[role="button"][tabindex="0"]'));
    expect(roadmapCards.length).toBeGreaterThanOrEqual(1);

    // Ensure select-none remains strictly absent
    expect(container.querySelectorAll('.select-none').length).toBe(0);

    await act(async () => {
      root.render(
        <I18nProvider>
          <MarkdownBodyRenderer
            markdown={[
              '## Titre Test',
              '',
              'Texte avec **Mode `As-Built`**, `CODE` et [Lien Interdit](javascript:alert(1)) et [Lien OK](https://example.com).',
            ].join('\n')}
          />
        </I18nProvider>
      );
    });

    const strongCode = container.querySelector('strong code');
    expect(strongCode?.textContent).toBe('As-Built');
    expect(container.querySelector('strong')?.textContent).not.toContain('`');
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(container.querySelector('a[href="https://example.com"]')).not.toBeNull();
    expect(container.innerHTML).toContain('dark:');
  });
});
