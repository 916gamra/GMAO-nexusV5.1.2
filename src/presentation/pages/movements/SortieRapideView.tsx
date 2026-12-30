import type React from 'react';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import SequentialCodePicker from '../../components/common/SequentialCodePicker';
import FormulasModalButton from '../../components/common/FormulasModalButton';
import Action3DButton from '../../components/common/Action3DButton';
import {
  FileSpreadsheet, Check, AlertTriangle, RotateCcw, Boxes, HelpCircle, UserCheck,
  ShoppingCart, Sparkles, ShieldCheck, Truck, Layers, Receipt, Columns2, Maximize2, Search,
} from 'lucide-react';
import MouvementsJournalTable from '../warehouse/MouvementsJournalTable';
import SortieEntreeIcon from '../../components/common/SortieEntreeIcon';
import AnimatedPage from '../../components/common/AnimatedPage';
import SortieExterneBobinageTab from './components/SortieExterneBobinageTab';
import { filterActiveMachines } from '../../../utils/activeMachines';
import { safeId } from '../../../utils/safeId';
import { storageService } from '../../../utils/storageService';
import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { applyReplacementMovementToLedger } from '../../../core/domain';
type LedgerElement = Parameters<typeof applyReplacementMovementToLedger>[0][number];
import {
  buildUppercaseRefMap,
  selectPendingOrders,
  selectActiveExternalRepairs,
} from '../../../domain/stock/pdrLookupIndex';
import { useAuth } from '../../../context/AuthContext';
import { usePermission } from '../../components/common/PermissionGate';
import { useWorkspaceProfile } from '../../../core/workspace/workspaceProfile';
import { useGmaoStore } from '../../../store/useGmaoStore';
import { resolveActiveActorContext } from '../../../store/slices/storeBootstrapSlice';
import { isTechnicianRole, matchesTechnicianRecord, getTechnicianBadgeLabel, getTechnicianDisplayName } from '../../../core/security/technicianScope';
import { reconcileFieldClaim, computeReservedStockMap } from '../../../core/security/validationReconciliation';
import { WizardShell, useWizardFeature, type WizardProfile } from '../../components/common/wizard';
import { FormContainerWrapper } from './components/MovementSelect';
import {
  SortieSuccessAlertModal,
  SortieValidationAlertModal,
  SortieDemandReviewModal,
  UnifiedArticleSearchModal,
  MovementFormulasPreviewModal,
  type SortieDemandRecord,
  type SortieDemandItemSummary,
} from './components/SortieModals';
import {
  PendingOrdersSubTab,
  ValidationTerrainQueueSubTab,
  TechSortieDemandsPanel,
  type PendingOrderRecord,
} from './components/SortieSubTabs';
import { SortieInterneContextSection } from './components/SortieInterneContextSection';
import { EntreeInterneContextSection } from './components/EntreeInterneContextSection';
import { MovementArticlesSection } from './components/MovementArticlesSection';
import {
  ExternalMovementContextSections,
  type ExternalMovementFormState,
  type ExternalRepairTicket,
} from './components/ExternalMovementContextSections';
import {
  MovementFlowSelectorSection,
  buildUnifiedMovementSearchCatalog,
  filterMovementCatalogResults,
  findSupervisorForZoneHelper,
  type MovementFlowFormState,
  type MovementFlowItemDraft,
} from './components/MovementFlowSelectorSection';
import type {
  InternalMovementFormState,
  MovementOperationPersonOption,
} from './components/movementContextTypes';
import type {
  IMouvement,
  IStockItem,
  IWarehouseItem,
  IZone,
  IMachine,
  ITechnician,
  IOperation,
  ISortieDemand,
} from '../../../types/domain';
import type { SortieExterneItem, SortieMountedPayload } from '../../../types/store';

interface QuickSortiePreset {
  source?: string;
  id_machine_registered?: string;
  id_zone?: string;
  technicien?: string;
  ref?: string;
  designation?: string;
  type?: string;
  quantite?: number;
  unit?: string;
  emplacement?: string;
  ledgerElementId?: string;
}

type SortieFormState = MovementFlowFormState &
  InternalMovementFormState &
  ExternalMovementFormState & {
    code_bon: string;
    is_inconnu: boolean;
    demande_mode?: string;
    entrepot_unit?: string;
    pendingCmdId?: string | number | null;
  };

interface CorrectiveBtLike {
  id?: string | number;
  num_bt?: string;
  code_machine?: string;
  id_machine_registered?: string;
  machine_nom?: string;
  zone?: string;
  id_zone?: string;
  panne_symptome?: string;
  symptome?: string;
  description_panne?: string;
  statut?: string;
  action_fermee?: boolean;
  intervenant?: string;
  date_ouverture?: string;
  date_declaration?: string;
  pieces_utilisees?: Array<{
    ref: string;
    designation: string;
    quantite: number;
    prix_unitaire?: number;
    code_bon?: string;
  }>;
  emitted_movement_ids?: string[];
  cout_mo?: number;
  cout_atelier?: number;
  cout_sous_traitance?: number;
  num_bon_saisi_par_tech?: string;
  [key: string]: unknown;
}

interface PreventiveTaskLike {
  id?: string | number;
  id_tache?: string | number;
  code_tache?: string;
  code?: string;
  designation?: string;
  titre?: string;
  description?: string;
  operation?: string;
  id_machine_registered?: string;
  id_machine?: string;
  code_machine?: string;
  machine?: string;
  id_zone?: string;
  zone?: string;
  frequence?: string;
  periodicite?: string;
  is_active?: boolean;
  actif?: boolean;
  statut?: string;
  [key: string]: unknown;
}

export interface SortieRapideViewProps {
  mouvements?: IMouvement[];
  stockItems?: IStockItem[];
  warehouseItems?: IWarehouseItem[];
  machineElementsLedger?: LedgerElement[];
  updateMachineElement?: ((id: string, updated: LedgerElement) => void) | null;
  quickSortiePreset?: QuickSortiePreset | null;
  setQuickSortiePreset?: (preset: QuickSortiePreset | null) => void;
  _families?: Array<Record<string, unknown>>;
  _templates?: Array<Record<string, unknown>>;
  _types?: Array<Record<string, unknown>>;
  _diagnostics?: Array<Record<string, unknown>>;
  zones?: IZone[];
  machines?: IMachine[];
  technicians?: ITechnician[];
  operations?: IOperation[];
  sortiesExterne?: SortieExterneItem[];
  onAddSortieExterne?: ((record: Partial<SortieExterneItem>) => SortieExterneItem | void) | null;
  onUpdateSortieExterne?: ((id: string | number, updated: Partial<SortieExterneItem>) => void) | null;
  onDeleteSortieExterne?: ((id: string | number) => void) | null;
  onMarkSortieReturned?: ((id: string | number, payload?: Record<string, unknown>) => void) | null;
  onMarkSortieMounted?: ((id: string | number, payload?: SortieMountedPayload | Record<string, unknown>) => void) | null;
  onClearSortiesForRealFactory?: (() => void) | null;
  onResetSortiesToBaseline?: (() => void) | null;
  onAddMouvement?: (mvt: Partial<IMouvement>) => void;
  onUpdateMouvement?: (id: string | number, updated: Partial<IMouvement>) => void;
  onDeleteMouvement?: (id: string | number) => void;
  onAddWarehouseItem?: (item: IWarehouseItem) => void;
  onUpdateWarehouseItem?: (id: string | number | undefined, updated: IWarehouseItem) => void;
  onOpenAddArticle?: () => void;
  onOpenAddMachine?: () => void;
  onOpenAddZone?: () => void;
  onOpenAddTech?: () => void;
  onOpenAddChef?: () => void;
  onOpenAddOperator?: () => void;
  _onNavigateToWarehouse?: () => void;
  showToast?: ((message: string, type?: 'success' | 'info' | 'warning' | 'error') => void) | null;
}

