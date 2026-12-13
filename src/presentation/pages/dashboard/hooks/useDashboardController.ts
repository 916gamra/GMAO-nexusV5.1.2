import { useState, useMemo, useEffect, useCallback, useRef, type FormEvent } from 'react';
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
import { Logger } from '../../../../core/logger/LoggerService';
import {
  reconcileExternalRepairs,
  computeExecutiveMaintenanceSummary,
  computeMachineHealthSummary,
  computeDashboardActivityMix,
  computeFieldPriorities,
  computeRecentFieldActivities,
  resolveDashboardWorkspaceProjection,
  type DashboardFieldActivityItem,
  type DashboardFieldPriorities,
  type ReconciledExternalRepairsResult,
} from '../../../../core/domain/DashboardEngine';
import { validateDashboardPurchaseOrder } from '../../../../core/domain/dashboardOrderValidation';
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
const EMPTY_EXTERNAL_REPAIRS: ReconciledExternalRepairsResult = {
  allExternalRepairs: [],
  pendingExternalRepairs: [],
  overdueRepairs: [],
};
const EMPTY_FIELD_PRIORITIES: DashboardFieldPriorities = {
  urgentPreventiveTasks: [],
  activeCorrectiveWOs: [],
  overduePreventiveCount: 0,
  totalUrgentCount: 0,
};
const EMPTY_FIELD_ACTIVITIES: DashboardFieldActivityItem[] = [];
const EMPTY_REFERENTIAL_AUDIT = {
  findings: [],
  summary: { totalFindings: 0, missingMachines: 0, missingZones: 0, missingTechnicians: 0 },
};

