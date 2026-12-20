import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../../i18n/I18nContext';
import {
  applyWorkspacePreset,
  refreshWorkspaceProfileCache,
} from '../../core/workspace/workspaceProfile';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import PreventiveView from '../../presentation/pages/preventive/PreventiveView';
import PreventiveExecutionsHistoryView from '../../presentation/pages/preventive/components/PreventiveExecutionsHistoryView';
import TaskImportModal from '../../presentation/pages/preventive/components/TaskImportModal';
import PrintWorkOrderModal from '../../presentation/pages/preventive/components/PrintWorkOrderModal';
import SystemGeneralRoundModal from '../../presentation/pages/preventive/components/SystemGeneralRoundModal';
import TabGuide from '../../presentation/pages/preventive/components/TabGuide';
import TabActions from '../../presentation/pages/preventive/components/TabActions';
import TabMainModals from '../../presentation/pages/preventive/components/TabMainModals';
import { PreventiveMetersView } from '../../presentation/pages/preventive/components/PreventiveMetersView';
import type { PreventiveExecutionRecord } from '../../types/preventive';

const xlsxMockState = vi.hoisted(() => ({
  jsonToSheetCalls: [] as Array<Array<Record<string, unknown>>>,
  aoaToSheetCalls: [] as Array<unknown[][]>,
  appendSheetNames: [] as string[],
  writeFileCalls: [] as Array<{ wb: unknown; filename: string }>,
}));

vi.mock('xlsx', () => ({
  utils: {
    book_new: vi.fn(() => ({ SheetNames: [], Sheets: {} })),
    json_to_sheet: vi.fn((rows: Array<Record<string, unknown>>) => {
      xlsxMockState.jsonToSheetCalls.push(rows);
      return { __type: 'json', rows };
    }),
    aoa_to_sheet: vi.fn((rows: unknown[][]) => {
      xlsxMockState.aoaToSheetCalls.push(rows);
      return { __type: 'aoa', rows };
    }),
    book_append_sheet: vi.fn((wb: any, ws: any, name: string) => {
      xlsxMockState.appendSheetNames.push(name);
      wb.SheetNames.push(name);
      wb.Sheets[name] = ws;
    }),
  },
  writeFile: vi.fn((wb: unknown, filename: string) => {
    xlsxMockState.writeFileCalls.push({ wb, filename });
  }),
}));

const authState = vi.hoisted(() => ({
  user: {
    id: 'admin-1',
    username: 'admin',
    name: 'Admin Principal',
    nom: 'Admin Principal',
    role: 'ADMIN',
  } as any,
}));

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: authState.user,
    currentUser: authState.user,
  }),
}));

const dispatchEscape = () => {
  React.act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
};

