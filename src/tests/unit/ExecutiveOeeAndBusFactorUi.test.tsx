import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyWorkspacePreset,
  refreshWorkspaceProfileCache,
} from '../../core/workspace/workspaceProfile';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { useGmaoStore } from '../../store/useGmaoStore';
import MonthlyExecutiveReportView from '../../presentation/components/views/MonthlyExecutiveReportView';

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'ADM-01',
      name: 'Directeur Usine',
      nom: 'Directeur Usine',
      role: 'ADMIN',
      matricule: 'DIR-01',
    },
  }),
}));

function getCurrentMonthYmd(): { currentMonth: string; today: string } {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return { currentMonth: `${y}-${m}`, today: `${y}-${m}-${day}` };
}

describe('ExecutiveOeeAndBusFactorCockpit UI Integration', () => {
  let container: HTMLDivElement;
  let root: Root;

  const { currentMonth, today } = getCurrentMonthYmd();

  beforeEach(() => {
    localStorage.clear();
    storageService.setItem(STORAGE_KEYS.OEE_SHIFT_LOGS, []);
    storageService.setItem(STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX, {
      levelsByTech: {},
      requiredSkillsByMachine: {},
    });
    applyWorkspacePreset('TEAM_FULL');
    refreshWorkspaceProfileCache();

    useGmaoStore.setState({
      machines: [],
      technicians: [],
      technicianHabilitations: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      regulatoryControls: [],
      supplierContracts: [],
      sortiesExterne: [],
      mouvements: [],
      rawStock: [],
    });

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root.unmount();
      });
    }
    container?.remove();
    applyWorkspacePreset('TEAM_FULL');
  });

  it('renders honest empty states when 0 production machines and 0 technicians exist', () => {
    act(() => {
      root.render(<MonthlyExecutiveReportView showToast={vi.fn()} />);
    });

    const tabBtn = container.querySelector('[data-testid="executive-tab-oee-bus"]') as HTMLButtonElement;
    expect(tabBtn).not.toBeNull();

    act(() => {
      tabBtn.click();
    });

    expect(container.querySelector('[data-testid="executive-oee-bus-cockpit"]')).not.toBeNull();
    expect(container.textContent).toContain('Aucune machine de production active enregistrée');
    expect(container.textContent).toContain('Aucun technicien actif enregistré');
  });

  it('saves OEE Six Big Losses log and updates ILUO Bus Factor interactively in TEAM_FULL mode', () => {
    const sampleMachines = [
      {
        id_machine_registered: 'M-EMB-01',
        code_machine: 'M-EMB-01',
        designation: 'Ligne Embouteillage Automatique',
        statut: 'Active',
        asset_class: 'PRODUCTION',
        zone: 'Conditionnement',
      },
    ];

    const sampleTechnicians = [
      {
        id: 'TECH-1',
        code_technicien: 'TECH-1',
        name: 'Karim Benali',
        role: 'TECHNICIEN',
        zone: 'Conditionnement',
        is_active: true,
      },
      {
        id: 'TECH-2',
        code_technicien: 'TECH-2',
        name: 'Salma Idrissi',
        role: 'TECHNICIEN',
        zone: 'Conditionnement',
        is_active: true,
      },
    ];

    const sampleCorrectives = [
      {
        id: 'BT-1',
        code_machine: 'M-EMB-01',
        statut: 'CLOTURE',
        validation_status: 'APPROVED',
        date_demande: today,
        duree_arret_minutes: 60,
      },
      {
        id: 'BT-UNAPPROVED',
        code_machine: 'M-EMB-01',
        statut: 'CLOTURE',
        validation_status: 'PENDING_VALIDATION',
        date_demande: today,
        duree_arret_minutes: 500,
      },
    ];

    useGmaoStore.setState({
      machines: sampleMachines as never,
      technicians: sampleTechnicians as never,
      correctiveInterventions: sampleCorrectives as never,
      preventiveExecutions: [
        {
          id: 'PM-EX-1',
          taskId: 'PM-1',
          code_machine: 'M-EMB-01',
          executedAt: today,
          periodMonth: currentMonth,
          durationMinutes: 30,
          validation_status: 'APPROVED',
        },
      ] as never,
    });

    const toastSpy = vi.fn();
    act(() => {
      root.render(
        <MonthlyExecutiveReportView
          machines={sampleMachines}
          correctiveInterventions={sampleCorrectives}
          preventiveExecutions={[
            {
              id: 'PM-EX-1',
              taskId: 'PM-1',
              code_machine: 'M-EMB-01',
              executedAt: today,
              periodMonth: currentMonth,
              durationMinutes: 30,
              validation_status: 'APPROVED',
            },
          ]}
          showToast={toastSpy}
        />
      );
    });

    const tabBtn = container.querySelector('[data-testid="executive-tab-oee-bus"]') as HTMLButtonElement;
    act(() => {
      tabBtn.click();
    });

    // Save OEE Shift Log
    const saveBtn = container.querySelector('[data-testid="btn-save-oee-log"]') as HTMLButtonElement;
    expect(saveBtn).not.toBeNull();
    const oeeForm = saveBtn.closest('form') as HTMLFormElement;
    act(() => {
      oeeForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const storedLogs = storageService.getItem<Array<{ id: string }>>(STORAGE_KEYS.OEE_SHIFT_LOGS, []);
    expect(storedLogs.length).toBe(1);
    expect(container.textContent).toContain('Cascade des 6 Grandes Pertes');
    expect(container.textContent).toContain('Pannes imprévues (BT)');
    expect(toastSpy).toHaveBeenCalled();

    // Cycle Karim Benali's MECA proficiency: 0 -> 1 -> 2 -> 3 (Autonome U)
    const karimMecaBtn = container.querySelector(
      'button[aria-label^="Karim Benali MECA"]'
    ) as HTMLButtonElement;
    expect(karimMecaBtn).not.toBeNull();

    for (let i = 0; i < 3; i += 1) {
      act(() => {
        karimMecaBtn.click();
      });
    }

    const updatedMatrix = storageService.getItem<{
      levelsByTech: Record<string, Record<string, number>>;
    }>(STORAGE_KEYS.ILUO_POLYVALENCE_MATRIX, { levelsByTech: {} });
    expect(updatedMatrix.levelsByTech['TECH-1']?.MECA).toBe(3);
  });

  it('hides financial OEE waterfall MAD amounts and multi-team ILUO grid under SOLO_EXPERT', () => {
    applyWorkspacePreset('SOLO_EXPERT');
    refreshWorkspaceProfileCache();

    const sampleMachines = [
      {
        id_machine_registered: 'M-EMB-01',
        code_machine: 'M-EMB-01',
        designation: 'Presse Solo',
        statut: 'Active',
        asset_class: 'PRODUCTION',
      },
    ];
    useGmaoStore.setState({ machines: sampleMachines as never });

    act(() => {
      root.render(<MonthlyExecutiveReportView machines={sampleMachines} showToast={vi.fn()} />);
    });

    const tabBtn = container.querySelector('[data-testid="executive-tab-oee-bus"]') as HTMLButtonElement;
    act(() => {
      tabBtn.click();
    });

    const saveBtn = container.querySelector('[data-testid="btn-save-oee-log"]') as HTMLButtonElement;
    const oeeForm = saveBtn.closest('form') as HTMLFormElement;
    act(() => {
      oeeForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(container.textContent).toContain('Mode Solo Expert actif');
    expect(container.textContent).not.toContain('Marge unitaire');
    expect(container.textContent).toContain('Temps Utile vs Pertes');
  });
});
