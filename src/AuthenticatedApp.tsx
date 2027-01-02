import {
  useState,
  useRef,
  useEffect,
} from 'react';
import { useGmaoState } from './hooks/useGmaoState';
import { useAppCalculations } from './hooks/useAppCalculations';
import { useAppNavigation } from './hooks/useAppNavigation';
import { useAppExcelOperations } from './hooks/useAppExcelOperations';
import { useAppModals } from './hooks/useAppModals';
import { useAppEntityActions } from './hooks/useAppEntityActions';

import OfflineIndicator from './presentation/components/common/OfflineIndicator';
import ErrorBoundary from './presentation/components/common/ErrorBoundary';
import RuntimeErrorModal from './presentation/components/common/RuntimeErrorModal';
import ConfirmDialog from './presentation/components/common/ConfirmDialog';

import { backupService } from './utils/BackupService';
import { Logger } from './core/logger/LoggerService';
import { monitor } from './utils/PerformanceMonitor';

import { useAuth } from './context/AuthContext';
import MainLayout from './presentation/components/layout/MainLayout';
import AppModals from './presentation/modals/AppModals';
import AppRouter from './presentation/router/AppRouter';
import { useAppRouterProps } from './presentation/router/useAppRouterProps';

import { useAppViewController } from './hooks/useAppViewController';
import { useIdleLogout, IDLE_EXPIRED_STORAGE_FLAG } from './hooks/useIdleLogout';
import MachineQrFieldModal from './presentation/pages/machines/components/MachineQrFieldModal';
import { useAppShell } from './core/shell/shellPolicy';
import {
  resolveActiveMachineForQrScan,
  resolveMobileQrNavigationAction,
} from './core/shell/mobileQrNavigation';
import MobileShell, { type MobileTabId } from './presentation/components/shell/MobileShell';
import { getMachineAssetClass } from './utils/activeMachines';
import { storageService } from './utils/storageService';
import { STORAGE_KEYS } from './infrastructure/persistence/storageKeys';
import { SecurityService } from './core/security/SecurityService';
import { folderSyncService } from './application/folderStore/folderSyncService';
import { useGmaoStore } from './store/useGmaoStore';
import {
  SOLO_BRIDGE_CHANNEL_NAME,
  SOLO_BRIDGE_RETURN_STORAGE_KEY,
  hasIngestedFieldLedgerEnvelope,
  isFieldLedgerReturnPayload,
  markFieldLedgerEnvelopeIngested,
  readFieldLedgerReturnPayloadFromStorage,
  reconcileFieldLedgerReturnIntoNexus,
  type FieldLedgerReturnPayloadV1,
} from './core/workspace/soloFieldLedgerBridge';
import { tryPostLanFieldLedgerReturn } from './services/fieldLedgerLanClient';
import { serverSyncService } from './services/serverSyncService';
import {
  canApplyLocalFieldLedgerDirectFallback,
  canRoleSubmitFieldLedgerReturnViaLan,
  loadWorkspaceProfile,
} from './core/workspace/workspaceProfile';

const inFlightFieldLedgerEnvelopes = new Set<string>();

function formatFieldLedgerSummaryToast(summary: {
  correctiveAdded: number;
  correctiveUpdated: number;
  preventiveAdded: number;
  movementsAdded: number;
  pendingSortieDemandsCreated?: number;
  metersUpdated: number;
  zonesAdded: number;
}): string {
  const parts: string[] = [];
  if (summary.correctiveAdded > 0) parts.push(`+${summary.correctiveAdded} BT`);
  if (summary.correctiveUpdated > 0) parts.push(`${summary.correctiveUpdated} BT MAJ`);
  if (summary.preventiveAdded > 0) parts.push(`+${summary.preventiveAdded} PM`);
  if (summary.movementsAdded > 0) parts.push(`+${summary.movementsAdded} mvt stock`);
  if ((summary.pendingSortieDemandsCreated || 0) > 0) {
    parts.push(`+${summary.pendingSortieDemandsCreated} demande(s) PDR`);
  }
  if (summary.metersUpdated > 0) parts.push(`${summary.metersUpdated} compteur(s)`);
  if (summary.zonesAdded > 0) parts.push(`+${summary.zonesAdded} zone(s)`);
  return parts.join(' · ');
}

