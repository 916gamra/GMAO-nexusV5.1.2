import { useState, useMemo, useEffect, useCallback, type FormEvent } from 'react';
import { useSmartTableLoader } from '../../../hooks/useSmartTableLoader';
import { dataIntegrityService } from '../../../../services/dataIntegrityService';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService } from '../../../../core/security/AuthorizationService';
import { buildTechnicianDashboardScope } from '../../../../core/security/technicianScope';
import {
  buildAdminValidationRadar,
  selectValidationCenterQueues,
} from '../../../../core/security/validationReconciliation';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { serverSyncService } from '../../../../services/serverSyncService';
import { isUnapprovedFieldClaim } from '../../../../application/services/MonthlyReportCalculationService';
import { useTranslation } from '../../../../i18n/I18nContext';
import { ROLES, normalizeRole } from '../../../../core/security/Roles';
import { useWorkspaceProfile } from '../../../../core/workspace/workspaceProfile';
import {
  reconcileExternalRepairs,
  computeExecutiveMaintenanceSummary,
  computeMachineHealthSummary,
  computeDashboardActivityMix,
  computeFieldPriorities,
  computeRecentFieldActivities,
  resolveDashboardWorkspaceProjection,
} from '../../../../core/domain/DashboardEngine';
import type {
  DashboardOrderFormState,
  OrderStockArticleOption,
} from '../components/DashboardModals';

type AnyRecord = Record<string, any>;

export interface DashboardStockKPIs {
  totalArticles: number;
  totalStockActuel: number;
  totalEntrees: number;
  totalSorties: number;
  ruptures: number;
  alertes: number;
  ok: number;
}

export interface DashboardViewProps {
  stockItems?: AnyRecord[];
  machines?: AnyRecord[];
  warehouseItems?: AnyRecord[];
  mouvements?: AnyRecord[];
  sortiesExterne?: AnyRecord[];
  types?: AnyRecord[];
  diagnostics?: AnyRecord[];
  zones?: AnyRecord[];
  technicians?: AnyRecord[];
  operations?: AnyRecord[];
  stockKPIs?: DashboardStockKPIs;
  preventiveTasks?: AnyRecord[];
  preventiveExecutions?: AnyRecord[];
  onNavigateToStock?: () => void;
  onNavigateToMachines?: () => void;
  onNavigateToWarehouse?: () => void;
  onNavigateToSortie?: () => void;
  onNavigateToPreventive?: () => void;
  onNavigateToCorrective?: (tab?: string) => void;
  onNavigateToNexus?: () => void;
  onNavigateToZones?: () => void;
  onNavigateToUsers?: () => void;
  onNavigateToSettings?: (section?: string) => void;
  onNavigateToGuide?: () => void;
  onNavigateToValidationCenter?: () => void;
  correctiveInterventions?: AnyRecord[];
  correctiveKpis?: { mttrMinutes?: number } | null;
  onQuickSortie?: (item: AnyRecord) => void;
  onAddMouvement?: (mvt: AnyRecord) => void;
  onUpdateMouvement?: (id: string, patch: AnyRecord) => void;
  onDeleteMouvement?: (id: string) => void;
  onExportExcel?: () => void;
  showToast?: (message: string, type?: string) => void;
  currentUser?: AnyRecord | null;
}

const DEFAULT_STOCK_KPIS: DashboardStockKPIs = {
  totalArticles: 0,
  totalStockActuel: 0,
  totalEntrees: 0,
  totalSorties: 0,
  ruptures: 0,
  alertes: 0,
  ok: 0,
};

const EMPTY_LIST: AnyRecord[] = [];