describe('Preventive Maintenance — Phase 1 Hardening (Type B Excel Sanitization, Modal A11y, SOLO_EXPERT & RBAC)', () => {
  let container: HTMLDivElement;
  let root: Root;

  const renderInRoot = (ui: React.ReactElement) => {
    React.act(() => {
      root.render(<I18nProvider>{ui}</I18nProvider>);
    });
  };

  beforeEach(() => {
    localStorage.clear();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    applyWorkspacePreset('TEAM_FULL');

    authState.user = {
      id: 'admin-1',
      username: 'admin',
      name: 'Admin Principal',
      nom: 'Admin Principal',
      role: 'ADMIN',
    };

    xlsxMockState.jsonToSheetCalls = [];
    xlsxMockState.aoaToSheetCalls = [];
    xlsxMockState.appendSheetNames = [];
    xlsxMockState.writeFileCalls = [];

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    React.act(() => {
      root.unmount();
    });
    container.remove();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
  });

  const sampleExecution: PreventiveExecutionRecord = {
    id: 'EXEC-PM-1',
    taskId: 'TASK-1',
    machineCode: 'M-100',
    machineName: 'Compresseur Atlas',
    zone: 'Z1',
    organe: '+HYPERLINK("http://evil.test","click")',
    actionCode: 'C',
    frequence: 'Mensuel',
    executedAt: '2026-06-15',
    periodMonth: '2026-06',
    periodWeek: 'S25',
    executorName: 'Karim Tech',
    durationMinutes: 30,
    sparesUsed: [{ ref: 'FILT-01', designation: 'Filtre air', qty: 1, unitPrice: 45 }],
    sparesCost: 45,
    laborCost: 20,
    totalCost: 65,
    notes: '=CMD|\' /C calc\'!A0',
    validation_status: 'PENDING_VALIDATION',
    validated_by_name: '',
  };

  describe('1. Type B Excel Export Hardening in PreventiveExecutionsHistoryView', () => {
    it('neutralizes OWASP formula injection cells and appends README_TYPE_B marker sheet in TEAM_FULL', async () => {
      const showToast = vi.fn();
      renderInRoot(
        <PreventiveExecutionsHistoryView
          executions={[sampleExecution]}
          showToast={showToast}
        />
      );

      const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Exporter Excel/i.test(b.textContent || '')
      );
      expect(exportBtn).toBeTruthy();

      await React.act(async () => {
        exportBtn!.click();
        await Promise.resolve();
      });

      expect(xlsxMockState.writeFileCalls).toHaveLength(1);
      expect(xlsxMockState.writeFileCalls[0].filename).toMatch(
        /^GMAO_Historique_Executions_Preventives_\d{4}-\d{2}-\d{2}\.xlsx$/
      );
      expect(xlsxMockState.appendSheetNames).toEqual([
        'Historique_Executions_PM',
        'README_TYPE_B',
      ]);

      const exportedRows = xlsxMockState.jsonToSheetCalls[0];
      expect(exportedRows).toHaveLength(1);
      expect(exportedRows[0]['Observations']).toBe("'=CMD|' /C calc'!A0");
      expect(exportedRows[0]['Organe / Composant']).toBe(
        '\'+HYPERLINK("http://evil.test","click")'
      );
      // TEAM_FULL includes finance & validation workflow columns
      expect(Object.keys(exportedRows[0]).some((k) => k.startsWith('Coût Total'))).toBe(true);
      expect(exportedRows[0]['Statut Validation']).toBe('PENDING_VALIDATION');
      expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/Export Excel réussi/i), 'success');
    });

    it('omits finance and validation columns in SOLO_EXPERT Excel export while keeping Type B marker', async () => {
      applyWorkspacePreset('SOLO_EXPERT');
      const showToast = vi.fn();

      renderInRoot(
        <PreventiveExecutionsHistoryView
          executions={[{ ...sampleExecution, validation_status: 'APPROVED' }]}
          showToast={showToast}
        />
      );

      const exportBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Exporter Excel/i.test(b.textContent || '')
      );
      expect(exportBtn).toBeTruthy();

      await React.act(async () => {
        exportBtn!.click();
        await Promise.resolve();
      });

      expect(xlsxMockState.appendSheetNames).toEqual([
        'Historique_Executions_PM',
        'README_TYPE_B',
      ]);
      const exportedRows = xlsxMockState.jsonToSheetCalls[0];
      expect(Object.keys(exportedRows[0]).some((k) => k.startsWith('Coût Total'))).toBe(false);
      expect('Statut Validation' in exportedRows[0]).toBe(false);
      expect('Validé Par' in exportedRows[0]).toBe(false);
    });

    it('opens Maker-Checker review modal with role="dialog" aria-modal="true" and dismisses on Escape', () => {
      renderInRoot(
        <PreventiveExecutionsHistoryView
          executions={[sampleExecution]}
          onReviewPreventiveExecution={vi.fn()}
        />
      );

      const reviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /^Valider$/i.test((b.textContent || '').trim())
      );
      expect(reviewBtn).toBeTruthy();

      React.act(() => {
        reviewBtn!.click();
      });

      const dialog = container.querySelector('[role="dialog"][aria-modal="true"]');
      expect(dialog).toBeTruthy();
      expect(container.querySelector('[data-testid="preventive-maker-checker-modal"]')).toBeTruthy();

      dispatchEscape();
      expect(container.querySelector('[data-testid="preventive-maker-checker-modal"]')).toBeNull();
    });
  });

  describe('2. PreventiveView SOLO_EXPERT Badge, RBAC & Accessible Modals', () => {
    it('shows Mode Solo Expert badge only in SOLO_EXPERT and dismisses Formulas and Guide modals via Escape', () => {
      renderInRoot(<PreventiveView tasks={[]} machines={[]} executions={[]} />);
      expect(container.querySelector('[data-testid="preventive-solo-expert-badge"]')).toBeNull();

      // Open Formulas modal and close with Escape
      const formulasBtn = container.querySelector<HTMLButtonElement>(
        'button[title*="Formules Excel"]'
      );
      expect(formulasBtn).toBeTruthy();
      React.act(() => {
        formulasBtn!.click();
      });
      expect(
        container.querySelector('[role="dialog"][aria-modal="true"][aria-label*="Formules"]')
      ).toBeTruthy();

      dispatchEscape();
      expect(container.querySelector('[role="dialog"]')).toBeNull();

      // Open Guide modal and close with Escape
      const guideBtn = container.querySelector<HTMLButtonElement>(
        'button[title*="Philosophie & Manuel"]'
      );
      expect(guideBtn).toBeTruthy();
      React.act(() => {
        guideBtn!.click();
      });
      expect(
        container.querySelector('[role="dialog"][aria-modal="true"][aria-label*="Philosophie"]')
      ).toBeTruthy();

      dispatchEscape();
      expect(container.querySelector('[role="dialog"]')).toBeNull();

      // Switch to SOLO_EXPERT and verify header badge
      React.act(() => {
        applyWorkspacePreset('SOLO_EXPERT');
      });
      renderInRoot(<PreventiveView tasks={[]} machines={[]} executions={[]} />);
      const soloBadge = container.querySelector('[data-testid="preventive-solo-expert-badge"]');
      expect(soloBadge).toBeTruthy();
      expect(soloBadge?.textContent).toContain('Mode Solo Expert');
    });

    it('hides Import Tâches management button for TECHNICIEN role while showing Mes Tâches scope badge', () => {
      authState.user = {
        id: 'tech-1',
        username: 'karim',
        name: 'Karim Tech',
        nom: 'Karim Tech',
        role: 'TECHNICIEN',
      };

      renderInRoot(<PreventiveView tasks={[]} machines={[]} executions={[]} />);
      expect(container.textContent).toContain('Mes Tâches');
      const importBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Importer/i.test(b.textContent || '')
      );
      expect(importBtn).toBeUndefined();
    });
  });

  describe('3. WCAG Dialog & Escape Dismissal Across Remaining Preventive Modals', () => {
    it('TaskImportModal exposes role="dialog" aria-modal="true" and calls onClose on Escape', () => {
      const onClose = vi.fn();
      renderInRoot(
        <TaskImportModal isOpen={true} onClose={onClose} onImportSuccess={vi.fn()} />
      );
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();

      dispatchEscape();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('PrintWorkOrderModal exposes role="dialog" aria-modal="true" and calls onClose on Escape', () => {
      const onClose = vi.fn();
      renderInRoot(
        <PrintWorkOrderModal
          task={{ id: 'T1', id_machine: 'M-01', composant: 'Moteur', action_code: 'C' }}
          onClose={onClose}
        />
      );
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();

      dispatchEscape();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('SystemGeneralRoundModal exposes role="dialog" aria-modal="true" and calls onClose on Escape', () => {
      const onClose = vi.fn();
      renderInRoot(
        <SystemGeneralRoundModal
          isOpen={true}
          onClose={onClose}
          tasks={[]}
          machines={[]}
          zones={[]}
          technicians={[]}
          stockItems={[]}
        />
      );
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();

      dispatchEscape();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('TabGuide and TabActions CRUD modals open with role="dialog" aria-modal="true" and dismiss on Escape', () => {
      renderInRoot(
        <TabGuide
          guides={[]}
          actions={[]}
          stockItems={[]}
          onAddGuide={vi.fn()}
          onUpdateGuide={vi.fn()}
          onDeleteGuide={vi.fn()}
        />
      );
      const newGuideBtn = container.querySelector<HTMLButtonElement>(
        'button[title*="Créer une Fiche Guide"]'
      );
      expect(newGuideBtn).toBeTruthy();
      React.act(() => {
        newGuideBtn!.click();
      });
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();
      dispatchEscape();
      expect(container.querySelector('[role="dialog"]')).toBeNull();

      renderInRoot(
        <TabActions
          actions={[]}
          onAddAction={vi.fn()}
          onUpdateAction={vi.fn()}
          onDeleteAction={vi.fn()}
        />
      );
      const newActionBtn = container.querySelector<HTMLButtonElement>(
        'button[title*="Créer une Action Normalisée"]'
      );
      expect(newActionBtn).toBeTruthy();
      React.act(() => {
        newActionBtn!.click();
      });
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();
      dispatchEscape();
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    });

    it('TabMainModals validation & BT dialogs close cleanly on Escape', () => {
      const setSelectedTaskForValidation = vi.fn();
      const setSelectedTaskForBT = vi.fn();
      renderInRoot(
        <TabMainModals
          selectedTaskForValidation={{
            id: 'T1',
            id_machine: 'M-1',
            composant: 'Pompe',
            action_code: 'C',
          }}
          setSelectedTaskForValidation={setSelectedTaskForValidation}
          isTechUser={false}
          validationData={{
            date_realisation: '2026-06-15',
            technicien: 'Admin',
            duree_reelle: 20,
            observation: '',
            num_bon: '',
            id_composant: '',
            nom_composant: '',
            id_part: '',
            nom_part: '',
            usedPDR: [],
          } as any}
          setValidationData={vi.fn()}
          handleConfirmValidation={vi.fn()}
          validationMachineComponents={[]}
          validationMachineParts={[]}
          handleRemovePdrFromValidation={vi.fn()}
          newPdrItem={{
            id_article: '',
            designation: '',
            reference: '',
            quantite: 1,
            unite: 'U',
            prix_unitaire: 0,
          }}
          setNewPdrItem={vi.fn()}
          rankedValidationInventory={[]}
          handleAddPdrToValidation={vi.fn()}
          stockItems={[]}
          storeMouvements={[]}
          storeCorrectiveInterventions={[]}
          executions={[]}
          storeSortieDemands={[]}
          selectedTaskForBT={null}
          setSelectedTaskForBT={setSelectedTaskForBT}
          btData={{ description: '', priorite: 'Normale' }}
          setBtData={vi.fn()}
          handleConfirmCorrective={vi.fn()}
          selectedTaskForPrint={null}
          setSelectedTaskForPrint={vi.fn()}
          showSystemGeneralRoundModal={false}
          setShowSystemGeneralRoundModal={vi.fn()}
          scopedTasks={[]}
          machines={[]}
          zones={[]}
          technicians={[]}
          availableInventory={[]}
          techDisplayName="Admin"
        />
      );
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();
      dispatchEscape();
      expect(setSelectedTaskForValidation).toHaveBeenCalledWith(null);
    });

    it('PreventiveMetersView batch tour modal opens with role="dialog" aria-modal="true" and closes on Escape', () => {
      renderInRoot(
        <PreventiveMetersView
          machines={[
            {
              id_machine_registered: 'M-01',
              code_machine: 'M-01',
              designation: 'Compresseur',
              status: 'ACTIVE',
              compteur_heures: 1200,
            },
          ]}
          tasks={[]}
          meterReadings={[]}
          onRecordReading={vi.fn()}
          onBatchRecordReadings={vi.fn()}
        />
      );

      const tourBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        /Tournée/i.test(b.textContent || '')
      );
      expect(tourBtn).toBeTruthy();
      React.act(() => {
        tourBtn!.click();
      });
      expect(container.querySelector('[role="dialog"][aria-modal="true"]')).toBeTruthy();
      dispatchEscape();
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    });
  });
});