function applyFieldLedgerReturnLocally(
  payload: FieldLedgerReturnPayloadV1,
  showToast?: (message: string, type?: 'success' | 'warning' | 'error' | 'info') => void
): void {
  const store = useGmaoStore.getState();
  const result = reconcileFieldLedgerReturnIntoNexus(payload, {
    zones: store.zones || [],
    machines: store.machines || [],
    rawStock: store.rawStock || [],
    mouvements: store.mouvements || [],
    correctiveInterventions: store.correctiveInterventions || [],
    preventiveExecutions: store.preventiveExecutions || [],
  });

  const { summary } = result;
  if (summary.zonesAdded > 0) {
    store.setZones(result.nextZones);
  }
  if (summary.metersUpdated > 0) {
    store.setMachines(result.nextMachines);
  }
  if (summary.correctiveAdded > 0 || summary.correctiveUpdated > 0) {
    store.setCorrectiveInterventions(result.nextCorrectiveInterventions);
  }
  if (summary.preventiveAdded > 0) {
    store.setPreventiveExecutions(result.nextPreventiveExecutions);
  }
  if (summary.movementsAdded > 0) {
    store.setMouvements(result.nextMouvements);
  }

  markFieldLedgerEnvelopeIngested(payload.envelopeId);

  if (summary.totalApplied > 0) {
    const summaryLabel = formatFieldLedgerSummaryToast(summary);

    store.appendAuditEvent({
      actionType: 'FIELD_LEDGER_SYNC_INGESTED',
      entityType: 'BACKUP_RESTORE',
      entityId: payload.envelopeId,
      before: null,
      after: {
        zonesAdded: summary.zonesAdded,
        metersUpdated: summary.metersUpdated,
        correctiveAdded: summary.correctiveAdded,
        correctiveUpdated: summary.correctiveUpdated,
        preventiveAdded: summary.preventiveAdded,
        movementsAdded: summary.movementsAdded,
        totalApplied: summary.totalApplied,
      },
      meta: {
        source: 'FIELD_LEDGER',
        summary: `Synchronisation Solo Field Ledger (${summaryLabel})`,
      },
    });

    showToast?.(`Synchronisation Field Ledger : ${summaryLabel}`, 'success');
  }
}

async function applyFieldLedgerReturnPayload(
  payload: FieldLedgerReturnPayloadV1,
  currentUser: { role?: unknown } | null | undefined,
  showToast?: (message: string, type?: 'success' | 'warning' | 'error' | 'info') => void
): Promise<void> {
  if (!currentUser || !canRoleSubmitFieldLedgerReturnViaLan(currentUser.role)) return;
  if (!isFieldLedgerReturnPayload(payload)) return;
  const envelopeId = payload.envelopeId.trim();
  if (!envelopeId) return;
  if (hasIngestedFieldLedgerEnvelope(envelopeId) || inFlightFieldLedgerEnvelopes.has(envelopeId)) {
    return;
  }

  const allowDirectLocalFallback = canApplyLocalFieldLedgerDirectFallback(
    currentUser.role,
    loadWorkspaceProfile()
  );

  inFlightFieldLedgerEnvelopes.add(envelopeId);
  try {
    const lanAttempt = await tryPostLanFieldLedgerReturn(payload);
    if (lanAttempt.ok) {
      markFieldLedgerEnvelopeIngested(envelopeId);
      const pullRes = await serverSyncService.pullFromServer({ force: true });
      if (!pullRes.success && !lanAttempt.response.duplicate && allowDirectLocalFallback) {
        applyFieldLedgerReturnLocally(payload);
      }
      if (!lanAttempt.response.duplicate && lanAttempt.response.summary.totalApplied > 0) {
        const summaryLabel = formatFieldLedgerSummaryToast(lanAttempt.response.summary);
        showToast?.(`Synchronisation Field Ledger (LAN) : ${summaryLabel}`, 'success');
      }
      return;
    }

    if (!lanAttempt.fallbackToLocal) {
      showToast?.(
        lanAttempt.reason || 'Enveloppe Field Ledger rejetée par la politique serveur.',
        'error'
      );
      return;
    }

    // G8-C1 (Fail-Closed): Only actors authorized for direct execution (SOLO_DIRECT / COORDINATOR_DIRECT)
    // may apply same-browser local fallback offline. Field / Maker-Checker roles must sync through LAN server.
    if (!allowDirectLocalFallback) {
      showToast?.(
        'Synchronisation locale Field Ledger bloquée hors-ligne pour ce rôle (validation serveur Maker-Checker requise).',
        'warning'
      );
      return;
    }

    // LAN host unreachable or offline workstation: fall back cleanly for authorized direct-execution actor
    applyFieldLedgerReturnLocally(payload, showToast);
  } finally {
    inFlightFieldLedgerEnvelopes.delete(envelopeId);
  }
}

