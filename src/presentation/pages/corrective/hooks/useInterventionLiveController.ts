import { useState, useEffect, useMemo, useRef, useSyncExternalStore, type FormEvent } from 'react';
import { CorrectiveCalculationService } from '../../../../domain/corrective/services/CorrectiveCalculationService';
import { StockCalculationService } from '../../../../domain/pdr/services/StockCalculationService';
import { stockIndexStore } from '../../../../application/StockIndexStore';
import { isWarehouseComponent, isWarehousePart } from '../../../../core/domain/EntrepotItem';
import {
  buildUnifiedMachineNexusElements,
  rankStockItemsByMachineBom,
  resolveInstallationCounter,
} from '../../../../core/domain';
import {
  generateFunctionalTag,
  inferElementTagPrefix,
  inferSubsystemCodeFromElement,
} from '../../../../application/services/warehouse/AssetSwapService';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { useAuth } from '../../../../context/AuthContext';
import {
  isTechnicianRole,
  matchesTechnicianRecord,
  getTechnicianBadgeLabel,
} from '../../../../core/security/technicianScope';
import { SortieExterneService } from '../../../../application/services/SortieExterneService';
import { AuthorizationService } from '../../../../core/security/AuthorizationService';
import { reconcileFieldClaim } from '../../../../core/security/validationReconciliation';
import { canCloseWorkOrderWithLoto } from '../../../../domain/corrective/lotoService';
import {
  getLinkedWorkshopOrdersForIntervention,
  isWorkshopOrderActive,
  type WorkshopOrderType,
} from '../../../../domain/corrective/workshopOrderService';
import {
  getLinkedNeedRequestsForIntervention,
  isNeedRequestBlockingBtClosure,
  NEED_STATUS_LABELS,
  type MaintenancePolicyTag,
  type NeedMaterialClass,
  type NeedRequestStatus,
} from '../../../../domain/corrective/needRequestService';
import type { IMachine, IMouvement, IStockItem, ITechnician, IWarehouseItem } from '../../../../types/domain';
import type { CorrectiveInterventionItem, CorrectivePdrConsumedItem } from '../../../../types/store';
import type { BlueprintStockItemInput } from '../../../../core/domain/Blueprint';
import type { ToastState } from '../../../../hooks/useAppViewController';
import {
  normalizeIso14224Code,
  normalizeIso14224Subsystem,
  type Iso14224SubsystemCode,
} from '../../../../domain/corrective/iso14224FailureCatalog';

export type LivePieceUsedItem = CorrectivePdrConsumedItem & {
  unite?: string;
  marque?: string;
  etat_piece?: string;
};

export interface LiveInterventionFormState {
  travail_a_faire: string;
  action_realisee: string;
  intervention_nature: string;
  pdr_ref: string;
  pdr_designation: string;
  pdr_quantite: number;
  pdr_prix?: number;
  pdr_unite?: string;
  pdr_stock_actuel?: number;
  marque: string;
  etat_piece: string;
  arret_machine: boolean;
  temps_arret: string;
  pieces_utilisees: LivePieceUsedItem[];
  num_bon_saisi_par_tech: string;
  id_composant: string;
  nom_composant: string;
  id_part: string;
  nom_part: string;
  statut_composant_cloture: string;
  intervenant?: string;
  technicien_matricule?: string;
  subsystem_code?: Iso14224SubsystemCode | '';
  failure_mode_code?: string;
  failure_cause_code?: string;
  maintenance_action_code?: string;
  cause_racine?: string;
}

export type LiveWarehouseOption = IWarehouseItem & {
  id_item?: string;
  nom_composant?: string;
  nom?: string;
  designation_part?: string;
};

export type LiveRankedStockItem = BlueprintStockItemInput & {
  type?: string;
  marque?: string;
  prix?: number;
  isBomRecommended?: boolean;
  bomPriority?: 1 | 2 | 3;
  bomSourceLabel?: string;
  bomReason?: string;
};

export interface LiveShiftStatus {
  label: string;
  color: string;
}

export interface LiveNeedFormState {
  material_class: NeedMaterialClass;
  policy_tag: MaintenancePolicyTag;
  quantite: number;
  description_besoin: string;
  id_ref_pdr: string;
}

export interface LiveBonAtelierFormState {
  type_demande: WorkshopOrderType;
  quantite: number;
  description_travaux: string;
  observation: string;
  heures_atelier: number;
  cout_atelier: number;
}

export interface LiveWorkshopQuickFormState {
  categorie_flux: 'ATELIER_MECANIQUE' | 'SOUS_TRAITANCE_EXTERNE';
  nature_travail: string;
  designation_piece: string;
  fournisseur_externe: string;
  cout_bobinage: number;
  suspendBtAfterCreate: boolean;
}

export interface InterventionLiveTabProps {
  interventions?: CorrectiveInterventionItem[];
  machines?: IMachine[];
  technicians?: ITechnician[];
  activeLiveId?: string | number | null;
  setActiveLiveId?: (id: string | number | null) => void;
  onSubmitForValidation?: (
    id: string | number,
    submissionData?: Partial<CorrectiveInterventionItem> & Record<string, unknown>
  ) => unknown;
  onClotureIntervention?: (
    id: string | number,
    clotureData?: Partial<CorrectiveInterventionItem> & Record<string, unknown>,
    onAddMouvement?: ((mvt: IMouvement) => void) | null
  ) => unknown;
  onBtClosedSuccess?: (id: string | number) => void;
  onUpdateIntervention?: (
    id: string | number,
    patch?: Partial<CorrectiveInterventionItem> & Record<string, unknown>
  ) => void;
  onNavigateToTab?: (tab: string) => void;
  stockItems?: IStockItem[];
  warehouseItems?: IWarehouseItem[];
  onAddMouvement?: (mvt: IMouvement) => void;
  actionsByPanne?: Record<string, string[]>;
  travauxAFaire?: string[];
  getActionsForPanne?: (panne: string) => string[];
  onAddActionForPanne?: (panneKey: string, actionText: string) => void;
  showToast?: (msg: string, type?: ToastState['type']) => void;
}

const EMPTY_FORM_STATE: LiveInterventionFormState = {
  travail_a_faire: '',
  action_realisee: '',
  intervention_nature: '',
  pdr_ref: '',
  pdr_designation: '',
  pdr_quantite: 1,
  marque: '',
  etat_piece: 'Neuve',
  arret_machine: true,
  temps_arret: '',
  pieces_utilisees: [],
  num_bon_saisi_par_tech: '',
  id_composant: '',
  nom_composant: '',
  id_part: '',
  nom_part: '',
  statut_composant_cloture: 'En service',
  intervenant: '',
  technicien_matricule: '',
  subsystem_code: '',
  failure_mode_code: '',
  failure_cause_code: '',
  maintenance_action_code: '',
  cause_racine: '',
};

/**
 * Merges any pending single-input PDR (`pdr_ref`) with `pieces_utilisees` so a selected part
 * is never silently dropped if the user clicks Suivant/Valider without clicking "+ Ajouter".
 */
