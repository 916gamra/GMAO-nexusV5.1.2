// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import { applyWorkspacePreset } from '../../core/workspace/workspaceProfile';
import { storageService } from '../../utils/storageService';
import { AuthorizationService } from '../../core/security/AuthorizationService';
import AddZoneModal from '../../presentation/pages/referentiel/AddZoneModal';
import ZonesView from '../../presentation/pages/referentiel/ZonesView';
import AddUserModal from '../../presentation/pages/utilisateurs/AddUserModal';
import UtilisateursView from '../../presentation/pages/utilisateurs/UtilisateursView';
import UtilisateursModals from '../../presentation/pages/utilisateurs/components/UtilisateursModals';
import TechnicianHabilitationsPanel from '../../presentation/pages/utilisateurs/components/TechnicianHabilitationsPanel';
import EquipmentView from '../../presentation/pages/equipment/EquipmentView';
import EquipmentModals from '../../presentation/pages/equipment/components/EquipmentModals';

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

describe('Group Zones, Utilisateurs & Équipements Hardening — WCAG 2.2 AA, RBAC & SOLO/TEAM Parity', () => {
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

  it('AddZoneModal exposes role="dialog" aria-modal="true" and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <AddZoneModal
        isOpen={true}
        onClose={onClose}
        onAddZone={vi.fn()}
        zones={[]}
      />
    );

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();

    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('AddUserModal exposes role="dialog" aria-modal="true", semantic template buttons, and closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <AddUserModal
        isOpen={true}
        onClose={onClose}
        onAddTechnician={vi.fn()}
        onAddOperation={vi.fn()}
        initialType="RESPONSABLE"
        zones={[{ id_zone: 'Z-01', nom_zone: 'Atelier Nord' }]}
        technicians={[]}
        operations={[]}
      />
    );

    const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();

    const templateBtns = container.querySelectorAll('button[aria-pressed]');
    expect(templateBtns.length).toBeGreaterThanOrEqual(3);

    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('TechnicianHabilitationsPanel resolves id_technician cleanly and enforces fail-closed RBAC', () => {
    const technicians = [
      { id_technician: 'TECH-01', nom: 'Karim Mansouri', specialite: 'Électricité' },
    ];

    // Authorized: selects TECH-01 via id_technician
    render(
      <TechnicianHabilitationsPanel
        technicians={technicians}
        canManage={true}
      />
    );

    const addBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Ajouter habilitation/i.test(b.textContent || '')
    );
    expect(addBtn).toBeDefined();
    act(() => {
      addBtn!.click();
    });

    const select = container.querySelector('select') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    const optionValues = Array.from(select!.options).map((o) => o.value);
    expect(optionValues).toContain('TECH-01');
    expect(optionValues).not.toContain('undefined');

    // Unauthorized: hides creation button & blocks mutations
    render(
      <TechnicianHabilitationsPanel
        technicians={technicians}
        canManage={false}
      />
    );
    const hiddenBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Ajouter habilitation/i.test(b.textContent || '')
    );
    expect(hiddenBtn).toBeUndefined();
  });

  it('UtilisateursModals exposes role="dialog" aria-modal="true" and dismisses on Escape', () => {
    const setShowFormulasModal = vi.fn();
    render(
      <UtilisateursModals
        userToDelete={null}
        setUserToDelete={vi.fn()}
        confirmDelete={vi.fn()}
        userForAccessModal={null}
        setUserForAccessModal={vi.fn()}
        accessForm={{ username: '', role: 'TECHNICIEN', plainPassword: '', isActive: true }}
        setAccessForm={vi.fn()}
        accessError={null}
        accessSavedMsg={null}
        handleSaveAccessModal={vi.fn()}
        showFormulasModal={true}
        setShowFormulasModal={setShowFormulasModal}
      />
    );

    expect(container.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
    pressEscape();
    expect(setShowFormulasModal).toHaveBeenCalledWith(false);
  });

  it('EquipmentModals exposes role="dialog" aria-modal="true", dismisses on Escape, and enforces canEdit on archive action', () => {
    const setShowFormulasModal = vi.fn();
    const emptyEquipForm = {
      id_machine_registered: '',
      designation: '',
      id_general_system_type: '',
      id_zone_default: '',
      technician: '',
      status: 'En Service',
    };
    const emptyTypeForm = {
      code: '',
      name: '',
    };

    render(
      <EquipmentModals
        showFormulasModal={true}
        setShowFormulasModal={setShowFormulasModal}
        showEquipmentModal={false}
        setShowEquipmentModal={vi.fn()}
        editingEquipment={null}
        handleSaveEquipment={vi.fn()}
        equipFormError=""
        canCreate={true}
        canEdit={false}
        openCreateTypeModal={vi.fn()}
        equipForm={emptyEquipForm}
        setEquipForm={vi.fn()}
        handleSelectFormSystemType={vi.fn()}
        generalSystemTypes={[]}
        selectedFormSystemType={null}
        machines={[]}
        normalizedZones={[]}
        activeTechnicians={[]}
        showTypeModal={false}
        setShowTypeModal={vi.fn()}
        editingType={null}
        handleSaveSystemType={vi.fn()}
        typeFormError=""
        typeForm={emptyTypeForm}
        setTypeForm={vi.fn()}
        archiveTarget={null}
        setArchiveTarget={vi.fn()}
        archiveDependencies={null}
        preventiveTasks={[]}
        handleUpdateMachine={vi.fn()}
        showToast={vi.fn()}
        confirmArchiveOrDelete={vi.fn()}
      />
    );

    expect(container.querySelector('[role="dialog"][aria-modal="true"]')).not.toBeNull();
    pressEscape();
    expect(setShowFormulasModal).toHaveBeenCalledWith(false);

    // Archive modal with canEdit=false hides/blocks archive-only confirmation button
    const confirmArchive = vi.fn();
    render(
      <EquipmentModals
        showFormulasModal={false}
        setShowFormulasModal={vi.fn()}
        showEquipmentModal={false}
        setShowEquipmentModal={vi.fn()}
        editingEquipment={null}
        handleSaveEquipment={vi.fn()}
        equipFormError=""
        canCreate={false}
        canEdit={false}
        openCreateTypeModal={vi.fn()}
        equipForm={emptyEquipForm}
        setEquipForm={vi.fn()}
        handleSelectFormSystemType={vi.fn()}
        generalSystemTypes={[]}
        selectedFormSystemType={null}
        machines={[]}
        normalizedZones={[]}
        activeTechnicians={[]}
        showTypeModal={false}
        setShowTypeModal={vi.fn()}
        editingType={null}
        handleSaveSystemType={vi.fn()}
        typeFormError=""
        typeForm={emptyTypeForm}
        setTypeForm={vi.fn()}
        archiveTarget={{
          id_machine_registered: 'AIR-01',
          designation: 'Compresseur 1',
          status: 'En Service',
        }}
        setArchiveTarget={vi.fn()}
        archiveDependencies={{
          hasHistory: true,
          total: 3,
          preventiveCount: 0,
          correctiveCount: 2,
          movementsCount: 1,
        }}
        preventiveTasks={[]}
        handleUpdateMachine={vi.fn()}
        showToast={vi.fn()}
        confirmArchiveOrDelete={confirmArchive}
      />
    );

    const archiveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      /Archiver l'équipement/i.test(b.textContent || '')
    );
    expect(archiveBtn).toBeUndefined();
    expect(confirmArchive).not.toHaveBeenCalled();
  });

  it('ZonesView, UtilisateursView, and EquipmentView render SOLO_EXPERT badges, Type B export labels, and gate TEAM_FULL controls', () => {
    vi.spyOn(AuthorizationService, 'hasPermission').mockReturnValue(true);

    // 1. ZonesView
    applyWorkspacePreset('TEAM_FULL');
    render(<ZonesView zones={[]} machines={[]} technicians={[]} />);
    expect(container.querySelector('[data-testid="zones-solo-expert-badge"]')).toBeNull();
    expect(container.textContent).toContain('Export Excel (Type B)');

    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(<ZonesView zones={[]} machines={[]} technicians={[]} />);
    expect(container.querySelector('[data-testid="zones-solo-expert-badge"]')).not.toBeNull();

    // 2. UtilisateursView
    act(() => {
      applyWorkspacePreset('TEAM_FULL');
    });
    render(<UtilisateursView technicians={[]} zones={[]} machines={[]} />);
    expect(container.querySelector('[data-testid="utilisateurs-solo-expert-badge"]')).toBeNull();
    expect(container.textContent).toContain('Export Excel (Type B)');

    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(<UtilisateursView technicians={[]} zones={[]} machines={[]} />);
    expect(container.querySelector('[data-testid="utilisateurs-solo-expert-badge"]')).not.toBeNull();

    // 3. EquipmentView
    const baseEquipmentProps = {
      machines: [],
      generalSystemTypes: [],
      handleAddGeneralSystemType: vi.fn(),
      handleToggleGeneralSystemType: vi.fn(),
      zones: [],
      technicians: [],
      mouvements: [],
      preventiveTasks: [],
      correctiveInterventions: [],
      handleAddMachine: vi.fn(),
      handleUpdateMachine: vi.fn(),
      handleDeleteMachine: vi.fn(),
    };

    act(() => {
      applyWorkspacePreset('TEAM_FULL');
    });
    render(<EquipmentView {...baseEquipmentProps} />);
    expect(container.querySelector('[data-testid="equipment-solo-expert-badge"]')).toBeNull();
    expect(container.textContent).toContain('Export Excel (Type B)');

    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    render(<EquipmentView {...baseEquipmentProps} />);
    expect(container.querySelector('[data-testid="equipment-solo-expert-badge"]')).not.toBeNull();
  });

  it('ZonesView & EquipmentView enforce fail-closed RBAC by hiding mutation buttons when unauthorized', () => {
    vi.spyOn(AuthorizationService, 'hasPermission').mockReturnValue(false);

    applyWorkspacePreset('TEAM_FULL');
    render(<ZonesView zones={[]} machines={[]} technicians={[]} />);
    expect(container.textContent).not.toContain('Nouvelle Zone');

    render(
      <EquipmentView
        machines={[]}
        generalSystemTypes={[]}
        handleAddGeneralSystemType={vi.fn()}
        handleToggleGeneralSystemType={vi.fn()}
        zones={[]}
        technicians={[]}
        mouvements={[]}
        preventiveTasks={[]}
        correctiveInterventions={[]}
        handleAddMachine={vi.fn()}
        handleUpdateMachine={vi.fn()}
        handleDeleteMachine={vi.fn()}
      />
    );
    expect(container.textContent).not.toContain('Nouvel Équipement');
    expect(container.textContent).not.toContain('Pilotage Rapide');
  });
});