export default function AuthenticatedApp() {
  const { user: currentUser, logout } = useAuth();
  const shell = useAppShell();

  const {
    toast,
    setToast,
    showToast,
    currentTab,
    setCurrentTab,
    mobileMenuOpen,
    setMobileMenuOpen,
  } = useAppViewController();

  // SEC-HARDENING-P1 (Batch C): Auto-logout on inactivity (active only after login and after mustChangePassword is cleared)
  useIdleLogout({
    enabled: Boolean(currentUser && !currentUser.mustChangePassword),
    onIdle: () => {
      try {
        SecurityService.saveSessionSecure(
          IDLE_EXPIRED_STORAGE_FLAG,
          'Session expirée pour inactivité'
        );
      } catch {
        // ignore storage errors
      }
      showToast?.('Session expirée pour inactivité', 'warning');
      logout();
    },
  });

  const fileInputRef = useRef(null);

  // Core Data States
  const gmaoState = useGmaoState();
  const {
    pdrGroups,
    setPdrGroups,
    types,
    designations,
    families,
    templates,
    blueprints,
    machines,
    warehouseItems,
    entrepotComponents,
    zones,
    technicians,
    operations,
    mouvements,
    sortieDemands,
    handleReviewSortieDemandValidation,
    rawStock,
    compGroups,
    compFamilies,
    compTemplates,
    partGroups,
    partTypes,
    partDesignations,
    preventiveTasks,
    preventiveActions,
    preventiveGuides,
    preventivePlans,
    preventiveExecutions,
    meterReadings,
    sortiesExterne,
    handleRecordMeterReading,
    handleBatchRecordMeterReadings,
    handleUpdateTask,
    handleDeleteTask,
    handleUpdateTaskCounter,
    handleMarkTaskDone,
    handleReviewPreventiveExecutionValidation,
    handleDeletePreventiveExecution,
    handleCreatePlanWithTasks,
    handleAddAction: handleAddPreventiveAction,
    handleUpdateAction: handleUpdatePreventiveAction,
    handleDeleteAction: handleDeletePreventiveAction,
    handleAddGuide: handleAddPreventiveGuide,
    handleUpdateGuide: handleUpdatePreventiveGuide,
    handleDeleteGuide: handleDeletePreventiveGuide,
    handleResetPreventiveToBaseline,
    handleClearPreventiveForRealFactory,
    handleAddSortieExterne,
    handleUpdateSortieExterne,
    handleDeleteSortieExterne,
    handleMarkSortieReturned,
    handleMarkSortieMounted,
    handleClearSortiesForRealFactory,
    handleResetSortiesToBaseline,
    // Corrective Nexus
    correctiveInterventions,
    correctiveActionsByPanne,
    correctivePanneCategories,
    correctiveTravauxAFaire,
    correctiveIntervenants,
    handleGetCorrectiveActionsForPanne,
    handleAddCorrectiveActionForPanne,
    handleUpdateCorrectiveActionForPanne,
    handleDeleteCorrectiveActionForPanne,
    handleAddPanne,
    handleUpdatePanne,
    handleDeletePanne,
    handleAddTravail,
    handleUpdateTravail,
    handleDeleteTravail,
    handleResetCorrectiveActions,
    handleForceSyncCorrectiveSeed,
    activeLiveInterventionId,
    correctiveKpis,
    correctiveParetoAnomalies,
    correctiveParetoMachines,
    correctiveParetoTypes,
    correctivePreventiveRecommendations,
    handleAddDemandeIntervention,
    handleConvertToBt,
    handleStartLiveIntervention,
    handleSubmitInterventionForValidation,
    handleReviewInterventionValidation,
    handleClotureIntervention,
    handleUpdateCorrectiveIntervention,
    handleDeleteCorrectiveIntervention,
    handleBulkImportCorrective,
    handleResetCorrectiveToSeed,
    // Machine BOM Ledger
    machineElementsLedger,
    addMachineElement,
    updateMachineElement,
    upsertMachineElementsBatch,
    updateMachineElementsBatch,
    deleteMachineElement,
    duplicateBOMToTwins,
    handleExecuteAtomicComponentSwap,
    handleLoadDemoData,
    handleClearAllForRealFactory,
    handleLoadDemoSection,
    handleClearDemoSection,
  } = gmaoState;

  // Auto Backup and Performance Monitor Initialization
  const currentUserNameRef = useRef<string>('system');
  const [scannedQrMachine, setScannedQrMachine] = useState<any | null>(null);
  const [mobileTabRequest, setMobileTabRequest] = useState<{
    tab: MobileTabId;
    nonce: number;
  } | null>(null);

  // Detect ?machine_qr=<CODE> on LAN scan to open Fiche Terrain Mobile automatically (G8-L1: active machines only)
  useEffect(() => {
    if (typeof window === 'undefined' || !Array.isArray(machines) || machines.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const qrCode = params.get('machine_qr');
    if (!qrCode) return;

    const resolution = resolveActiveMachineForQrScan(machines, qrCode);
    if (resolution.status === 'ACTIVE') {
      setScannedQrMachine(resolution.machine);
    } else if (resolution.status === 'ARCHIVED') {
      showToast(
        `Machine ${resolution.machineId || resolution.candidateCode} archivée (hors service) — consultation terrain bloquée.`,
        'warning'
      );
    }
    if (resolution.status === 'ACTIVE' || resolution.status === 'ARCHIVED') {
      try {
        params.delete('machine_qr');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      } catch {
        // ignore history error
      }
    }
  }, [machines, showToast]);

  useEffect(() => {
    currentUserNameRef.current = currentUser?.name || currentUser?.nom || 'system';
  }, [currentUser]);

  useEffect(() => {
    Logger.info('Authenticated GMAO workspace started');
    void monitor.measure('App_Init', () => {
      // Delegates to AutoBackupService.createSnapshot across all canonical STORAGE_KEYS
      backupService.startAutoBackup(null, currentUserNameRef.current);
    });
    // L2.3: Restore saved local folder handle (or mark NEEDS_PERMISSION) so LOCAL_FOLDER_MIRROR
    // keeps flushing outbound mirror edits after reload without ever auto-loading over Host SQLite/DataGateway.
    void folderSyncService.bootstrapFromSavedHandle();

    return () => {
      backupService.stopAutoBackup();
    };
  }, []);

  // Bidirectional Solo Field Ledger -> Nexus SSOT return ingestion (storage + BroadcastChannel + return URL)
  useEffect(() => {
    if (typeof window === 'undefined' || !currentUser) return;
    if (!canRoleSubmitFieldLedgerReturnViaLan(currentUser.role)) {
      return;
    }

    const ingestLatestFromStorage = () => {
      const latestPayload = readFieldLedgerReturnPayloadFromStorage();
      if (latestPayload) {
        void applyFieldLedgerReturnPayload(latestPayload, currentUser, showToast);
      }
    };

    ingestLatestFromStorage();

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('from') === 'field-ledger') {
        params.delete('from');
        const nextQuery = params.toString();
        const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // ignore history errors
    }

    const onStorage = (event: StorageEvent) => {
      if (event.key !== SOLO_BRIDGE_RETURN_STORAGE_KEY || !event.newValue) return;
      try {
        const parsed: unknown = JSON.parse(event.newValue);
        if (isFieldLedgerReturnPayload(parsed)) {
          void applyFieldLedgerReturnPayload(parsed, currentUser, showToast);
        }
      } catch {
        // ignore malformed return payload
      }
    };
    const onFocus = () => {
      ingestLatestFromStorage();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocus);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
        channel.onmessage = (event: MessageEvent) => {
          if (isFieldLedgerReturnPayload(event?.data)) {
            void applyFieldLedgerReturnPayload(event.data, currentUser, showToast);
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocus);
      channel?.close();
    };
  }, [currentUser, showToast]);

  // Calculations: Real-time stock status, fallbacks, warehouse totals, KPIs
  const {
    stockItems,
    effectiveDesignations,
    effectiveFamilies,
    effectiveTemplates,
    diagnostics,
    warehouseItemsComputed,
    stockKPIs,
  } = useAppCalculations({
    rawStock,
    mouvements,
    designations,
    families,
    templates,
    warehouseItems,
  });

  // Smart Navigation & Filter States
  const { filters, navigation } = useAppNavigation({ setCurrentTab });

  // Modal States
  const modals = useAppModals();

  // Consolidated Entity Actions
  const entityActions = useAppEntityActions({
    gmaoState,
    showToast,
    setCurrentTab,
  });

  // Excel & File System Direct Operations
  const {
    linkedFileName,
    handleExportExcel,
    handleDownloadBlankTemplate,
    exportMasterTopologyWorkbook,
    exportInventoryMaterialsWorkbook,
    exportMovementsUnifiedWorkbook,
    handleImportFile,
    handleDirectFileLink,
    handleDirectSave,
    operationProgress,
  } = useAppExcelOperations({
    state: gmaoState,
    stockItems,
    diagnostics,
    showToast,
    fileInputRef,
  });

  const routerProps = useAppRouterProps({
    setCurrentTab,
    stockItems,
    machines,
    warehouseItemsComputed,
    mouvements,
    pdrGroups,
    setPdrGroups,
    types,
    diagnostics,
    zones,
    technicians,
    operations,
    stockKPIs,
    filters,
    navigation,
    effectiveFamilies,
    effectiveTemplates,
    blueprints,
    compGroups,
    compFamilies,
    compTemplates,
    entrepotComponents,
    partGroups,
    partTypes,
    partDesignations,
    rawStock,
    designations,
    families,
    templates,
    machineElementsLedger,
    addMachineElement,
    updateMachineElement,
    upsertMachineElementsBatch,
    updateMachineElementsBatch,
    deleteMachineElement,
    duplicateBOMToTwins,
    handleExecuteAtomicComponentSwap,
    preventiveTasks,
    preventiveActions,
    preventiveGuides,
    preventivePlans,
    preventiveExecutions,
    meterReadings,
    sortiesExterne,
    sortieDemands,
    correctiveInterventions,
    correctiveActionsByPanne,
    correctivePanneCategories,
    correctiveTravauxAFaire,
    correctiveIntervenants,
    activeLiveInterventionId,
    correctiveKpis,
    correctiveParetoAnomalies,
    correctiveParetoMachines,
    correctiveParetoTypes,
    correctivePreventiveRecommendations,
    modals,
    handlers: {
      ...entityActions,
      handleExportExcel,
      handleDownloadBlankTemplate,
      handleRecordMeterReading,
      handleBatchRecordMeterReadings,
      handleUpdateTask,
      handleDeleteTask,
      handleUpdateTaskCounter,
      handleMarkTaskDone,
      handleReviewPreventiveExecutionValidation,
      handleDeletePreventiveExecution,
      handleCreatePlanWithTasks,
      handleAddPreventiveAction,
      handleUpdatePreventiveAction,
      handleDeletePreventiveAction,
      handleAddPreventiveGuide,
      handleUpdatePreventiveGuide,
      handleDeletePreventiveGuide,
      handleResetPreventiveToBaseline,
      handleClearPreventiveForRealFactory,
      handleAddSortieExterne,
      handleUpdateSortieExterne,
      handleDeleteSortieExterne,
      handleMarkSortieReturned,
      handleMarkSortieMounted,
      handleClearSortiesForRealFactory,
      handleResetSortiesToBaseline,
      handleAddDemandeIntervention,
      handleConvertToBt,
      handleStartLiveIntervention,
      handleSubmitInterventionForValidation,
      handleReviewInterventionValidation,
      handleReviewSortieDemandValidation,
      handleClotureIntervention,
      handleUpdateCorrectiveIntervention,
      handleDeleteCorrectiveIntervention,
      handleBulkImportCorrective,
      handleResetCorrectiveToSeed,
      handleGetCorrectiveActionsForPanne,
      handleAddCorrectiveActionForPanne,
      handleUpdateCorrectiveActionForPanne,
      handleDeleteCorrectiveActionForPanne,
      handleAddPanne,
      handleUpdatePanne,
      handleDeletePanne,
      handleAddTravail,
      handleUpdateTravail,
      handleDeleteTravail,
      handleResetCorrectiveActions,
      handleForceSyncCorrectiveSeed,
      handleLoadDemoData,
      handleClearAllForRealFactory,
      handleLoadDemoSection,
      handleClearDemoSection,
    },
    setters: gmaoState,
    showToast,
  });

  if (shell.resolved === 'mobile') {
    return (
      <ErrorBoundary>
        <MobileShell
          currentUser={currentUser}
          onLogout={() => {
            try {
              storageService.setItem(STORAGE_KEYS.ACTIVE_TAB, 'dashboard');
            } catch {
              /* ignore */
            }
            setCurrentTab('dashboard');
            logout();
          }}
          setCurrentTab={setCurrentTab}
          machines={machines}
          zones={zones}
          stockItems={stockItems}
          technicians={technicians}
          preventiveTasks={preventiveTasks}
          preventiveExecutions={preventiveExecutions}
          correctiveInterventions={correctiveInterventions}
          sortieDemands={sortieDemands}
          mouvements={mouvements}
          activeLiveInterventionId={activeLiveInterventionId}
          onMarkTaskDone={handleMarkTaskDone}
          onAddDemandeIntervention={handleAddDemandeIntervention}
          onStartLiveIntervention={handleStartLiveIntervention}
          onSubmitInterventionForValidation={handleSubmitInterventionForValidation}
          onOpenMachineQrModal={(machineId) => {
            // G8-L1: Reject archived machines on QR lookup
            const resolution = resolveActiveMachineForQrScan(machines || [], machineId);
            if (resolution.status === 'ACTIVE') {
              setScannedQrMachine(resolution.machine);
            } else if (resolution.status === 'ARCHIVED') {
              showToast(
                `Machine ${resolution.machineId || resolution.candidateCode} archivée (hors service) — consultation terrain bloquée.`,
                'warning'
              );
            }
          }}
          externalTabRequest={mobileTabRequest}
          showToast={showToast}
          toast={toast}
          setToast={setToast}
        />

        <OfflineIndicator />
        <RuntimeErrorModal />
        <ConfirmDialog />

        {scannedQrMachine && (
          <MachineQrFieldModal
            machine={scannedQrMachine}
            initialMode="FICHE_TERRAIN"
            onClose={() => setScannedQrMachine(null)}
            onNavigateToPreventive={() => {
              // G8-M2: RBAC-guarded & shell-aware navigation from Mobile QR Modal
              const nav = resolveMobileQrNavigationAction(currentUser, 'preventive');
              if (!nav.allowed) {
                showToast('Accès refusé au module Préventif pour ce profil.', 'warning');
                return;
              }
              setScannedQrMachine(null);
              setCurrentTab('preventive');
              if (nav.action === 'MOBILE_INTERNAL_TAB') {
                setMobileTabRequest({ tab: nav.mobileTab, nonce: Date.now() });
              } else {
                shell.setMode('desktop');
              }
            }}
            onNavigateToQuickSortie={(m) => {
              // G8-M2: RBAC-guarded & shell-aware navigation to Quick Sortie (Desktop workflow)
              const nav = resolveMobileQrNavigationAction(currentUser, 'quick_sortie');
              if (!nav.allowed) {
                showToast('Accès refusé aux Sorties PDR pour ce profil.', 'warning');
                return;
              }
              setScannedQrMachine(null);
              navigation?.handleNavigateToQuickSortieFromMachine?.(m);
              shell.setMode('desktop');
            }}
            showToast={showToast}
          />
        )}
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <MainLayout
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        filters={filters}
        navigation={navigation}
        counts={{
          stock: stockItems.length,
          pdr_groups: (pdrGroups || []).length,
          pdrGroups: (pdrGroups || []).length,
          types: types.length,
          designations: effectiveDesignations.length,
          diagnostics: effectiveDesignations.length,
          machines: machines.length,
          families: effectiveFamilies.length,
          templates: effectiveTemplates.length,
          blueprints: (blueprints || []).length,
          preventive: (preventiveTasks || []).length,
          preventiveGuides: (preventiveGuides || []).length,
          preventiveActions: (preventiveActions || []).length,
          preventivePlans: (preventivePlans || []).length,
          corrective: (correctiveInterventions || []).length,
          corrective_di: (correctiveInterventions || []).filter(
            (i) => i.statut === 'DEMANDE' || i.statut === 'DEMANDE_CREEE' || i.statut === 'EN_ATTENTE_VALIDATION'
          ).length,
          corrective_bt: (correctiveInterventions || []).filter(
            (i) => i.statut === 'BT_PLANIFIE' || i.statut === 'EN_ATTENTE_PDR' || (i.statut === 'EN_COURS' && i.num_bt)
          ).length,
          corrective_live: (correctiveInterventions || []).filter((i) => i.statut === 'EN_COURS').length,
          corrective_cloture: (correctiveInterventions || []).filter((i) => i.statut === 'CLOTURE').length,
          pendingPreventiveValidation: (preventiveExecutions || []).filter(
            (ex) => ex.validation_status === 'PENDING_VALIDATION'
          ).length,
          pendingCorrectiveValidation: (correctiveInterventions || []).filter(
            (i) => i.validation_status === 'PENDING_VALIDATION' || i.statut === 'EN_ATTENTE_VALIDATION'
          ).length,
          pendingSortieDemands: (sortieDemands || []).filter(
            (d) => d.validation_status === 'PENDING_VALIDATION'
          ).length,
          openBtCount: (correctiveInterventions || []).filter(
            (i) => i.validation_status === 'PENDING_VALIDATION' || i.statut === 'EN_ATTENTE_VALIDATION' || i.statut === 'EN_COURS'
          ).length,
          pendingTasksCount: (preventiveExecutions || []).filter(
            (ex) => ex.validation_status === 'PENDING_VALIDATION'
          ).length,
          ruptureCount: (sortieDemands || []).filter(
            (d) => d.validation_status === 'PENDING_VALIDATION'
          ).length,
          warehouse: warehouseItemsComputed.length,
          entrepot: (entrepotComponents || []).length,
          comp_groups: (compGroups || []).length,
          compGroups: (compGroups || []).length,
          comp_families: (compFamilies || []).length,
          compFamilies: (compFamilies || []).length,
          comp_templates: (compTemplates || []).length,
          compTemplates: (compTemplates || []).length,
          part_groups: (partGroups || []).length,
          partGroups: (partGroups || []).length,
          partTypes: (partTypes || []).length,
          partDesignations: (partDesignations || []).length,
          zones: zones.length,
          technicians: technicians.length,
          operations: operations.length,
          equipment: (machines || []).filter((m) => getMachineAssetClass(m) === 'SYSTEM_GENERAL').length,
        }}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        fileInputRef={fileInputRef}
        handleImportFile={handleImportFile}
        handleExportExcel={handleExportExcel}
        exportMasterTopologyWorkbook={exportMasterTopologyWorkbook}
        exportInventoryMaterialsWorkbook={exportInventoryMaterialsWorkbook}
        exportMovementsUnifiedWorkbook={exportMovementsUnifiedWorkbook}
        linkedFileName={linkedFileName}
        onDirectLink={handleDirectFileLink}
        onDirectSave={handleDirectSave}
        stockItems={stockItems}
        machines={machines}
        zones={zones}
        technicians={technicians}
        preventiveTasks={preventiveTasks}
        onMarkTaskDone={handleMarkTaskDone}
        onAddMouvement={entityActions.handleAddMouvement}
        showToast={showToast}
        operationProgress={operationProgress}
      >
        <AppRouter
          currentTab={currentTab}
          setCurrentTab={setCurrentTab}
          props={routerProps}
        />

        <AppModals
          {...modals}
          types={types}
          stockItems={stockItems}
          effectiveFamilies={effectiveFamilies}
          effectiveTemplates={effectiveTemplates}
          blueprints={blueprints}
          zones={zones}
          technicians={technicians}
          machines={machines}
          operations={operations}
          handleAddArticle={entityActions.handleAddArticle}
          handleAddMachine={entityActions.handleAddMachine}
          handleAddTechnician={entityActions.handleAddTechnician}
          handleAddOperation={entityActions.handleAddOperation}
          handleAddZone={entityActions.handleAddZone}
          setCurrentTab={setCurrentTab}
          toast={toast}
          setToast={setToast}
        />

        {/* 100% Offline Status Indicator */}
        <OfflineIndicator />

        {/* Global Runtime Error System Modal */}
        <RuntimeErrorModal />

        {/* Unified UI-Safe Confirmation Modal */}
        <ConfirmDialog />

        {/* Mobile QR Scan Field Card Modal (?machine_qr=<CODE>) */}
        {scannedQrMachine && (
          <MachineQrFieldModal
            machine={scannedQrMachine}
            initialMode="FICHE_TERRAIN"
            onClose={() => setScannedQrMachine(null)}
            onNavigateToPreventive={() => setCurrentTab('preventive')}
            onNavigateToQuickSortie={(m) => {
              navigation?.handleNavigateToQuickSortieFromMachine?.(m);
            }}
            showToast={showToast}
          />
        )}
      </MainLayout>
    </ErrorBoundary>
  );
}