const DEFAULT_ORDER_FORM: DashboardOrderFormState = {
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
};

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

  // O(1) stock lookup map shared across Top Consumed, Recent Feed, Orders Grid, and PO Modal
  const stockByRefMap = useMemo(() => {
    const map = new Map<string, AnyRecord>();
    for (let i = 0; i < stockItems.length; i++) {
      const item = stockItems[i];
      const key = String(item?.ref || '').trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, item);
      }
    }
    return map;
  }, [stockItems]);

  const validationQueues = useMemo(() => {
    if (isTechUser) {
      return selectValidationCenterQueues({
        correctiveInterventions: EMPTY_LIST,
        preventiveExecutions: EMPTY_LIST,
        sortieDemands: EMPTY_LIST,
      });
    }
    return selectValidationCenterQueues({
      correctiveInterventions,
      preventiveExecutions,
      sortieDemands: storeSortieDemands,
    });
  }, [isTechUser, correctiveInterventions, preventiveExecutions, storeSortieDemands]);

  const workspaceProjection = useMemo(
    () => resolveDashboardWorkspaceProjection(workspaceProfile, validationQueues.totalPending),
    [workspaceProfile, validationQueues.totalPending]
  );

  const validationRadar = useMemo(() => {
    if (isTechUser || !workspaceProjection.showFullValidationGovernance) {
      return buildAdminValidationRadar({
        stockItems: EMPTY_LIST,
        mouvements: EMPTY_LIST,
        correctiveInterventions: EMPTY_LIST,
        preventiveExecutions: EMPTY_LIST,
        sortieDemands: EMPTY_LIST,
      });
    }
    return buildAdminValidationRadar({
      stockItems,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
      sortieDemands: storeSortieDemands,
    });
  }, [
    isTechUser,
    workspaceProjection.showFullValidationGovernance,
    stockItems,
    mouvements,
    correctiveInterventions,
    preventiveExecutions,
    storeSortieDemands,
  ]);

  // A2 — Lightweight Operational Sync Status & Conflict Alert with single-flight lock & safe error boundaries
  const [syncTrust, setSyncTrust] = useState(() => serverSyncService.getOperationalSyncStatus());
  const [isSyncBusy, setIsSyncBusy] = useState(false);
  const [showConflictModal, setShowConflictModal] = useState(false);
  const syncInFlightRef = useRef(false);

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
    if (!canSyncLan || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.mergeWithServer();
      refreshSyncTrust();
      if (res?.success) {
        setShowConflictModal(false);
        showToast?.('Synchronisation et fusion LAN réussies.', 'success');
      } else if (res?.error) {
        showToast?.(res.error, 'error');
      }
    } catch (err) {
      Logger.error('[Dashboard] Quick LAN merge failed unexpectedly', {
        message: err instanceof Error ? err.message : String(err),
      });
      refreshSyncTrust();
      showToast?.('Échec de la synchronisation LAN. Vérifiez la connexion serveur.', 'error');
    } finally {
      syncInFlightRef.current = false;
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  const handleForcePushConflict = useCallback(async () => {
    if (!canSyncLan || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.pushToServer({ force: true });
      refreshSyncTrust();
      if (res?.success) {
        setShowConflictModal(false);
        showToast?.('État local envoyé au serveur.', 'success');
      } else if (res?.error) {
        showToast?.(res.error, 'error');
      }
    } catch (err) {
      Logger.error('[Dashboard] Force push conflict failed unexpectedly', {
        message: err instanceof Error ? err.message : String(err),
      });
      refreshSyncTrust();
      showToast?.("Échec de l'envoi forcé vers le serveur LAN.", 'error');
    } finally {
      syncInFlightRef.current = false;
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  const handleForcePullConflict = useCallback(async () => {
    if (!canSyncLan || syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setIsSyncBusy(true);
    try {
      const res = await serverSyncService.pullFromServer({ force: true });
      refreshSyncTrust();
      if (res?.success) {
        setShowConflictModal(false);
        showToast?.('État serveur restauré localement.', 'success');
      } else if (res?.error) {
        showToast?.(res.error, 'error');
      }
    } catch (err) {
      Logger.error('[Dashboard] Force pull conflict failed unexpectedly', {
        message: err instanceof Error ? err.message : String(err),
      });
      refreshSyncTrust();
      showToast?.('Échec de la restauration depuis le serveur LAN.', 'error');
    } finally {
      syncInFlightRef.current = false;
      setIsSyncBusy(false);
    }
  }, [canSyncLan, refreshSyncTrust, showToast]);

  // Modals & UI Panel State
  const [showFormulasModal, setShowFormulasModal] = useState(false);
  const [formulaTab, setFormulaTab] = useState<'stock' | 'kpis' | 'autoid'>('stock');
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [forceShowOnboarding, setForceShowOnboarding] = useState(false);
  const [isRadarExpanded, setIsRadarExpanded] = useState(false);

  // Initial draft passed to DashboardPurchaseOrderModal (form typing state stays isolated inside the modal)
  const [initialOrderForm, setInitialOrderForm] = useState<DashboardOrderFormState>(DEFAULT_ORDER_FORM);
  const [orderFormSessionKey, setOrderFormSessionKey] = useState(0);

  const [orderFilterTab, setOrderFilterTab] = useState('ALL');
  const [selectedArticleForOrder, setSelectedArticleForOrder] = useState<OrderStockArticleOption | null>(null);

  // Stable UI callbacks (preserve React.memo across all Dashboard sections)
  const handleToggleOnboarding = useCallback(() => {
    setForceShowOnboarding((prev) => !prev);
  }, []);
  const handleCloseOnboarding = useCallback(() => {
    setForceShowOnboarding(false);
  }, []);
  const handleOpenFormulas = useCallback(() => {
    setShowFormulasModal(true);
  }, []);
  const handleCloseFormulas = useCallback(() => {
    setShowFormulasModal(false);
  }, []);
  const handleCloseOrderModal = useCallback(() => {
    setShowOrderModal(false);
  }, []);
  const handleToggleRadar = useCallback(() => {
    setIsRadarExpanded((prev) => !prev);
  }, []);
  const handleOpenConflictModal = useCallback(() => {
    setShowConflictModal(true);
  }, []);
  const handleCloseConflictModal = useCallback(() => {
    setShowConflictModal(false);
  }, []);

  const alertAndRuptureItems = useMemo(() => {
    if (isTechUser || !workspaceProjection.showStockWidgets) return EMPTY_LIST;
    return stockItems.filter((s) => s.alerte === 'RUPTURE' || s.alerte === 'ALERTE');
  }, [isTechUser, workspaceProjection.showStockWidgets, stockItems]);

  // Single-pass partition of Purchase Orders (all / pending / completed)
  const { allOrders, pendingOrders, completedOrders } = useMemo(() => {
    if (isTechUser || !workspaceProjection.showPurchaseOrders) {
      return { allOrders: EMPTY_LIST, pendingOrders: EMPTY_LIST, completedOrders: EMPTY_LIST };
    }
    const all: AnyRecord[] = [];
    const pending: AnyRecord[] = [];
    const completed: AnyRecord[] = [];

    for (let i = 0; i < mouvements.length; i++) {
      const m = mouvements[i];
      if (!m) continue;
      const tags = Array.isArray(m.tags) ? m.tags : null;
      const hasReceivedTag = Boolean(tags && tags.includes('#RECEPTION_VALIDE'));
      const isOrder =
        m.type === 'COMMANDE' ||
        m.action_id === 'COMMANDE' ||
        Boolean(tags && tags.includes('#COMMANDE_EN_ATTENTE')) ||
        hasReceivedTag;
      if (!isOrder) continue;
      all.push(m);
      if (hasReceivedTag) {
        completed.push(m);
      } else {
        pending.push(m);
      }
    }
    return { allOrders: all, pendingOrders: pending, completedOrders: completed };
  }, [isTechUser, workspaceProjection.showPurchaseOrders, mouvements]);

  const displayedOrders = useMemo(() => {
    if (orderFilterTab === 'PENDING') return pendingOrders;
    if (orderFilterTab === 'RECEIVED') return completedOrders;
    return allOrders;
  }, [orderFilterTab, pendingOrders, completedOrders, allOrders]);

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  const { pendingExternalRepairs, overdueRepairs } = useMemo(() => {
    if (isTechUser) return EMPTY_EXTERNAL_REPAIRS;
    return reconcileExternalRepairs({
      sortiesExterne: effectiveSortiesExterne,
      mouvements,
      todayStr,
    });
  }, [isTechUser, effectiveSortiesExterne, mouvements, todayStr]);

  // Analytics for GMAO activity mix
  const actionStats = useMemo(() => {
    if (isTechUser) {
      return {
        counts: { CORRECTIVE: 0, PREVENTIVE: 0, AMELIORATIVE: 0, USAGE: 0, REAPPRO: 0, AUTRE: 0 },
        totalActions: 0,
        hasActivity: false,
        totalSortieQty: 0,
        totalEntreeQty: 0,
      };
    }
    return computeDashboardActivityMix({
      correctiveInterventions,
      preventiveExecutions,
      mouvements,
      includeStockFlows: workspaceProjection.showStockWidgets,
    });
  }, [
    isTechUser,
    correctiveInterventions,
    preventiveExecutions,
    mouvements,
    workspaceProjection.showStockWidgets,
  ]);

  const topConsumedArticles = useMemo(() => {
    if (isTechUser || !workspaceProjection.showStockWidgets) return [];
    const usageByRef: Record<string, number> = {};
    for (let i = 0; i < mouvements.length; i++) {
      const m = mouvements[i];
      if (!m || isUnapprovedFieldClaim(m)) continue;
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
    }

    return Object.entries(usageByRef)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([ref, qty]) => {
        const item = stockByRefMap.get(ref.toLowerCase());
        return {
          ref,
          designation: item?.designation || 'Article catalogué',
          qty,
          stockActuel: item?.stockActuel ?? 0,
          alerte: item?.alerte || 'OK',
        };
      });
  }, [isTechUser, workspaceProjection.showStockWidgets, mouvements, stockByRefMap]);

  const machineHealth = useMemo(() => {
    if (isTechUser) {
      return { enService: 0, enMaintenance: 0, arret: 0, total: 0, availabilityRate: null, topMachines: [] };
    }
    return computeMachineHealthSummary({
      machines,
      mouvements,
      correctiveInterventions,
      preventiveExecutions,
    });
  }, [isTechUser, machines, mouvements, correctiveInterventions, preventiveExecutions]);

  const referentialAudit = useMemo(() => {
    if (isTechUser) return EMPTY_REFERENTIAL_AUDIT;
    return dataIntegrityService.scanReferentialIntegrity({
      machines,
      zones,
      technicians,
      operations,
      rawStock: stockItems,
      warehouseItems,
      preventiveTasks,
      correctiveInterventions,
      mouvements,
    });
  }, [
    isTechUser,
    machines,
    zones,
    technicians,
    operations,
    stockItems,
    warehouseItems,
    preventiveTasks,
    correctiveInterventions,
    mouvements,
  ]);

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
    for (let i = 0; i < allOrders.length; i++) {
      const code = String(allOrders[i]?.code_bon || '').trim();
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
    }
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  }, [allOrders]);

  const executiveMaintenanceSummary = useMemo(() => {
    if (isTechUser) {
      return {
        pmTotalCount: 0,
        pmDoneCount: 0,
        pmOverdueCount: 0,
        pmComplianceRate: null,
        openDiCount: 0,
        pendingValidationBtCount: 0,
        plannedBtCount: 0,
        liveBtCount: 0,
        activeCorrectiveTotal: 0,
        closedBtCount: 0,
        mttrMinutes: null,
        mttrDisplay: '—',
      };
    }
    return computeExecutiveMaintenanceSummary({
      machines,
      preventiveTasks,
      correctiveInterventions,
      correctiveKpis,
      todayStr,
    });
  }, [isTechUser, machines, preventiveTasks, correctiveInterventions, correctiveKpis, todayStr]);

  // Solo Expert panels only render when showStockWidgets === false — skip O(N log N) sorting in TEAM_FULL
  const fieldPriorities = useMemo(() => {
    if (isTechUser || workspaceProjection.showStockWidgets) return EMPTY_FIELD_PRIORITIES;
    return computeFieldPriorities({
      machines,
      preventiveTasks,
      correctiveInterventions,
      todayStr,
    });
  }, [isTechUser, workspaceProjection.showStockWidgets, machines, preventiveTasks, correctiveInterventions, todayStr]);

  const recentFieldActivities = useMemo(() => {
    if (isTechUser || workspaceProjection.showStockWidgets) return EMPTY_FIELD_ACTIVITIES;
    return computeRecentFieldActivities({
      preventiveExecutions,
      correctiveInterventions,
      mouvements,
    });
  }, [isTechUser, workspaceProjection.showStockWidgets, preventiveExecutions, correctiveInterventions, mouvements]);

  const handleOpenOrderForArticle = useCallback(
    (article: AnyRecord) => {
      if (!canCreateMovement) return;
      const needed = Math.max(1, Math.round((Number(article.seuil) || 3) * 2 - (Number(article.stockActuel) || 0)));
      const nextCmdNum = generateNextCmdCode();
      const defaultRequester =
        currentUser?.personnelName ||
        currentUser?.name ||
        activeTechnicians[0]?.nom ||
        activeOperationsChefs[0]?.nom ||
        '';
      setInitialOrderForm({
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
      setOrderFormSessionKey((k) => k + 1);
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
    setInitialOrderForm({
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
    setOrderFormSessionKey((k) => k + 1);
    setShowOrderModal(true);
  }, [canCreateMovement, generateNextCmdCode, currentUser, activeTechnicians, activeOperationsChefs, stockItems]);

  // Strict Zod validation boundary for Purchase Order submission (returns inline validation status)
  const handleSubmitOrderForm = useCallback(
    (draft: DashboardOrderFormState): { ok: true; error?: undefined } | { ok: false; error: string } => {
      if (!canCreateMovement) {
        return { ok: false, error: "Vous n'avez pas l'autorisation de créer une commande." };
      }

      const existingCodes = mouvements.map((m) => String(m?.code_bon || ''));
      const validation = validateDashboardPurchaseOrder(draft, existingCodes);
      if (!validation.ok) {
        const errMessage = validation.error || 'Données de commande invalides.';
        showToast?.(errMessage, 'warning');
        return { ok: false, error: errMessage };
      }

      const { data, resolvedCodeBon } = validation;
      const isAchatUnique = data.order_nature === 'ACHAT_UNIQUE';
      const tags = ['#COMMANDE_EN_ATTENTE'];
      if (isAchatUnique) {
        tags.push('#Achat_Unique', '#Non_Stockable');
      } else {
        tags.push('#REAPPRO', '#Stock_Permanent');
      }

      const now = new Date();
      const newOrderMouvement = {
        id: crypto.randomUUID(),
        code_bon: resolvedCodeBon,
        date: now.toISOString().split('T')[0],
        heure: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        timestamp: now.toISOString(),
        ref: data.ref,
        designation: data.designation,
        quantite: data.quantite,
        type: 'COMMANDE',
        action_id: 'COMMANDE',
        technicien: data.technicien,
        fournisseur: data.fournisseur,
        id_zone: data.id_zone,
        id_machine_registered: data.id_machine_registered,
        commentaire: `${isAchatUnique ? '[ACHAT UNIQUE] ' : ''}${data.commentaire}`.trim(),
        tags,
        is_achat_unique: isAchatUnique,
      };

      onAddMouvement?.(newOrderMouvement);
      setShowOrderModal(false);
      return { ok: true };
    },
    [canCreateMovement, onAddMouvement, mouvements, showToast]
  );

  // Backward-compatible form submission alias for external hook callers & legacy unit tests
  const handleSubmitOrder = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e?.preventDefault?.();
      handleSubmitOrderForm(initialOrderForm);
    },
    [handleSubmitOrderForm, initialOrderForm]
  );

  // Idempotent, double-click-safe reception validation
  const validatingOrderIdsRef = useRef<Set<string>>(new Set());

  const handleValidateReception = useCallback(
    (order: AnyRecord) => {
      if (!canEditMovement || !onUpdateMouvement) return;
      const orderId = String(order?.id || '').trim();
      if (!orderId) {
        showToast?.('Identifiant de commande manquant — réception annulée.', 'error');
        return;
      }
      if (Array.isArray(order?.tags) && order.tags.includes('#RECEPTION_VALIDE')) {
        showToast?.('Cette commande a déjà été réceptionnée en stock.', 'info');
        return;
      }
      if (validatingOrderIdsRef.current.has(orderId)) return;

      const qty = Number(order?.quantite);
      if (!Number.isFinite(qty) || qty <= 0) {
        showToast?.('Quantité de commande invalide — vérifiez la fiche avant réception.', 'warning');
        return;
      }

      validatingOrderIdsRef.current.add(orderId);
      try {
        const now = new Date();
        const today = now.toISOString().split('T')[0];
        const isAchatUnique =
          order.is_achat_unique ||
          (Array.isArray(order.tags) && order.tags.includes('#Achat_Unique'));

        const tags = ['#RECEPTION_VALIDE', '#ENTREE_EXTERNE'];
        if (isAchatUnique) {
          tags.push('#Achat_Unique', '#Non_Stockable');
        }

        onUpdateMouvement(orderId, {
          type: 'Entrée Externe',
          action_id: isAchatUnique ? 'ACHAT_DIRECT' : 'REAPPRO',
          date: today,
          heure: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          timestamp: now.toISOString(),
          tags,
          commentaire: `${order.commentaire ? order.commentaire + ' | ' : ''}Réceptionné le ${today}`,
          is_achat_unique: isAchatUnique,
        });
      } finally {
        window.setTimeout(() => {
          validatingOrderIdsRef.current.delete(orderId);
        }, 1200);
      }
    },
    [canEditMovement, onUpdateMouvement, showToast]
  );

  return {
    t,
    stockKPIs,
    types,
    stockItems,
    stockByRefMap,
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
    handleOpenConflictModal,
    handleCloseConflictModal,
    handleQuickLanMerge,
    handleForcePushConflict,
    handleForcePullConflict,
    showFormulasModal,
    handleOpenFormulas,
    handleCloseFormulas,
    formulaTab,
    setFormulaTab,
    showOrderModal,
    handleCloseOrderModal,
    forceShowOnboarding,
    handleToggleOnboarding,
    handleCloseOnboarding,
    isRadarExpanded,
    handleToggleRadar,
    initialOrderForm,
    orderFormSessionKey,
    orderForm: initialOrderForm,
    setOrderForm: setInitialOrderForm,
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
    handleSubmitOrderForm,
    handleSubmitOrder,
    handleValidateReception,
  };
}
