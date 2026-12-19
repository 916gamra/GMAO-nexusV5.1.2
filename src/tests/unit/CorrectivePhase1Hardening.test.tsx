import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useGmaoStore } from '../../store/useGmaoStore';
import { Logger } from '../../core/logger/LoggerService';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import {
  applyWorkspacePreset,
  refreshWorkspaceProfileCache,
} from '../../core/workspace/workspaceProfile';
import { I18nProvider } from '../../i18n/I18nContext';
import CorrectiveFormulasModal from '../../presentation/pages/corrective/CorrectiveFormulasModal';
import DemandesInterventionModals from '../../presentation/pages/corrective/components/DemandesInterventionModals';
import BtValidationReviewModal from '../../presentation/pages/corrective/components/BtValidationReviewModal';
import { InterventionLivePdrStep } from '../../presentation/pages/corrective/components/InterventionLivePdrStep';
import BonsTravailTab from '../../presentation/pages/corrective/BonsTravailTab';
import InterventionLiveTab from '../../presentation/pages/corrective/InterventionLiveTab';
import ClotureRapportsTab from '../../presentation/pages/corrective/ClotureRapportsTab';
import BesoinsMainCouranteTab from '../../presentation/pages/corrective/BesoinsMainCouranteTab';
import CatalogueDonneesView from '../../presentation/pages/corrective/CatalogueDonneesView';
import ReferentielPannesTravauxTab from '../../presentation/pages/corrective/ReferentielPannesTravauxTab';
import CorrectiveView from '../../presentation/pages/corrective/CorrectiveView';
import TabsCapsuleBar from '../../presentation/components/layout/TabsCapsuleBar';
import type { CorrectiveInterventionItem } from '../../types/store';

let mockAuthUser: any = { id: 'ADM-1', name: 'Administrateur', role: 'ADMIN' };

vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    currentUser: mockAuthUser,
    login: vi.fn(),
    logout: vi.fn(),
    isAuthenticated: true,
    isLoading: false,
    authError: null,
    hasPermission: () => true,
  }),
}));