export default function SortieRapideView({
  mouvements = [],
  stockItems = [],
  warehouseItems = [],
  machineElementsLedger = [],
  updateMachineElement = null,
  quickSortiePreset = null,
  setQuickSortiePreset,
  _families = [],
  _templates = [],
  _types = [],
  _diagnostics = [],
  zones = [],
  machines = [],
  technicians = [],
  operations = [],
  sortiesExterne = [],
  onAddSortieExterne = null,
  onUpdateSortieExterne = null,
  onDeleteSortieExterne = null,
  onMarkSortieReturned = null,
  onMarkSortieMounted = null,
  onClearSortiesForRealFactory = null,
  onResetSortiesToBaseline = null,
  onAddMouvement,
  onUpdateMouvement,
  onDeleteMouvement,
  onAddWarehouseItem: _onAddWarehouseItem,
  onUpdateWarehouseItem,
  onOpenAddArticle,
  onOpenAddMachine,
  onOpenAddZone,
  onOpenAddTech,
  onOpenAddChef,
  onOpenAddOperator,
  _onNavigateToWarehouse,
  showToast = null,
}: SortieRapideViewProps) {
  const { user } = useAuth();
  const workspaceProfile = useWorkspaceProfile();
  const hideStockBalances = !workspaceProfile.moduleVisibility.showStockInventory;
  const isSoloDirect = workspaceProfile.governanceMode === 'SOLO_DIRECT';
  const canCreateMovement = usePermission('movement.create');
  const canEditMovement = usePermission('movement.edit');
  const isTechUser = isTechnicianRole(user);
  const techBadgeLabel = useMemo(
    () => getTechnicianBadgeLabel(user, technicians),
    [user, technicians]
  );
  const techDisplayName = useMemo(
    () => getTechnicianDisplayName(user, technicians),
    [user, technicians]
  );

  // Toggleable Feature Flag: Classic Form vs 3-Step Guided Wizard Mode
  const {
    isEnabled: isWizardMode,
    setModuleEnabled: setWizardModuleEnabled,
  } = useWizardFeature('stock_rapid_movement');

  // V3 + V4 Store SortieDemands, Corrective BTs, Preventive Tasks & Audit Context
  const storeSortieDemands = useGmaoStore((s) => s.sortieDemands || []);
  const handleSubmitSortieDemand = useGmaoStore((s) => s.handleSubmitSortieDemand);
  const handleReviewSortieDemandValidation = useGmaoStore(
    (s) => s.handleReviewSortieDemandValidation
  );
  const storeCorrectiveInterventions = useGmaoStore((s) => s.correctiveInterventions || []);
  const setCorrectiveInterventions = useGmaoStore((s) => s.setCorrectiveInterventions);
  const storePreventiveExecutions = useGmaoStore((s) => s.preventiveExecutions || []);
  const storePreventiveTasks = useGmaoStore((s) => s.preventiveTasks || []);
  const appendAuditEvent = useGmaoStore((s) => s.appendAuditEvent);

  const openCorrectiveBts = useMemo(
    () =>
      ((storeCorrectiveInterventions || []) as unknown as CorrectiveBtLike[])
        .filter((bt) => bt && bt.statut !== 'CLOTURE' && bt.action_fermee !== true)
        .map((bt) => ({
          id: String(bt.id || bt.num_bt || ''),
          num_bt: String(bt.num_bt || bt.id || ''),
          code_machine: String(bt.code_machine || bt.id_machine_registered || ''),
          machine_nom: String(bt.machine_nom || ''),
          zone: String(bt.zone || bt.id_zone || ''),
          panne_symptome: String(bt.panne_symptome || bt.symptome || bt.description_panne || ''),
          statut: String(bt.statut || 'EN_COURS'),
          intervenant: String(bt.intervenant || ''),
          date_ouverture: String(bt.date_ouverture || bt.date_declaration || ''),
        }))
        .filter((bt) => Boolean(bt.id)),
    [storeCorrectiveInterventions]
  );

  const activePreventiveTasks = useMemo(
    () =>
      ((storePreventiveTasks || []) as PreventiveTaskLike[])
        .filter(
          (t) =>
            t &&
            t.is_active !== false &&
            t.actif !== false &&
            String(t.statut || '').toUpperCase() !== 'ARCHIVE'
        )
        .map((t) => ({
          id: String(t.id || t.id_tache || t.code_tache || ''),
          code_tache: String(t.code_tache || t.code || t.id_tache || t.id || ''),
          designation: String(t.designation || t.titre || t.description || t.operation || ''),
          id_machine_registered: String(
            t.id_machine_registered || t.id_machine || t.code_machine || t.machine || ''
          ),
          id_zone: String(t.id_zone || t.zone || ''),
          frequence: String(t.frequence || t.periodicite || ''),
        }))
        .filter((t) => Boolean(t.id)),
    [storePreventiveTasks]
  );

  // Technician editing an existing demand returned for clarification
  const [editingDemandId, setEditingDemandId] = useState<string | null>(null);

  // Admin / Magasinier Review & Reconciliation Modal State
  const [reviewDemand, setReviewDemand] = useState<SortieDemandRecord | null>(null);
  const [reviewCodeBonMagasin, setReviewCodeBonMagasin] = useState('');
  const [reviewMergeMovementId, setReviewMergeMovementId] = useState<string>('');
  const [reviewDemandItems, setReviewDemandItems] = useState<SortieDemandItemSummary[]>([]);
  const [reviewDemandNote, setReviewDemandNote] = useState('');

  // Phase C3: Shared-workstation (1-4 PCs) quick beneficiary & direct store validation
  const [beneficiarySearch, setBeneficiarySearch] = useState('');
  const [directStoreValidation, setDirectStoreValidation] = useState(true);

  // Track active order or external repair being fulfilled via Entrée Externe so it closes cleanly upon submit
  const [linkedFulfillment, setLinkedFulfillment] = useState<{
    id: string;
    code_bon?: string;
    kind: 'ORDER' | 'REPAIR';
  } | null>(null);

  // Scope movements & sortie demands to logged-in technician when TECHNICIEN
  const scopedMouvements = useMemo(() => {
    if (!isTechUser) return mouvements;
    return (mouvements || []).filter((m) => matchesTechnicianRecord(m, user, technicians));
  }, [mouvements, isTechUser, user, technicians]);

  const mySortieDemands = useMemo(() => {
    if (!isTechUser) return storeSortieDemands;
    return (storeSortieDemands || []).filter((d) => matchesTechnicianRecord(d, user, technicians));
  }, [storeSortieDemands, isTechUser, user, technicians]);

  const pendingSortieDemands = useMemo(
    () =>
      (storeSortieDemands || []).filter(
        (d) =>
          d.validation_status === 'PENDING_VALIDATION' ||
          d.validation_status === 'NEEDS_CLARIFICATION'
      ),
    [storeSortieDemands]
  );

  const reservedStockMap = useMemo(
    () =>
      computeReservedStockMap({
        correctiveInterventions: storeCorrectiveInterventions,
        preventiveExecutions: storePreventiveExecutions,
        sortieDemands: storeSortieDemands,
      }),
    [storeCorrectiveInterventions, storePreventiveExecutions, storeSortieDemands]
  );

  const getExternalReservedQtyForRef = useCallback(
    (rawRef: unknown): number => {
      const refKey = String(rawRef || '').trim().toUpperCase();
      if (!refKey) return 0;
      const entry = reservedStockMap.get(refKey);
      if (!entry) return 0;
      if (!editingDemandId) return Number(entry.reservedQty || 0);
      const selfReserved = (entry.sources || [])
        .filter((src) => src.claimType === 'SORTIE' && String(src.claimId) === String(editingDemandId))
        .reduce((sum, src) => sum + (Number(src.qty) || 0), 0);
      return Math.max(0, Number(entry.reservedQty || 0) - selfReserved);
    },
    [reservedStockMap, editingDemandId]
  );

  const reviewDemandReconciliation = useMemo(() => {
    if (!reviewDemand) return null;
    return reconcileFieldClaim({
      claimType: 'SORTIE',
      claimId: String(reviewDemand.id),
      numBonSaisi: reviewDemand.code_bon_tech,
      machineCode: reviewDemand.id_machine_registered,
      proposedSpares: reviewDemandItems,
      stockItems,
      mouvements,
      correctiveInterventions: storeCorrectiveInterventions,
      preventiveExecutions: storePreventiveExecutions,
      sortieDemands: storeSortieDemands,
    });
  }, [
    reviewDemand,
    reviewDemandItems,
    stockItems,
    mouvements,
    storeCorrectiveInterventions,
    storePreventiveExecutions,
    storeSortieDemands,
  ]);

  const handleOpenReviewDemandModal = (dem: SortieDemandRecord) => {
    if (!canEditMovement) return;
    setReviewDemand(dem);
    setReviewCodeBonMagasin(dem.code_bon_tech || dem.code_bon_magasin || '');
    setReviewMergeMovementId('');
    setReviewDemandItems(
      Array.isArray(dem.items) ? dem.items.map((it) => ({ ...it })) : []
    );
    setReviewDemandNote(dem.validation_note || '');
  };

  const handleReviewDemandDecision = (
    decision: 'APPROVED' | 'NEEDS_CLARIFICATION' | 'REJECTED'
  ) => {
    if (!canEditMovement || !reviewDemand) return;
    if (
      (decision === 'NEEDS_CLARIFICATION' || decision === 'REJECTED') &&
      !String(reviewDemandNote || '').trim()
    ) {
      return;
    }
    handleReviewSortieDemandValidation(
      reviewDemand.id,
      {
        decision,
        code_bon_magasin: reviewCodeBonMagasin || reviewDemand.code_bon_tech,
        mergeWithMovementId: reviewMergeMovementId || null,
        approvedItems: reviewDemandItems.map((it) => ({
          ...it,
          designation: it.designation || it.ref,
        })),
        validation_note: reviewDemandNote,
        validated_by_id: user?.id || user?.code || 'admin',
        validated_by_name: user?.name || 'Magasinier / Admin',
      },
      onAddMouvement
    );
    setReviewDemand(null);
  };

  const handleQuickApproveDemand = (dem: SortieDemandRecord | ISortieDemand) => {
    if (!canEditMovement || !dem) return;
    const approved = handleReviewSortieDemandValidation(
      dem.id,
      {
        decision: 'APPROVED',
        code_bon_magasin: dem.code_bon_tech,
        validated_by_id: user?.id || user?.code || 'admin',
        validated_by_name: user?.name || 'Magasinier / Admin',
        validation_note: 'Validation directe sur poste magasin',
      },
      onAddMouvement
    );
    if (!approved && showToast) {
      showToast(
        'Validation bloquée : stock insuffisant pour un article ou demande déjà traitée.',
        'error'
      );
    } else if (approved && showToast) {
      showToast(
        `Bon ${approved.code_bon_magasin || dem.code_bon_tech} validé directement — stock mis à jour.`,
        'success'
      );
    }
  };

  const handleReloadClarificationDemand = (dem: SortieDemandRecord | ISortieDemand) => {
    if (!dem) return;
    setEditingDemandId(dem.id);
    setForm((prev) => ({
      ...prev,
      code_bon: dem.code_bon_tech || prev.code_bon,
      num_commande: dem.num_commande || '',
      date: dem.date || prev.date,
      heure: dem.heure || prev.heure,
      action_id: dem.action_id || 'CORRECTIVE',
      id_zone: dem.id_zone || prev.id_zone,
      id_machine_registered: dem.id_machine_registered || prev.id_machine_registered,
      commentaire: dem.commentaire || '',
    }));
    if (Array.isArray(dem.items) && dem.items.length > 0) {
      setMouvementItems(
        dem.items.map((it) => ({
          source: it.source || 'STOCK_PDR',
          ref: it.ref,
          designation: it.designation || '',
          quantite: Number(it.quantite) || 1,
          unit: it.unit || 'pcs',
          emplacement: it.emplacement || '',
        }))
      );
    }
    if (viewMode === 'JOURNAL') {
      setIsFloatingFormOpen(true);
    }
  };

  // Navigation Sub-Tabs: 'JOURNAL' | 'VALIDATION_TERRAIN' | 'COMMANDES' | 'REPARATION_EXTERNE'
  const [activeSubTab, setActiveSubTab] = useState('JOURNAL');
  // Display Mode for Journal: 'SPLIT' (Vue Scindée) | 'JOURNAL' (Plein Écran Table)
  const [rawViewMode, setViewMode] = useState('SPLIT');
  const viewMode = rawViewMode;
  const effectiveSubTab = isTechUser
    ? 'JOURNAL'
    : (isSoloDirect && activeSubTab === 'VALIDATION_TERRAIN') ||
        (hideStockBalances && activeSubTab === 'COMMANDES')
      ? 'JOURNAL'
      : activeSubTab;
  const [isFloatingFormOpen, setIsFloatingFormOpen] = useState(false);
  const [showFormulasModal, setShowFormulasModal] = useState(false);

  // Consume deep-link sub-tab target from Stock Cockpit ("Demandes Sortie en attente")
  useEffect(() => {
    if (isTechUser) return;
    const targetSubTab = storageService.getItem<string>(STORAGE_KEYS.SORTIE_TARGET_SUBTAB, '');
    if (
      targetSubTab === 'VALIDATION_TERRAIN' ||
      targetSubTab === 'COMMANDES' ||
      targetSubTab === 'REPARATION_EXTERNE' ||
      targetSubTab === 'JOURNAL'
    ) {
      setActiveSubTab(targetSubTab);
      storageService.removeItem(STORAGE_KEYS.SORTIE_TARGET_SUBTAB);
    }
  }, [isTechUser]);

  // Toggle between Split view (Vue Scindée) and Full-Screen Table view (Vue Dédiée)
  const handleToggleSplitSolo = () => {
    if (viewMode === 'SPLIT') {
      setViewMode('JOURNAL');
    } else {
      setViewMode('SPLIT');
      setIsFloatingFormOpen(false);
    }
  };

  // Close floating modal on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFloatingFormOpen) {
        setIsFloatingFormOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFloatingFormOpen]);

  // Auto-calculation of next sequential Bon code (e.g. Bon-001, Bon-002, ...)
  const getNextBonCode = (mvtList = []) => {
    const nums = (mvtList || [])
      .map((m) => {
        const raw = String(m.code_bon || '');
        const match = raw.match(/(\d+)/);
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter((n) => !isNaN(n) && n > 0);
    const max = nums.length > 0 ? Math.max(...nums) : 0;
    return `Bon-${String(max + 1).padStart(3, '0')}`;
  };

  const autoBonCode = useMemo(() => {
    return getNextBonCode(mouvements);
  }, [mouvements]);

  const takenBonNumbers = useMemo(() => {
    const set = new Set();
    (mouvements || []).forEach((m) => {
      const match = String(m.code_bon || '').match(/(\d+)/);
      if (match) set.add(parseInt(match[1], 10));
    });
    return set;
  }, [mouvements]);

  const getCurrentTimeStr = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const activeMachinesList = useMemo(() => filterActiveMachines(machines), [machines]);
  const activeTechniciansList = useMemo(
    () =>
      (technicians || []).filter(
        (t) =>
          t &&
          t.is_active !== false &&
          t.actif !== false &&
          String(t.statut || '').trim().toUpperCase() !== 'ARCHIVE'
      ),
    [technicians]
  );

  // Form State
  const [form, setForm] = useState<SortieFormState>({
    date: new Date().toISOString().split('T')[0],
    heure: getCurrentTimeStr(),
    // 5 Operational Flow Types:
    // 1. 'Sortie Interne' (PDR / PARTIE / COMPOSANT -> Machine/Zone)
    // 2. 'Entrée Interne' (Machine/Atelier -> Stock PDR / Entrepôt)
    // 3. 'Bon de Sortie'  (Entrepôt PARTIE/COMPOSANT -> Réparation Externe / Bobinage)
    // 4. 'Entrée Externe' (Fournisseur/Retour Réparation -> Stock/Entrepôt)
    // 5. 'COMMANDE'       (Demande d'Achat ou Demande de Sortie)
    type: 'Sortie Interne',
    item_source: 'STOCK_PDR', // 'STOCK_PDR' | 'WAREHOUSE_PARTIE' | 'WAREHOUSE_COMPOSANT'
    destination_type: 'STOCK_PDR', // For Entrée: 'STOCK_PDR' | 'WAREHOUSE_PARTIE' | 'WAREHOUSE_COMPOSANT'
    code_bon: getNextBonCode(mouvements),
    is_inconnu: false,
    num_commande: '',
    action_id: 'CORRECTIVE', // CORRECTIVE, PREVENTIVE, AMELIORATIVE, USAGE, REAPPRO, RETOUR, REPARATION_EXTERNE, SOUS_TRAITANCE, COMMANDE_STOCK
    usage_type: 'technician',
    demande_mode: 'ACHAT', // 'ACHAT' (Demande d'Achat) | 'SORTIE_EXT' (Demande de Sortie pour réparation)
    id_zone: zones[0]?.id_zone || '',
    id_machine_registered: activeMachinesList[0]?.id_machine_registered || '',
    linked_bt_id: '',
    linked_pm_task_id: '',
    technicien: activeTechniciansList[0]?.nom || '',
    id_technician: activeTechniciansList[0]?.id_technician || '',
    operation: '',
    id_operation: '',
    fournisseur: 'Fournisseur Central Industriel',
    prestataire_externe: 'Atelier Bobinage & Rectification Externe',
    emplacement_reception: stockItems[0]?.emplacement || 'Magasin Central - R1',
    entrepot_unit: 'pcs', // 'pcs' | 'ensemble' | 'lot' | 'kg' | 'm'
    entrepot_etat: 'Fonctionnel', // 'Fonctionnel' | 'En révision' | 'Neuf' | 'En attente'
    date_retour_prevue: '',
    commentaire: '',
    pendingCmdId: null,
  });

  // Typed form setters for section sub-components (preserves strict type boundaries without `any`)
  const setFlowForm = useCallback<React.Dispatch<React.SetStateAction<MovementFlowFormState>>>(
    (updater) => {
      setForm((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return { ...prev, ...next };
      });
    },
    []
  );
  const setInternalForm = useCallback((updater: React.SetStateAction<InternalMovementFormState>) => {
    setForm((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...prev, ...next };
    });
  }, []);
  const setExternalForm = useCallback((updater: React.SetStateAction<ExternalMovementFormState>) => {
    setForm((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...prev, ...next };
    });
  }, []);

  // In SOLO_EXPERT (hideStockBalances), keep flow strictly on internal shopfloor movements and never INVENTAIRE
  useEffect(() => {
    if (!hideStockBalances) return;
    setForm((prev) => {
      const needsTypeReset =
        prev.type === 'Bon de Sortie' ||
        prev.type === 'Sortie Externe' ||
        prev.type === 'Entrée Externe' ||
        prev.type === 'COMMANDE';
      const nextType = needsTypeReset ? 'Sortie Interne' : prev.type;
      const needsActionReset = prev.action_id === 'INVENTAIRE' || needsTypeReset;
      if (!needsTypeReset && !needsActionReset) return prev;
      return {
        ...prev,
        type: nextType,
        action_id: nextType === 'Entrée Interne' ? 'RETOUR' : 'CORRECTIVE',
        item_source: 'STOCK_PDR',
        destination_type: 'STOCK_PDR',
      };
    });
  }, [hideStockBalances]);

  // Multi-articles list for the current Bon (up to 5 items)
  const [mouvementItems, setMouvementItems] = useState<MovementFlowItemDraft[]>([
    {
      source: 'STOCK_PDR', // 'STOCK_PDR' | 'WAREHOUSE_PARTIE' | 'WAREHOUSE_COMPOSANT'
      ref: '',
      designation: '',
      quantite: 1,
      unit: 'pcs',
      emplacement: '',
    },
  ]);

  const [showValidationAlert, setShowValidationAlert] = useState(false);
  const [showSuccessAlert, setShowSuccessAlert] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Keep code_bon up to date when movements collection updates
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      code_bon: prev.is_inconnu
        ? `${getNextBonCode(mouvements)}-INCONNU`
        : getNextBonCode(mouvements),
    }));
  }, [mouvements]);

  // Apply incoming quick sortie preset (from Designation, PartDesignation, or Machine)
  useEffect(() => {
    if (quickSortiePreset) {
      const src = quickSortiePreset.source || 'STOCK_PDR';
      const mObj = quickSortiePreset.id_machine_registered
        ? machines.find((m) => m.id_machine_registered === quickSortiePreset.id_machine_registered)
        : null;
      const targetZone = quickSortiePreset.id_zone || mObj?.id_zone_default || '';
      const resolvedZone = zones.find((z) => z.id_zone === targetZone || z.code_zone === targetZone || z.code === targetZone);
      const finalZoneId = resolvedZone?.id_zone || targetZone;
      const finalTech = quickSortiePreset.technicien || mObj?.technician || '';

      setForm((prev) => ({
        ...prev,
        type: 'Sortie Interne',
        action_id: 'CORRECTIVE',
        item_source: src,
        ...(finalZoneId ? { id_zone: finalZoneId } : {}),
        ...(quickSortiePreset.id_machine_registered ? { id_machine_registered: quickSortiePreset.id_machine_registered } : {}),
        ...(finalTech ? { technicien: finalTech } : {}),
      }));

      if (viewMode === 'JOURNAL') {
        setIsFloatingFormOpen(true);
      }

      if (quickSortiePreset.ref || quickSortiePreset.designation) {
        const presetQty = Math.max(1, Number(quickSortiePreset.quantite) || 1);
        setMouvementItems([
          {
            source: src,
            ref: quickSortiePreset.ref || '',
            designation: quickSortiePreset.designation || '',
            type: quickSortiePreset.type || '',
            quantite: presetQty,
            unit: quickSortiePreset.unit || 'pcs',
            emplacement: quickSortiePreset.emplacement || '',
          },
        ]);
      } else {
        // Preset from Machine: initialize clean blank row ready for spare part selection
        setMouvementItems([
          {
            source: src,
            ref: '',
            designation: '',
            type: '',
            quantite: 1,
            unit: 'pcs',
            emplacement: '',
          },
        ]);
      }
    }
  }, [quickSortiePreset, machines, zones, viewMode]);

  // Handle flow type change
  const handleTypeChange = (newType) => {
    let newAction = 'CORRECTIVE';
    let newItemSource = 'STOCK_PDR';
    let newDestType = 'STOCK_PDR';

    if (newType === 'Sortie Interne') {
      newAction = 'CORRECTIVE';
      newItemSource = 'STOCK_PDR';
    } else if (newType === 'Entrée Interne') {
      newAction = 'RETOUR';
      newItemSource = 'STOCK_PDR';
      newDestType = 'STOCK_PDR';
    } else if (newType === 'Bon de Sortie' || newType === 'Sortie Externe') {
      newAction = 'REPARATION_EXTERNE';
      newItemSource = 'WAREHOUSE_PARTIE'; // Dedicated to Warehouse Parts & Components strictly by default
      newDestType = 'PRESTATAIRE_EXTERNE';
    } else if (newType === 'Entrée Externe') {
      newAction = 'REAPPRO';
      newItemSource = 'STOCK_PDR';
    } else if (newType === 'COMMANDE') {
      newAction = 'COMMANDE_ACHAT';
      newItemSource = 'STOCK_PDR';
    }

    setForm((prev) => ({
      ...prev,
      type: newType,
      action_id: newAction,
      item_source: newItemSource,
      destination_type: newDestType,
    }));

    // Reset items source
    setMouvementItems((prev) =>
      prev.map((item) => ({
        ...item,
        source: newItemSource,
      }))
    );
  };

  // Helper flags
  const isSortieInterne = form.type === 'Sortie Interne';
  const isEntreeInterne = form.type === 'Entrée Interne';
  const isBonSortie = form.type === 'Bon de Sortie' || form.type === 'Sortie Externe';
  const isEntreeExterne = form.type === 'Entrée Externe';
  const isCommandeFlow = form.type === 'COMMANDE';

  // Dynamic Supplier Options
  const supplierOptions = useMemo(() => {
    const list = ['Fournisseur Central Industriel', 'SKF Maroc / France', 'Schneider Electric', 'ZONE-ATELC Pneumatics', 'Festo Automation', 'Atelier Bobinage & Usinage'];
    mouvements.forEach((m) => {
      if (m.fournisseur && !list.includes(m.fournisseur)) {
        list.push(m.fournisseur);
      }
    });
    return list;
  }, [mouvements]);

  // Dynamic available machines based on selected zone
  const availableMachines = useMemo(() => {
    let list = filterActiveMachines(machines);
    if (form.id_zone) {
      const targetZ = zones.find(
        (z) => z.id_zone === form.id_zone || z.code_zone === form.id_zone || z.code === form.id_zone
      );
      list = list.filter((m) => {
        if (m.id_zone_default === form.id_zone) return true;
        if (targetZ) {
          return (
            m.id_zone_default === targetZ.id_zone ||
            m.id_zone_default === targetZ.code_zone ||
            m.id_zone_default === targetZ.code
          );
        }
        return false;
      });
    }
    return list;
  }, [machines, form.id_zone, zones]);

  // Available technicians:
  // For Corrective: ALL technicians across the factory can intervene
  // For Preventive / other: ALL technicians with zone technicians prioritized
  const availableTechs = useMemo(() => {
    const activeList = (technicians || []).filter(
      (t) => t && t.is_active !== false && t.actif !== false && t.statut !== 'ARCHIVE'
    );
    if (form.action_id === 'CORRECTIVE') {
      return activeList;
    }
    if (!form.id_zone) return activeList;
    const zoneTechs = activeList.filter((t) => t.id_zone === form.id_zone);
    const otherTechs = activeList.filter((t) => t.id_zone !== form.id_zone);
    return [...zoneTechs, ...otherTechs];
  }, [technicians, form.id_zone, form.action_id]);

  // Phase C3: Fast searchable beneficiary candidates (Nom + Matricule / Code) for shared storekeeper PC
  const beneficiaryCandidates = useMemo(() => {
    const q = beneficiarySearch.trim().toLowerCase();
    const list = availableTechs || [];
    if (!q) return list.slice(0, 6);
    return list
      .filter((t) => {
        const nom = String(t?.nom || t?.name || '').toLowerCase();
        const prenom = String(t?.prenom || '').toLowerCase();
        const matricule = String(t?.matricule || t?.code || t?.id_technician || '').toLowerCase();
        const spec = String(t?.specialite || '').toLowerCase();
        return (
          nom.includes(q) ||
          prenom.includes(q) ||
          matricule.includes(q) ||
          spec.includes(q)
        );
      })
      .slice(0, 6);
  }, [availableTechs, beneficiarySearch]);

  // Filtered lists for Responsables (all RESP / CHEF profiles)
  const responsablesList = useMemo(() => {
    return operations.filter(
      (op) =>
        op.type_profil === 'RESPONSABLE' ||
        op.type_profil === 'CHEF' ||
        String(op.id_operation).startsWith('RESP') ||
        String(op.id_operation).startsWith('CHEF') ||
        String(op.nom).toUpperCase().includes('RESP') ||
        String(op.nom).toUpperCase().includes('CHEF')
    );
  }, [operations]);

  // Helper to extract allowed zones for a given responsable
  const getResponsableAllowedZones = useCallback((resp?: (MovementOperationPersonOption & { zones?: string[] }) | null) => {
    if (!resp) return zones;
    let zoneIds: string[] = [];
    if (Array.isArray(resp.zones) && resp.zones.length > 0) {
      zoneIds = resp.zones;
    } else if (resp.id_zone) {
      zoneIds = String(resp.id_zone).split(',').map((s) => s.trim()).filter(Boolean);
    }
    if (zoneIds.length === 0 || zoneIds.includes('ALL')) {
      return zones;
    }
    const matched = zones.filter((z) => Boolean(z.id_zone && zoneIds.includes(z.id_zone)));
    return matched.length > 0 ? matched : zones;
  }, [zones]);

  // Current Responsable for USAGE mode
  const currentUsageResponsable = useMemo(() => {
    return (
      responsablesList.find(
        (r) => r.nom === form.operation || r.id_operation === form.id_operation
      ) ||
      responsablesList[0] ||
      null
    );
  }, [responsablesList, form.operation, form.id_operation]);

  // Maintenance Workshop default zone (e.g. ZONE-ATEL)
  const maintenanceZone = useMemo(() => {
    return (
      zones.find(
        (z) =>
          z.id_zone === 'ZONE-ATEL' ||
          z.id_zone?.toUpperCase().includes('ATEL') ||
          z.libelle?.toUpperCase().includes('ATELIER') ||
          z.libelle?.toUpperCase().includes('MAINT')
      ) ||
      zones[0] || { id_zone: 'ZONE-ATEL', libelle: 'Atelier Central Maintenance' }
    );
  }, [zones]);

  // Smart filter to find only Responsables related to a given zone (e.g. for Operator usage)
  const getResponsablesForZone = useCallback(
    (zoneId) => {
      if (!zoneId) return responsablesList;
      const filtered = responsablesList.filter((r) => {
        if (r.id_zone === 'ALL' || (Array.isArray(r.zones) && r.zones.includes('ALL'))) return true;
        if (r.id_zone === zoneId) return true;
        if (Array.isArray(r.zones) && r.zones.includes(zoneId)) return true;
        if (
          typeof r.id_zone === 'string' &&
          r.id_zone.split(',').map((s) => s.trim()).includes(zoneId)
        ) {
          return true;
        }
        return false;
      });
      return filtered.length > 0 ? filtered : responsablesList;
    },
    [responsablesList]
  );

  // Responsables list filtered for the current Operator's zone
  const operatorFilteredResponsables = useMemo(() => {
    return getResponsablesForZone(form.id_zone);
  }, [getResponsablesForZone, form.id_zone]);

  // Allowed zones for the currently selected USAGE Responsable
  const usageAllowedZones = useMemo(() => {
    return getResponsableAllowedZones(currentUsageResponsable);
  }, [currentUsageResponsable, getResponsableAllowedZones]);

  // Available machines for USAGE mode, filtered exclusively by selected zone and active status
  const usageAvailableMachines = useMemo(() => {
    if (!form.id_zone) return [];
    return filterActiveMachines(machines).filter((m) => m.id_zone_default === form.id_zone);
  }, [machines, form.id_zone]);

  const operatorsList = useMemo(() => {
    return operations.filter(
      (op) =>
        op.type_profil === 'OPERATEUR' ||
        (!String(op.id_operation).startsWith('CHEF') &&
          !String(op.id_operation).startsWith('RESP') &&
          op.type_profil !== 'RESPONSABLE' &&
          op.type_profil !== 'CHEF')
    );
  }, [operations]);

  // Helper to smartly find responsable assigned to a specific zone
  const findSupervisorForZone = (zoneId: string) =>
    findSupervisorForZoneHelper(zoneId, responsablesList);

  // Auto-populate responsable when Zone changes for Corrective, Preventive and Améliorative
  useEffect(() => {
    if (
      form.type === 'Sortie Interne' &&
      (form.action_id === 'CORRECTIVE' || form.action_id === 'PREVENTIVE' || form.action_id === 'AMELIORATIVE')
    ) {
      const sup = findSupervisorForZone(form.id_zone);
      if (sup) {
        setForm((prev) => {
          if (prev.operation === sup.nom && prev.id_operation === sup.id_operation) return prev;
          return {
            ...prev,
            operation: sup.nom,
            id_operation: sup.id_operation,
          };
        });
      }
    }
  }, [form.id_zone, form.action_id, form.type, responsablesList]);

  // Search Modal State
  const [isArticleSearchOpen, setIsArticleSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchActiveTab, setSearchActiveTab] = useState('ALL'); // 'ALL' | 'STOCK_PDR' | 'WAREHOUSE_PARTIE' | 'WAREHOUSE_COMPOSANT'
  const [targetItemIndex, setTargetItemIndex] = useState(0);

  // Unified items list for search modal (Merging PDR Stock + Warehouse Digital Twin Items)
  const unifiedSearchCatalog = useMemo(
    () => buildUnifiedMovementSearchCatalog(stockItems, warehouseItems),
    [stockItems, warehouseItems]
  );

  // O(1) lookup maps for catalog, stock, warehouse, and machines (eliminates repeated linear scans)
  const catalogByRefMap = useMemo(
    () => buildUppercaseRefMap(unifiedSearchCatalog),
    [unifiedSearchCatalog]
  );

  const stockByRefMap = useMemo(
    () => buildUppercaseRefMap(stockItems),
    [stockItems]
  );

  const warehouseByCodeMap = useMemo(() => {
    const map = new Map<string, IWarehouseItem>();
    for (const w of warehouseItems) {
      if (!w) continue;
      const key = String(w.id_warehouse_item || w.code || w.ref || '').trim().toUpperCase();
      if (key && !map.has(key)) {
        map.set(key, w);
      }
    }
    return map;
  }, [warehouseItems]);

  const machineByCodeMap = useMemo(() => {
    const map = new Map<string, IMachine>();
    for (const m of machines) {
      if (!m?.id_machine_registered) continue;
      if (!map.has(m.id_machine_registered)) {
        map.set(m.id_machine_registered, m);
      }
    }
    return map;
  }, [machines]);

  // Filtered Search Results
  const filteredCatalogResults = useMemo(
    () => filterMovementCatalogResults(unifiedSearchCatalog, searchActiveTab, searchQuery),
    [unifiedSearchCatalog, searchActiveTab, searchQuery]
  );

  // Active Pending Orders (O(M) single-pass selector excluding closed or already received orders)
  const pendingOrders = useMemo(
    () => selectPendingOrders(mouvements),
    [mouvements]
  );

  // Active Items Out for External Repair (O(M) single-pass selector excluding returned/closed repairs)
  const activeExternalRepairs = useMemo(
    () => selectActiveExternalRepairs(mouvements),
    [mouvements]
  );

  // Function to Highlight Search Matches
  const highlightMatch = (text, query) => {
    if (!text || !query) return text;
    const parts = String(text).split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
    return parts.map((part, index) =>
      part.toLowerCase() === query.toLowerCase() ? (
        <mark key={index} className="bg-amber-200 text-amber-950 font-bold px-0.5 rounded">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  // Add Item to Current Movement
  const handleAddItem = () => {
    if (mouvementItems.length >= 5) {
      if (showToast) {
        showToast('Vous pouvez ajouter jusqu’à 5 articles maximum par bon.', 'warning');
      } else {
        setValidationErrors(['Vous pouvez ajouter jusqu’à 5 articles maximum par bon.']);
        setShowValidationAlert(true);
      }
      return;
    }
    const defaultItem = unifiedSearchCatalog.find((c) => c.source === form.item_source) || unifiedSearchCatalog[0];
    setMouvementItems([
      ...mouvementItems,
      {
        source: form.item_source,
        ref: defaultItem?.ref || '',
        designation: defaultItem?.designation || '',
        quantite: 1,
        unit: defaultItem?.unit || 'pcs',
        emplacement: defaultItem?.emplacement || '',
      },
    ]);
  };

  // Remove Item from Current Movement
  const handleRemoveItem = (index) => {
    if (mouvementItems.length <= 1) return;
    setMouvementItems(mouvementItems.filter((_, i) => i !== index));
  };

  // Update Item in Current Movement
  const handleUpdateItem = (index: number, field: string, value: string | number) => {
    const updated = [...mouvementItems];
    updated[index] = { ...updated[index], [field]: value };

    if (field === 'ref') {
      const match = catalogByRefMap.get(String(value || '').trim().toUpperCase());
      if (match) {
        updated[index].designation = match.designation;
        updated[index].emplacement = match.emplacement;
        updated[index].unit = match.unit;
        updated[index].source = match.source;
      }
    }
    setMouvementItems(updated);
  };

  // Select Item from Search Modal
  const handleSelectCatalogItem = (catalogItem) => {
    const updated = [...mouvementItems];
    if (updated[targetItemIndex]) {
      updated[targetItemIndex] = {
        ...updated[targetItemIndex],
        source: catalogItem.source,
        ref: catalogItem.ref,
        designation: catalogItem.designation,
        emplacement: catalogItem.emplacement,
        unit: catalogItem.unit,
      };
    }
    setMouvementItems(updated);
    setIsArticleSearchOpen(false);
    setSearchQuery('');
  };

  const getFormValidationState = () => {
    const errors = [];
    let isPristine = true;

    // Check if form is pristine
    if (
      (mouvementItems.length > 1) ||
      (mouvementItems[0] && mouvementItems[0].ref !== '') ||
      form.commentaire.trim() !== '' ||
      form.id_technician !== '' ||
      form.id_machine_registered !== '' ||
      form.id_zone !== '' ||
      form.num_commande !== '' ||
      form.fournisseur !== '' ||
      form.prestataire_externe !== ''
    ) {
      isPristine = false;
    }

    // Validation
    mouvementItems.forEach((item, idx) => {
      if (!item.ref || String(item.ref).trim() === '') {
        errors.push(`Ligne ${idx + 1} : Veuillez sélectionner un article dans le catalogue.`);
      }
      if (!item.quantite || Number(item.quantite) <= 0) {
        errors.push(`Ligne ${idx + 1} : La quantité doit être supérieure à 0.`);
      }
    });

    const isSortie = form.type === 'Sortie Interne';
    const isEntreeEx = form.type === 'Bon de Réception' || form.type === 'Entrée Externe';
    const isSortieEx = form.type === 'Bon de Sortie' || form.type === 'Sortie Externe';

    // Technicien validation (in SOLO_DIRECT, automatically falls back to current expert user if directory is empty)
    if (
      !isSoloDirect &&
      form.action_id !== 'INVENTAIRE' &&
      form.action_id !== 'REAPPRO' &&
      !isSortieEx &&
      form.action_id !== 'USAGE'
    ) {
      if (!form.id_technician && !form.technicien) {
        errors.push('Veuillez sélectionner ou saisir un Technicien intervenant.');
      }
    }

    // Direct Corrective BT auto-creation requires a target machine
    if (isSortie && form.action_id === 'CORRECTIVE' && form.linked_bt_id === '__CREATE_NEW_BT__') {
      if (!form.id_machine_registered) {
        errors.push(
          'Veuillez sélectionner la Machine concernée pour créer et lier automatiquement un BT Correctif.'
        );
      }
    }

    // Sortie Validation (require Zone or Machine when plant referential is populated)
    if (isSortie && form.action_id !== 'USAGE') {
      const hasPlantLocations = (zones || []).length > 0 || filterActiveMachines(machines || []).length > 0;
      if (hasPlantLocations && !form.id_zone && !form.id_machine_registered) {
        errors.push('Veuillez sélectionner la Zone ou la Machine de destination.');
      }
      if (form.destination_type === 'MACHINE' && !form.id_machine_registered) {
        errors.push('Veuillez sélectionner la Machine de destination.');
      }
      if (form.destination_type === 'ZONE' && !form.id_zone) {
        errors.push('Veuillez sélectionner la Zone de destination.');
      }
    }

    // Specific USAGE Validation for 3 Profile Modes (Responsable, Technicien, Opérateur)
    if (isSortie && form.action_id === 'USAGE') {
      const uType = form.usage_type || 'responsable';
      if (uType === 'technician') {
        if (!isSoloDirect && (!form.technicien || String(form.technicien).trim() === '')) {
          errors.push('Veuillez sélectionner le Technicien demandeur.');
        }
      } else if (uType === 'operation' || uType === 'operator') {
        if (!form.operation || String(form.operation).trim() === '') {
          errors.push('Veuillez sélectionner l’Opérateur demandeur (Obligatoire).');
        }
        if (!form.id_zone || String(form.id_zone).trim() === '') {
          errors.push('Zone d’affectation de l’Opérateur non définie.');
        }
      } else {
        // 'responsable' / 'chef'
        if (!form.operation || String(form.operation).trim() === '') {
          errors.push('Veuillez sélectionner le Responsable demandeur (Obligatoire).');
        }
        if (!form.id_zone || String(form.id_zone).trim() === '') {
          errors.push('Veuillez sélectionner la Zone rattachée au Responsable (Obligatoire).');
        }
      }
    }

    if (isSortieEx) {
      if (!form.prestataire_externe || String(form.prestataire_externe).trim() === '') {
        errors.push('Veuillez préciser le Prestataire Externe (Obligatoire).');
      }
      if (!form.date_retour_prevue || String(form.date_retour_prevue).trim() === '') {
        errors.push('Veuillez définir la Date de Retour Prévue (Obligatoire).');
      }
      if (!form.technicien || String(form.technicien).trim() === '') {
        errors.push('Veuillez sélectionner le Technicien Émetteur de la sortie.');
      }
    }

    if (isEntreeEx) {
      if (!form.fournisseur) {
        errors.push('Veuillez sélectionner ou saisir un Fournisseur.');
      }
    }

    // Collective stock deficit check (enforced in TEAM_FULL; bypassed in SOLO_EXPERT where stock balances are hidden)
    if (!hideStockBalances && (isSortie || isSortieEx)) {
      const requestedByRef = new Map<string, { ref: string; totalQte: number }>();
      for (const item of mouvementItems) {
        const rawRef = String(item.ref || '').trim();
        if (!rawRef) continue;
        const normKey = rawRef.toUpperCase();
        const prev = requestedByRef.get(normKey);
        const qte = Number(item.quantite) || 0;
        requestedByRef.set(normKey, {
          ref: prev ? prev.ref : rawRef,
          totalQte: (prev ? prev.totalQte : 0) + qte,
        });
      }

      for (const { ref, totalQte } of requestedByRef.values()) {
        const refKey = ref.toUpperCase();
        const catalogMatch = catalogByRefMap.get(refKey);
        const stockMatch = catalogMatch ? undefined : stockByRefMap.get(refKey);
        const rawCatalogStock = catalogMatch?.raw as IStockItem | undefined;
        const currentStock = catalogMatch
          ? (catalogMatch.stockActuel ?? rawCatalogStock?.stockActuel ?? rawCatalogStock?.stockInitial ?? 0)
          : (stockMatch?.stockActuel ?? stockMatch?.stockInitial ?? 0);
        const externalReserved = getExternalReservedQtyForRef(ref);
        const netAvailable = currentStock - externalReserved;
        if (totalQte > currentStock) {
          errors.push(
            `Stock insuffisant pour [${ref}] (Demandé cumulé: ${totalQte}, Dispo: ${currentStock}).`
          );
        } else if (externalReserved > 0 && totalQte > netAvailable) {
          errors.push(
            `Stock réservé (soft-lock) pour [${ref}] : Physique ${currentStock}, Réservé ${externalReserved}, Net Dispo ${Math.max(0, netAvailable)}, Demandé ${totalQte}.`
          );
        }
      }
    }

    return {
      isPristine,
      isValid: errors.length === 0,
      errors
    };
  };

  const resetForm = () => {
    if (setQuickSortiePreset) setQuickSortiePreset(null);
    setLinkedFulfillment(null);
    setMouvementItems([{ source: form.item_source, ref: '', designation: '', quantite: 1, unit: 'pcs', emplacement: '' }]);
    setForm((prev) => ({
      ...prev,
      num_commande: '',
      is_inconnu: false,
      date: new Date().toISOString().split('T')[0],
      heure: getCurrentTimeStr(),
      id_zone: '',
      id_machine_registered: '',
      linked_bt_id: '',
      linked_pm_task_id: '',
      id_operation: '',
      id_technician: '',
      technicien: '',
      operation: '',
      fournisseur: '',
      prestataire_externe: '',
      date_retour_prevue: '',
      commentaire: '',
    }));
  };

  // Form Submit Handler (Supports both Classic <form> submit and Wizard onFinish)
  const handleSubmit = (e?: React.FormEvent<HTMLFormElement> | { preventDefault?: () => void }): boolean => {
    if (e && typeof e.preventDefault === 'function') {
      e.preventDefault();
    }

    if (!user || (!isTechUser && !canCreateMovement)) {
      setValidationErrors([
        "Accès restreint : votre profil ne dispose pas des privilèges requis pour émettre un mouvement de stock.",
      ]);
      setShowValidationAlert(true);
      return false;
    }

    const { isValid, errors } = getFormValidationState();

    if (!isValid) {
      setValidationErrors(errors);
      setShowValidationAlert(true);
      return false;
    }

    // Process valid submission
    const currentTime = form.heure && String(form.heure).trim() !== '' ? form.heure : getCurrentTimeStr();

    // V3 Maker-Checker: When TECHNICIEN submits on SortieRapide, record a SortieDemand (PENDING_VALIDATION) WITHOUT touching mouvements or deducting stock
    if (isTechUser) {
      handleSubmitSortieDemand({
        ...(editingDemandId ? { id: editingDemandId } : {}),
        code_bon_tech: form.code_bon,
        num_commande: form.num_commande ? form.num_commande.trim() : 'SORTIE_TERRAIN',
        date: form.date,
        heure: currentTime,
        type: 'Sortie Interne',
        action_id: form.action_id || 'CORRECTIVE',
        usage_type: 'technician',
        id_zone: form.id_zone,
        id_machine_registered: form.id_machine_registered,
        technicien: techDisplayName || form.technicien || user?.name || 'Technicien',
        id_technician: user?.personnelId || form.id_technician || user?.id || '',
        operation: form.operation,
        id_operation: form.id_operation,
        commentaire: form.commentaire,
        items: mouvementItems,
        submitted_by_id: user?.personnelId || user?.id || form.id_technician || 'tech',
        submitted_by_name: techDisplayName || user?.name || form.technicien || 'Technicien',
      });

      setEditingDemandId(null);
      const nextCode = getNextBonCode([{ code_bon: form.code_bon } as IMouvement, ...mouvements]);
      resetForm();
      setForm((prev) => ({
        ...prev,
        code_bon: nextCode,
      }));
      if (isFloatingFormOpen) {
        setIsFloatingFormOpen(false);
      }
      setShowSuccessAlert(true);
      setTimeout(() => {
        setShowSuccessAlert(false);
      }, 3000);
      return true;
    }

    // Resolve direct Corrective BT / Preventive Task linkage BEFORE emitting movements so source_bt_id / source_pm_task_id are stamped cleanly
    const isDirectCorrectiveLink =
      form.type === 'Sortie Interne' &&
      form.action_id === 'CORRECTIVE' &&
      Boolean(form.linked_bt_id);
    const isCreateNewBt = isDirectCorrectiveLink && form.linked_bt_id === '__CREATE_NEW_BT__';
    const correctiveList = (storeCorrectiveInterventions || []) as unknown as CorrectiveBtLike[];
    const existingLinkedBt =
      isDirectCorrectiveLink && !isCreateNewBt
        ? correctiveList.find(
            (bt) => String(bt?.id || '') === String(form.linked_bt_id)
          ) || null
        : null;

    let resolvedLinkedBtId = '';
    let resolvedLinkedBtNum = '';
    if (isCreateNewBt) {
      resolvedLinkedBtId = safeId('CORR');
      const year = new Date().getFullYear();
      const prefix = `BT-${year}-`;
      let maxSeq = 0;
      for (const bt of correctiveList) {
        const code = String(bt?.num_bt || '').trim().toUpperCase();
        if (!code.startsWith(prefix)) continue;
        const m = code.match(/^BT-\d{4}-(\d+)$/);
        if (m) {
          const seq = Number(m[1]);
          if (Number.isFinite(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
      resolvedLinkedBtNum = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
    } else if (existingLinkedBt) {
      resolvedLinkedBtId = String(existingLinkedBt.id);
      resolvedLinkedBtNum = String(existingLinkedBt.num_bt || existingLinkedBt.id);
    }

    const linkedPmTask =
      form.type === 'Sortie Interne' &&
      form.action_id === 'PREVENTIVE' &&
      form.linked_pm_task_id
        ? activePreventiveTasks.find((t) => t.id === form.linked_pm_task_id) || null
        : null;

    // Track cumulative stock per ref across multi-line bons so repeated refs record accurate sequential balances
    const runningStockByRef = new Map<string, number>();
    const emittedRecords: IMouvement[] = [];
    const fallbackSoloTechName = user?.name || 'Expert Maintenance';

    // Submit movement records for each item in the bon (Admin / Magasinier / Responsable / Solo Expert)
    mouvementItems.forEach((item) => {
      const resolvedActionId = String(form.action_id || '').trim();
      const rawOt = form.num_commande ? form.num_commande.trim() : '';
      const finalNumCommande =
        rawOt !== ''
          ? rawOt
          : resolvedLinkedBtNum ||
            (linkedPmTask ? linkedPmTask.code_tache || linkedPmTask.id : '') ||
            'INCONNU';

      const refKey = String(item.ref || '').trim().toUpperCase();
      const catalogMatch = catalogByRefMap.get(refKey);
      const stockMatch = catalogMatch ? undefined : stockByRefMap.get(refKey);
      const rawCatalogStock = catalogMatch?.raw as IStockItem | undefined;
      const baseStock = catalogMatch
        ? (catalogMatch.stockActuel ?? rawCatalogStock?.stockActuel ?? rawCatalogStock?.stockInitial ?? 0)
        : (stockMatch?.stockActuel ?? stockMatch?.stockInitial ?? 0);
      const stockAvant = runningStockByRef.has(refKey) ? (runningStockByRef.get(refKey) as number) : baseStock;
      const seuilMin = rawCatalogStock?.seuil ?? stockMatch?.seuil ?? 5;
      const qteNum = Number(item.quantite) || 1;
      const isSortie = form.type.includes('Sortie') || form.type === 'Bon de Sortie';
      const stockApres = isSortie ? stockAvant - qteNum : stockAvant + qteNum;
      runningStockByRef.set(refKey, stockApres);

      let mvtTech = form.technicien || (isSoloDirect ? fallbackSoloTechName : '');
      let mvtIdTech = form.id_technician || (isSoloDirect ? user?.id || '' : '');
      let mvtOp = form.operation;
      let mvtIdOp = form.id_operation;
      let mvtDemandeur = form.demandeur || form.operation || mvtTech || '';
      let mvtZone = form.type.includes('Entrée') ? '' : form.id_zone;
      let mvtUsageType = form.usage_type || 'responsable';

      if (form.action_id === 'USAGE') {
        if (form.usage_type === 'technician') {
          mvtTech = form.technicien || (isSoloDirect ? fallbackSoloTechName : '');
          mvtIdTech = form.id_technician || (isSoloDirect ? user?.id || '' : '');
          mvtOp = '';
          mvtIdOp = mvtIdTech;
          mvtDemandeur = mvtTech;
          mvtZone = form.id_zone || maintenanceZone.id_zone;
          mvtUsageType = 'technician';
        } else if (form.usage_type === 'operation' || form.usage_type === 'operator') {
          mvtTech = form.operation; // Nom de l'opérateur
          mvtIdTech = form.id_operation;
          mvtOp = form.responsable_validation || form.operation;
          mvtIdOp = form.id_responsable_validation || form.id_operation;
          mvtDemandeur = form.operation;
          mvtZone = form.id_zone;
          mvtUsageType = 'operation';
        } else {
          // Responsable
          mvtTech = form.operation;
          mvtIdTech = form.id_operation;
          mvtOp = form.operation;
          mvtIdOp = form.id_operation;
          mvtDemandeur = form.operation;
          mvtZone = form.id_zone;
          mvtUsageType = 'responsable';
        }
      }

      const selectedTechObj = (technicians || []).find(
        (t) =>
          (mvtIdTech && String(t?.id_technician || t?.id || '').trim() === String(mvtIdTech).trim()) ||
          (mvtTech && String(t?.nom || '').trim().toUpperCase() === String(mvtTech).trim().toUpperCase())
      );
      const beneficiaireNom = String(mvtTech || mvtDemandeur || '').trim();
      const beneficiaireMatricule = String(
        selectedTechObj?.matricule || selectedTechObj?.code || mvtIdTech || ''
      ).trim();

      const mvtRecord = {
        id: safeId('MVT'),
        code_bon: form.code_bon,
        num_commande: finalNumCommande,
        date: form.date,
        heure: currentTime,
        timestamp: new Date().toISOString(),
        ref: item.ref,
        designation: item.designation,
        quantite: qteNum,
        stock_avant: stockAvant,
        stock_apres: stockApres,
        seuil_min: seuilMin,
        unit: item.unit || 'pcs',
        source_category: item.source, // 'STOCK_PDR' | 'WAREHOUSE_PARTIE' | 'WAREHOUSE_COMPOSANT'
        destination_category: isBonSortie ? 'PRESTATAIRE_EXTERNE' : form.destination_type,
        type: form.type,
        action_id: form.action_id,
        usage_type: mvtUsageType,
        id_zone: form.type.includes('Entrée') ? '' : mvtZone,
        id_machine_registered: form.type.includes('Entrée') ? '' : form.id_machine_registered,
        technicien: mvtTech,
        id_technician: mvtIdTech,
        beneficiaire_nom: beneficiaireNom,
        beneficiaire_matricule: beneficiaireMatricule,
        validated_by_id: user?.id || user?.code || 'magasin',
        validated_by_name: user?.name || 'Magasinier / Admin',
        poste_partage_validation_directe: Boolean(directStoreValidation),
        operation: form.type.includes('Entrée') ? '' : mvtOp,
        id_operation: mvtIdOp,
        demandeur: mvtDemandeur,
        fournisseur: isBonSortie ? form.prestataire_externe : form.fournisseur,
        prestataire_externe: isBonSortie ? form.prestataire_externe : (form.prestataire_externe || ''),
        emplacement_reception: form.emplacement_reception,
        commentaire: form.commentaire,
        date_retour_prevue: form.date_retour_prevue,
        entrepot_etat: form.entrepot_etat,
        ...(resolvedLinkedBtId ? { source_bt_id: resolvedLinkedBtId } : {}),
        ...(linkedPmTask
          ? {
              source_pm_task_id: linkedPmTask.id,
              pm_task_label: linkedPmTask.designation || linkedPmTask.code_tache || '',
            }
          : {}),
        ...(isSoloDirect ? { execution_mode: 'SOLO_DIRECT' } : {}),
        ...(linkedFulfillment?.kind === 'ORDER' && form.type === 'Entrée Externe'
          ? { fulfilled_order_id: linkedFulfillment.id }
          : {}),
        ...(linkedFulfillment?.kind === 'REPAIR' && form.type === 'Entrée Externe'
          ? { returned_repair_id: linkedFulfillment.id }
          : {}),
      };

      emittedRecords.push(mvtRecord);
      if (onAddMouvement) {
        onAddMouvement(mvtRecord);
      }

      // N4: If this is a Sortie destined for a Machine, auto-update the Machine BOM Ledger (reset hours, installation date, status)
      if (isSortie && form.id_machine_registered && machineElementsLedger && updateMachineElement) {
        const { updatedElement } = applyReplacementMovementToLedger(machineElementsLedger, {
          id_machine_registered: form.id_machine_registered,
          ref: item.ref,
          date: form.date || new Date().toISOString().slice(0, 10),
          technicien: mvtTech,
          ledgerElementId:
            quickSortiePreset && String(quickSortiePreset.ref || '').trim().toUpperCase() === String(item.ref || '').trim().toUpperCase()
              ? quickSortiePreset.ledgerElementId
              : undefined,
        });
        if (updatedElement) {
          updateMachineElement(updatedElement.id, updatedElement);
        }
      }

      // Synchronize rotating Entrepôt components (warehouseItems) across Sortie Interne, Sortie Externe, and Entrée (Never mutate quantite/stockInitial directly — AGENTS.md Rule #3)
      const existingWh = warehouseByCodeMap.get(String(item.ref || '').trim().toUpperCase());
      if (existingWh && onUpdateWarehouseItem) {
        const existingHistory = Array.isArray(existingWh.historique_bobinage)
          ? [...existingWh.historique_bobinage]
          : [];
        if (isBonSortie) {
          // Sortie Externe (sent to external subcontractor / workshop)
          const entry = {
            id_sortie: mvtRecord.id,
            code_sortie: mvtRecord.code_bon,
            bon_ref: mvtRecord.code_bon,
            id_machine: form.id_machine_registered || existingWh.id_machine_registered || existingWh.id_machine || '',
            fournisseur: form.prestataire_externe || form.fournisseur || 'Prestataire Externe',
            societe_bobinage: form.prestataire_externe || form.fournisseur || 'Prestataire Externe',
            type_probleme: form.commentaire || resolvedActionId || 'Révision / Bobinage',
            cause: form.commentaire || resolvedActionId || 'Révision / Bobinage',
            date_expedition: form.date,
            date_demontage: form.date,
            technicien_demontage: mvtTech,
            etat: 'En réparation externe',
            statut_bobinage: 'En réparation externe',
            cout_bobinage: 0,
            observation: form.commentaire || '',
          };
          onUpdateWarehouseItem(existingWh.id, {
            ...existingWh,
            rattachement_type: 'STOCK',
            status: 'En réparation externe',
            statut: 'En réparation externe',
            etat: 'En réparation externe',
            historique_bobinage: [entry, ...existingHistory],
          });
        } else if (isSortie && form.id_machine_registered) {
          // Sortie Interne (mounted on a registered shopfloor machine)
          onUpdateWarehouseItem(existingWh.id, {
            ...existingWh,
            rattachement_type: 'MACHINE',
            id_machine: form.id_machine_registered,
            id_machine_registered: form.id_machine_registered,
            emplacement: form.id_machine_registered,
            technician: mvtTech,
            status: 'En service',
            statut: 'En service',
            etat: 'Actif',
          });
        } else if (form.type.includes('Entrée')) {
          // Entrée Interne or Entrée Externe (RETOUR from subcontractor)
          const updatedHistory =
            resolvedActionId === 'RETOUR' && existingHistory.length > 0
              ? existingHistory.map((h, idx) =>
                  idx === 0
                    ? {
                        ...h,
                        date_arrivee_reelle: form.date,
                        date_reception: form.date,
                        etat: 'Retourné OK',
                        statut_bobinage: 'Retourné OK',
                        observation: form.commentaire || String(h.observation || ''),
                      }
                    : h
                )
              : existingHistory;
          onUpdateWarehouseItem(existingWh.id, {
            ...existingWh,
            rattachement_type: 'ENTREPOT',
            id_machine: '',
            id_machine_registered: '',
            emplacement: form.emplacement_reception || existingWh.emplacement,
            etat: form.entrepot_etat || 'Retourné OK',
            status: 'En stock (Disponible)',
            statut: 'En stock (Disponible)',
            historique_bobinage: updatedHistory,
          });
        }
      }
    });

    // Direct Corrective BT linkage: create new EN_COURS BT or attach consumed parts to existing open BT (zero double deduction)
    if (resolvedLinkedBtId && typeof setCorrectiveInterventions === 'function') {
      const actor = resolveActiveActorContext();
      const nowIso = new Date().toISOString();
      const emittedMvtIds = emittedRecords.map((r) => String(r.id)).filter(Boolean);
      const withdrawnPieces = mouvementItems.map((it) => {
        const refKey = String(it.ref || '').trim().toUpperCase();
        const stockMatch = stockByRefMap.get(refKey);
        const unitPrice =
          Number(stockMatch?.prixUnitaire) ||
          Number(stockMatch?.prix_unitaire) ||
          Number(stockMatch?.prix_achat_ht) ||
          Number(stockMatch?.prix) ||
          0;
        return {
          ref: String(it.ref || '').trim(),
          designation: String(it.designation || it.ref || '').trim(),
          quantite: Number(it.quantite) || 1,
          prix_unitaire: unitPrice,
          code_bon: form.code_bon,
        };
      });

      if (isCreateNewBt) {
        const machineObj = form.id_machine_registered
          ? machineByCodeMap.get(form.id_machine_registered)
          : undefined;
        const totalQty = withdrawnPieces.reduce((sum, p) => sum + p.quantite, 0);
        const totalPdrCost = withdrawnPieces.reduce(
          (sum, p) => sum + p.quantite * (Number(p.prix_unitaire) || 0),
          0
        );
        const piecesLabel = withdrawnPieces
          .map((p) => `${p.ref} (x${p.quantite})`)
          .join(', ');
        const techName = form.technicien || (isSoloDirect ? fallbackSoloTechName : actor.actorName);

        const newBt: CorrectiveBtLike = {
          id: resolvedLinkedBtId,
          num_bt: resolvedLinkedBtNum,
          code_machine: form.id_machine_registered,
          id_machine_registered: form.id_machine_registered,
          machine_nom: machineObj?.designation || machineObj?.nom || form.id_machine_registered,
          zone: form.id_zone || machineObj?.id_zone_default || '',
          id_zone: form.id_zone || machineObj?.id_zone_default || '',
          panne_symptome:
            form.commentaire?.trim() ||
            `Sortie PDR directe (${form.code_bon}) : ${piecesLabel}`,
          description_panne: form.commentaire?.trim() || '',
          type_panne: 'MECANIQUE',
          priorite: 'HAUTE',
          statut: 'EN_COURS',
          action_fermee: false,
          date_ouverture: form.date,
          date_declaration: form.date,
          heure_ouverture: currentTime,
          intervenant: techName,
          id_technician: form.id_technician || (isSoloDirect ? user?.id || '' : ''),
          demandeur: form.operation || techName,
          pieces_utilisees: withdrawnPieces,
          pdr_utilisees: piecesLabel,
          pdr_quantite: totalQty,
          cout_pdr: totalPdrCost,
          cout_total: totalPdrCost,
          num_bon_saisi_par_tech: form.code_bon,
          emitted_movement_ids: emittedMvtIds,
          stock_deducted: true,
          stock_effect: 'ALREADY_DEDUCTED_BY_STORE',
          source_mode: isSoloDirect ? 'SOLO_DIRECT' : 'DIRECT_SORTIE',
          created_at: nowIso,
          updated_at: nowIso,
        };

        setCorrectiveInterventions((prev) => [newBt as never, ...(prev || [])]);

        if (typeof appendAuditEvent === 'function') {
          appendAuditEvent({
            actorId: actor.actorId,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            actionType: 'BT_CREATED_FROM_SORTIE',
            entityType: 'CORRECTIVE_BT',
            entityId: resolvedLinkedBtId,
            before: null,
            after: {
              num_bt: resolvedLinkedBtNum,
              code_bon: form.code_bon,
              code_machine: form.id_machine_registered,
              pieces_count: withdrawnPieces.length,
              emitted_movement_ids: emittedMvtIds,
              ...(isSoloDirect ? { executionMode: 'SOLO_DIRECT' } : {}),
            },
          });
        }
        if (showToast) {
          showToast(
            `Sortie ${form.code_bon} enregistrée et BT Correctif ${resolvedLinkedBtNum} ouvert automatiquement.`,
            'success'
          );
        }
      } else if (existingLinkedBt) {
        const mergedPiecesMap = new Map<
          string,
          { ref: string; designation: string; quantite: number; prix_unitaire?: number; code_bon?: string }
        >();
        const prevPieces = Array.isArray(existingLinkedBt.pieces_utilisees)
          ? existingLinkedBt.pieces_utilisees
          : [];
        for (const p of prevPieces) {
          const key = String(p?.ref || '').trim().toUpperCase();
          if (!key) continue;
          mergedPiecesMap.set(key, { ...p, quantite: Number(p.quantite) || 1 });
        }
        for (const p of withdrawnPieces) {
          const key = String(p.ref || '').trim().toUpperCase();
          if (!key) continue;
          const prev = mergedPiecesMap.get(key);
          if (prev) {
            mergedPiecesMap.set(key, {
              ...prev,
              quantite: (Number(prev.quantite) || 0) + p.quantite,
              prix_unitaire: Number(prev.prix_unitaire) || p.prix_unitaire,
              code_bon: prev.code_bon || p.code_bon,
            });
          } else {
            mergedPiecesMap.set(key, p);
          }
        }
        const mergedPieces = Array.from(mergedPiecesMap.values());
        const totalQty = mergedPieces.reduce((sum, p) => sum + (Number(p.quantite) || 0), 0);
        const totalPdrCost = mergedPieces.reduce(
          (sum, p) => sum + (Number(p.quantite) || 0) * (Number(p.prix_unitaire) || 0),
          0
        );
        const piecesLabel = mergedPieces
          .map((p) => `${p.ref} (x${p.quantite})`)
          .join(', ');
        const mergedEmittedIds = Array.from(
          new Set([...(existingLinkedBt.emitted_movement_ids || []), ...emittedMvtIds])
        );

        setCorrectiveInterventions((prev) =>
          ((prev || []) as unknown as CorrectiveBtLike[]).map((bt) =>
            String(bt?.id || '') === resolvedLinkedBtId
              ? {
                  ...bt,
                  pieces_utilisees: mergedPieces,
                  pdr_utilisees: piecesLabel,
                  pdr_quantite: totalQty,
                  cout_pdr: totalPdrCost,
                  cout_total:
                    totalPdrCost +
                    (Number(bt.cout_mo) || 0) +
                    (Number(bt.cout_atelier) || 0) +
                    (Number(bt.cout_sous_traitance) || 0),
                  num_bon_saisi_par_tech: bt.num_bon_saisi_par_tech || form.code_bon,
                  emitted_movement_ids: mergedEmittedIds,
                  stock_deducted: true,
                  stock_effect: 'ALREADY_DEDUCTED_BY_STORE',
                  updated_at: nowIso,
                }
              : bt
          ) as never
        );

        if (typeof appendAuditEvent === 'function') {
          appendAuditEvent({
            actorId: actor.actorId,
            actorName: actor.actorName,
            actorRole: actor.actorRole,
            actionType: 'SORTIE_LINKED_TO_BT',
            entityType: 'CORRECTIVE_BT',
            entityId: resolvedLinkedBtId,
            before: {
              pdr_quantite: existingLinkedBt.pdr_quantite || 0,
              emitted_movement_ids: existingLinkedBt.emitted_movement_ids || [],
            },
            after: {
              num_bt: resolvedLinkedBtNum,
              code_bon: form.code_bon,
              pdr_quantite: totalQty,
              emitted_movement_ids: mergedEmittedIds,
              ...(isSoloDirect ? { executionMode: 'SOLO_DIRECT' } : {}),
            },
          });
        }
        if (showToast) {
          showToast(
            `Sortie ${form.code_bon} rattachée au BT ${resolvedLinkedBtNum} (zéro double déduction).`,
            'success'
          );
        }
      }
    }

    // Close linked pending order or external repair when receiving Entrée Externe
    if (linkedFulfillment && form.type === 'Entrée Externe' && onUpdateMouvement) {
      const nextStatus = linkedFulfillment.kind === 'ORDER' ? 'Livré' : 'Retourné OK';
      onUpdateMouvement(linkedFulfillment.id, {
        statut: nextStatus,
        date_cloture: form.date,
        closed_by_bon: form.code_bon,
      });
    }

    // Reset Form to Next Sequential Bon (including freshly emitted records)
    const nextCode = getNextBonCode([...emittedRecords, ...mouvements]);
    resetForm();
    setForm((prev) => ({
      ...prev,
      code_bon: nextCode,
    }));
    
    if (isFloatingFormOpen) {
      setIsFloatingFormOpen(false);
    }

    setShowSuccessAlert(true);
    setTimeout(() => {
      setShowSuccessAlert(false);
    }, 3000);
    return true;
  };

  // Convert Pending Commande / Demande to Entrée Externe in 1 click
  const handleFulfillOrder = (order: PendingOrderRecord) => {
    if (!canCreateMovement) return;
    setLinkedFulfillment({ id: String(order.id || ''), code_bon: order.code_bon, kind: 'ORDER' });
    setForm((prev) => ({
      ...prev,
      type: 'Entrée Externe',
      action_id: 'REAPPRO',
      num_commande: order.num_commande || order.code_bon || '',
      fournisseur: order.fournisseur || 'Fournisseur Central',
      commentaire: `Réception de la commande ${order.num_commande || order.code_bon || ''}`,
    }));
    setMouvementItems([
      {
        source: order.source_category || 'STOCK_PDR',
        ref: order.ref || '',
        designation: order.designation || '',
        quantite: order.quantite || 1,
        unit: order.unit || 'pcs',
        emplacement: form.emplacement_reception || '',
      },
    ]);
    setActiveSubTab('JOURNAL');
    if (viewMode === 'JOURNAL') {
      setIsFloatingFormOpen(true);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Convert External Repair Return to Entrée Externe in 1 click
  const handleReceiveRepairReturn = (repairMvt: ExternalRepairTicket) => {
    if (!canCreateMovement) return;
    const fullMvt = repairMvt as ExternalRepairTicket & Partial<IMouvement>;
    setLinkedFulfillment({ id: String(fullMvt.id || ''), code_bon: fullMvt.code_bon, kind: 'REPAIR' });
    setForm((prev) => ({
      ...prev,
      type: 'Entrée Externe',
      action_id: 'RETOUR',
      num_commande: fullMvt.code_bon,
      fournisseur: fullMvt.fournisseur || 'Prestataire Externe',
      commentaire: `Retour après réparation/bobinage de ${fullMvt.ref} (${fullMvt.code_bon})`,
    }));
    setMouvementItems([
      {
        source: String(fullMvt.source_category || 'WAREHOUSE_PARTIE'),
        ref: fullMvt.ref,
        designation: fullMvt.designation || '',
        quantite: fullMvt.quantite || 1,
        unit: String(fullMvt.unit || 'pcs'),
        emplacement: 'Entrepôt - Atelier Révisé',
      },
    ]);
    setActiveSubTab('JOURNAL');
    if (viewMode === 'JOURNAL') {
      setIsFloatingFormOpen(true);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <AnimatedPage>
      {/* Alert Modals */}
      <SortieSuccessAlertModal open={showSuccessAlert} />
      <SortieValidationAlertModal
        open={showValidationAlert}
        errors={validationErrors}
        onClose={() => setShowValidationAlert(false)}
      />

      {/* Top Banner (BDR Light GMAO Header Card with 3D Tactile Elevation) */}
      <div className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/90 shadow-[0_12px_32px_-6px_rgba(0,0,0,0.12),0_4px_12px_-2px_rgba(0,0,0,0.06)] hover:shadow-[0_16px_40px_-8px_rgba(0,0,0,0.16),0_6px_16px_-3px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all duration-300 ease-out flex flex-col xl:flex-row xl:items-center xl:justify-between gap-5 relative overflow-hidden group/header">
        {/* Subtle Ambient Gradient Background Highlight */}
        <div className="absolute -top-12 -right-12 w-48 h-48 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none group-hover/header:bg-cyan-500/10 transition-colors duration-500" />

        <div className="min-w-0 flex-1 flex items-start sm:items-center gap-3.5 relative">
          {/* Pure Header Icon (Dual-Color Special Icon) */}
          <SortieEntreeIcon className="w-7 h-7 shrink-0 group-hover/header:scale-110 transition-transform duration-300" />
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl font-black text-slate-900 tracking-tight">
                {isTechUser
                  ? 'Mes Mouvements & Sorties PDR Validées'
                  : hideStockBalances
                    ? 'Sortie & Entrée Rapide — Registre Atelier & Interventions'
                    : 'Gestion des Mouvements & Bons Industriels (3 Catégories & 5 Flux)'}
              </h2>
              {isTechUser && (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-2xs">
                  Registre Personnel · {techBadgeLabel}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
              {isTechUser ? (
                <span>
                  Consultation des bons de sortie validés à votre nom ({scopedMouvements.length} bon(s)). Les déclarations de pièces PDR s&apos;effectuent directement dans vos <b>Bons de Travail (Correctif)</b> ou <b>Exécutions Préventives</b>.
                </span>
              ) : hideStockBalances ? (
                <>
                  <b>Sorties &amp; Retours Atelier</b> (PDR, Parties, Composants) • Liaison directe <b>Correctif (BT)</b> &amp; <b>Préventif</b> • Historique complet sans gestion de solde magasin
                </>
              ) : (
                <>
                  <b>Interne</b> (PDR + Parties + Composants) • <b>Bon de Sortie</b> (Réparation Externe) • <b>Externe</b> (Achats &amp; Réappro)
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right Column: Action Buttons at Top, Segmented Navigation SubTabs Below */}
        {!isTechUser && (
        <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0 relative">
          {/* Top Row: Formulas Modal Button & Smart Circular 3D Switch Action Buttons */}
          <div className="flex items-center justify-end gap-2">
            <FormulasModalButton
              onClick={() => setShowFormulasModal(true)}
              title="Formules Excel (Journal Mouvements)"
            />

            {/* Smart Circular 3D Action Switch Buttons */}
            {effectiveSubTab === 'JOURNAL' && (
              <div className="flex items-center gap-2">
                {/* 1. Toggle Split View <-> Full Table Dedicated View */}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`split-toggle-${viewMode === 'SPLIT' ? 'split' : 'solo'}`}
                    initial={{ scale: 0.82, rotate: -12, opacity: 0 }}
                    animate={{ scale: 1, rotate: 0, opacity: 1 }}
                    exit={{ scale: 0.82, rotate: 12, opacity: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  >
                    <Action3DButton
                      variant="circle"
                      color={viewMode === 'SPLIT' ? 'cyan' : 'slate'}
                      icon={viewMode === 'SPLIT' ? Maximize2 : Columns2}
                      onClick={handleToggleSplitSolo}
                      title={
                        viewMode === 'SPLIT'
                          ? 'Agrandir le Journal en Plein Écran (Vue Dédiée)'
                          : 'Revenir à la Vue Scindée (Formulaire & Journal)'
                      }
                    />
                  </motion.div>
                </AnimatePresence>

                {/* 2. Quick Action: Floating Form Card Trigger (Active in Full Table Mode) */}
                {viewMode === 'JOURNAL' && (
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={`floating-form-action-${isFloatingFormOpen ? 'open' : 'closed'}`}
                      initial={{ scale: 0.82, rotate: -12, opacity: 0 }}
                      animate={{ scale: 1, rotate: 0, opacity: 1 }}
                      exit={{ scale: 0.82, rotate: 12, opacity: 0 }}
                      transition={{ duration: 0.18, ease: 'easeOut' }}
                    >
                      <Action3DButton
                        variant="circle"
                        color={isFloatingFormOpen ? 'emerald' : 'indigo'}
                        icon={Receipt}
                        showAddBadge={!isFloatingFormOpen}
                        onClick={() => setIsFloatingFormOpen((prev) => !prev)}
                        title={
                          isFloatingFormOpen
                            ? 'Fermer le formulaire flottant'
                            : 'Nouveau Bon de Mouvement (Ouvrir Formulaire Flottant)'
                        }
                      />
                    </motion.div>
                  </AnimatePresence>
                )}
              </div>
            )}
          </div>

          {/* Bottom Row: Main Navigation SubTabs (Mouvements | Commandes | Réparation) */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-slate-100/90 rounded-2xl border border-slate-200/90 shadow-2xs select-none">
              <button
                type="button"
                onClick={() => setActiveSubTab('JOURNAL')}
                className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'JOURNAL'
                    ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/70'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                <FileSpreadsheet className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'JOURNAL' ? 'text-cyan-600' : 'text-slate-500'}`} />
                <span>Mouvements</span>
              </button>

              {!isSoloDirect && (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('VALIDATION_TERRAIN')}
                  className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    activeSubTab === 'VALIDATION_TERRAIN'
                      ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/70'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                  }`}
                >
                  <ShieldCheck
                    className={`w-3.5 h-3.5 shrink-0 ${
                      activeSubTab === 'VALIDATION_TERRAIN' || pendingSortieDemands.length > 0
                        ? 'text-purple-600'
                        : 'text-slate-500'
                    }`}
                  />
                  <span>À Valider Terrain ({pendingSortieDemands.length})</span>
                </button>
              )}

              {!hideStockBalances && (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('COMMANDES')}
                  className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    activeSubTab === 'COMMANDES'
                      ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/70'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                  }`}
                >
                  <ShoppingCart className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'COMMANDES' ? 'text-amber-600' : 'text-slate-500'}`} />
                  <span>Commandes ({pendingOrders.length})</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveSubTab('REPARATION_EXTERNE')}
                className={`py-1.5 px-3.5 rounded-xl text-xs font-bold transition-all duration-200 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'REPARATION_EXTERNE'
                    ? 'bg-white text-slate-900 shadow-[0_2px_8px_rgba(0,0,0,0.08)] border border-slate-200/70'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50 border border-transparent'
                }`}
              >
                <Truck className={`w-3.5 h-3.5 shrink-0 ${activeSubTab === 'REPARATION_EXTERNE' ? 'text-indigo-600' : 'text-slate-500'}`} />
                <span>Sortie Externe Bobinage</span>
              </button>
            </div>
          </div>
        </div>
        )}
      </div>

      {/* V3+V4 Admin Alert Banner when Technician Sortie Demands are waiting for approval */}
      {!isTechUser && !isSoloDirect && pendingSortieDemands.length > 0 && effectiveSubTab !== 'VALIDATION_TERRAIN' && (
        <div
          data-testid="admin-sortie-demands-banner"
          className="mt-4 bg-purple-50/90 border border-purple-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-purple-950 shadow-2xs"
        >
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-purple-600 shrink-0" />
            <div>
              <span className="font-black uppercase tracking-wider">
                {pendingSortieDemands.length} Demande(s) de Sortie Terrain en attente de validation Magasin :
              </span>{' '}
              <span>
                Contrôlez la concordance N° Bon Technicien × N° Bon Magasin avant d&apos;engager la déduction du stock.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveSubTab('VALIDATION_TERRAIN')}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shrink-0 cursor-pointer transition"
          >
            Ouvrir la file d&apos;attente ({pendingSortieDemands.length})
          </button>
        </div>
      )}

      {isTechUser && (
        <div
          data-testid="tech-movements-read-only-banner"
          className="mt-4 bg-indigo-50/90 border border-indigo-200 rounded-2xl p-4 flex items-center gap-3 text-xs text-indigo-950 shadow-2xs"
        >
          <ShieldCheck className="w-5 h-5 text-indigo-600 shrink-0" />
          <div>
            <span className="font-black uppercase tracking-wider">
              Canal de Demande de Sortie PDR (Maker-Checker V3) :
            </span>{' '}
            <span>
              En tant que technicien ({techBadgeLabel}), toute sortie saisie ici est enregistrée comme <b>Demande de Sortie Terrain (PENDING_VALIDATION)</b> sans déduction immédiate du stock. Le Magasinier / Responsable valide ou réconcilie votre N° de bon pour générer le mouvement officiel.
            </span>
          </div>
        </div>
      )}

      {/* SUB-VIEWS & MAIN CONTENT WITH FLUID MOTION ANIMATIONS */}
      <AnimatePresence mode="wait">
        {/* SUB-VIEW 1: PENDING ORDERS / COMMANDES BACKLOG */}
        {effectiveSubTab === 'COMMANDES' && (
          <PendingOrdersSubTab
            pendingOrders={pendingOrders}
            onFulfillOrder={handleFulfillOrder}
          />
        )}

        {/* SUB-VIEW 2: SORTIE EXTERNE BOBINAGE & RÉPARATION FLUX COMPLET */}
        {effectiveSubTab === 'REPARATION_EXTERNE' && (
          <motion.div
            key="subtab-reparation"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <SortieExterneBobinageTab
              sorties={sortiesExterne}
              onAddSortie={onAddSortieExterne}
              onUpdateSortie={onUpdateSortieExterne}
              onDeleteSortie={onDeleteSortieExterne}
              onMarkSortieReturned={onMarkSortieReturned}
              onMarkSortieMounted={onMarkSortieMounted}
              onClearSortiesForRealFactory={onClearSortiesForRealFactory}
              onResetSortiesToBaseline={onResetSortiesToBaseline}
              machines={machines}
              warehouseItems={warehouseItems}
              technicians={technicians}
              onAddMouvement={onAddMouvement}
              showToast={showToast}
            />
          </motion.div>
        )}

        {/* SUB-VIEW 0: VALIDATION TERRAIN (V3 + V4 SortieDemands Queue for Admin / Magasinier) */}
        {effectiveSubTab === 'VALIDATION_TERRAIN' && (
          <ValidationTerrainQueueSubTab
            storeSortieDemands={storeSortieDemands}
            stockItems={stockItems}
            mouvements={mouvements}
            correctiveInterventions={storeCorrectiveInterventions}
            preventiveExecutions={storePreventiveExecutions}
            onOpenReviewModal={handleOpenReviewDemandModal}
            onQuickApproveDemand={canEditMovement ? handleQuickApproveDemand : undefined}
          />
        )}

        {/* MAIN VIEW: FORM & JOURNAL TABLE ACCORDING TO VIEW MODE */}
        {effectiveSubTab === 'JOURNAL' && (
          <motion.div
            key={`journal-view-mode-${viewMode}`}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            <div className={viewMode === 'SPLIT' ? 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start' : 'w-full'}>
              {/* Form Container: Left Sticky Column in SPLIT mode, or Floating Card in JOURNAL mode */}
              {(viewMode === 'SPLIT' || isFloatingFormOpen) && (
                <FormContainerWrapper
                  isFloating={viewMode === 'JOURNAL'}
                  isWizardMode={isWizardMode}
                  onClose={() => setIsFloatingFormOpen(false)}
                >
                  <div className="flex flex-col gap-3 border-b border-slate-100 pb-3.5">
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Receipt className="w-5 h-5 text-indigo-600 shrink-0" />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-extrabold text-sm text-slate-900 tracking-tight">
                              {isTechUser
                                ? editingDemandId
                                  ? 'Correction de Demande de Sortie PDR'
                                  : 'Demande de Sortie PDR Terrain (Sans Déstockage Immédiat)'
                                : 'Émission de Bon de Mouvement'}
                            </h3>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${
                                isWizardMode
                                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isWizardMode ? 'MODE WIZARD (3 ÉTAPES)' : 'MODE CLASSIQUE'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {isTechUser
                              ? 'Saisissez votre N° de bon terrain et les pièces demandées pour validation Magasin'
                              : isWizardMode
                                ? 'Saisie guidée étape par étape avec contrôle de stock intégré'
                                : 'Sélectionnez le type de flux et les articles concernés'}
                          </p>
                        </div>
                      </div>
                      <div className="w-full xl:w-56 shrink-0">
                        <SequentialCodePicker
                          prefix="Bon-"
                          currentCode={form.code_bon}
                          onChangeCode={(newCode) => setForm((prev) => ({ ...prev, code_bon: newCode }))}
                          autoGeneratedCode={autoBonCode}
                          takenNumbers={takenBonNumbers}
                          padLength={3}
                          label="N° Bon de Mouvement (A)"
                          helperText="Code séquentiel ou libre"
                        />
                      </div>
                    </div>

                    {/* Feature Flag Toggle Bar: Formulaire Classique <-> Assistant Wizard */}
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/90 border border-slate-200/80">
                      <div className="flex items-center gap-2 min-w-0">
                        <Layers className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="text-[11px] font-bold text-slate-700 truncate">
                          Mode de Saisie du Bon :
                        </span>
                      </div>
                      <div
                        role="group"
                        aria-label="Sélecteur de mode de saisie"
                        className="inline-flex items-center p-0.5 rounded-lg bg-white border border-slate-200/90 shadow-2xs shrink-0"
                      >
                        <button
                          type="button"
                          onClick={() => setWizardModuleEnabled('stock_rapid_movement', false)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer ${
                            !isWizardMode
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Formulaire Classique
                        </button>
                        <button
                          type="button"
                          onClick={() => setWizardModuleEnabled('stock_rapid_movement', true)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                            isWizardMode
                              ? 'bg-indigo-600 text-white shadow-2xs'
                              : 'text-slate-600 hover:text-indigo-700'
                          }`}
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Assistant Wizard</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Phase C3: Shared-Workstation Quick Beneficiary Picker & Direct Store Validation Bar */}
                  {!isTechUser && !isSoloDirect && canCreateMovement && (isSortieInterne || isEntreeInterne || isBonSortie) && (
                    <div
                      data-testid="shared-pc-beneficiary-bar"
                      className="rounded-xl border border-slate-200/90 bg-slate-50/80 p-3 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UserCheck className="w-4 h-4 text-cyan-600 shrink-0" />
                          <span className="text-[11px] font-black uppercase tracking-wider text-slate-800">
                            Poste Partagé Magasin · Bénéficiaire (Nom / Matricule)
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDirectStoreValidation((prev) => !prev)}
                          className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-bold flex items-center gap-1.5 transition cursor-pointer shadow-2xs ${
                            directStoreValidation
                              ? 'bg-white text-emerald-800 border-emerald-300'
                              : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50'
                          }`}
                          title="Le magasinier ou responsable valide directement la sortie sur le PC partagé sans attendre une demande séparée"
                        >
                          <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${directStoreValidation ? 'text-emerald-600' : 'text-slate-400'}`} />
                          <span>
                            {directStoreValidation
                              ? 'Validation directe active (Déduction immédiate)'
                              : 'Enregistrement standard'}
                          </span>
                        </button>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                        <div className="relative flex-1">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={beneficiarySearch}
                            onChange={(e) => setBeneficiarySearch(e.target.value)}
                            placeholder="Rechercher technicien par nom ou matricule..."
                            className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 focus:border-cyan-500"
                          />
                        </div>
                        <div className="text-[11px] font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg px-2.5 h-8 flex items-center gap-1.5 shrink-0">
                          <span className="text-slate-400">Reçu par :</span>
                          <span className="font-bold text-slate-900">
                            {form.technicien || form.operation || 'Non sélectionné'}
                          </span>
                          {(form.id_technician || form.id_operation) && (
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                              {form.id_technician || form.id_operation}
                            </span>
                          )}
                        </div>
                      </div>

                      {beneficiaryCandidates.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {beneficiaryCandidates.map((t) => {
                            const techId = String(t?.id_technician || t?.id || '').trim();
                            const techMat = String(t?.matricule || t?.code || techId).trim();
                            const techName = String(t?.nom || t?.name || '').trim();
                            const isSelected =
                              (techId && form.id_technician === techId) ||
                              (techName && form.technicien === techName);
                            return (
                              <button
                                key={techId || techName}
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    technicien: techName,
                                    id_technician: techId,
                                    ...(prev.action_id === 'USAGE' && prev.usage_type === 'technician'
                                      ? { demandeur: techName }
                                      : {}),
                                  }))
                                }
                                className={`px-2 py-1 rounded-lg border text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer ${
                                  isSelected
                                    ? 'bg-cyan-700 text-white border-cyan-800 shadow-2xs'
                                    : 'bg-white text-slate-700 border-slate-200 hover:border-cyan-300 hover:bg-cyan-50/50'
                                }`}
                              >
                                {techMat && (
                                  <span
                                    className={`font-mono text-[9.5px] px-1 py-0.2 rounded ${
                                      isSelected
                                        ? 'bg-cyan-600 text-white'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {techMat}
                                  </span>
                                )}
                                <span>{techName}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {directStoreValidation && (
                        <div className="text-[10.5px] text-slate-700 bg-white border border-slate-200/90 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                          <span>
                            Signé par <b>{user?.name || 'Magasinier / Admin'}</b> au profit de{' '}
                            <b>{form.technicien || form.operation || 'bénéficiaire'}</b>
                          </span>
                          <span className="font-mono text-[10px] font-bold text-emerald-700 shrink-0">
                            TRAÇABILITÉ POSTE MAGASIN
                          </span>
                        </div>
                      )}
                    </div>
                  )}

          {(() => {
            const step1FluxSection = (
              <MovementFlowSelectorSection
                form={form}
                setForm={setFlowForm}
                mouvementItems={mouvementItems}
                setMouvementItems={setMouvementItems}
                isSortieInterne={isSortieInterne}
                isEntreeInterne={isEntreeInterne}
                isBonSortie={isBonSortie}
                isEntreeExterne={isEntreeExterne}
                isCommandeFlow={isCommandeFlow}
                handleTypeChange={handleTypeChange}
                activeExternalRepairs={activeExternalRepairs}
                pendingOrders={pendingOrders}
                handleReceiveRepairReturn={handleReceiveRepairReturn}
                handleFulfillOrder={handleFulfillOrder}
                internalFlowsOnly={hideStockBalances}
              />
            );

            const step2ArticlesSection = (
              <MovementArticlesSection
                form={form}
                mouvementItems={mouvementItems}
                unifiedSearchCatalog={unifiedSearchCatalog}
                getExternalReservedQtyForRef={getExternalReservedQtyForRef}
                handleAddItem={handleAddItem}
                handleRemoveItem={handleRemoveItem}
                handleUpdateItem={handleUpdateItem}
                hideStockBalances={hideStockBalances}
                onOpenItemCatalog={(idx, source) => {
                  setTargetItemIndex(idx);
                  setSearchActiveTab(source || 'ALL');
                  setIsArticleSearchOpen(true);
                }}
              />
            );

            const step3ContextSection = (
              <div className="space-y-4">
            {/* 6. CONTEXTUAL FIELDS BASED ON FLOW TYPE */}
            {/* CASE A: SORTIE INTERNE */}
            {isSortieInterne && (
              <SortieInterneContextSection
                form={form}
                setForm={setInternalForm}
                zones={zones}
                machines={machines}
                activeMachinesList={activeMachinesList}
                availableMachines={availableMachines}
                technicians={technicians}
                availableTechs={availableTechs}
                responsablesList={responsablesList}
                operatorsList={operatorsList}
                currentUsageResponsable={currentUsageResponsable}
                maintenanceZone={maintenanceZone}
                usageAllowedZones={usageAllowedZones}
                usageAvailableMachines={usageAvailableMachines}
                operatorFilteredResponsables={operatorFilteredResponsables}
                getResponsableAllowedZones={getResponsableAllowedZones}
                getResponsablesForZone={getResponsablesForZone}
                findSupervisorForZone={findSupervisorForZone}
                onOpenAddZone={onOpenAddZone}
                onOpenAddMachine={onOpenAddMachine}
                onOpenAddTech={onOpenAddTech}
                onOpenAddChef={onOpenAddChef}
                onOpenAddOperator={onOpenAddOperator}
                hideInventoryMode={hideStockBalances}
                isSoloDirect={isSoloDirect}
                openCorrectiveBts={openCorrectiveBts}
                activePreventiveTasks={activePreventiveTasks}
              />
            )}

            {/* CASE B: ENTRÉE INTERNE */}
            {isEntreeInterne && (
              <EntreeInterneContextSection
                form={form}
                setForm={setInternalForm}
                zones={zones}
                machines={machines}
                activeMachinesList={activeMachinesList}
                technicians={technicians}
                availableTechs={availableTechs}
                onOpenAddTech={onOpenAddTech}
                hideInventoryMode={hideStockBalances}
              />
            )}

            {/* CASES C, D, E: BON DE SORTIE EXTERNE / ENTRÉE EXTERNE / COMMANDE / COMMENTAIRE */}
            <ExternalMovementContextSections
              isBonSortie={isBonSortie}
              isEntreeExterne={isEntreeExterne}
              isCommandeFlow={isCommandeFlow}
              form={form}
              setForm={setExternalForm}
              supplierOptions={supplierOptions}
              machines={machines}
              activeMachinesList={activeMachinesList}
              technicians={activeTechniciansList}
              activeExternalRepairs={activeExternalRepairs}
              handleReceiveRepairReturn={handleReceiveRepairReturn}
            />
              </div>
            );

            if (isWizardMode) {
              const totalQte = mouvementItems.reduce(
                (acc, i) => acc + (parseFloat(String(i.quantite)) || 0),
                0
              );

              const sortieWizardProfile: WizardProfile = {
                id: 'sortie-entree-rapide-wizard',
                moduleKey: 'stock_rapid_movement',
                code: form.code_bon || 'BON-MVT',
                title: isTechUser ? 'Assistant Demande PDR' : 'Assistant Bon de Mouvement',
                description: `${form.type} • ${form.action_id}`,
                themeColor: 'teal',
                finishLabel: isTechUser
                  ? 'Soumettre la Demande'
                  : `Valider ${form.code_bon} (${totalQte} pcs)`,
                cancelLabel: 'Réinitialiser',
                steps: [
                  {
                    id: 'step-1-flux',
                    code: 'ÉTAPE 01',
                    title: 'Flux & Référence',
                    description:
                      'Choisissez la nature du flux (Sortie, Entrée, Commande), la catégorie de stock et les références temporelles.',
                    badge: form.type,
                    icon: Receipt,
                    content: step1FluxSection,
                    validate: () => {
                      if (!form.date || !String(form.date).trim()) {
                        return {
                          valid: false,
                          message: 'Veuillez renseigner la date du mouvement.',
                          level: 'critical',
                        };
                      }
                      if (!form.code_bon || !String(form.code_bon).trim()) {
                        return {
                          valid: false,
                          message: 'Le code du Bon de Mouvement est obligatoire.',
                          level: 'critical',
                        };
                      }
                      return { valid: true };
                    },
                  },
                  {
                    id: 'step-2-articles',
                    code: 'ÉTAPE 02',
                    title: 'Articles & Stock',
                    description:
                      "Sélectionnez jusqu'à 5 références et contrôlez l'impact sur le stock avant de passer à l'imputation.",
                    badge: `${mouvementItems.length}/5 lignes`,
                    icon: Boxes,
                    validateOn: 'always',
                    content: step2ArticlesSection,
                    validate: (ctx) => {
                      const isLive = ctx?.mode === 'live';

                      for (let idx = 0; idx < mouvementItems.length; idx++) {
                        const item = mouvementItems[idx];
                        const hasRef = Boolean(item.ref && String(item.ref).trim() !== '');
                        if (!hasRef) {
                          if (!isLive) {
                            return {
                              valid: false,
                              message: `Ligne ${idx + 1} : Veuillez sélectionner un article dans le catalogue.`,
                              level: 'critical',
                            };
                          }
                          continue;
                        }
                        if (!item.quantite || Number(item.quantite) <= 0) {
                          return {
                            valid: false,
                            message: `Ligne ${idx + 1} : La quantité doit être supérieure à 0.`,
                            level: 'critical',
                          };
                        }
                      }

                      const isSortie =
                        form.type === 'Sortie Interne' ||
                        form.type === 'Bon de Sortie' ||
                        form.type === 'Sortie Externe';
                      if (!hideStockBalances && isSortie) {
                        const requestedByRef = new Map<string, { ref: string; totalQte: number }>();
                        for (const item of mouvementItems) {
                          const rawRef = String(item.ref || '').trim();
                          if (!rawRef) continue;
                          const normKey = rawRef.toUpperCase();
                          const prev = requestedByRef.get(normKey);
                          const qte = Number(item.quantite) || 0;
                          requestedByRef.set(normKey, {
                            ref: prev ? prev.ref : rawRef,
                            totalQte: (prev ? prev.totalQte : 0) + qte,
                          });
                        }

                        let exhaustionWarning: string | null = null;
                        for (const { ref, totalQte } of requestedByRef.values()) {
                          const refKey = ref.toUpperCase();
                          const catalogMatch = catalogByRefMap.get(refKey);
                          const stockMatch = catalogMatch ? undefined : stockByRefMap.get(refKey);
                          const rawCatalogStock = catalogMatch?.raw as IStockItem | undefined;
                          const currentStock = catalogMatch
                            ? (catalogMatch.stockActuel ??
                                rawCatalogStock?.stockActuel ??
                                rawCatalogStock?.stockInitial ??
                                0)
                            : (stockMatch?.stockActuel ?? stockMatch?.stockInitial ?? 0);
                          if (totalQte > currentStock) {
                            return {
                              valid: false,
                              message: `Stock insuffisant pour [${ref}] (Demandé: ${totalQte}, Disponible: ${currentStock}).`,
                              level: 'critical',
                            };
                          }
                          if (totalQte === currentStock && currentStock > 0 && !exhaustionWarning) {
                            exhaustionWarning = `Attention : cette sortie épuisera le stock disponible de [${ref}] (Stock restant = 0).`;
                          }
                        }

                        if (exhaustionWarning) {
                          return {
                            valid: true,
                            message: exhaustionWarning,
                            level: 'warning',
                          };
                        }
                      }
                      return { valid: true };
                    },
                  },
                  {
                    id: 'step-3-imputation',
                    code: 'ÉTAPE 03',
                    title: 'Imputation & Validation',
                    description:
                      "Renseignez le motif d'intervention, l'équipement concerné et l'intervenant avant d'enregistrer le bon.",
                    badge: form.action_id,
                    icon: ShieldCheck,
                    content: (
                      <div className="space-y-4">
                        {step3ContextSection}

                        {/* Light Excel Final Summary Ledger Card */}
                        <div className="p-3.5 rounded-xl bg-teal-50/50 border border-teal-200/80 space-y-2 text-xs">
                          <div className="flex items-center justify-between border-b border-teal-200/60 pb-2">
                            <span className="font-mono font-bold text-[10px] uppercase tracking-wider text-teal-900">
                              Récapitulatif Excel du Bon ({form.code_bon})
                            </span>
                            <span className="font-mono font-bold text-[11px] text-teal-800 bg-white px-2 py-0.5 rounded border border-teal-200">
                              {form.type} • {form.action_id}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                            <div>
                              <span className="text-slate-500 block">Articles :</span>
                              <span className="font-mono font-bold text-slate-900">
                                {mouvementItems.length} réf(s) • {totalQte} pcs
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Équipement / Zone :</span>
                              <span className="font-mono font-bold text-slate-900 truncate block">
                                {form.id_machine_registered || form.id_zone || form.emplacement_reception || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Intervenant / Tiers :</span>
                              <span className="font-bold text-slate-900 truncate block">
                                {form.technicien || form.operation || form.fournisseur || form.prestataire_externe || '—'}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ),
                    validate: () => {
                      const { isValid, errors } = getFormValidationState();
                      if (!isValid) {
                        return {
                          valid: false,
                          message:
                            errors[0] ||
                            'Veuillez compléter les champs obligatoires avant de valider.',
                          level: 'critical',
                        };
                      }
                      return { valid: true };
                    },
                  },
                ],
                onFinish: () => handleSubmit(),
                onCancel: () => {
                  resetForm();
                },
              };

              return (
                <WizardShell
                  profile={sortieWizardProfile}
                  layout={viewMode === 'JOURNAL' ? 'split' : 'compact'}
                  className={
                    viewMode === 'JOURNAL'
                      ? 'min-h-[560px] max-h-[75vh]'
                      : 'min-h-[520px] max-h-[calc(100vh-230px)]'
                  }
                />
              );
            }

            return (
              <form onSubmit={handleSubmit} className="space-y-4">
                {step1FluxSection}
                {step2ArticlesSection}
                {step3ContextSection}

                {/* Submit & Reset Buttons */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      resetForm();
                    }}
                    className="h-10 w-10 rounded-xl bg-slate-100 text-slate-500 hover:text-slate-800 hover:bg-slate-200 border border-slate-200 flex items-center justify-center transition cursor-pointer shrink-0"
                    title="Réinitialiser le formulaire"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    className={`flex-1 h-10 rounded-xl font-bold text-xs transition shadow-sm flex items-center justify-center gap-2 cursor-pointer ${
                      getFormValidationState().isPristine
                        ? 'bg-slate-50 text-slate-500 border border-slate-200 hover:bg-slate-100 hover:text-slate-700'
                        : getFormValidationState().isValid
                          ? 'btn-primary-accent shadow-xs'
                          : 'bg-rose-500 hover:bg-rose-600 text-white shadow-rose-500/20'
                    }`}
                  >
                    {getFormValidationState().isPristine ? (
                      <>
                        <HelpCircle className="w-4 h-4" />
                        <span>Formulaire prêt à être rempli</span>
                      </>
                    ) : getFormValidationState().isValid ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>
                          {isTechUser
                            ? 'Soumettre Demande de Sortie (Validation Magasin)'
                            : 'Valider et Enregistrer (Prêt)'}
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-4 h-4" />
                        <span>
                          {isTechUser ? 'Soumettre Demande' : `Valider ${form.type}`} (
                          {mouvementItems.reduce((acc, i) => acc + (Number(i.quantite) || 0), 0)} pcs) •{' '}
                          {form.code_bon}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            );
          })()}
                </FormContainerWrapper>
              )}

              {/* Right Table: Movements History & Excel Twin */}
              <div className={viewMode === 'SPLIT' ? 'lg:col-span-7 space-y-4' : 'w-full space-y-4'}>
                {/* V3/V4 Technician Sortie Demands Status Panel */}
                {isTechUser && (
                  <TechSortieDemandsPanel
                    mySortieDemands={mySortieDemands}
                    onReloadClarificationDemand={handleReloadClarificationDemand}
                  />
                )}

                <MouvementsJournalTable
                  mouvements={scopedMouvements}
                  stockItems={stockItems}
                  warehouseItems={warehouseItems}
                  machines={machines}
                  zones={zones}
                  technicians={technicians}
                  operations={operations}
                  onUpdateMouvement={isTechUser ? null : onUpdateMouvement}
                  onDeleteMouvement={isTechUser ? null : onDeleteMouvement}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SortieDemandReviewModal
        reviewDemand={reviewDemand} reconciliation={reviewDemandReconciliation}
        reviewCodeBonMagasin={reviewCodeBonMagasin} setReviewCodeBonMagasin={setReviewCodeBonMagasin}
        reviewMergeMovementId={reviewMergeMovementId} setReviewMergeMovementId={setReviewMergeMovementId}
        reviewDemandItems={reviewDemandItems} setReviewDemandItems={setReviewDemandItems}
        reviewDemandNote={reviewDemandNote} setReviewDemandNote={setReviewDemandNote}
        onClose={() => setReviewDemand(null)} onDecision={handleReviewDemandDecision}
      />
      <UnifiedArticleSearchModal
        open={isArticleSearchOpen} searchQuery={searchQuery} setSearchQuery={setSearchQuery}
        searchActiveTab={searchActiveTab} stockCount={stockItems.length} warehouseItems={warehouseItems}
        filteredCatalogResults={filteredCatalogResults} highlightMatch={highlightMatch}
        onSelectCatalogItem={handleSelectCatalogItem} onClose={() => setIsArticleSearchOpen(false)}
        onOpenAddArticle={onOpenAddArticle} onOpenAddMachine={onOpenAddMachine}
        hideStockBalances={hideStockBalances}
      />
      <MovementFormulasPreviewModal open={showFormulasModal} onClose={() => setShowFormulasModal(false)} />
    </AnimatedPage>
  );
}