export function useDashboardController({
  stockItems = EMPTY_LIST,
  machines = EMPTY_LIST,
  warehouseItems = EMPTY_LIST,
  mouvements = EMPTY_LIST,
  sortiesExterne: sortiesExterneProp,
  types = EMPTY_LIST,
  zones = EMPTY_LIST,
  technicians = EMPTY_LIST,
  operations = EMPTY_LIST,
  stockKPIs = DEFAULT_STOCK_KPIS,
  preventiveTasks = EMPTY_LIST,
  preventiveExecutions = EMPTY_LIST,
  correctiveInterventions = EMPTY_LIST,
  correctiveKpis = null,
  onAddMouvement,
  onUpdateMouvement,
  showToast,
  currentUser: currentUserProp = null,
}: DashboardViewProps) {
  const { user: authUser } = useAuth();
  const currentUser = currentUserProp || authUser;
  const { t } = useTranslation();
  const workspaceProfile = useWorkspaceProfile();

  const normalizedUserRole = useMemo(
    () => normalizeRole(currentUser?.role),
    [currentUser?.role]
  );
  const isStoreManager = normalizedUserRole === ROLES.RESPONSABLE_MAGASIN;
  const isOperatorRole = normalizedUserRole === ROLES.OPERATEUR;
  const isViewerRole = normalizedUserRole === ROLES.VIEWER;

  const techScope = useMemo(
    () =>
      buildTechnicianDashboardScope({
        user: currentUser,
        technicians,
        preventiveTasks,
        preventiveExecutions,
        correctiveInterventions,
        mouvements,
      }),
    [currentUser, technicians, preventiveTasks, preventiveExecutions, correctiveInterventions, mouvements]
  );
  const isTechUser = techScope.isTechUser;

  // RBAC Capabilities & Tab Access Flags (DB-1, DB-2 & ST-AUTH-NULL: fail-closed when currentUser is null)
  const isReadOnlyUser = !currentUser || AuthorizationService.isReadOnly(currentUser);
  const canCreateMovement =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(currentUser, 'movement.create');
  const canEditMovement =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(currentUser, 'movement.edit');
  const canDeleteMovement =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(currentUser, 'movement.delete');
  const canExportData =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    (AuthorizationService.hasPermission(currentUser, 'stock.export') ||
      AuthorizationService.hasPermission(currentUser, 'report.export'));
  const canManageSettings =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    AuthorizationService.hasPermission(currentUser, 'settings.manage');
  const canSyncLan =
    Boolean(currentUser) &&
    !isReadOnlyUser &&
    (AuthorizationService.hasPermission(currentUser, 'settings.backup') ||
      AuthorizationService.hasPermission(currentUser, 'stock.edit') ||
      AuthorizationService.hasPermission(currentUser, 'preventive.manage'));

  const canAccessStockTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'stock');
  const canAccessSortieTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'sortie');
  const canAccessMachinesTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'machines');
  const canAccessEntrepotTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'entrepot');
  const canAccessZonesTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'zones');
  const canAccessUsersTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'utilisateurs');
  const canAccessGuideTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'guide');
  const canAccessPreventiveTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'preventive');
  const canAccessCorrectiveTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective');
  const canAccessCorrectiveDiTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective_di');
  const canAccessCorrectiveBtTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective_bt');
  const canAccessCorrectiveLiveTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective_live');
  const canAccessCorrectiveClotureTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective_cloture');
  const canAccessCorrectiveAnalyticsTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'corrective_analytics');
  const canAccessValidationCenterTab =
    Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'validation_center');
  const canAccessSettingsTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'settings');
  const canAccessNexusTab = Boolean(currentUser) && AuthorizationService.canAccessTab(currentUser, 'nexus');

  const storeSortieDemands = useGmaoStore((state) => state.sortieDemands);
  const storeSortiesExterne = useGmaoStore((state) => state.sortiesExterne);
  const effectiveSortiesExterne = useMemo(
    () => (Array.isArray(sortiesExterneProp) ? sortiesExterneProp : storeSortiesExterne || EMPTY_LIST),
    [sortiesExterneProp, storeSortiesExterne]
  );

  const validationQueues = useMemo(
    () =>
      selectValidationCenterQueues({
        correctiveInterventions,
        preventiveExecutions,
        sortieDemands: storeSortieDemands,
      }),
    [correctiveInterventions, preventiveExecutions, storeSortieDemands]
  );

  const workspaceProjection = useMemo(
    () => resolveDashboardWorkspaceProjection(workspaceProfile, validationQueues.totalPending),
    [workspaceProfile, validationQueues.totalPending]
  );

  const validationRadar = useMemo(
    () =>
      buildAdminValidationRadar({
        stockItems,
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
        sortieDemands: storeSortieDemands,
      }),
    [stockItems, mouvements, correctiveInterventions, preventiveExecutions, storeSortieDemands]
  );

  // A2 — Lightweight Operational Sync Status & Conflict Alert
  const [syncTrust, setSyncTrust] = useState(() => serverSyncService.getOperationalSyncStatus());
  const [isSyncBusy, setIsSyncBusy] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);

  const refreshSyncTrust = useCallback(() => {
    setSyncTrust(serverSyncService.getOperationalSyncStatus());
  }, []);

  useEffect(() => {
    if (isTechUser) return;
    refreshSyncTrust();
    window.addEventListener('gmao:server_synced', refreshSyncTrust);
    window.addEventListener('gmao:server_conflict', refreshSyncTrust);
    window.addEventListener('gmao:server_sync_error', refreshSyncTrust);
    return () => {
      window.removeEventListener('gmao:server_synced', refreshSyncTrust);
      window.removeEventListener('gmao:server_conflict', refreshSyncTrust);
      window.removeEventListener('gmao:server_sync_error', refreshSyncTrust);
    };
  }, [isTechUser, refreshSyncTrust]);

  const handleQuickLanMerge = useCallback(async () => {
    if (!canSyncLan) return;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.mergeWithServer();
      refreshSyncTrust();
      if (res.success) {
        setShowConflictModal(false);
        showToast?.('Synchronisation et fusion LAN réussies.', 'success');
      } else if (res.error) {
        showToast?.(res.error, 'error');
      }
    } finally {
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  const handleForcePushConflict = useCallback(async () => {
    if (!canSyncLan) return;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.pushToServer({ force: true });
      refreshSyncTrust();
      if (res.success) {
        setShowConflictModal(false);
        showToast?.('État local envoyé au serveur.', 'success');
      }
    } finally {
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  const handleForcePullConflict = useCallback(async () => {
    if (!canSyncLan) return;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.pullFromServer({ force: true });
      refreshSyncTrust();
      if (res.success) {
        setShowConflictModal(false);
        showToast?.('État serveur restauré localement.', 'success');
      }
    } finally {
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  // Modals State
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [formulaTab, setFormulaTab] = useState<'stock' | 'kpis' | 'autoid'>('stock');
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [forceShowOnboarding, setForceShowOnboarding] = useState(false);
  const [isRadarExpanded, setIsRadarExpanded] = useState(false);

  // DB-9: Close Dashboard modals on Escape key
  useEffect(() => {
    if (!showOrderModal && !showFormulasModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showOrderModal) setShowOrderModal(false);
        if (showFormulasModal) setShowFormulasModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showOrderModal, showFormulasModal]);

  const [orderForm, setOrderForm] = useState<DashboardOrderFormState>({
    ref: '',
    designation: '',
    quantite: 5,
    order_nature: 'STOCK_PERMANENT',
    fournisseur: '',
    technicien: '',
    id_zone: '',
    id_machine_registered: '',
    commentaire: 'Demande de réapprovisionnement',
    code_bon: '',
  });

  const [orderFilterTab, setOrderFilterTab] = useState('ALL');
  const [selectedArticleForOrder, setSelectedArticleForOrder] = useState<OrderStockArticleOption | null>(null);

  const alertAndRuptureItems = useMemo(
    () => stockItems.filter((s) => s.alerte === 'RUPTURE' || s.alerte === 'ALERTE'),
    [stockItems]
  );

  const allOrders = useMemo(
    () =>
      mouvements.filter(
        (m) =>
          m.type === 'COMMANDE' ||
          m.action_id === 'COMMANDE' ||
          (Array.isArray(m.tags) && m.tags.includes('#COMMANDE_EN_ATTENTE')) ||
          (Array.isArray(m.tags) && m.tags.includes('#RECEPTION_VALIDE'))
      ),
    [mouvements]
  );

  const pendingOrders = useMemo(
    () =>
      allOrders.filter(
        (m) => !Array.isArray(m.tags) || !m.tags.includes('#RECEPTION_VALIDE')
      ),
    [allOrders]
  );

  const completedOrders = useMemo(
    () =>
      allOrders.filter(
        (m) => Array.isArray(m.tags) && m.tags.includes('#RECEPTION_VALIDE')
      ),
    [allOrders]
  );

  const displayedOrders = useMemo(() => {
    if (orderFilterTab === 'PENDING') return pendingOrders;
    if (orderFilterTab === 'RECEIVED') return completedOrders;
    return allOrders;
  }, [orderFilterTab, pendingOrders, completedOrders, allOrders]);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const {
    pendingExternalRepairs,
    overdueRepairs,
  } = useMemo(
    () =>
      reconcileExternalRepairs({
        sortiesExterne: effectiveSortiesExterne,
        mouvements,
        todayStr,
      }),
    [effectiveSortiesExterne, mouvements, todayStr]
  );

  // Analytics for GMAO activity mix (reconciles real Corrective WOs + Preventive Executions + non-duplicate movements)
  const actionStats = useMemo(
    () =>
      computeDashboardActivityMix({
        correctiveInterventions,
        preventiveExecutions,
        mouvements,
        includeStockFlows: workspaceProjection.showStockWidgets,
      }),
    [
      correctiveInterventions,
      preventiveExecutions,
      mouvements,
      workspaceProjection.showStockWidgets,
    ]
  );

  const topConsumedArticles = useMemo(() => {
    const usageByRef: Record<string, number> = {};
    (mouvements || []).forEach((m) => {
      if (!m || isUnapprovedFieldClaim(m)) return;
      const type = String(m.type || '').toLowerCase();
      const isExternalLoan =
        type === 'sortie externe' ||
        m.is_bon_sortie === true ||
        (Array.isArray(m.tags) &&
          (m.tags.includes('#BON_SORTIE') || m.tags.includes('#SORTIE_EXTERNE')));
      if (type.includes('sort') && !isExternalLoan) {
        const ref = String(m.ref || '').trim();
        if (ref) {
          usageByRef[ref] = (usageByRef[ref] || 0) + Number(m.quantite || 0);
        }
      }
    });

    return Object.entries(usageByRef)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([ref, qty]) => {
        const item = stockItems.find((s) => String(s.ref).toLowerCase() === ref.toLowerCase());
        return {
          ref,
          designation: item?.designation || 'Article catalogué',
          qty,
          stockActuel: item?.stockActuel ?? 0,
          alerte: item?.alerte || 'OK',
        };
      });
  }, [mouvements, stockItems]);

  const machineHealth = useMemo(
    () =>
      computeMachineHealthSummary({
        machines,
        mouvements,
        correctiveInterventions,
        preventiveExecutions,
      }),
    [machines, mouvements, correctiveInterventions, preventiveExecutions]
  );

  const referentialAudit = useMemo(
    () =>
      dataIntegrityService.scanReferentialIntegrity({
        machines,
        zones,
        technicians,
        operations,
        rawStock: stockItems,
        warehouseItems,
        preventiveTasks,
        correctiveInterventions,
        mouvements,
      }),
    [
      machines,
      zones,
      technicians,
      operations,
      stockItems,
      warehouseItems,
      preventiveTasks,
      correctiveInterventions,
      mouvements,
    ]
  );

  const { isDataReady: isWatchlistReady } = useSmartTableLoader(alertAndRuptureItems);

  const activeTechnicians = useMemo(
    () =>
      (technicians || []).filter(
        (tech) =>
          tech &&
          tech.is_active !== false &&
          tech.actif !== false &&
          String(tech.statut || tech.status || '').toUpperCase() !== 'ARCHIVE' &&
          String(tech.statut || tech.status || '').toUpperCase() !== 'ARCHIVEE'
      ),
    [technicians]
  );

  const activeOperationsChefs = useMemo(
    () =>
      (operations || []).filter(
        (op) =>
          op &&
          op.type_profil === 'CHEF' &&
          op.is_active !== false &&
          op.actif !== false &&
          String(op.statut || op.status || '').toUpperCase() !== 'ARCHIVE' &&
          String(op.statut || op.status || '').toUpperCase() !== 'ARCHIVEE'
      ),
    [operations]
  );

  const generateNextCmdCode = useCallback(() => {
    const year = new Date().getFullYear();
    const prefix = `CMD-${year}-`;
    let maxSeq = 0;
    (allOrders || []).forEach((o) => {
      const code = String(o?.code_bon || '').trim();
      if (code.startsWith(prefix)) {
        const tail = parseInt(code.slice(prefix.length), 10);
        if (!Number.isNaN(tail) && tail > maxSeq) maxSeq = tail;
      } else {
        const match = code.match(/(\d+)$/);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!Number.isNaN(num) && num > maxSeq && num < 100000) maxSeq = num;
        }
      }
    });
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }, [allOrders]);

  const executiveMaintenanceSummary = useMemo(
    () =>
      computeExecutiveMaintenanceSummary({
        machines,
        preventiveTasks,
        correctiveInterventions,
        correctiveKpis,
        todayStr,
      }),
    [machines, preventiveTasks, correctiveInterventions, correctiveKpis, todayStr]
  );

  const fieldPriorities = useMemo(
    () =>
      computeFieldPriorities({
        machines,
        preventiveTasks,
        correctiveInterventions,
        todayStr,
      }),
    [machines, preventiveTasks, correctiveInterventions, todayStr]
  );

  const recentFieldActivities = useMemo(
    () =>
      computeRecentFieldActivities({
        preventiveExecutions,
        correctiveInterventions,
        mouvements,
      }),
    [preventiveExecutions, correctiveInterventions, mouvements]
  );

  const handleOpenOrderForArticle = useCallback(
    (article: AnyRecord) => {
      if (!canCreateMovement) return;
      const needed = Math.max(1, (Number(article.seuil) || 3) * 2 - (Number(article.stockActuel) || 0));
      const nextCmdNum = generateNextCmdCode();
      const defaultRequester =
        currentUser?.personnelName ||
        currentUser?.name ||
        activeTechnicians[0]?.nom ||
        activeOperationsChefs[0]?.nom ||
        '';
      setOrderForm({
        ref: String(article.ref || ''),
        designation: String(article.designation || ''),
        quantite: needed,
        order_nature: 'STOCK_PERMANENT',
        fournisseur: String(article.fournisseur || ''),
        technicien: String(defaultRequester),
        id_zone: '',
        id_machine_registered: '',
        commentaire: `Réapprovisionnement pour alerte stock (${article.stockActuel}/${article.seuil})`,
        code_bon: nextCmdNum,
      });
      setSelectedArticleForOrder(article as OrderStockArticleOption);
      setShowOrderModal(true);
    },
    [canCreateMovement, generateNextCmdCode, currentUser, activeTechnicians, activeOperationsChefs]
  );

  const handleOpenNewOrder = useCallback(() => {
    if (!canCreateMovement) return;
    const nextCmdNum = generateNextCmdCode();
    const defaultRequester =
      currentUser?.personnelName ||
      currentUser?.name ||
      activeTechnicians[0]?.nom ||
      activeOperationsChefs[0]?.nom ||
      '';
    setOrderForm({
      ref: String(stockItems[0]?.ref || ''),
      designation: String(stockItems[0]?.designation || ''),
      quantite: 5,
      order_nature: 'STOCK_PERMANENT',
      fournisseur: '',
      technicien: String(defaultRequester),
      id_zone: '',
      id_machine_registered: '',
      commentaire: "Demande d'achat magasin",
      code_bon: nextCmdNum,
    });
    setSelectedArticleForOrder(null);
    setShowOrderModal(true);
  }, [canCreateMovement, generateNextCmdCode, currentUser, activeTechnicians, activeOperationsChefs, stockItems]);

  const handleSubmitOrder = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      if (!canCreateMovement) return;
      const cleanRef = String(orderForm.ref || '').trim();
      const qty = Number(orderForm.quantite);
      if (!cleanRef || !Number.isFinite(qty) || qty <= 0) {
        showToast?.('Veuillez saisir une référence valide et une quantité strictement positive (> 0).', 'warning');
        return;
      }

      const cleanCodeBon = String(orderForm.code_bon || '').trim() || `CMD-${Date.now()}`;
      const normalizedBon = cleanCodeBon.toUpperCase();
      const hasDuplicateBon = (mouvements || []).some(
        (m) => String(m?.code_bon || '').trim().toUpperCase() === normalizedBon
      );
      if (hasDuplicateBon) {
        showToast?.(`Le N° de commande "${cleanCodeBon}" existe déjà dans le journal des mouvements.`, 'warning');
        return;
      }

      const isAchatUnique = orderForm.order_nature === 'ACHAT_UNIQUE';
      const tags = ['#COMMANDE_EN_ATTENTE'];
      if (isAchatUnique) {
        tags.push('#Achat_Unique', '#Non_Stockable');
      } else {
        tags.push('#REAPPRO', '#Stock_Permanent');
      }

      const newOrderMouvement = {
        id: crypto.randomUUID(),
        code_bon: cleanCodeBon,
        date: new Date().toISOString().split('T')[0],
        heure: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        timestamp: new Date().toISOString(),
        ref: cleanRef,
        designation: String(orderForm.designation || '').trim(),
        quantite: qty,
        type: 'COMMANDE',
        action_id: 'COMMANDE',
        technicien: orderForm.technicien,
        fournisseur: String(orderForm.fournisseur || '').trim(),
        id_zone: orderForm.id_zone,
        id_machine_registered: orderForm.id_machine_registered,
        commentaire: `${isAchatUnique ? '[ACHAT UNIQUE] ' : ''}${String(orderForm.commentaire || '').trim()}`,
        tags,
        is_achat_unique: isAchatUnique,
      };

      onAddMouvement?.(newOrderMouvement);
      setShowOrderModal(false);
    },
    [canCreateMovement, orderForm, onAddMouvement, mouvements, showToast]
  );

  const handleValidateReception = useCallback(
    (order: AnyRecord) => {
      if (!canEditMovement || !onUpdateMouvement) return;
      if (Array.isArray(order?.tags) && order.tags.includes('#RECEPTION_VALIDE')) {
        showToast?.('Cette commande a déjà été réceptionnée en stock.', 'info');
        return;
      }
      const today = new Date().toISOString().split('T')[0];
      const isAchatUnique =
        order.is_achat_unique ||
        (Array.isArray(order.tags) && order.tags.includes('#Achat_Unique'));

      const tags = ['#RECEPTION_VALIDE', '#ENTREE_EXTERNE'];
      if (isAchatUnique) {
        tags.push('#Achat_Unique', '#Non_Stockable');
      }

      onUpdateMouvement(String(order.id || ''), {
        type: 'Entrée Externe',
        action_id: isAchatUnique ? 'ACHAT_DIRECT' : 'REAPPRO',
        date: today,
        heure: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        timestamp: new Date().toISOString(),
        tags,
        commentaire: `${order.commentaire ? order.commentaire + ' | ' : ''}Réceptionné le ${today}`,
        is_achat_unique: isAchatUnique,
      });
    },
    [canEditMovement, onUpdateMouvement, showToast]
  );

  return {
    t,
    stockKPIs,
    types,
    stockItems,
    mouvements,
    correctiveInterventions,
    isTechUser,
    isStoreManager,
    isOperatorRole,
    isViewerRole,
    techScope,
    isReadOnlyUser,
    canCreateMovement,
    canEditMovement,
    canDeleteMovement,
    canExportData,
    canManageSettings,
    canSyncLan,
    canAccessStockTab,
    canAccessSortieTab,
    canAccessMachinesTab,
    canAccessEntrepotTab,
    canAccessZonesTab,
    canAccessUsersTab,
    canAccessGuideTab,
    canAccessPreventiveTab,
    canAccessCorrectiveTab,
    canAccessCorrectiveDiTab,
    canAccessCorrectiveBtTab,
    canAccessCorrectiveLiveTab,
    canAccessCorrectiveClotureTab,
    canAccessCorrectiveAnalyticsTab,
    canAccessValidationCenterTab,
    canAccessSettingsTab,
    canAccessNexusTab,
    workspaceProfile,
    workspaceProjection,
    validationQueues,
    validationRadar,
    syncTrust,
    isSyncBusy,
    showConflictModal,
    setShowConflictModal,
    handleQuickLanMerge,
    handleForcePushConflict,
    handleForcePullConflict,
    showFormulasModal,
    setShowFormulasModal,
    formulaTab,
    setFormulaTab,
    showOrderModal,
    setShowOrderModal,
    forceShowOnboarding,
    setForceShowOnboarding,
    isRadarExpanded,
    setIsRadarExpanded,
    orderForm,
    setOrderForm,
    orderFilterTab,
    setOrderFilterTab,
    selectedArticleForOrder,
    alertAndRuptureItems,
    allOrders,
    pendingOrders,
    completedOrders,
    displayedOrders,
    todayStr,
    pendingExternalRepairs,
    overdueRepairs,
    actionStats,
    topConsumedArticles,
    machineHealth,
    referentialAudit,
    isWatchlistReady,
    activeTechnicians,
    activeOperationsChefs,
    executiveMaintenanceSummary,
    fieldPriorities,
    recentFieldActivities,
    handleOpenOrderForArticle,
    handleOpenNewOrder,
    handleSubmitOrder,
    handleValidateReception,
  };
}