function mount(element: React.ReactElement): {
  container: HTMLDivElement;
  rerender: (next: React.ReactElement) => void;
  unmount: () => void;
} {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(element);
  });
  return {
    container,
    rerender: (next) => {
      act(() => {
        root?.render(next);
      });
    },
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

function pressEscape() {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

const SAMPLE_STOCK = [
  {
    id: 'PDR-1',
    ref: 'RLT-6205',
    designation: 'Roulement SKF 6205',
    stockInitial: 12,
    stockActuel: 12,
    unite: 'U',
    prixUnitaire: 150,
  },
];

const SAMPLE_MACHINES = [
  {
    id: 'EXT-01',
    id_machine_registered: 'EXT-01',
    designation: 'Extrudeuse Principale 01',
    id_zone_default: 'Z-EXT',
    statut: 'Active',
    cout_arret_horaire: 1000,
  },
];

const SAMPLE_BT_PENDING: CorrectiveInterventionItem = {
  id: 'BT-P1-01',
  num_bt: 'BT-2026-099',
  code_machine: 'EXT-01',
  statut: 'EN_COURS',
  validation_status: 'PENDING_VALIDATION',
  anomalie: 'Bruit palier',
  type_panne: 'MECANIQUE',
  intervenant: 'Karim Field',
  submitted_by_id: 'TECH-01',
  submitted_by_name: 'Karim Field',
  date_debut: '2026-05-10',
  heure_debut: '08:00',
  pieces_proposees: [{ ref: 'RLT-6205', designation: 'Roulement SKF 6205', quantite: 2 }],
} as any;

const SAMPLE_BT_CLOSED: CorrectiveInterventionItem = {
  id: 'BT-P1-CLOSED',
  num_bt: 'BT-2026-088',
  code_machine: 'EXT-01',
  statut: 'CLOTURE',
  action_fermee: 'OUI',
  validation_status: 'APPROVED',
  anomalie: 'Roulement grippé',
  type_panne: 'MECANIQUE',
  intervenant: 'Karim Field',
  pdr_ref: 'RLT-6205',
  pdr_quantite: 2,
  date_demande: '2026-05-09',
  date_fin: '2026-05-09',
  temps_intervention_mins: 60,
  temps_arret_minutes: 90,
} as any;

describe('Maintenance Corrective Phase 1 — RBAC, Modal A11y, Nested Escape Stack & TEAM_FULL/SOLO_EXPERT', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    mockAuthUser = { id: 'ADM-1', name: 'Administrateur', role: 'ADMIN' };

    useGmaoStore.setState({
      machines: SAMPLE_MACHINES as any,
      rawStock: SAMPLE_STOCK as any,
      mouvements: [],
      technicians: [
        { id: 'TECH-01', id_technician: 'TECH-01', nom: 'Karim Field', taux_horaire: 120 } as any,
      ],
      correctiveInterventions: [SAMPLE_BT_PENDING, SAMPLE_BT_CLOSED],
      workshopOrders: [],
      sortiesExterne: [],
      needRequests: [],
      auditEvents: [],
      activeLiveInterventionId: SAMPLE_BT_PENDING.id,
    });
  });

  afterEach(() => {
    document.body.innerHTML = '';
    storageService.removeItem(STORAGE_KEYS.WORKSPACE_PROFILE);
    refreshWorkspaceProfileCache();
    vi.restoreAllMocks();
  });

  it('emits zero unregistered permission warnings (validation.approve) across TECHNICIEN, RESPONSABLE_MAINTENANCE, and ADMIN', () => {
    const warnSpy = vi.spyOn(Logger, 'warn');

    for (const role of ['TECHNICIEN', 'RESPONSABLE_MAINTENANCE', 'ADMIN']) {
      mockAuthUser = { id: `USR-${role}`, name: role, role };
      const btMount = mount(
        <I18nProvider>
          <BonsTravailTab
            interventions={[SAMPLE_BT_PENDING]}
            machines={SAMPLE_MACHINES}
            stockItems={SAMPLE_STOCK}
            technicians={useGmaoStore.getState().technicians}
            onUpdateIntervention={vi.fn()}
            onOpenLive={vi.fn()}
          />
        </I18nProvider>
      );
      btMount.unmount();

      const liveMount = mount(
        <I18nProvider>
          <InterventionLiveTab
            interventions={[SAMPLE_BT_PENDING]}
            machines={SAMPLE_MACHINES}
            stockItems={SAMPLE_STOCK}
            technicians={useGmaoStore.getState().technicians}
            activeLiveId={SAMPLE_BT_PENDING.id}
            setActiveLiveId={vi.fn()}
            onUpdateIntervention={vi.fn()}
            onClotureIntervention={vi.fn()}
          />
        </I18nProvider>
      );
      liveMount.unmount();
    }

    const unknownPermCalls = warnSpy.mock.calls.filter((args) =>
      JSON.stringify(args).includes('validation.approve')
    );
    expect(unknownPermCalls).toHaveLength(0);
  });

  it('dismisses CorrectiveFormulasModal, DemandesInterventionModals, and BesoinsMainCouranteTab create modal on Escape', () => {
    const onCloseFormulas = vi.fn();
    const formulas = mount(
      <I18nProvider>
        <CorrectiveFormulasModal isOpen={true} onClose={onCloseFormulas} />
      </I18nProvider>
    );
    expect(formulas.container.querySelector('[role="dialog"]')).not.toBeNull();
    pressEscape();
    expect(onCloseFormulas).toHaveBeenCalledTimes(1);
    formulas.unmount();

    const setShowCreate = vi.fn();
    const setShowConvert = vi.fn();
    const diModals = mount(
      <I18nProvider>
        <DemandesInterventionModals
          showCreateModal={true}
          setShowCreateModal={setShowCreate}
          handleCreateSubmit={vi.fn()}
          newForm={{
            code_machine: 'EXT-01',
            id_composant: '',
            nom_composant: '',
            id_part: '',
            nom_part: '',
            pdr_ref: '',
            pdr_quantite: 1,
            demandeur: '',
            priorite: 'MOYENNE',
            type_panne: 'MECANIQUE',
            anomalie: '',
            travail_a_faire: '',
            arret_machine: false,
            requires_loto: false,
          }}
          setNewForm={vi.fn()}
          allMachineOptions={[
            {
              id: 'EXT-01',
              id_machine_registered: 'EXT-01',
              code: 'EXT-01',
              id_blueprint: '',
              zone: 'Z-EXT',
              designation: 'Extrudeuse Principale 01',
              totalInterventions: 1,
            },
          ]}
          blueprintCommonFailures={[]}
          selectedMachineBlueprintId=""
          handleApplyBlueprintCommonFailure={vi.fn()}
          machineComponents={[]}
          machineParts={[]}
          rankedStockItems={SAMPLE_STOCK as any}
          panneCategories={{ MECANIQUE: ['Bruit palier'] }}
          availableCategories={['MECANIQUE']}
          anomaliesForSelectedCategory={['Bruit palier']}
          getActionsForPanne={() => []}
          showTravauxSelector={false}
          setShowTravauxSelector={vi.fn()}
          travauxSearchTerm=""
          setTravauxSearchTerm={vi.fn()}
          filteredStandardTravaux={[]}
          showConvertModal={null}
          setShowConvertModal={setShowConvert}
          handleConvertSubmit={vi.fn()}
          convertForm={{
            num_bt: 'BT-NEW',
            intervenant: '',
            priorite: 'MOYENNE',
            travail_a_faire: '',
            duree_prevue_mins: 60,
            pdr_ref: '',
            pdr_quantite: 1,
            allowWaitPdrOnConflict: false,
            requires_loto: false,
          }}
          setConvertForm={vi.fn()}
          allTechnicianOptions={[]}
          selectedConvertTechEval={null}
          convertTechEvaluations={[]}
          stockItems={SAMPLE_STOCK as any}
          convertReservationEval={null}
        />
      </I18nProvider>
    );
    expect(diModals.container.querySelector('[role="dialog"]')).not.toBeNull();
    pressEscape();
    expect(setShowCreate).toHaveBeenCalledWith(false);
    diModals.unmount();

    const besoins = mount(
      <I18nProvider>
        <BesoinsMainCouranteTab showToast={vi.fn()} />
      </I18nProvider>
    );
    const openNeedBtn = besoins.container.querySelector(
      '[data-testid="open-create-need-modal-btn"]'
    ) as HTMLButtonElement | null;
    expect(openNeedBtn).not.toBeNull();
    act(() => {
      openNeedBtn?.click();
    });
    expect(besoins.container.querySelector('[role="dialog"]')).not.toBeNull();
    pressEscape();
    expect(besoins.container.querySelector('[role="dialog"]')).toBeNull();
    besoins.unmount();
  });

  it('closes nested InterventionReportModal before parent BtValidationReviewModal on sequential Escape presses (LIFO dialog stack)', () => {
    const setReviewModalBt = vi.fn();
    const review = mount(
      <I18nProvider>
        <BtValidationReviewModal
          reviewModalBt={SAMPLE_BT_PENDING}
          setReviewModalBt={setReviewModalBt}
          resolveTechNom={() => 'Karim Field'}
          reviewReconciliation={null}
          reviewNature="DEPANNAGE"
          setReviewNature={vi.fn()}
          reviewActionRealisee="Remplacement roulement"
          setReviewActionRealisee={vi.fn()}
          reviewPieces={[{ ref: 'RLT-6205', designation: 'Roulement SKF 6205', quantite: 2 }]}
          setReviewPieces={vi.fn()}
          stockItems={SAMPLE_STOCK}
          reviewSkipStockDeduction={false}
          setReviewSkipStockDeduction={vi.fn()}
          sortiesExterne={[]}
          handleMarkSortieReturned={vi.fn()}
          reviewNote=""
          setReviewNote={vi.fn()}
          handleReviewDecision={vi.fn()}
        />
      </I18nProvider>
    );

    const openReportBtn = review.container.querySelector(
      '[data-testid="review-open-technical-report-btn"]'
    ) as HTMLButtonElement | null;
    expect(openReportBtn).not.toBeNull();

    act(() => {
      openReportBtn?.click();
    });
    expect(document.getElementById('gmao-report-print-portal')).not.toBeNull();

    // First Escape: must close ONLY child InterventionReportModal, keeping BtValidationReviewModal open
    pressEscape();
    expect(document.getElementById('gmao-report-print-portal')).toBeNull();
    expect(setReviewModalBt).not.toHaveBeenCalled();

    // Second Escape: must now close parent BtValidationReviewModal
    pressEscape();
    expect(setReviewModalBt).toHaveBeenCalledWith(null);
    review.unmount();
  });

  it('enforces TEAM_FULL vs SOLO_EXPERT projections across Corrective modals, Live PDR step, Cloture preview, and CatalogueDonneesView', () => {
    // 1. TEAM_FULL shows stock balances (Dispo / Stock / Liaison Stock_Actuel / TCO)
    applyWorkspacePreset('TEAM_FULL');
    const pdrStep = mount(
      <InterventionLivePdrStep
        formState={{
          travail_a_faire: '',
          action_realisee: '',
          intervention_nature: '',
          intervenant: 'Karim Field',
          pdr_ref: 'RLT-6205',
          pdr_designation: 'Roulement SKF 6205',
          pdr_quantite: 1,
          pdr_stock_actuel: 12,
          marque: '',
          etat_piece: 'Neuve',
          arret_machine: false,
          temps_arret: '',
          pieces_utilisees: [],
          num_bon_saisi_par_tech: '',
          id_composant: '',
          nom_composant: '',
          id_part: '',
          nom_part: '',
          subsystem_code: '',
          failure_mode_code: '',
          failure_cause_code: '',
          maintenance_action_code: '',
          cause_racine: '',
          statut_composant_cloture: 'ACTIVE',
        }}
        setFormState={vi.fn()}
        pdrSearch="RLT"
        setPdrSearch={vi.fn()}
        showPdrList={true}
        setShowPdrList={vi.fn()}
        matchedStockItems={SAMPLE_STOCK as any}
        handleSelectPdr={vi.fn()}
        handleAddPieceToList={vi.fn()}
        handleRemovePieceFromList={vi.fn()}
      />
    );
    expect(pdrStep.container.textContent).toContain('Liaison Stock_Actuel');
    expect(pdrStep.container.textContent).toContain('Dispo: 12');
    expect(pdrStep.container.textContent).toContain('Stock: 12');

    // Switch live to SOLO_EXPERT -> stock balances immediately hidden, PDR tracking remains active
    act(() => {
      applyWorkspacePreset('SOLO_EXPERT');
    });
    expect(pdrStep.container.textContent).toContain('Traçabilité PDR Terrain');
    expect(pdrStep.container.textContent).not.toContain('Dispo: 12');
    expect(pdrStep.container.textContent).not.toContain('Stock: 12');
    expect(pdrStep.container.textContent).toContain('RLT-6205');
    pdrStep.unmount();

    // 2. CorrectiveView shows Solo Expert badge in SOLO_EXPERT and hides it in TEAM_FULL
    const noop = vi.fn();
    const corrView = mount(
      <I18nProvider>
        <CorrectiveView
          interventions={[SAMPLE_BT_PENDING, SAMPLE_BT_CLOSED]}
          machines={SAMPLE_MACHINES}
          stockItems={SAMPLE_STOCK}
          technicians={useGmaoStore.getState().technicians}
          subTab="corrective_di"
          onSubTabChange={noop}
          activeLiveId={null}
          setActiveLiveId={noop}
          onAddDemande={noop}
          onConvertToBt={noop}
          onStartLive={noop}
          onSubmitForValidation={noop}
          onReviewValidation={noop}
          onClotureIntervention={noop}
          onUpdateIntervention={noop}
          onDeleteIntervention={noop}
          onResetToSeed={noop}
          getActionsForPanne={() => []}
          onAddActionForPanne={noop}
          onResetActionsToSeed={noop}
          onForceSyncSeed={noop}
          onAddMouvement={noop}
          onAddPreventiveTask={noop}
          showToast={noop}
          onNavigateToTab={noop}
        />
      </I18nProvider>
    );
    expect(corrView.container.textContent).toContain('Mode Solo Expert · Clôture Directe');
    act(() => {
      applyWorkspacePreset('TEAM_FULL');
    });
    expect(corrView.container.textContent).not.toContain('Mode Solo Expert · Clôture Directe');
    corrView.unmount();

    // 3. ClotureRapportsTab preview hides Stock Actuel en Magasin & Total TCO in SOLO_EXPERT and shows both in TEAM_FULL
    applyWorkspacePreset('SOLO_EXPERT');
    const cloture = mount(
      <I18nProvider>
        <ClotureRapportsTab
          interventions={[SAMPLE_BT_CLOSED]}
          machines={SAMPLE_MACHINES}
          stockItems={SAMPLE_STOCK}
          technicians={useGmaoStore.getState().technicians}
        />
      </I18nProvider>
    );
    const previewBtn = Array.from(cloture.container.querySelectorAll('button')).find(
      (b) =>
        b.getAttribute('title')?.toLowerCase().includes('aperçu') ||
        b.textContent?.toLowerCase().includes('aperçu') ||
        b.getAttribute('aria-label')?.toLowerCase().includes('aperçu')
    );
    if (previewBtn) {
      act(() => {
        previewBtn.click();
      });
      const dialog = cloture.container.querySelector('[role="dialog"]');
      expect(dialog).not.toBeNull();
      expect(dialog?.textContent).not.toContain('Stock Actuel en Magasin');
      expect(dialog?.textContent).not.toContain('Total TCO');

      act(() => {
        applyWorkspacePreset('TEAM_FULL');
      });
      expect(dialog?.textContent).toContain('Stock Actuel en Magasin: 12');
      expect(dialog?.textContent).toContain('Total TCO');

      pressEscape();
      expect(cloture.container.querySelector('[role="dialog"]')).toBeNull();
    }
    cloture.unmount();

    // 4. CatalogueDonneesView retains field technicians directory in SOLO_EXPERT (per workspaceProfile contract)
    applyWorkspacePreset('SOLO_EXPERT');
    const catalogue = mount(
      <I18nProvider>
        <CatalogueDonneesView
          panneCategories={{ MECANIQUE: ['Bruit palier'] }}
          travauxAFaire={['Contrôle alignement']}
          actionsByPanne={{ 'Bruit palier': ['Changer roulement'] }}
          technicians={useGmaoStore.getState().technicians}
          interventions={[SAMPLE_BT_CLOSED]}
          onAddDemandeWithPreset={noop}
          onForceSyncSeed={noop}
          onAddActionForPanne={noop}
          onUpdateActionForPanne={noop}
          onDeleteActionForPanne={noop}
          onAddPanne={noop}
          onUpdatePanne={noop}
          onDeletePanne={noop}
          onAddTravail={noop}
          onUpdateTravail={noop}
          onDeleteTravail={noop}
          onAddTechnician={noop}
          onUpdateTechnician={noop}
          onDeleteTechnician={noop}
          showToast={noop}
          onNavigateToTab={noop}
        />
      </I18nProvider>
    );
    expect(catalogue.container.textContent).toContain('Équipe Intervenants');
    expect(catalogue.container.textContent).not.toContain('الكواليس');
    expect(catalogue.container.textContent).not.toContain('Coulisses');
    catalogue.unmount();
  });

  it('Phase 2: removes mixed-language labels, wires role="dialog" + Escape on Catalogue CRUD modals, and protects inline TabsCapsuleBar min-width', () => {
    const noop = vi.fn();

    // 1. ReferentielPannesTravauxTab uses clean copy, semantic <button> KPI cards, and accessible CRUD modal
    const refTab = mount(
      <I18nProvider>
        <ReferentielPannesTravauxTab
          activeSubTab="pannes"
          onSubTabChange={noop}
          canManageCatalog={true}
          canCreateDi={true}
          panneCategories={{ E: ['Défaut variateur'], M: ['Bruit palier'] }}
          travauxAFaire={['Contrôle alignement']}
          actionsByPanne={{ 'Bruit palier': ['Changer roulement'] }}
          technicians={useGmaoStore.getState().technicians}
          interventions={[SAMPLE_BT_CLOSED]}
          onAddDemandeWithPreset={noop}
          onForceSyncSeed={noop}
          onAddActionForPanne={noop}
          onUpdateActionForPanne={noop}
          onDeleteActionForPanne={noop}
          onAddPanne={noop}
          onUpdatePanne={noop}
          onDeletePanne={noop}
          onAddTravail={noop}
          onUpdateTravail={noop}
          onDeleteTravail={noop}
          onAddTechnician={noop}
          onUpdateTechnician={noop}
          onDeleteTechnician={noop}
          showToast={noop}
        />
      </I18nProvider>
    );

    expect(refTab.container.textContent).not.toContain('الكواليس');
    expect(refTab.container.textContent).not.toContain('Coulisses');

    // Open "Nouvelle Panne" modal in PannesCatalogTab (default sub-tab)
    const addPanneBtn = Array.from(refTab.container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Nouvelle Panne')
    );
    expect(addPanneBtn).toBeTruthy();
    act(() => {
      addPanneBtn?.click();
    });

    const dialog = refTab.container.querySelector('[role="dialog"][aria-modal="true"]');
    expect(dialog).not.toBeNull();

    // Dismiss via Escape
    pressEscape();
    expect(refTab.container.querySelector('[role="dialog"]')).toBeNull();
    refTab.unmount();

    // 2. TabsCapsuleBar protects minimum width when 2+ child tabs exist inline (prevents SOLO_EXPERT clipping)
    applyWorkspacePreset('SOLO_EXPERT');
    const capsule = mount(
      <I18nProvider>
        <TabsCapsuleBar
          mode="inline"
          currentTab="corrective"
          setCurrentTab={noop}
          currentUser={mockAuthUser}
        />
      </I18nProvider>
    );
    const navEl = capsule.container.querySelector('[data-testid="tabs-capsule-inline"]');
    expect(navEl?.className).toContain('xl:min-w-[240px]');
    expect(capsule.container.textContent).toContain('Correctif Hub');
    expect(capsule.container.textContent).toContain('Catalogue');
    capsule.unmount();
  });
});