export function buildEffectivePiecesList(state: LiveInterventionFormState): LivePieceUsedItem[] {
  const baseList: LivePieceUsedItem[] = Array.isArray(state.pieces_utilisees)
    ? state.pieces_utilisees.map((item) => ({ ...item }))
    : [];
  const pendingRef = String(state.pdr_ref || '').trim();
  const pendingQty = Number(state.pdr_quantite || 0);

  if (pendingRef && pendingQty > 0) {
    const existingIdx = baseList.findIndex(
      (p) => String(p.ref || '').trim().toUpperCase() === pendingRef.toUpperCase()
    );
    if (existingIdx >= 0) {
      baseList[existingIdx] = {
        ...baseList[existingIdx],
        quantite: Number(baseList[existingIdx].quantite || 0) + pendingQty,
      };
    } else {
      baseList.push({
        ref: pendingRef,
        designation: state.pdr_designation || pendingRef,
        quantite: pendingQty,
        prix_unitaire: Number(state.pdr_prix || 0),
        unite: state.pdr_unite || 'Pièce',
        marque: state.marque || '',
        etat_piece: state.etat_piece || 'Neuve',
      });
    }
  }

  return baseList;
}

export function useInterventionLiveController({
  interventions = [],
  machines = [],
  technicians = [],
  activeLiveId,
  setActiveLiveId,
  onSubmitForValidation,
  onClotureIntervention,
  onBtClosedSuccess,
  onUpdateIntervention,
  onNavigateToTab,
  stockItems = [],
  warehouseItems = [],
  actionsByPanne = {},
  travauxAFaire = [],
  getActionsForPanne: getActionsForPanneProp,
  showToast,
}: InterventionLiveTabProps) {
  const { user } = useAuth();
  const isTechUser = isTechnicianRole(user);
  const isReadOnlyUser = AuthorizationService.isReadOnly(user);
  const canExecuteLive =
    Boolean(user) &&
    !isReadOnlyUser &&
    (AuthorizationService.hasPermission(user, 'corrective.execute') ||
      AuthorizationService.hasPermission(user, 'corrective.manage'));
  const canManageCorrective =
    Boolean(user) &&
    !isReadOnlyUser &&
    (AuthorizationService.hasPermission(user, 'corrective.manage') ||
      AuthorizationService.hasPermission(user, 'validation.approve'));
  const canCreateNeed =
    Boolean(user) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(user, 'need.create');
  const canCreateWorkshop =
    Boolean(user) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(user, 'workshop.create');
  const canCaptureBomInLive =
    Boolean(user) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(user, 'machine.update');

  const blueprints = useGmaoStore((s) => s.blueprints);
  const machineElementsLedger = useGmaoStore((s) => s.machineElementsLedger);
  const addMachineElement = useGmaoStore((s) => s.addMachineElement);
  const meterReadings = useGmaoStore((s) => s.meterReadings || []);
  const storeRawStock = useGmaoStore((s) => s.rawStock || []);
  const storeMouvements = useGmaoStore((s) => s.mouvements || []);
  const storePreventiveExecutions = useGmaoStore((s) => s.preventiveExecutions || []);
  const storeSubmitForValidation = useGmaoStore((s) => s.handleSubmitInterventionForValidation);
  const handleStartLiveIntervention = useGmaoStore((s) => s.handleStartLiveIntervention);
  const sortiesExterne = useGmaoStore((s) => s.sortiesExterne);
  const handleAddSortieExterne = useGmaoStore((s) => s.handleAddSortieExterne);
  const handleMarkSortieReturned = useGmaoStore((s) => s.handleMarkSortieReturned);
  const workshopOrders = useGmaoStore((s) => s.workshopOrders || []);
  const handleCreateWorkshopOrder = useGmaoStore((s) => s.handleCreateWorkshopOrder);
  const handleTransitionWorkshopOrderStatus = useGmaoStore(
    (s) => s.handleTransitionWorkshopOrderStatus
  );
  const needRequests = useGmaoStore((s) => s.needRequests || []);
  const handleCreateNeedRequest = useGmaoStore((s) => s.handleCreateNeedRequest);
  const handleTransitionNeedRequestStatus = useGmaoStore(
    (s) => s.handleTransitionNeedRequestStatus
  );
  const handleFastTrackNeedRequest = useGmaoStore((s) => s.handleFastTrackNeedRequest);
  const canFastTrackNeed =
    Boolean(user) &&
    !isTechUser &&
    !isReadOnlyUser &&
    (AuthorizationService.hasPermission(user, 'need.review') ||
      AuthorizationService.hasPermission(user, 'need.handoff') ||
      AuthorizationService.hasPermission(user, 'corrective.manage') ||
      AuthorizationService.hasPermission(user, 'stock.edit'));

  const activeTechnicianOptions = useMemo(() => {
    const list: Array<{ id_technician: string; nom: string; specialite: string }> = [];
    const seen = new Set<string>();
    for (const t of technicians || []) {
      if (!t || typeof t !== 'object') continue;
      const rec = t as unknown as Record<string, unknown>;
      const statut = String(rec.statut || rec.status || '').trim().toUpperCase();
      if (rec.is_active === false || rec.actif === false || statut.startsWith('ARCHIV')) continue;
      const nom = String(t.nom || t.name || '').trim();
      if (!nom || seen.has(nom.toLowerCase())) continue;
      seen.add(nom.toLowerCase());
      list.push({
        id_technician: String(t.id_technician || t.id || ''),
        nom,
        specialite: String(t.specialite || t.role || 'Maintenance'),
      });
    }
    return list;
  }, [technicians]);

  // Sync with reactive StockIndexStore for real-time stock balances
  useSyncExternalStore(stockIndexStore.subscribeAll, stockIndexStore.getGlobalVersion);

  const scopedInterventions = useMemo(() => {
    if (!isTechUser) return interventions;
    return (interventions || []).filter((i) => matchesTechnicianRecord(i, user, technicians));
  }, [interventions, isTechUser, user, technicians]);

  const activeIntervention = useMemo(() => {
    if (!activeLiveId) {
      return (
        scopedInterventions.find(
          (i) =>
            (i.statut === 'EN_COURS' || i.statut === 'BT_PLANIFIE') &&
            i.num_bt &&
            i.validation_status !== 'PENDING_VALIDATION'
        ) ||
        scopedInterventions.find(
          (i) => (i.statut === 'EN_COURS' || i.statut === 'BT_PLANIFIE') && i.num_bt
        ) ||
        null
      );
    }
    return scopedInterventions.find((i) => i.id === activeLiveId) || null;
  }, [scopedInterventions, activeLiveId]);

  const machineMap = useMemo(() => {
    const map = new Map<string, IMachine>();
    (machines || []).forEach((m) => {
      const id = m.id_machine_registered || m.id;
      if (id) map.set(String(id), m);
    });
    return map;
  }, [machines]);

  // Phase C4: Last 3 closed breakdowns on the same machine (full plant history for field diagnostics)
  const recentMachineFailures = useMemo(() => {
    const targetCode = String(activeIntervention?.code_machine || '')
      .trim()
      .toUpperCase();
    if (!targetCode) return [];
    const currentId = String(activeIntervention?.id ?? '').trim().toUpperCase();
    const currentBt = String(activeIntervention?.num_bt ?? '').trim().toUpperCase();

    return (interventions || [])
      .filter((item) => {
        if (!item) return false;
        const mCode = String(item.code_machine || '').trim().toUpperCase();
        if (mCode !== targetCode) return false;
        const itemId = String(item.id ?? '').trim().toUpperCase();
        const itemBt = String(item.num_bt ?? '').trim().toUpperCase();
        if (currentId && itemId === currentId) return false;
        if (currentBt && itemBt === currentBt) return false;
        return (
          String(item.statut || '').toUpperCase() === 'CLOTURE' ||
          String(item.action_fermee || '').toUpperCase() === 'OUI'
        );
      })
      .sort((a, b) => {
        const dateA = String(a.date_cloture || a.date_fin || a.date_demande || a.date || '');
        const dateB = String(b.date_cloture || b.date_fin || b.date_demande || b.date || '');
        return dateB.localeCompare(dateA);
      })
      .slice(0, 3);
  }, [interventions, activeIntervention]);

  // Real-time ticking chronometer (1s tick)
  const [currentTimestamp, setCurrentTimestamp] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTimestamp(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const liveWorkingTime = useMemo(() => {
    const now = new Date(currentTimestamp);
    const todayStr = now.toISOString().split('T')[0];
    const nowTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (!activeIntervention?.date_debut || !activeIntervention?.heure_debut) {
      return CorrectiveCalculationService.calculateWorkingTime(
        todayStr,
        '08:00',
        todayStr,
        nowTimeStr
      );
    }
    return CorrectiveCalculationService.calculateWorkingTime(
      activeIntervention.date_debut,
      activeIntervention.heure_debut,
      todayStr,
      nowTimeStr
    );
  }, [activeIntervention, currentTimestamp]);

  const shiftStatus = useMemo<LiveShiftStatus>(() => {
    const now = new Date(currentTimestamp);
    const currentM = now.getHours() * 60 + now.getMinutes();

    if (now.getDay() === 0) {
      return {
        label: 'Dimanche (Jour Non Ouvré) · Hors Shift',
        color: 'text-slate-500 bg-slate-100 border-slate-200',
      };
    }
    if (currentM >= 480 && currentM < 795) {
      return {
        label: 'Shift Matin (08:00 - 13:15) · Décompte Actif',
        color: 'text-emerald-800 bg-emerald-50 border-emerald-200 animate-pulse',
      };
    }
    if (currentM >= 795 && currentM < 840) {
      return {
        label: 'Pause Déjeuner (13:15 - 14:00) · 45 min Déduites Automatiquement',
        color: 'text-amber-800 bg-amber-50 border-amber-200',
      };
    }
    if (currentM >= 840 && currentM < 1020) {
      return {
        label: 'Shift Après-Midi (14:00 - 17:00) · Décompte Actif',
        color: 'text-emerald-800 bg-emerald-50 border-emerald-200 animate-pulse',
      };
    }
    return {
      label: 'Hors Shift Usine (Après 17:00) · Chronomètre Figé jusqu’à 08:00',
      color: 'text-slate-600 bg-slate-100 border-slate-200',
    };
  }, [currentTimestamp]);

  const [formState, setFormState] = useState<LiveInterventionFormState>(EMPTY_FORM_STATE);
  const [travailSearch, setTravailSearch] = useState('');
  const [showTravailSuggestions, setShowTravailSuggestions] = useState(false);
  const lastHydratedInterventionIdRef = useRef<string | null>(null);

  // Sync initial values ONLY when switching to a different active intervention ID
  // so background SSE / LAN state sync updates never wipe unsaved technician input.
  useEffect(() => {
    if (!activeIntervention) {
      lastHydratedInterventionIdRef.current = null;
      return;
    }
    const currentKey = String(activeIntervention.id ?? activeIntervention.num_bt ?? '');
    if (lastHydratedInterventionIdRef.current === currentKey) return;
    lastHydratedInterventionIdRef.current = currentKey;

    const rawPieces =
      Array.isArray(activeIntervention.pieces_utilisees) &&
      activeIntervention.pieces_utilisees.length > 0
        ? activeIntervention.pieces_utilisees
        : Array.isArray(activeIntervention.pieces_proposees) &&
            activeIntervention.pieces_proposees.length > 0
          ? activeIntervention.pieces_proposees
          : [];
    const initialPieces: LivePieceUsedItem[] = rawPieces.map((p) => ({
      ref: String(p.ref || ''),
      designation: String(p.designation || p.ref || ''),
      quantite: Number(p.quantite || 1),
      prix_unitaire: Number(p.prix_unitaire || 0),
      unite: String(p.unite || 'Pièce'),
      marque: typeof p.marque === 'string' ? p.marque : '',
      etat_piece: typeof p.etat_piece === 'string' ? p.etat_piece : 'Neuve',
    }));
    setFormState({
      travail_a_faire: String(activeIntervention.travail_a_faire || ''),
      action_realisee: String(activeIntervention.action_realisee || ''),
      intervention_nature: String(activeIntervention.intervention_nature || ''),
      pdr_ref: String(activeIntervention.pdr_ref || activeIntervention.pdr || ''),
      pdr_designation: String(activeIntervention.pdr_designation || ''),
      pdr_quantite: Number(activeIntervention.pdr_quantite || 1),
      marque: String(activeIntervention.marque || ''),
      etat_piece: String(activeIntervention.etat_piece || 'Neuve'),
      arret_machine: Boolean(activeIntervention.arret_machine),
      temps_arret: String(activeIntervention.temps_arret || ''),
      pieces_utilisees: initialPieces,
      num_bon_saisi_par_tech: String(activeIntervention.num_bon_saisi_par_tech || ''),
      id_composant: String(activeIntervention.id_composant || ''),
      nom_composant: String(activeIntervention.nom_composant || ''),
      id_part: String(activeIntervention.id_part || ''),
      nom_part: String(activeIntervention.nom_part || ''),
      statut_composant_cloture: String(activeIntervention.statut_composant_cloture || 'En service'),
      intervenant: String(activeIntervention.intervenant || ''),
      technicien_matricule: String(
        activeIntervention.technicien_matricule || activeIntervention.id_technician || ''
      ),
      subsystem_code: normalizeIso14224Subsystem(activeIntervention.subsystem_code) || '',
      failure_mode_code: normalizeIso14224Code(activeIntervention.failure_mode_code),
      failure_cause_code: normalizeIso14224Code(activeIntervention.failure_cause_code),
      maintenance_action_code: normalizeIso14224Code(activeIntervention.maintenance_action_code),
      cause_racine: String(activeIntervention.cause_racine || ''),
    });
    setTravailSearch(String(activeIntervention.travail_a_faire || ''));
  }, [activeIntervention]);

  // Linked Workshop / External Orders & Need Requests
  const linkedWorkshopOrders = useMemo(() => {
    if (!activeIntervention) return [];
    return SortieExterneService.getLinkedOrdersForBt(activeIntervention, sortiesExterne);
  }, [activeIntervention, sortiesExterne]);

  const linkedInternalWorkshopOrders = useMemo(() => {
    if (!activeIntervention) return [];
    return getLinkedWorkshopOrdersForIntervention(activeIntervention, workshopOrders);
  }, [activeIntervention, workshopOrders]);

  const openWorkshopOrders = useMemo(() => {
    const extOpen = linkedWorkshopOrders.filter((o) =>
      SortieExterneService.isWorkshopOrderOpen(o.etat)
    );
    const intOpen = linkedInternalWorkshopOrders.filter((o) => isWorkshopOrderActive(o.statut));
    return [...intOpen, ...extOpen];
  }, [linkedWorkshopOrders, linkedInternalWorkshopOrders]);

  const linkedNeedRequests = useMemo(() => {
    if (!activeIntervention) return [];
    return getLinkedNeedRequestsForIntervention(activeIntervention, needRequests);
  }, [activeIntervention, needRequests]);

  const blockingNeedRequests = useMemo(() => {
    return linkedNeedRequests.filter((req) => isNeedRequestBlockingBtClosure(req));
  }, [linkedNeedRequests]);

  const [showNeedRequestForm, setShowNeedRequestForm] = useState(false);
  const [needForm, setNeedForm] = useState<LiveNeedFormState>({
    material_class: 'PDR',
    policy_tag: 'REPLACING',
    quantite: 1,
    description_besoin: '',
    id_ref_pdr: '',
  });

  const handleEmitNeedRequest = () => {
    if (!activeIntervention) return;
    const desc = String(needForm.description_besoin || '').trim();
    if (!desc) {
      showToast?.('Veuillez décrire le besoin matière / pièce avant de soumettre.', 'warning');
      return;
    }
    const created = handleCreateNeedRequest({
      id_machine: String(activeIntervention.code_machine || activeIntervention.machine || '').trim(),
      id_bt: String(activeIntervention.num_bt || activeIntervention.id || '').trim(),
      id_di: activeIntervention.id_di ? String(activeIntervention.id_di) : null,
      id_technicien_demandeur:
        user?.personnelId || user?.code || user?.id || activeIntervention.technicien_matricule || 'TECH',
      nom_technicien_demandeur: user?.name || activeIntervention.intervenant || 'Technicien',
      material_class: needForm.material_class,
      policy_tags_snapshot: [needForm.policy_tag],
      id_ref_pdr: needForm.id_ref_pdr.trim() || formState.pdr_ref || null,
      designation_pdr: formState.pdr_designation || null,
      id_part: formState.id_part || activeIntervention.id_part || null,
      nom_part: String(formState.nom_part || activeIntervention.nom_part || '') || null,
      id_composant: formState.id_composant || activeIntervention.id_composant || null,
      nom_composant:
        String(formState.nom_composant || activeIntervention.nom_composant || '') || null,
      quantite: Math.max(1, Number(needForm.quantite) || 1),
      description_besoin: desc,
    });

    if (created) {
      setNeedForm({
        material_class: 'PDR',
        policy_tag: 'REPLACING',
        quantite: 1,
        description_besoin: '',
        id_ref_pdr: '',
      });
      setShowNeedRequestForm(false);
      showToast?.(
        `Demande de besoin ${created.code_demande} créée (DEMANDE_TECH · Canal en attente d'arbitrage responsable). Le BT reste en attente.`,
        'success'
      );
    }
  };

  const handleNeedFieldHandoff = (needId: string, nextStatus: NeedRequestStatus) => {
    const res = handleTransitionNeedRequestStatus(needId, nextStatus, {
      actorRole: user?.role || (isTechUser ? 'TECHNICIEN' : 'ADMIN'),
      isTechnician: isTechUser,
      actorId: user?.id || user?.code || 'tech',
      actorName: user?.name || activeIntervention?.intervenant || 'Technicien',
    });
    if (!res.valid) {
      showToast?.(res.reason || 'Transition refusée.', 'warning');
      return;
    }
    showToast?.(
      `Besoin ${res.needRequest?.code_demande || needId} mis à jour : ${
        NEED_STATUS_LABELS[nextStatus] || nextStatus
      }.`,
      'success'
    );
  };

  const handleFastTrackLinkedNeed = (needId: string, closeFieldImmediately = false) => {
    const res = handleFastTrackNeedRequest(needId, {
      closeFieldImmediately,
      actorRole: user?.role || (isTechUser ? 'TECHNICIEN' : 'ADMIN'),
      isTechnician: isTechUser,
      actorId: user?.id || user?.code || 'admin',
      actorName: user?.name || 'Responsable',
    });
    if (!res.valid) {
      showToast?.(res.reason || 'Remise express refusée.', 'warning');
      return;
    }
    showToast?.(
      `Remise Express Stock validée pour ${res.needRequest?.code_demande || needId} (${
        NEED_STATUS_LABELS[res.needRequest?.statut || 'REMIS_TECHNICIEN']
      }).`,
      'success'
    );
  };

  const [showBonAtelierMecaniqueForm, setShowBonAtelierMecaniqueForm] = useState(false);
  const [bonAtelierForm, setBonAtelierForm] = useState<LiveBonAtelierFormState>({
    type_demande: 'REALISATION',
    quantite: 1,
    description_travaux: '',
    observation: '',
    heures_atelier: 0,
    cout_atelier: 0,
  });

  const handleEmitBonAtelierMecanique = () => {
    if (!activeIntervention) return;
    const desc = String(bonAtelierForm.description_travaux || '').trim();
    if (!desc) {
      showToast?.(
        'Veuillez saisir la description des travaux pour l’Atelier Fabrication Mécanique.',
        'warning'
      );
      return;
    }
    const heuresVal = Number(bonAtelierForm.heures_atelier || 0);
    const coutVal = Number(bonAtelierForm.cout_atelier || 0);
    const created = handleCreateWorkshopOrder({
      type_demande: bonAtelierForm.type_demande,
      id_machine: String(activeIntervention.code_machine || activeIntervention.machine || '').trim(),
      id_bt: String(activeIntervention.num_bt || activeIntervention.id || '').trim(),
      id_di: activeIntervention.id_di ? String(activeIntervention.id_di) : null,
      id_composant: formState.id_composant || activeIntervention.id_composant || null,
      id_part: formState.id_part || activeIntervention.id_part || null,
      quantite: Math.max(1, Number(bonAtelierForm.quantite) || 1),
      description_travaux: desc,
      observation: String(bonAtelierForm.observation || '').trim() || undefined,
      ...(heuresVal > 0 ? { heures_atelier: heuresVal } : {}),
      ...(coutVal > 0 ? { cout_atelier: coutVal } : {}),
      emetteur_section: 'SM',
      emetteur_user_id: user?.id || user?.code || 'SM',
      emetteur_name: user?.name || activeIntervention.intervenant || 'Section Maintenance',
      destinataire: 'Atelier Fabrication Mécanique',
    });

    if (created) {
      setFormState((prev) => ({
        ...prev,
        intervention_nature: 'ATELIER',
        action_realisee:
          prev.action_realisee ||
          `Bon Atelier ${created.code_bon} (${created.type_demande}) : ${desc}`,
        travail_a_faire:
          prev.travail_a_faire ||
          `Bon Atelier ${created.code_bon} (${created.type_demande}) : ${desc}`,
      }));
      setBonAtelierForm({
        type_demande: 'REALISATION',
        quantite: 1,
        description_travaux: '',
        observation: '',
        heures_atelier: 0,
        cout_atelier: 0,
      });
      setShowBonAtelierMecaniqueForm(false);
      showToast?.(
        `Bon Atelier Mécanique ${created.code_bon} émis. Le BT ${
          activeIntervention.num_bt || activeIntervention.id
        } est placé en attente atelier (non clôturé).`,
        'success'
      );
    }
  };

  const [showQuickWorkshopForm, setShowQuickWorkshopForm] = useState(false);
  const [workshopQuickForm, setWorkshopQuickForm] = useState<LiveWorkshopQuickFormState>({
    categorie_flux: 'SOUS_TRAITANCE_EXTERNE',
    nature_travail: 'Bobinage complet',
    designation_piece: '',
    fournisseur_externe: 'Atelier Bobinage Externe',
    cout_bobinage: 0,
    suspendBtAfterCreate: true,
  });

  const handleQuickCreateWorkshopOrder = () => {
    if (!activeIntervention) return;
    const isAtelier = workshopQuickForm.categorie_flux === 'ATELIER_MECANIQUE';
    const pieceName =
      String(workshopQuickForm.designation_piece || '').trim() ||
      formState.nom_composant ||
      formState.nom_part ||
      `Organe ${activeIntervention.code_machine}`;
    const created = handleAddSortieExterne({
      categorie_flux: workshopQuickForm.categorie_flux,
      code_machine: activeIntervention.code_machine,
      id_corrective: activeIntervention.num_bt || activeIntervention.id,
      designation_moteur: pieceName,
      nature_travail: workshopQuickForm.nature_travail,
      type_probleme: workshopQuickForm.nature_travail,
      fournisseur_externe:
        String(workshopQuickForm.fournisseur_externe || '').trim() ||
        (isAtelier ? 'Atelier Mécanique Interne' : 'Sous-traitant Externe'),
      cout_bobinage: Number(workshopQuickForm.cout_bobinage || 0),
      id_composant: formState.id_composant || '',
      id_part: formState.id_part || '',
      etat: isAtelier ? 'En cours atelier' : 'En réparation externe',
      observations:
        formState.action_realisee ||
        formState.travail_a_faire ||
        activeIntervention.anomalie ||
        '',
    });

    setFormState((prev) => ({
      ...prev,
      intervention_nature: 'ATELIER',
      action_realisee:
        prev.action_realisee ||
        `${workshopQuickForm.nature_travail} (${created.code}) — ${pieceName}`,
      travail_a_faire:
        prev.travail_a_faire ||
        `${workshopQuickForm.nature_travail} (${created.code}) — ${pieceName}`,
    }));

    if (workshopQuickForm.suspendBtAfterCreate && typeof onUpdateIntervention === 'function') {
      onUpdateIntervention(activeIntervention.id, {
        ...formState,
        subsystem_code: formState.subsystem_code || undefined,
        failure_mode_code: formState.failure_mode_code || undefined,
        failure_cause_code: formState.failure_cause_code || undefined,
        maintenance_action_code: formState.maintenance_action_code || undefined,
        intervention_nature: 'ATELIER',
        id_sortie_atelier: String(created.id),
        code_sortie_atelier: created.code,
        cout_atelier: Number(workshopQuickForm.cout_bobinage || 0),
        nature_travail_atelier: workshopQuickForm.nature_travail,
        prestataire_atelier: created.fournisseur_externe,
        statut: 'EN_ATTENTE_PDR',
      });
      setActiveLiveId?.(null);
      showToast?.(
        `Bon ${created.code} créé et BT ${activeIntervention.num_bt || activeIntervention.id} suspendu en attente de fin d'atelier (EN_ATTENTE_PDR).`,
        'info'
      );
      onNavigateToTab?.('corrective_bt');
      return;
    }

    setShowQuickWorkshopForm(false);
    showToast?.(
      `Bon ${created.code} lié au BT ${activeIntervention.num_bt || activeIntervention.id}.`,
      'success'
    );
  };

  // Machine components & structural parts from Entrepôt
  const machineComponents = useMemo(() => {
    if (!activeIntervention?.code_machine || !Array.isArray(warehouseItems)) return [];
    const code = String(activeIntervention.code_machine).trim().toUpperCase();
    return warehouseItems.filter((w) => {
      const wMach = String(w.id_machine_registered || w.id_machine || w.machine_id || '')
        .trim()
        .toUpperCase();
      return (wMach === code || wMach.includes(code)) && isWarehouseComponent(w);
    });
  }, [activeIntervention?.code_machine, warehouseItems]);

  const machineParts = useMemo(() => {
    if (!activeIntervention?.code_machine || !Array.isArray(warehouseItems)) return [];
    const code = String(activeIntervention.code_machine).trim().toUpperCase();
    return warehouseItems.filter((w) => {
      const wMach = String(w.id_machine_registered || w.id_machine || w.machine_id || '')
        .trim()
        .toUpperCase();
      return (wMach === code || wMach.includes(code)) && isWarehousePart(w);
    });
  }, [activeIntervention?.code_machine, warehouseItems]);

  const filteredSuggestions = useMemo(() => {
    if (!travailSearch) return (travauxAFaire || []).slice(0, 15);
    const term = travailSearch.toLowerCase();
    return (travauxAFaire || [])
      .filter((item) => String(item).toLowerCase().includes(term))
      .slice(0, 20);
  }, [travailSearch, travauxAFaire]);

  const smartAnomalyActions = useMemo(() => {
    if (!activeIntervention?.anomalie) return [];
    if (typeof getActionsForPanneProp === 'function') {
      return getActionsForPanneProp(activeIntervention.anomalie);
    }
    const anom = String(activeIntervention.anomalie);
    if (actionsByPanne[anom]) return actionsByPanne[anom];
    const withUnder = anom.replace(/\s+/g, '_');
    if (actionsByPanne[withUnder]) return actionsByPanne[withUnder];
    const withSpace = anom.replace(/_/g, ' ');
    if (actionsByPanne[withSpace]) return actionsByPanne[withSpace];
    const lower = anom.toLowerCase().replace(/_/g, ' ').trim();
    for (const [key, acts] of Object.entries(actionsByPanne)) {
      if (key.toLowerCase().replace(/_/g, ' ').trim() === lower) {
        return acts;
      }
    }
    for (const [key, acts] of Object.entries(actionsByPanne)) {
      const normKey = key.toLowerCase().replace(/_/g, ' ').trim();
      if (normKey.includes(lower) || lower.includes(normKey)) {
        return acts;
      }
    }
    return [];
  }, [activeIntervention, actionsByPanne, getActionsForPanneProp]);

  // BOM-Ranked Stock Items for PDR lookup (enriched with real-time StockCalculationService balances)
  const [pdrSearch, setPdrSearch] = useState('');
  const [showPdrList, setShowPdrList] = useState(false);

  const enrichedStockItems = useMemo(() => {
    const baseItems =
      Array.isArray(stockItems) && stockItems.length > 0 ? stockItems : storeRawStock;
    return (baseItems || []).map((item) => {
      if (item.stockActuel !== undefined && item.stockActuel !== null) {
        return item;
      }
      if (item.stock_actuel !== undefined && item.stock_actuel !== null) {
        return { ...item, stockActuel: Number(item.stock_actuel) };
      }
      const computed = StockCalculationService.calculateStockActuel(item, storeMouvements);
      return {
        ...item,
        stockActuel: computed,
        stock_actuel: computed,
      };
    });
  }, [stockItems, storeRawStock, storeMouvements]);

  const rankedMachineStockItems = useMemo(() => {
    return rankStockItemsByMachineBom(
      activeIntervention?.code_machine,
      enrichedStockItems,
      machines,
      blueprints,
      formState.id_composant || formState.nom_composant || formState.id_part || formState.nom_part,
      undefined,
      machineElementsLedger
    );
  }, [
    activeIntervention?.code_machine,
    enrichedStockItems,
    machines,
    blueprints,
    formState.id_composant,
    formState.nom_composant,
    formState.id_part,
    formState.nom_part,
    machineElementsLedger,
  ]);

  const matchedStockItems = useMemo(() => {
    if (!pdrSearch.trim()) return rankedMachineStockItems.slice(0, 12);
    const term = pdrSearch.toLowerCase().trim();
    return rankedMachineStockItems
      .filter(
        (s) =>
          String(s.ref || s.code_article || '').toLowerCase().includes(term) ||
          String(s.designation || s.nom || '').toLowerCase().includes(term) ||
          String(s.type || s.famille || '').toLowerCase().includes(term) ||
          String(s.marque || '').toLowerCase().includes(term)
      )
      .slice(0, 15);
  }, [rankedMachineStockItems, pdrSearch]);

  const handleSelectPdr = (item: LiveRankedStockItem) => {
    const stockQty = Number(item.stockActuel ?? item.stock_actuel ?? item.quantite ?? 0);
    setFormState((prev) => ({
      ...prev,
      pdr_ref: String(item.ref || item.code_article || ''),
      pdr_designation: String(item.designation || item.nom || ''),
      pdr_prix: Number(item.prix || item.prix_unitaire || 0),
      pdr_unite: String(item.unite || 'Pièce'),
      pdr_stock_actuel: stockQty,
      marque: String(item.marque || prev.marque || 'Origine'),
    }));
    setPdrSearch(
      `${item.ref || item.code_article || ''} - ${item.designation || item.nom || ''}`
    );
    setShowPdrList(false);
  };

  const handleAddPieceToList = () => {
    const ref = String(formState.pdr_ref || '').trim();
    const qty = Number(formState.pdr_quantite || 0);
    if (!ref || !(qty > 0)) {
      showToast?.('Veuillez sélectionner un article PDR et une quantité valide.', 'warning');
      return;
    }

    const matchedArticle = enrichedStockItems.find(
      (s) => String(s.ref || s.code_article || '').trim().toUpperCase() === ref.toUpperCase()
    );
    const availableStock =
      matchedArticle !== undefined
        ? Number(matchedArticle.stockActuel ?? matchedArticle.stock_actuel ?? matchedArticle.quantite ?? 0)
        : formState.pdr_stock_actuel !== undefined
        ? Number(formState.pdr_stock_actuel)
        : null;

    const currentList = Array.isArray(formState.pieces_utilisees) ? formState.pieces_utilisees : [];
    const existingItem = currentList.find(
      (p) => String(p.ref || '').trim().toUpperCase() === ref.toUpperCase()
    );
    const cumulativeQty = Number(existingItem?.quantite || 0) + qty;

    if (availableStock !== null && Number.isFinite(availableStock) && cumulativeQty > availableStock) {
      showToast?.(
        `Stock magasin insuffisant pour ${ref} : quantité cumulée demandée (${cumulativeQty}) > stock disponible (${availableStock}).`,
        'warning'
      );
      return;
    }

    setFormState((prev) => {
      const nextList = Array.isArray(prev.pieces_utilisees) ? [...prev.pieces_utilisees] : [];
      const existingIdx = nextList.findIndex(
        (p) => String(p.ref || '').toUpperCase() === ref.toUpperCase()
      );
      if (existingIdx >= 0) {
        nextList[existingIdx] = {
          ...nextList[existingIdx],
          quantite: Number(nextList[existingIdx].quantite || 0) + qty,
        };
      } else {
        nextList.push({
          ref,
          designation: prev.pdr_designation || matchedArticle?.designation || ref,
          quantite: qty,
          prix_unitaire: Number(prev.pdr_prix || matchedArticle?.prixUnitaire || matchedArticle?.prix || 0),
          unite: prev.pdr_unite || matchedArticle?.unite || 'Pièce',
          marque: prev.marque || '',
          etat_piece: prev.etat_piece || 'Neuve',
        });
      }
      return {
        ...prev,
        pieces_utilisees: nextList,
        pdr_ref: '',
        pdr_designation: '',
        pdr_quantite: 1,
        pdr_stock_actuel: undefined,
      };
    });
    setPdrSearch('');
  };

  const handleRemovePieceFromList = (refToRemove: string) => {
    setFormState((prev) => ({
      ...prev,
      pieces_utilisees: (prev.pieces_utilisees || []).filter(
        (p: LivePieceUsedItem) =>
          String(p.ref || '').toUpperCase() !== String(refToRemove || '').toUpperCase()
      ),
    }));
  };

  // Wave 3 (IEC 81346): Active machine BOM index for explicit Bottom-Up BOM Capture
  const activeMachineBomElements = useMemo(() => {
    const machCode = String(activeIntervention?.code_machine || '').trim();
    if (!machCode) return [];
    return buildUnifiedMachineNexusElements(machCode, machineElementsLedger, warehouseItems);
  }, [activeIntervention?.code_machine, machineElementsLedger, warehouseItems]);

  const activeMachineBomRefs = useMemo(() => {
    const set = new Set<string>();
    for (const el of activeMachineBomElements) {
      const r = String(el?.ref_element || el?.ref || '').trim().toUpperCase();
      if (r) set.add(r);
    }
    return set;
  }, [activeMachineBomElements]);

  const handleCapturePdrToBom = (piece: {
    ref: string;
    designation?: string;
    quantite?: number;
    unite?: string;
    subsystem_code?: Iso14224SubsystemCode | '';
  }): boolean => {
    if (!activeIntervention || !canCaptureBomInLive) {
      showToast?.(
        'Action non autorisée : vous ne disposez pas de la permission de mise à jour du BOM machine.',
        'error'
      );
      return false;
    }
    const machineCode = String(activeIntervention.code_machine || '').trim();
    const cleanRef = String(piece?.ref || '').trim();
    if (!machineCode || !cleanRef) {
      showToast?.('Référence PDR ou machine cible invalide.', 'warning');
      return false;
    }
    if (activeMachineBomRefs.has(cleanRef.toUpperCase())) {
      showToast?.(
        `L'article ${cleanRef} est déjà présent dans le BOM Nexus de ${machineCode}.`,
        'info'
      );
      return false;
    }

    const chosenSubsys: Iso14224SubsystemCode =
      normalizeIso14224Subsystem(piece.subsystem_code) ||
      normalizeIso14224Subsystem(formState.subsystem_code) ||
      inferSubsystemCodeFromElement({
        ref_element: cleanRef,
        designation: piece.designation,
        element_type: 'PDR',
      });

    const existingTags: string[] = [];
    for (const el of machineElementsLedger || []) {
      if (el?.functional_tag) existingTags.push(String(el.functional_tag));
    }
    for (const w of warehouseItems || []) {
      if (w?.functional_tag) existingTags.push(String(w.functional_tag));
    }

    const generatedTag = generateFunctionalTag(
      machineCode,
      chosenSubsys,
      inferElementTagPrefix({
        ref_element: cleanRef,
        designation: piece.designation,
        element_type: 'PDR',
      }),
      existingTags
    );

    const today = new Date().toISOString().split('T')[0];
    const targetMachine = machineMap.get(machineCode);
    const installCounter = resolveInstallationCounter(targetMachine, meterReadings, today);
    const parentKey = String(formState.id_composant || formState.id_part || '').trim();

    addMachineElement({
      id_machine_registered: machineCode,
      element_type: 'PDR',
      ref_element: cleanRef,
      designation: String(piece.designation || cleanRef).trim(),
      qte_montee: Math.max(1, Number(piece.quantite) || 1),
      unite: String(piece.unite || 'U').trim() || 'U',
      criticalite: 'MAJEURE',
      duree_vie_estimee_heures: 5000,
      heures_actuelles: 0,
      ...(installCounter !== undefined ? { compteur_installation: installCounter } : {}),
      date_installation: today,
      subsystem_code: chosenSubsys,
      functional_tag: generatedTag,
      emplacement_machine: generatedTag,
      parent_component_key: parentKey,
      technicien: getTechnicianBadgeLabel(user, technicians),
      statut: 'OPERATIONNEL',
      remarques: `Capture Bottom-Up BT ${activeIntervention.num_bt || activeIntervention.id}`,
    });

    showToast?.(
      `PDR ${cleanRef} ajoutée au BOM Nexus de ${machineCode} (${chosenSubsys} · ${generatedTag}).`,
      'success'
    );
    return true;
  };

  const executeClotureOrSubmit = (overridePatch?: Partial<LiveInterventionFormState>): boolean => {
    if (!activeIntervention) {
      showToast?.('Aucune intervention active sélectionnée', 'warning');
      return false;
    }

    if (!canExecuteLive) {
      showToast?.(
        'Action non autorisée : vous ne disposez pas de la permission d’exécution corrective.',
        'error'
      );
      return false;
    }

    const effectiveForm: LiveInterventionFormState = overridePatch
      ? { ...formState, ...overridePatch }
      : formState;

    const effectivePieces = buildEffectivePiecesList(effectiveForm);
    const selectedNature = String(effectiveForm.intervention_nature || '').trim().toUpperCase();

    if (selectedNature === 'REPLACE' && effectivePieces.length === 0) {
      showToast?.(
        'Nature « Remplacement PDR » sélectionnée sans pièce déclarée : veuillez ajouter la pièce remplacée ou choisir une nature sans PDR (Réparation, Nettoyage, Réglage...).',
        'warning'
      );
      return false;
    }

    const primaryPiece = effectivePieces.length === 1 ? effectivePieces[0] : null;
    const selectedTechName = String(
      effectiveForm.intervenant || activeIntervention.intervenant || ''
    ).trim();
    const matchedTechObj = activeTechnicianOptions.find(
      (t) => t.nom.toLowerCase() === selectedTechName.toLowerCase()
    );
    const resolvedMatricule =
      matchedTechObj?.id_technician ||
      effectiveForm.technicien_matricule ||
      activeIntervention.technicien_matricule ||
      '';

    const cleanSubsystem = normalizeIso14224Subsystem(effectiveForm.subsystem_code);
    const cleanMode = normalizeIso14224Code(effectiveForm.failure_mode_code);
    const cleanCause = normalizeIso14224Code(effectiveForm.failure_cause_code);
    const cleanAction = normalizeIso14224Code(effectiveForm.maintenance_action_code);

    const normalizedFormState = {
      ...effectiveForm,
      subsystem_code: cleanSubsystem,
      failure_mode_code: cleanMode || undefined,
      failure_cause_code: cleanCause || undefined,
      maintenance_action_code: cleanAction || undefined,
      ...(selectedNature ? { intervention_nature: selectedNature } : {}),
      ...(selectedTechName ? { intervenant: selectedTechName } : {}),
      ...(resolvedMatricule
        ? { technicien_matricule: resolvedMatricule, id_technician: resolvedMatricule }
        : {}),
      pieces_utilisees: effectivePieces,
      pdr_ref: primaryPiece ? primaryPiece.ref : effectiveForm.pdr_ref,
      pdr_designation: primaryPiece ? primaryPiece.designation : effectiveForm.pdr_designation,
      pdr_quantite: primaryPiece ? primaryPiece.quantite : effectiveForm.pdr_quantite,
      pdr_prix: primaryPiece ? primaryPiece.prix_unitaire : effectiveForm.pdr_prix,
    };

    const now = new Date();
    const dateFin = now.toISOString().split('T')[0];
    const heureFin = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const targetMachine = machineMap.get(String(activeIntervention.code_machine || ''));
    const machineZone =
      targetMachine?.id_zone_default ||
      targetMachine?.id_zone ||
      activeIntervention.zone ||
      'Atelier';
    const machineDesignation =
      targetMachine?.designation || activeIntervention.code_machine;
    const sessionActorRole = String(user?.role || (isTechUser ? 'TECHNICIEN' : 'ADMIN'))
      .trim()
      .toUpperCase();

    // 1. TECHNICIAN PATH: Submit field claim for validation WITHOUT closing or deducting stock
    if (isTechUser) {
      const submitFn = onSubmitForValidation || storeSubmitForValidation;
      if (typeof submitFn === 'function') {
        const submittedResult = submitFn(activeIntervention.id, {
          ...normalizedFormState,
          actorRole: sessionActorRole,
          isTechnician: true,
          pieces_proposees: effectivePieces,
          num_bon_saisi_par_tech: normalizedFormState.num_bon_saisi_par_tech,
          zone: machineZone,
          machine_designation: machineDesignation,
          date_fin_proposee: dateFin,
          heure_fin_proposee: heureFin,
          temps_intervention_propose: liveWorkingTime.formatted,
          temps_intervention_mins_propose: liveWorkingTime.minutes,
          submitted_by_id: user?.personnelId || user?.code || user?.id || '',
          submitted_by_name: getTechnicianBadgeLabel(user, technicians),
          submitted_at: now.toISOString(),
        });

        if (submittedResult === null) {
          showToast?.(
            'Soumission refusée : vérifiez le travail réalisé ou le statut du Bon de Travail.',
            'warning'
          );
          return false;
        }
      } else if (typeof onUpdateIntervention === 'function') {
        onUpdateIntervention(activeIntervention.id, {
          ...normalizedFormState,
          actorRole: sessionActorRole,
          isTechnician: true,
          pieces_proposees: effectivePieces,
          pieces_claimed: effectivePieces,
          pieces_utilisees: [],
          pdr_ref: '',
          pdr_quantite: 0,
          num_bon_saisi_par_tech: normalizedFormState.num_bon_saisi_par_tech,
          date_fin_proposee: dateFin,
          heure_fin_proposee: heureFin,
          temps_intervention_propose: liveWorkingTime.formatted,
          temps_intervention_mins_propose: liveWorkingTime.minutes,
          validation_status: 'PENDING_VALIDATION',
          validation_note: '',
          stock_deducted: false,
          submitted_by_id: user?.personnelId || user?.code || user?.id || '',
          submitted_by_name: getTechnicianBadgeLabel(user, technicians),
          submitted_at: now.toISOString(),
          action_fermee: 'NON',
          statut: 'EN_COURS',
        });
      }

      showToast?.(
        `Déclaration BT ${activeIntervention.num_bt || activeIntervention.code_machine} soumise pour validation responsable (aucun déstockage immédiat)`,
        'info'
      );

      setActiveLiveId?.(null);
      onNavigateToTab?.('corrective_bt');
      return true;
    }

    // 2. ADMIN / SUPERVISOR PATH: Direct approved closure & single stock deduction
    if (!canManageCorrective) {
      showToast?.(
        'Action non autorisée : rôle superviseur ou administrateur requis pour clôturer directement un Bon de Travail.',
        'error'
      );
      return false;
    }

    const isPendingMakerChecker = activeIntervention.validation_status === 'PENDING_VALIDATION';
    if (isPendingMakerChecker) {
      const reconciliation = reconcileFieldClaim({
        claimType: 'CORRECTIVE',
        claimId: String(activeIntervention.id),
        numBonSaisi: normalizedFormState.num_bon_saisi_par_tech || activeIntervention.num_bon_saisi_par_tech,
        proposedSpares: effectivePieces,
        stockItems: enrichedStockItems,
        mouvements: storeMouvements,
        correctiveInterventions: interventions,
        preventiveExecutions: storePreventiveExecutions,
      });
      const hasDuplicateOrCandidateMatch =
        Boolean(reconciliation.exactMovementMatch) ||
        reconciliation.candidateStoreMovements.length > 0 ||
        reconciliation.alerts.some(
          (a) => a.code === 'DUPLICATE_BON' || a.code === 'CANDIDATE_STORE_BON_MATCH'
        );
      if (reconciliation.hasCritical || hasDuplicateOrCandidateMatch) {
        showToast?.(
          'Ce BT est en attente de validation Maker-Checker avec une alerte de réconciliation stock (double sortie ou rupture). Veuillez l’arbitrer depuis l’onglet Bons de Travail (BT).',
          'warning'
        );
        onNavigateToTab?.('corrective_bt');
        return false;
      }
    }

    if (openWorkshopOrders.length > 0) {
      const openCodes = openWorkshopOrders
        .map((o) => ('code_bon' in o ? o.code_bon : o.code))
        .join(', ');
      showToast?.(
        `Clôture bloquée : le Bon d'Atelier / Externe [${openCodes}] est encore en cours. Réceptionnez le bon (Retourné OK) ou suspendez le BT en attente (EN_ATTENTE_PDR).`,
        'warning'
      );
      return false;
    }

    if (blockingNeedRequests.length > 0) {
      const openNeeds = blockingNeedRequests
        .map((r) => `${r.code_demande} (${r.statut})`)
        .join(', ');
      showToast?.(
        `Clôture bloquée : la Demande de Besoin [${openNeeds}] n'a pas encore atteint la clôture terrain (POSE_ESSAI ➔ CLOTURE_FIELD).`,
        'warning'
      );
      return false;
    }

    const lotoCloseCheck = canCloseWorkOrderWithLoto(activeIntervention);
    if (!lotoCloseCheck.valid) {
      showToast?.(
        lotoCloseCheck.reason ||
          'Clôture bloquée : le permis de consignation LOTO doit être déconsigné (DECONSIGNE) avant clôture.',
        'warning'
      );
      return false;
    }

    if (effectivePieces.length > 0 && enrichedStockItems.length > 0) {
      for (const piece of effectivePieces) {
        const pieceRef = String(piece.ref || '').trim().toUpperCase();
        const reqQty = Number(piece.quantite || 0);
        if (!pieceRef || !(reqQty > 0)) continue;
        const stockArticle = enrichedStockItems.find(
          (s) => String(s.ref || s.code_article || '').trim().toUpperCase() === pieceRef
        );
        if (stockArticle) {
          const avail = Number(
            stockArticle.stockActuel ?? stockArticle.stock_actuel ?? stockArticle.quantite ?? 0
          );
          if (Number.isFinite(avail) && reqQty > avail) {
            showToast?.(
              `Clôture bloquée : stock magasin insuffisant pour ${piece.ref} (demandé: ${reqQty}, disponible: ${avail}).`,
              'error'
            );
            return false;
          }
        }
      }
    }

    const effectiveDateFin = isPendingMakerChecker
      ? activeIntervention.date_fin_proposee || dateFin
      : dateFin;
    const effectiveHeureFin = isPendingMakerChecker
      ? activeIntervention.heure_fin_proposee || heureFin
      : heureFin;

    const closedResult =
      typeof onClotureIntervention === 'function'
        ? onClotureIntervention(activeIntervention.id, {
            ...normalizedFormState,
            actorRole: sessionActorRole,
            isTechnician: isTechUser,
            zone: machineZone,
            machine_designation: machineDesignation,
            date_fin: effectiveDateFin,
            heure_fin: effectiveHeureFin,
            temps_intervention_calc: liveWorkingTime.formatted,
            temps_intervention_mins: liveWorkingTime.minutes,
            temps_minutes: liveWorkingTime.minutes,
            validation_status: 'APPROVED',
            validated_by_id: user?.id || user?.code || 'admin',
            validated_by_name: user?.name || 'Administrateur',
            validated_at: now.toISOString(),
            statut: 'CLOTURE',
            action_fermee: 'OUI',
          })
        : null;

    if (closedResult === null) {
      showToast?.(
        'Clôture refusée : vérifiez la disponibilité du stock PDR, le travail réalisé, le permis LOTO ou les bons atelier liés.',
        'error'
      );
      return false;
    }

    showToast?.(
      `Intervention ${activeIntervention.num_bt || activeIntervention.code_machine} validée et clôturée (${liveWorkingTime.formatted} ouvré)`,
      'success'
    );

    onBtClosedSuccess?.(activeIntervention.id);
    setActiveLiveId?.(null);
    onNavigateToTab?.('corrective_cloture');
    return true;
  };

  const handleClotureSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    executeClotureOrSubmit();
  };

  /**
   * Phase C4: 1-click "Clôture Express" for minor faults requiring 0 PDR.
   * Strictly reuses `executeClotureOrSubmit` so ALL LOTO, FSM, open workshop order,
   * blocking NeedRequest, and Maker-Checker invariants remain enforced.
   */
  const handleQuickMinorClosure = (actionText: string): boolean => {
    const cleanAction = String(actionText || '').trim();
    if (!cleanAction) {
      showToast?.('Sélectionnez ou saisissez une action mineure avant la clôture express.', 'warning');
      return false;
    }
    const minorPatch: Partial<LiveInterventionFormState> = {
      action_realisee: cleanAction,
      travail_a_faire: cleanAction,
      intervention_nature: 'REGLAGE',
      pieces_utilisees: [],
      pdr_ref: '',
      pdr_designation: '',
      pdr_quantite: 0,
      pdr_prix: 0,
    };
    setFormState((prev) => ({ ...prev, ...minorPatch }));
    return executeClotureOrSubmit(minorPatch);
  };

  const actorName = getTechnicianBadgeLabel(user, technicians);
  const actorRole = String(user?.role || (isTechUser ? 'TECHNICIEN' : 'ADMIN'))
    .trim()
    .toUpperCase();

  return {
    user,
    isTechUser,
    isReadOnlyUser,
    canExecuteLive,
    canManageCorrective,
    canCreateNeed,
    canCreateWorkshop,
    canFastTrackNeed,
    activeTechnicianOptions,
    actorName,
    actorRole,
    activeIntervention,
    recentMachineFailures,
    liveWorkingTime,
    shiftStatus,
    formState,
    setFormState,
    travailSearch,
    setTravailSearch,
    showTravailSuggestions,
    setShowTravailSuggestions,
    filteredSuggestions,
    smartAnomalyActions,
    pdrSearch,
    setPdrSearch,
    showPdrList,
    setShowPdrList,
    rankedMachineStockItems,
    matchedStockItems,
    handleSelectPdr,
    handleAddPieceToList,
    handleRemovePieceFromList,
    canCaptureBomInLive,
    activeMachineBomRefs,
    handleCapturePdrToBom,
    machineComponents,
    machineParts,
    linkedWorkshopOrders,
    linkedInternalWorkshopOrders,
    openWorkshopOrders,
    linkedNeedRequests,
    blockingNeedRequests,
    showNeedRequestForm,
    setShowNeedRequestForm,
    needForm,
    setNeedForm,
    handleEmitNeedRequest,
    handleNeedFieldHandoff,
    handleFastTrackLinkedNeed,
    showBonAtelierMecaniqueForm,
    setShowBonAtelierMecaniqueForm,
    bonAtelierForm,
    setBonAtelierForm,
    handleEmitBonAtelierMecanique,
    showQuickWorkshopForm,
    setShowQuickWorkshopForm,
    workshopQuickForm,
    setWorkshopQuickForm,
    handleQuickCreateWorkshopOrder,
    handleStartLiveIntervention,
    handleTransitionWorkshopOrderStatus,
    handleMarkSortieReturned,
    executeClotureOrSubmit,
    handleClotureSubmit,
    handleQuickMinorClosure,
  };
}
