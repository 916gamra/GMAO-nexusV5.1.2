import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ClipboardList, Server, X } from 'lucide-react';
import {
  CorrectivePlaybookItem,
  EngineeringRecord,
  RECORD_STATUS_OPTIONS,
  RecordFilterCriteria,
  RecordStatus,
  RecordType,
} from './domain/types';
import {
  publishFieldLedgerReturnSnapshot,
  SOLO_BRIDGE_CHANNEL_NAME,
  SOLO_BRIDGE_STORAGE_KEY,
} from './domain/soloNexusBridge';
import {
  createUniqueId,
  filterAndSortRecords,
  generateReportReference,
  getAvailableMonthsFromRecords,
} from './domain/ledgerLogic';
import { RECORD_STATUS_COLORS, RECORD_TYPE_META } from './domain/recordMeta';
import { collectFleetPmSchedule } from './domain/preventiveCalendarLogic';
import {
  addFailureCauseToCatalog,
  addFailureModeToCatalog,
  addMaintenanceActionToCatalog,
  addPreventiveProcedureToCatalog,
  CorrectiveCatalogState,
  loadCorrectiveCatalogState,
  saveCorrectiveCatalogState,
} from './domain/correctiveCatalogLogic';
import { formatTechnicianSignature } from './domain/profileAndZonesLogic';
import { buildPeerSyncPacket } from './domain/peerSyncProtocol';
import { useOnlineStatus, usePWAInstall } from './pwa/usePWAInstall';
import { useLedgerStore } from './hooks/useLedgerStore';
import { useNexusLanSync } from './hooks/useNexusLanSync';
import { useThemeMode } from './hooks/useThemeMode';
import { useLanguage } from './hooks/useLanguage';
import { useToast } from './hooks/useToast';
import { AppHeader, ActiveTab } from './components/AppHeader';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileNavigationSheet } from './components/MobileNavigationSheet';
import { JournalFiltersCard } from './components/JournalFiltersCard';
import { MobileFilterSheet } from './components/MobileFilterSheet';
import { DeleteConfirmModal, DeleteTarget } from './components/DeleteConfirmModal';
import { DashboardView } from './components/DashboardView';
import { MonthlyArchiveList } from './components/MonthlyArchiveList';
import { QuickActionFabMenu } from './components/QuickActionFabMenu';
import { QuickActionId } from './domain/quickActionLogic';
import type { PreventiveSubTab } from './components/PreventiveCatalogView';
import { SplashScreen } from './components/SplashScreen';
import { SelectOption } from './components/OneUISelect';
import { NotificationCenterSheet } from './components/NotificationCenterSheet';
import { NexusLanSyncSheet } from './components/NexusLanSyncSheet';

const StatsView = lazy(() =>
  import('./components/StatsView').then((m) => ({ default: m.StatsView }))
);
const EntryWizardModal = lazy(() =>
  import('./components/EntryWizardModal').then((m) => ({ default: m.EntryWizardModal }))
);
const MachineRegistryView = lazy(() =>
  import('./components/MachineRegistryView').then((m) => ({ default: m.MachineRegistryView }))
);
const ComponentsCatalogView = lazy(() =>
  import('./components/ComponentsCatalogView').then((m) => ({ default: m.ComponentsCatalogView }))
);
const SparePartsCatalogView = lazy(() =>
  import('./components/SparePartsCatalogView').then((m) => ({ default: m.SparePartsCatalogView }))
);
const PreventiveCatalogView = lazy(() =>
  import('./components/PreventiveCatalogView').then((m) => ({ default: m.PreventiveCatalogView }))
);
const CorrectiveCatalogView = lazy(() =>
  import('./components/CorrectiveCatalogView').then((m) => ({ default: m.CorrectiveCatalogView }))
);
const TechnicianToolboxView = lazy(() =>
  import('./components/TechnicianToolboxView').then((m) => ({ default: m.TechnicianToolboxView }))
);
const TechnicianProfileAdminView = lazy(() =>
  import('./components/TechnicianProfileAdminView').then((m) => ({
    default: m.TechnicianProfileAdminView,
  }))
);
const BackupView = lazy(() =>
  import('./components/BackupView').then((m) => ({ default: m.BackupView }))
);
const A4ReportSheet = lazy(() =>
  import('./components/A4ReportSheet').then((m) => ({ default: m.A4ReportSheet }))
);
const QrMachineScannerModal = lazy(() =>
  import('./components/QrMachineScannerModal').then((m) => ({
    default: m.QrMachineScannerModal,
  }))
);

function LazyTabSkeleton() {
  return (
    <div className="space-y-3 py-2" aria-busy="true">
      <div className="h-24 rounded-[24px] bg-white/80 border border-slate-900/[0.06] animate-pulse" />
      <div className="h-44 rounded-[24px] bg-white/70 border border-slate-900/[0.06] animate-pulse" />
    </div>
  );
}
import { usePwaUpdate } from './pwa/usePwaUpdate';
import {
  AppNotificationItem,
  buildFleetNotifications,
  countUnreadNotifications,
  loadNotificationReadState,
  NotificationActionTarget,
  saveNotificationReadState,
  SystemActivityMessage,
} from './domain/notificationEngine';
import { parseMachineQrPayload, triggerHaptic } from './utils/nativeHardware';

const INITIAL_FILTERS: RecordFilterCriteria = {
  machineId: 'ALL',
  family: 'ALL',
  type: 'ALL',
  status: 'ALL',
  month: 'ALL',
  searchQuery: '',
};

function getInitialTabFromUrl(): ActiveTab {
  if (typeof window === 'undefined') return 'dashboard';
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (
    tab === 'dashboard' ||
    tab === 'preventive' ||
    tab === 'journal' ||
    tab === 'machines' ||
    tab === 'components' ||
    tab === 'spares' ||
    tab === 'corrective_catalog' ||
    tab === 'toolbox' ||
    tab === 'profile' ||
    tab === 'stats' ||
    tab === 'backup'
  ) {
    return tab;
  }
  return 'dashboard';
}

export default function App() {
  const {
    machines,
    records,
    spareParts,
    stockMovements,
    auditLogs,
    zones,
    techNotes,
    workLogs,
    profile,
    localSyncConfig,
    documentsMeta,
    machineMap,
    storageBackend,
    storageDiagnostics,
    isLoaded,
    bootState,
    refreshStorageDiagnostics,
    saveRecord,
    approveRecord,
    deleteRecord,
    saveMachine,
    deleteMachineWithRecords,
    installAssemblyTemplate,
    addSparePartToCatalogue,
    updateSparePartStock,
    addCustomPmPlanToMachine,
    completePmPlanOneTap,
    updateMachineOperatingHours,
    saveZone,
    deleteZone,
    saveProfile,
    saveLocalSyncConfig,
    addWorkShiftLog,
    deleteWorkShiftLog,
    saveTechNote,
    deleteTechNote,
    uploadMachinePdfDocument,
    removeMachinePdfDocument,
    importPeerPacket,
    peerSyncSnapshot,
    peerInbox,
    lastIncomingPeerEvent,
    broadcastPeerPacket,
    pingAndPullPeerChannel,
    mergeReceivedInboxPacket,
    clearPeerInbox,
    importExcelBatch,
    importData,
    restoreSeedData,
    clearAllForEmptyFactory,
    importFromNexusSoloBridge,
    applyNexusSnapshotPayload,
  } = useLedgerStore();

  const { theme, toggleTheme } = useThemeMode();
  const { language, toggleLanguage, t } = useLanguage();
  const { toastMessage, showToast, clearToast } = useToast(3500);
  const isOnline = useOnlineStatus();
  const { isInstalled } = usePWAInstall();
  const { hasUpdate: hasPwaUpdate, applyUpdate: applyPwaUpdate } = usePwaUpdate();

  const nexusLanSync = useNexusLanSync({
    isOnline,
    isLoaded,
    onApplySnapshot: applyNexusSnapshotPayload,
    onNotify: showToast,
  });

  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return true;
    const params = new URLSearchParams(window.location.search);
    return params.get('autostart') !== '1';
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTabFromUrl);
  const [preventiveSubTab, setPreventiveSubTab] =
    useState<PreventiveSubTab>('calendar');
  const [activeDossierMachineId, setActiveDossierMachineId] = useState<string | null>(
    null
  );
  const [isMobileFilterSheetOpen, setIsMobileFilterSheetOpen] = useState(false);
  const [isNavigationSheetOpen, setIsNavigationSheetOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isLanSyncOpen, setIsLanSyncOpen] = useState(false);
  const [isQuickActionOpen, setIsQuickActionOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [notifReadState, setNotifReadState] = useState(loadNotificationReadState);
  const [systemMessages, setSystemMessages] = useState<SystemActivityMessage[]>([]);
  const didHandleDeepLinkRef = useRef(false);

  // Instant Quick-Action Deep-Link Triggers
  const [pmSubTabTrigger, setPmSubTabTrigger] = useState(0);
  const [machineCreateTrigger, setMachineCreateTrigger] = useState(0);
  const [machineMeterTrigger, setMachineMeterTrigger] = useState(0);
  const [componentMountTrigger, setComponentMountTrigger] = useState(0);
  const [spareCreateTrigger, setSpareCreateTrigger] = useState(0);

  // Step-by-Step Intervention Wizard Modal State
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [wizardInitialType, setWizardInitialType] = useState<RecordType>('corrective');
  const [editingRecord, setEditingRecord] = useState<EngineeringRecord | null>(null);
  const [preselectedMachineId, setPreselectedMachineId] = useState<string | null>(
    null
  );

  // Persistent Customizable Corrective + Preventive Standard Procedures Catalog
  const [correctiveCatalog, setCorrectiveCatalog] =
    useState<CorrectiveCatalogState>(loadCorrectiveCatalogState);

  const [printRecord, setPrintRecord] = useState<EngineeringRecord | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  const [filterCriteria, setFilterCriteria] =
    useState<RecordFilterCriteria>(INITIAL_FILTERS);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const technicianSignature = useMemo(
    () => formatTechnicianSignature(profile),
    [profile]
  );

  const pmScheduleSummary = useMemo(
    () => collectFleetPmSchedule(machines, todayIso),
    [machines, todayIso]
  );

  const overduePmBadgeCount =
    pmScheduleSummary.overdueCount + pmScheduleSummary.dueTodayCount;

  const pushSystemMessage = useCallback(
    (
      title: string,
      body: string,
      severity: SystemActivityMessage['severity'] = 'success',
      metaCode = 'JOURNAL'
    ) => {
      const msg: SystemActivityMessage = {
        id: createUniqueId('msg'),
        title,
        body,
        severity,
        metaCode,
        timestampIso: new Date().toISOString(),
      };
      setSystemMessages((prev) => [msg, ...prev].slice(0, 15));
    },
    []
  );

  const fleetNotifications = useMemo(
    () =>
      buildFleetNotifications({
        machines,
        records,
        spareParts,
        todayIso,
        hasPwaUpdate,
        storagePersisted: storageDiagnostics.persisted,
        isOnline,
        systemMessages,
      }),
    [
      hasPwaUpdate,
      isOnline,
      machines,
      records,
      spareParts,
      storageDiagnostics.persisted,
      systemMessages,
      todayIso,
    ]
  );

  const readNotificationIdSet = useMemo(
    () => new Set(notifReadState.readIds),
    [notifReadState.readIds]
  );

  const dismissedNotificationIdSet = useMemo(
    () => new Set(notifReadState.dismissedIds),
    [notifReadState.dismissedIds]
  );

  const unreadNotificationsCount = useMemo(
    () =>
      countUnreadNotifications(
        fleetNotifications,
        readNotificationIdSet,
        dismissedNotificationIdSet
      ),
    [dismissedNotificationIdSet, fleetNotifications, readNotificationIdSet]
  );

  const handleMarkNotificationRead = useCallback((id: string) => {
    setNotifReadState((prev) => {
      if (prev.readIds.includes(id)) return prev;
      const next = { ...prev, readIds: [...prev.readIds, id] };
      saveNotificationReadState(next);
      return next;
    });
  }, []);

  const handleMarkAllNotificationsRead = useCallback(() => {
    setNotifReadState((prev) => {
      const merged = Array.from(
        new Set([...prev.readIds, ...fleetNotifications.map((n) => n.id)])
      );
      const next = { ...prev, readIds: merged };
      saveNotificationReadState(next);
      return next;
    });
  }, [fleetNotifications]);

  const handleDismissNotification = useCallback((id: string) => {
    setNotifReadState((prev) => {
      const next = {
        readIds: prev.readIds.includes(id) ? prev.readIds : [...prev.readIds, id],
        dismissedIds: prev.dismissedIds.includes(id)
          ? prev.dismissedIds
          : [...prev.dismissedIds, id],
      };
      saveNotificationReadState(next);
      return next;
    });
  }, []);

  const resetFilters = useCallback(() => {
    setFilterCriteria(INITIAL_FILTERS);
  }, []);

  const filteredRecords = useMemo(
    () => filterAndSortRecords(records, machines, filterCriteria),
    [records, machines, filterCriteria]
  );

  const availableMonths = useMemo(
    () => getAvailableMonthsFromRecords(records),
    [records]
  );

  const monthFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Tous les mois (${records.length})` },
      ...availableMonths.map((m) => ({
        value: m.value,
        badge: m.value,
        label: `${m.label} (${m.count})`,
      })),
    ],
    [availableMonths, records.length]
  );

  const distinctFamilies = useMemo(
    () => Array.from(new Set(machines.map((m) => m.family))).sort((a, b) => a.localeCompare(b)),
    [machines]
  );

  const machineFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Toutes les machines (${machines.length})` },
      ...machines.map((m) => ({
        value: m.id,
        badge: m.code,
        label: m.name,
        subtitle: m.family,
      })),
    ],
    [machines]
  );

  const familyFilterOptions = useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: `Toutes les familles (${distinctFamilies.length})` },
      ...distinctFamilies.map((fam) => ({ value: fam, label: fam })),
    ],
    [distinctFamilies]
  );

  const statusFilterOptions = useMemo<SelectOption<'ALL' | RecordStatus>[]>(
    () => [
      { value: 'ALL', label: 'Tous les statuts' },
      ...RECORD_STATUS_OPTIONS.map((st) => ({
        value: st,
        label: st,
        dotColor: RECORD_STATUS_COLORS[st],
      })),
    ],
    []
  );

  const typeFilterOptions = useMemo<SelectOption<'ALL' | RecordType>[]>(
    () => [
      { value: 'ALL', label: 'Tous les types (3)' },
      ...(['corrective', 'preventive', 'note'] as const).map((tp) => ({
        value: tp,
        label: RECORD_TYPE_META[tp].label,
        dotColor: RECORD_TYPE_META[tp].dotColor,
      })),
    ],
    []
  );

  const { correctiveCount, preventiveCount, noteCount } = useMemo(() => {
    let corrective = 0;
    let preventive = 0;
    let note = 0;
    for (const r of records) {
      if (r.type === 'corrective') corrective++;
      else if (r.type === 'preventive') preventive++;
      else if (r.type === 'note') note++;
    }
    return {
      correctiveCount: corrective,
      preventiveCount: preventive,
      noteCount: note,
    };
  }, [records]);

  const activeAdvancedFilterCount =
    (filterCriteria.machineId !== 'ALL' ? 1 : 0) +
    (filterCriteria.family !== 'ALL' ? 1 : 0) +
    (filterCriteria.status !== 'ALL' ? 1 : 0) +
    (filterCriteria.month && filterCriteria.month !== 'ALL' ? 1 : 0);

  const handleOpenArchiveMonth = useCallback((monthKey: string) => {
    setFilterCriteria((prev) => ({
      ...prev,
      month: monthKey,
    }));
    setActiveTab('journal');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenArchiveByType = useCallback(
    (type: 'ALL' | 'corrective' | 'preventive' | 'note') => {
      setFilterCriteria({
        ...INITIAL_FILTERS,
        type,
      });
      setActiveTab('journal');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const handleOpenNewWizard = useCallback(
    (forMachineId: string | null = null, initialType: RecordType = 'corrective') => {
      setIsQuickActionOpen(false);
      setEditingRecord(null);
      setWizardInitialType(initialType);
      setPreselectedMachineId(forMachineId);
      setIsWizardOpen(true);
    },
    []
  );

  const handleSelectQuickAction = useCallback(
    (actionId: QuickActionId) => {
      setIsQuickActionOpen(false);
      setIsNavigationSheetOpen(false);
      switch (actionId) {
        case 'new_corrective':
          handleOpenNewWizard(activeDossierMachineId, 'corrective');
          return;
        case 'new_preventive':
          handleOpenNewWizard(activeDossierMachineId, 'preventive');
          return;
        case 'new_note':
          handleOpenNewWizard(activeDossierMachineId, 'note');
          return;
        case 'schedule_pm':
          setPreventiveSubTab('assign');
          setPmSubTabTrigger((n) => n + 1);
          setActiveTab('preventive');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        case 'mount_component':
          setComponentMountTrigger((n) => n + 1);
          setActiveTab('components');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        case 'create_spare':
          setSpareCreateTrigger((n) => n + 1);
          setActiveTab('spares');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        case 'create_machine':
          setActiveDossierMachineId(null);
          setMachineCreateTrigger((n) => n + 1);
          setActiveTab('machines');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
        case 'update_meter':
          setActiveDossierMachineId(null);
          setMachineMeterTrigger((n) => n + 1);
          setActiveTab('machines');
          window.scrollTo({ top: 0, behavior: 'smooth' });
          return;
      }
    },
    [activeDossierMachineId, handleOpenNewWizard]
  );

  const handleEditRecord = useCallback((record: EngineeringRecord) => {
    setEditingRecord(record);
    setPreselectedMachineId(record.machineId);
    setIsWizardOpen(true);
  }, []);

  const handleDuplicateRecord = useCallback(
    (record: EngineeringRecord) => {
      const duplicated: EngineeringRecord = {
        ...record,
        id: '',
        refNumber: generateReportReference(record.type, todayIso, records),
        date: todayIso,
        title: `${record.title} (Copie)`,
        revision: 1,
        isApproved: false,
        approvedAt: undefined,
        approvedBy: undefined,
      };
      setEditingRecord(duplicated);
      setPreselectedMachineId(record.machineId);
      setIsWizardOpen(true);
      showToast('Entrée dupliquée dans l’assistant.');
    },
    [records, showToast, todayIso]
  );

  const handleLaunchPlaybookInWizard = useCallback(
    (pb: CorrectivePlaybookItem) => {
      const nowIso = new Date().toISOString();
      const firstMachineId = machines[0]?.id || '';
      const draft: EngineeringRecord = {
        id: '',
        refNumber: generateReportReference('corrective', todayIso, records),
        machineId: firstMachineId,
        type: 'corrective',
        date: todayIso,
        title: pb.title,
        status: 'Opérationnel',
        downtime: '1h 00min',
        interventionDuration: '1h 00min',
        technician: technicianSignature,
        summary: `Intervention corrective suivant fiche réflexe ${pb.code}.`,
        rca: [
          {
            id: `rca_pb_${Date.now()}`,
            comp: pb.code,
            constat: pb.title,
            impact: pb.standardSteps[0] || pb.maintenanceActionCode,
            failureModeCode: pb.failureModeCode,
            failureCauseCode: pb.failureCauseCode,
            maintenanceActionCode: pb.maintenanceActionCode,
          },
        ],
        actions: pb.standardSteps.map((s) => `• ${s}`).join('\n'),
        recommendations: '',
        safetyNote: pb.safetyLotoNote,
        customFields: [],
        revision: 1,
        isApproved: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setEditingRecord(draft);
      setPreselectedMachineId(firstMachineId);
      setIsWizardOpen(true);
    },
    [machines, records, technicianSignature, todayIso]
  );

  const handleApproveRecord = useCallback(
    async (recordId: string) => {
      const res = await approveRecord(recordId);
      if (!res.ok) {
        triggerHaptic('warning');
        showToast(res.error || 'Consignation LOTO obligatoire non validée.');
        return;
      }
      const approved = records.find((r) => r.id === recordId);
      pushSystemMessage(
        'Rapport approuvé & verrouillé',
        approved
          ? `${approved.refNumber} — ${approved.title}`
          : 'Document signé et verrouillé en lecture seule.',
        'success',
        approved?.refNumber || 'AUDIT'
      );
      showToast('Rapport approuvé et verrouillé (Lecture seule).');
    },
    [approveRecord, pushSystemMessage, records, showToast]
  );

  const handleSaveRecord = useCallback(
    async (savedRecord: EngineeringRecord, openPrintPreview = false) => {
      const existed = await saveRecord(savedRecord);
      triggerHaptic('success');
      setEditingRecord(null);
      setIsWizardOpen(false);
      setPrintRecord(savedRecord);

      if (openPrintPreview) {
        setIsPrintModalOpen(true);
      }
      pushSystemMessage(
        existed ? 'Rapport mis à jour' : 'Nouveau rapport enregistré',
        `${savedRecord.refNumber} — ${savedRecord.title}`,
        'success',
        savedRecord.refNumber
      );
      showToast(
        existed
          ? `Rapport « ${savedRecord.refNumber} » mis à jour.`
          : `Nouveau rapport « ${savedRecord.refNumber} » enregistré.`
      );
    },
    [pushSystemMessage, saveRecord, showToast]
  );

  const handleSaveMachine = useCallback(
    async (savedMachine: Parameters<typeof saveMachine>[0]) => {
      const existed = await saveMachine(savedMachine);
      triggerHaptic('success');
      pushSystemMessage(
        existed ? 'Fiche machine mise à jour' : 'Nouvelle machine ajoutée',
        `${savedMachine.code} — ${savedMachine.name}`,
        'info',
        savedMachine.code
      );
      showToast(
        existed
          ? `Machine ${savedMachine.code} mise à jour.`
          : `Machine ${savedMachine.code} ajoutée au parc.`
      );
    },
    [pushSystemMessage, saveMachine, showToast]
  );

  const handleCompletePmOneTap = useCallback(
    async (machineId: string, pmPlanId: string, executionDateIso: string) => {
      const generatedRecord = await completePmPlanOneTap(
        machineId,
        pmPlanId,
        executionDateIso
      );
      if (generatedRecord) {
        triggerHaptic('success');
        pushSystemMessage(
          'Gamme PM validée ✓',
          `${generatedRecord.refNumber} — ${generatedRecord.title}`,
          'success',
          'PM OK'
        );
        showToast(`PM validée ✓ — Fiche ${generatedRecord.refNumber} enregistrée.`);
      }
    },
    [completePmPlanOneTap, pushSystemMessage, showToast]
  );

  const handleUpdateMachineMeter = useCallback(
    async (
      machineId: string,
      operatingHours: number,
      dailyOperatingHours?: number
    ) => {
      await updateMachineOperatingHours(
        machineId,
        operatingHours,
        dailyOperatingHours
      );
      triggerHaptic('light');
      showToast(`Compteur machine mis à jour : ${operatingHours} h.`);
    },
    [updateMachineOperatingHours, showToast]
  );

  const handleConfirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    triggerHaptic('warning');
    if (deleteTarget.kind === 'record') {
      await deleteRecord(deleteTarget.record.id);
      if (printRecord?.id === deleteTarget.record.id) setPrintRecord(null);
      showToast(`Entrée « ${deleteTarget.record.title} » supprimée.`);
    } else {
      if (activeDossierMachineId === deleteTarget.machine.id) {
        setActiveDossierMachineId(null);
      }
      if (printRecord?.machineId === deleteTarget.machine.id) setPrintRecord(null);
      await deleteMachineWithRecords(deleteTarget.machine.id);
      showToast(`Machine ${deleteTarget.machine.code} et ses entrées supprimées.`);
    }
    setDeleteTarget(null);
  }, [
    activeDossierMachineId,
    deleteMachineWithRecords,
    deleteRecord,
    deleteTarget,
    printRecord,
    showToast,
  ]);

  const handleOpenPrintModal = useCallback((record: EngineeringRecord) => {
    setPrintRecord(record);
    setIsPrintModalOpen(true);
  }, []);

  const handleOpenMachineDossier = useCallback((machineId: string) => {
    setActiveDossierMachineId(machineId);
    setActiveTab('machines');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Process PWA Shortcut & QR URL deep links (?action=new_corrective, ?machine=ELV-06) once loaded
  useEffect(() => {
    if (!isLoaded || didHandleDeepLinkRef.current || typeof window === 'undefined') {
      return;
    }
    didHandleDeepLinkRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const machineParam = params.get('machine') || params.get('code');
    const actionParam = params.get('action');

    if (machineParam) {
      const matched = parseMachineQrPayload(machineParam, machines);
      if (matched) {
        handleOpenMachineDossier(matched.id);
      }
    }

    if (actionParam === 'new_corrective') {
      handleOpenNewWizard(null, 'corrective');
    } else if (actionParam === 'new_preventive') {
      handleOpenNewWizard(null, 'preventive');
    } else if (actionParam === 'new_note') {
      handleOpenNewWizard(null, 'note');
    } else if (actionParam === 'scan_qr') {
      setIsQrScannerOpen(true);
    }
  }, [handleOpenMachineDossier, handleOpenNewWizard, isLoaded, machines]);

  // Surface live peer-to-peer packets received over WebSocket / BroadcastChannel
  const lastHandledPeerEventIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!lastIncomingPeerEvent) return;
    const pkt = lastIncomingPeerEvent.packet;
    if (lastHandledPeerEventIdRef.current === pkt.packetId) return;
    lastHandledPeerEventIdRef.current = pkt.packetId;

    const packetLabel = pkt.title || pkt.message || pkt.kind;
    triggerHaptic(pkt.urgency === 'CRITICAL' ? 'warning' : 'light');
    const prefix = lastIncomingPeerEvent.merged ? 'Sync LAN auto' : 'Paquet reçu';
    showToast(`${prefix} · ${pkt.senderName} : ${packetLabel}`);
    pushSystemMessage(
      `${prefix} (${pkt.senderName})`,
      packetLabel,
      pkt.urgency === 'CRITICAL' ? 'warning' : 'info',
      'SYNC LAN'
    );
  }, [lastIncomingPeerEvent, pushSystemMessage, showToast]);

  // Synchronize live Solo Expert bridge envelopes published by main Nexus GMAO
  const lastSoloBridgeSyncIsoRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isLoaded || typeof window === 'undefined') return;

    const trySyncBridge = async (notifyToast: boolean) => {
      try {
        const raw = localStorage.getItem(SOLO_BRIDGE_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw) as {
          schema?: string;
          exportedAt?: string;
          source?: string;
        };
        if (parsed?.schema !== 'GMAO_NEXUS_SOLO_BRIDGE_V1' || parsed?.source === 'FIELD_LEDGER') {
          return;
        }
        const stamp = parsed.exportedAt || '';
        if (stamp && lastSoloBridgeSyncIsoRef.current === stamp) {
          return;
        }
        lastSoloBridgeSyncIsoRef.current = stamp || 'synced';
        const outcome = await importFromNexusSoloBridge();
        if (outcome.synced && notifyToast) {
          showToast(
            `Pont Solo Expert synchronisé : ${outcome.machineCount} mach., ${outcome.recordCount} fiches, ${outcome.sparePartCount} SKUs.`
          );
          pushSystemMessage(
            'Pont Solo Expert Nexus GMAO',
            `${outcome.machineCount} machines · ${outcome.recordCount} interventions · ${outcome.sparePartCount} SKUs synchronisés.`,
            'info',
            'SOLO BRIDGE'
          );
        }
      } catch {
        // Ignore bridge parse errors
      }
    };

    const params = new URLSearchParams(window.location.search);
    const launchedFromNexus =
      params.get('from') === 'nexus-solo' || params.get('bridge') === 'solo_expert';
    void trySyncBridge(launchedFromNexus);

    const onStorage = (e: StorageEvent) => {
      if (e.key === SOLO_BRIDGE_STORAGE_KEY && e.newValue) {
        void trySyncBridge(true);
      }
    };
    window.addEventListener('storage', onStorage);

    let bc: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
        bc.onmessage = (event: MessageEvent) => {
          const msg = event?.data as { schema?: string; source?: string } | undefined;
          if (msg?.schema === 'GMAO_NEXUS_SOLO_BRIDGE_V1' && msg.source !== 'FIELD_LEDGER') {
            void trySyncBridge(true);
          }
        };
      } catch {
        bc = null;
      }
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      bc?.close();
    };
  }, [importFromNexusSoloBridge, isLoaded, pushSystemMessage, showToast]);

  // Publish debounced return snapshots back to Nexus SSOT whenever field work mutates under /solo-mobile
  const isMountedUnderNexusSolo =
    typeof window !== 'undefined' &&
    (window.location.pathname.startsWith('/solo-mobile') ||
      new URLSearchParams(window.location.search).get('from') === 'nexus-solo' ||
      new URLSearchParams(window.location.search).get('bridge') === 'solo_expert');

  const lastPublishedReturnSigRef = useRef<string>('');
  useEffect(() => {
    if (!isLoaded || !isMountedUnderNexusSolo) return;
    if (
      records.length === 0 &&
      stockMovements.length === 0 &&
      machines.length === 0 &&
      zones.length === 0
    ) {
      return;
    }
    const signature = [
      zones.length,
      machines.map((m) => `${m.id}:${m.operatingHours ?? ''}`).join(','),
      records.map((r) => `${r.id}:${r.status}:${r.updatedAt}`).join(','),
      stockMovements.map((s) => `${s.id}:${s.delta}`).join(','),
    ].join('|');

    // Skip publishing on initial cold mount before any real user mutation occurs
    if (!lastPublishedReturnSigRef.current) {
      lastPublishedReturnSigRef.current = signature;
      return;
    }
    if (lastPublishedReturnSigRef.current === signature) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastPublishedReturnSigRef.current = signature;
      publishFieldLedgerReturnSnapshot({
        zones,
        machines,
        records,
        stockMovements,
        profile,
      });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [isLoaded, isMountedUnderNexusSolo, zones, machines, records, stockMovements, profile]);

  // G8-L2: Lock destructive local Demo Seed & Empty Factory Reset when bridged/connected to Nexus GMAO
  const isNexusManaged = isMountedUnderNexusSolo || nexusLanSync.isAuthenticated;

  const handleRestoreSeed = useCallback(async () => {
    if (isNexusManaged) {
      showToast(
        'Action verrouillée en mode connecté Nexus GMAO : utilisez Paramètres Nexus pour gérer les données usine.'
      );
      return;
    }
    await restoreSeedData();
    resetFilters();
    showToast('Données de démonstration restaurées.');
  }, [isNexusManaged, resetFilters, restoreSeedData, showToast]);

  const handleClearEmptyFactory = useCallback(async () => {
    if (isNexusManaged) {
      showToast(
        'Action verrouillée en mode connecté Nexus GMAO : utilisez Paramètres Nexus pour gérer les données usine.'
      );
      return;
    }
    await clearAllForEmptyFactory();
    resetFilters();
    setPrintRecord(null);
    setActiveDossierMachineId(null);
    showToast('Base usine vidée (0 machines, 0 fiches, 0 SKUs).');
  }, [clearAllForEmptyFactory, isNexusManaged, resetFilters, showToast]);

  const handleExecutePmPlan = useCallback(
    (
      m: (typeof machines)[number],
      pm: NonNullable<(typeof machines)[number]['pmPlans']>[number]
    ) => {
      const nowIso = new Date().toISOString();
      const pmDraft: EngineeringRecord = {
        id: '',
        refNumber: generateReportReference('preventive', todayIso, records),
        machineId: m.id,
        type: 'preventive',
        date: todayIso,
        title: `[${pm.taskCode}] ${pm.title}`,
        status: 'Opérationnel',
        downtime:
          pm.machineCondition === 'SHUTDOWN' ? '0h 45min (Arrêt PM)' : '0h 00min',
        interventionDuration: '0h 45min',
        technician: technicianSignature,
        summary: `Exécution de la gamme préventive ${pm.taskCode} (${pm.isoActivity} · ${
          pm.strategy === 'CBM' ? 'Conditionnel CBM' : 'Systématique'
        }) sur l’assemblage IEC 81346 ${pm.bomNodeTag}.`,
        rca: [],
        actions: `• Exécution gamme ${pm.taskCode} sur ${pm.bomNodeTag}.\n• Critère d’acceptation ISO 14224 vérifié : ${pm.acceptanceCriteria}`,
        recommendations: `Prochaine échéance : dans ${pm.frequencyValue} ${
          pm.frequencyUnit === 'DAYS'
            ? 'jours'
            : pm.frequencyUnit === 'HOURS'
            ? 'heures'
            : 'cycles'
        }.`,
        safetyNote:
          pm.machineCondition === 'SHUTDOWN'
            ? `Machine consignée à l’arrêt (LOTO) pour exécution gamme ${pm.taskCode}.`
            : `Contrôle métrologique en marche selon gamme ${pm.taskCode}.`,
        customFields: [
          {
            id: 'cf_pm_tag',
            label: 'Tag Assemblage IEC 81346',
            value: pm.bomNodeTag,
          },
          {
            id: 'cf_pm_crit',
            label: 'Critère d’acceptation',
            value: pm.acceptanceCriteria,
          },
        ],
        revision: 1,
        isApproved: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setEditingRecord(pmDraft);
      setPreselectedMachineId(m.id);
      setIsWizardOpen(true);
      showToast(`Gamme ${pm.taskCode} chargée dans l’assistant.`);
    },
    [records, showToast, technicianSignature, todayIso]
  );

  // Catalog mutators (persist to localStorage)
  const handleAddFailureMode = useCallback(
    (input: Parameters<typeof addFailureModeToCatalog>[1]) => {
      const res = addFailureModeToCatalog(correctiveCatalog, input);
      if ('error' in res) return { ok: false, error: res.error };
      setCorrectiveCatalog(res.state);
      saveCorrectiveCatalogState(res.state);
      showToast(`Mode ISO « ${input.code.toUpperCase()} » ajouté.`);
      return { ok: true };
    },
    [correctiveCatalog, showToast]
  );

  const handleAddFailureCause = useCallback(
    (input: Parameters<typeof addFailureCauseToCatalog>[1]) => {
      const res = addFailureCauseToCatalog(correctiveCatalog, input);
      if ('error' in res) return { ok: false, error: res.error };
      setCorrectiveCatalog(res.state);
      saveCorrectiveCatalogState(res.state);
      showToast(`Cause « ${input.code.toUpperCase()} » ajoutée.`);
      return { ok: true };
    },
    [correctiveCatalog, showToast]
  );

  const handleAddMaintenanceAction = useCallback(
    (input: Parameters<typeof addMaintenanceActionToCatalog>[1]) => {
      const res = addMaintenanceActionToCatalog(correctiveCatalog, input);
      if ('error' in res) return { ok: false, error: res.error };
      setCorrectiveCatalog(res.state);
      saveCorrectiveCatalogState(res.state);
      showToast(`Action « ${input.code.toUpperCase()} » ajoutée.`);
      return { ok: true };
    },
    [correctiveCatalog, showToast]
  );

  const handleAddPreventiveProcedure = useCallback(
    (input: Parameters<typeof addPreventiveProcedureToCatalog>[1]) => {
      const res = addPreventiveProcedureToCatalog(correctiveCatalog, input);
      if ('error' in res) return { ok: false, error: res.error };
      setCorrectiveCatalog(res.state);
      saveCorrectiveCatalogState(res.state);
      showToast(`Procédure « ${res.created.code} » enregistrée.`);
      return { ok: true };
    },
    [correctiveCatalog, showToast]
  );

  const { componentsCount, pmPlansCount } = useMemo(() => {
    let comps = 0;
    let pms = 0;
    for (const m of machines) {
      comps += (m.bomNodes || []).length;
      pms += (m.pmPlans || []).length;
    }
    return { componentsCount: comps, pmPlansCount: pms };
  }, [machines]);

  const correctiveCodesCount =
    correctiveCatalog.failureModes.length +
    correctiveCatalog.failureCauses.length +
    correctiveCatalog.playbooks.length;

  const activePrintRecord = printRecord || records[0] || null;
  const activePrintMachine = machineMap.get(activePrintRecord?.machineId || '');

  const pageTitle =
    activeTab === 'dashboard'
      ? t('titleDashboard')
      : activeTab === 'preventive'
      ? t('titlePreventive')
      : activeTab === 'journal'
      ? t('titleArchives')
      : activeTab === 'machines'
      ? activeDossierMachineId
        ? `Dossier ${machineMap.get(activeDossierMachineId)?.code || ''}`
        : t('titleMachines')
      : activeTab === 'components'
      ? t('titleComponents')
      : activeTab === 'spares'
      ? t('titleSpares')
      : activeTab === 'corrective_catalog'
      ? t('titleCorrectiveCatalog')
      : activeTab === 'toolbox'
      ? t('titleToolbox')
      : activeTab === 'profile'
      ? t('titleProfile')
      : activeTab === 'stats'
      ? t('titleStats')
      : t('titleBackup');

  const handleTriggerNotificationAction = useCallback(
    async (_item: AppNotificationItem, action: NotificationActionTarget) => {
      setIsNotificationsOpen(false);
      if (action.kind === 'tab') {
        if (action.tab === 'preventive') {
          setPreventiveSubTab('calendar');
          setPmSubTabTrigger((n) => n + 1);
        }
        setActiveTab(action.tab);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      if (action.kind === 'machine') {
        handleOpenMachineDossier(action.machineId);
        return;
      }
      if (action.kind === 'record') {
        const target = records.find((r) => r.id === action.recordId);
        if (target) {
          handleEditRecord(target);
        } else {
          setActiveTab('journal');
        }
        return;
      }
      if (action.kind === 'apply_pwa_update') {
        applyPwaUpdate();
        return;
      }
      if (action.kind === 'request_persist') {
        await refreshStorageDiagnostics();
        showToast('Demande de stockage persistant vérifiée.');
      }
    },
    [
      applyPwaUpdate,
      handleEditRecord,
      handleOpenMachineDossier,
      records,
      refreshStorageDiagnostics,
      showToast,
    ]
  );

  const handlePushCurrentReturnToNexusLan = useCallback(async () => {
    await nexusLanSync.enqueueAndPushReturn({
      zones,
      machines,
      records,
      stockMovements,
      profile,
    });
  }, [machines, nexusLanSync, profile, records, stockMovements, zones]);

  const showFab =
    !isWizardOpen &&
    !isNavigationSheetOpen &&
    !isNotificationsOpen &&
    !isLanSyncOpen &&
    !isPrintModalOpen &&
    !isQrScannerOpen &&
    activeTab !== 'backup';

  return (
    <div className="min-h-dvh w-full bg-[#E5EAF2] text-[#0F172A] theme-transition flex justify-center">
      {/* STRICT LOCKED MOBILE PHONE SHELL (max-w-[430px] everywhere) */}
      <div className="w-full max-w-[430px] min-h-dvh flex flex-col overflow-x-clip bg-[#F2F4F7] shadow-[0_0_60px_-15px_rgba(15,23,42,0.22)] relative">
        {showSplash && (
          <SplashScreen
            bootState={bootState}
            theme={theme}
            onComplete={() => setShowSplash(false)}
          />
        )}

        <AppHeader
          activeTab={activeTab}
          isOnline={isOnline}
          storageBackend={storageBackend}
          theme={theme}
          language={language}
          unreadNotificationsCount={unreadNotificationsCount}
          isNotificationsOpen={isNotificationsOpen}
          t={t}
          onToggleTheme={toggleTheme}
          onToggleLanguage={toggleLanguage}
          onOpenNotifications={() => {
            triggerHaptic('light');
            setIsNavigationSheetOpen(false);
            setIsQuickActionOpen(false);
            setIsNotificationsOpen((prev) => !prev);
          }}
          onSelectTab={(tab) => {
            setIsNavigationSheetOpen(false);
            setIsNotificationsOpen(false);
            setIsQuickActionOpen(false);
            setActiveTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onReturnToNexus={
            isMountedUnderNexusSolo
              ? () => {
                  if (
                    records.length > 0 ||
                    stockMovements.length > 0 ||
                    machines.length > 0 ||
                    zones.length > 0
                  ) {
                    publishFieldLedgerReturnSnapshot({
                      zones,
                      machines,
                      records,
                      stockMovements,
                      profile,
                    });
                  }
                  window.location.assign('/?from=field-ledger');
                }
              : undefined
          }
        />

        {toastMessage && (
          <div
            role="status"
            className="oneui-toast-banner fixed bottom-[140px] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-[398px] rounded-full bg-[#0F172A] text-white px-4 py-2.5 text-xs font-semibold shadow-xl flex items-center justify-between gap-2 no-print"
          >
            <span className="truncate">{toastMessage}</span>
            <button
              type="button"
              onClick={clearToast}
              aria-label="Fermer la notification"
              className="text-slate-400 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <main className="flex-1 flex flex-col justify-between w-full px-3 pt-1.5 pb-28 no-print">
          <div className="flex-1 flex flex-col">
            {/* Compact Mobile Page Title */}
            <motion.div
              key={`title-${activeTab}-${activeDossierMachineId || 'root'}-${language}`}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2 }}
              className="flex items-end justify-between gap-2 px-1 pb-2"
            >
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold text-slate-900 tracking-tight leading-tight truncate">
                  {pageTitle}
                </h1>
                <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 mt-0.5 font-mono">
                  <span className="font-bold text-[#0369A1]">{records.length} fiches</span>
                  <span>·</span>
                  <span>{machines.length} mach.</span>
                  <span>·</span>
                  <span>{zones.length} zones</span>
                  <span>·</span>
                  <span>{spareParts.length} SKUs</span>
                  {isInstalled && <span>· PWA</span>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setIsNavigationSheetOpen(false);
                  setIsNotificationsOpen(false);
                  setIsQuickActionOpen(false);
                  setIsLanSyncOpen(true);
                }}
                aria-label="Ouvrir le Routeur LAN Nexus"
                aria-expanded={isLanSyncOpen}
                data-testid="btn-nexus-lan-sync"
                className={`min-h-[32px] font-mono text-[10px] font-extrabold px-2.5 py-1 rounded-full shrink-0 inline-flex items-center gap-1.5 border transition-all active:scale-[0.95] cursor-pointer ${
                  nexusLanSync.outboxCounts.conflict > 0
                    ? 'bg-rose-50 border-rose-200 text-[#BE123C]'
                    : nexusLanSync.outboxCounts.actionableCount > 0
                    ? 'bg-amber-50 border-amber-200 text-[#B45309]'
                    : nexusLanSync.isAuthenticated
                    ? 'bg-emerald-50 border-emerald-200 text-[#047857]'
                    : 'bg-white/90 border-slate-200/90 text-[#0369A1]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    nexusLanSync.outboxCounts.conflict > 0
                      ? 'bg-[#BE123C]'
                      : nexusLanSync.outboxCounts.actionableCount > 0
                      ? 'bg-[#B45309]'
                      : nexusLanSync.isAuthenticated
                      ? 'bg-[#047857]'
                      : 'bg-slate-400'
                  }`}
                />
                <Server className="w-3 h-3 shrink-0" />
                <span>
                  {nexusLanSync.isFlushing
                    ? 'Synchro…'
                    : nexusLanSync.outboxCounts.actionableCount > 0
                    ? `LAN · ${nexusLanSync.outboxCounts.actionableCount}`
                    : nexusLanSync.isAuthenticated
                    ? 'LAN OK'
                    : 'Nexus LAN'}
                </span>
              </button>
            </motion.div>

            <Suspense fallback={<LazyTabSkeleton />}>
            <AnimatePresence mode="wait">
              {activeTab === 'dashboard' && (
                <motion.div
                  key="tab-dashboard"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <DashboardView
                    machines={machines}
                    records={records}
                    spareParts={spareParts}
                    machineMap={machineMap}
                    t={t}
                    onCompletePmOneTap={handleCompletePmOneTap}
                    onExecutePmPlan={handleExecutePmPlan}
                    onOpenPreventiveCalendar={() => {
                      setPreventiveSubTab('calendar');
                      setActiveTab('preventive');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onOpenSparesCatalog={() => {
                      setActiveTab('spares');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onOpenStatsView={() => {
                      setActiveTab('stats');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onOpenArchiveMonth={handleOpenArchiveMonth}
                    onOpenMachineDossier={handleOpenMachineDossier}
                    onNewRecordForMachine={handleOpenNewWizard}
                    onOpenPrintModal={handleOpenPrintModal}
                    onEditRecord={handleEditRecord}
                  />
                </motion.div>
              )}

              {activeTab === 'stats' && (
                <motion.div
                  key="tab-stats"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <StatsView
                    machines={machines}
                    records={records}
                    machineMap={machineMap}
                    t={t}
                    onOpenArchiveMonth={handleOpenArchiveMonth}
                    onOpenArchiveByType={handleOpenArchiveByType}
                    onOpenMachineDossier={handleOpenMachineDossier}
                    onEditRecord={handleEditRecord}
                  />
                </motion.div>
              )}

              {activeTab === 'preventive' && (
                <motion.div
                  key="tab-preventive"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <PreventiveCatalogView
                    machines={machines}
                    records={records}
                    spareParts={spareParts}
                    machineMap={machineMap}
                    correctiveCatalog={correctiveCatalog}
                    initialSubTab={preventiveSubTab}
                    subTabTrigger={pmSubTabTrigger}
                    t={t}
                    onCompletePmOneTap={handleCompletePmOneTap}
                    onExecutePmPlan={handleExecutePmPlan}
                    onAddCustomPmPlan={async (input) => {
                      const created = await addCustomPmPlanToMachine(input);
                      if (created) {
                        showToast(`Gamme ${created.taskCode} planifiée sur le calendrier.`);
                      }
                      return created;
                    }}
                    onAddPreventiveProcedure={handleAddPreventiveProcedure}
                    onUpdateMachineMeter={handleUpdateMachineMeter}
                    onOpenMachineDossier={handleOpenMachineDossier}
                  />
                </motion.div>
              )}

              {activeTab === 'journal' && (
                <motion.div
                  key="tab-journal"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="space-y-3"
                >
                  <JournalFiltersCard
                    filterCriteria={filterCriteria}
                    onChangeFilters={setFilterCriteria}
                    onResetFilters={resetFilters}
                    onOpenMobileFilters={() => setIsMobileFilterSheetOpen(true)}
                    totalRecordsCount={records.length}
                    filteredCount={filteredRecords.length}
                    correctiveCount={correctiveCount}
                    preventiveCount={preventiveCount}
                    noteCount={noteCount}
                    activeAdvancedFilterCount={activeAdvancedFilterCount}
                    availableMonths={availableMonths}
                    t={t}
                  />

                  {filteredRecords.length === 0 ? (
                    <div className="bg-white border border-slate-900/[0.06] rounded-[24px] p-7 text-center">
                      <ClipboardList className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                      <h3 className="text-xs font-bold text-slate-800">
                        {t('archivesEmpty')}
                      </h3>
                      <button
                        type="button"
                        onClick={resetFilters}
                        className="mt-3 min-h-[42px] px-5 rounded-full bg-[#0369A1] text-white text-xs font-bold cursor-pointer"
                      >
                        {t('archivesReset')}
                      </button>
                    </div>
                  ) : (
                    <MonthlyArchiveList
                      records={filteredRecords}
                      machineMap={machineMap}
                      selectedMonth={filterCriteria.month || 'ALL'}
                      onSelectMonthFilter={(monthKey) =>
                        setFilterCriteria((prev) => ({ ...prev, month: monthKey }))
                      }
                      onOpenPrintModal={handleOpenPrintModal}
                      onEditRecord={handleEditRecord}
                      onDuplicateRecord={handleDuplicateRecord}
                      onDeleteRecord={(r) =>
                        setDeleteTarget({ kind: 'record', record: r })
                      }
                      onOpenMachineDossier={handleOpenMachineDossier}
                      onApproveRecord={handleApproveRecord}
                    />
                  )}
                </motion.div>
              )}

              {activeTab === 'machines' && (
                <motion.div
                  key="tab-machines"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <MachineRegistryView
                    machines={machines}
                    records={records}
                    spareParts={spareParts}
                    zones={zones}
                    documentsMeta={documentsMeta}
                    activeDossierMachineId={activeDossierMachineId}
                    t={t}
                    onSelectDossierMachine={setActiveDossierMachineId}
                    onSaveMachine={handleSaveMachine}
                    onDeleteMachine={(m) => {
                      const linkedCount = records.filter(
                        (r) => r.machineId === m.id
                      ).length;
                      setDeleteTarget({
                        kind: 'machine',
                        machine: m,
                        linkedRecordsCount: linkedCount,
                      });
                    }}
                    onSaveZone={saveZone}
                    onDeleteZone={async (zoneId) => {
                      await deleteZone(zoneId);
                    }}
                    onUploadPdfDocument={uploadMachinePdfDocument}
                    onDeletePdfDocument={removeMachinePdfDocument}
                    onNotify={showToast}
                    onUpdateMachineMeter={handleUpdateMachineMeter}
                    onNewRecordForMachine={(mId) => handleOpenNewWizard(mId)}
                    onExecutePmPlan={handleExecutePmPlan}
                    onInstallTemplate={async (mId, tplId, opts) => {
                      const tag = await installAssemblyTemplate(mId, tplId, opts);
                      if (tag) {
                        showToast(`Assemblage ${tag} installé + Gammes PM générées.`);
                      }
                      return tag;
                    }}
                    onOpenSparesCatalog={() => setActiveTab('spares')}
                    onOpenPrintModal={handleOpenPrintModal}
                    onEditRecord={handleEditRecord}
                    onDuplicateRecord={handleDuplicateRecord}
                    onDeleteRecord={(r) =>
                      setDeleteTarget({ kind: 'record', record: r })
                    }
                    onApproveRecord={handleApproveRecord}
                    onOpenQrScanner={() => {
                      triggerHaptic('light');
                      setIsQrScannerOpen(true);
                    }}
                    openCreateTrigger={machineCreateTrigger}
                    openMeterTrigger={machineMeterTrigger}
                  />
                </motion.div>
              )}

              {activeTab === 'components' && (
                <motion.div
                  key="tab-components"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <ComponentsCatalogView
                    machines={machines}
                    spareParts={spareParts}
                    onOpenMachineDossier={handleOpenMachineDossier}
                    onNewRecordForMachine={(mId) => handleOpenNewWizard(mId)}
                    onInstallTemplate={async (mId, tplId, opts) => {
                      const tag = await installAssemblyTemplate(mId, tplId, opts);
                      if (tag) {
                        showToast(`Assemblage ${tag} monté + Gammes PM héritées.`);
                      }
                      return tag;
                    }}
                    openMountTrigger={componentMountTrigger}
                  />
                </motion.div>
              )}

              {activeTab === 'spares' && (
                <motion.div
                  key="tab-spares"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <SparePartsCatalogView
                    spareParts={spareParts}
                    machines={machines}
                    onAddSparePart={(draft) => {
                      const created = addSparePartToCatalogue(draft);
                      showToast(
                        `Pièce SKU ${created.sku} (${created.groupNoun}) créée.`
                      );
                      return created;
                    }}
                    onUpdateSparePartStock={(sku, delta) => {
                      updateSparePartStock(sku, delta);
                      triggerHaptic('light');
                      showToast(
                        `Stock SKU ${sku} mis à jour (${delta > 0 ? `+${delta}` : delta}).`
                      );
                    }}
                    onOpenMachineDossier={handleOpenMachineDossier}
                    openCreateTrigger={spareCreateTrigger}
                  />
                </motion.div>
              )}

              {activeTab === 'corrective_catalog' && (
                <motion.div
                  key="tab-corrective-catalog"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <CorrectiveCatalogView
                    catalog={correctiveCatalog}
                    t={t}
                    onAddFailureMode={handleAddFailureMode}
                    onAddFailureCause={handleAddFailureCause}
                    onAddMaintenanceAction={handleAddMaintenanceAction}
                    onLaunchPlaybookInWizard={handleLaunchPlaybookInWizard}
                  />
                </motion.div>
              )}

              {activeTab === 'toolbox' && (
                <motion.div
                  key="tab-toolbox"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="min-w-0"
                >
                  <TechnicianToolboxView
                    techNotes={techNotes}
                    machines={machines}
                    profile={profile}
                    onSaveTechNote={saveTechNote}
                    onDeleteTechNote={deleteTechNote}
                    onBroadcastTechNote={async (note) => {
                      const packet = buildPeerSyncPacket({
                        profile,
                        kind: 'TECH_NOTE_SHARE',
                        title: `Savoir-Faire : ${note.title}`,
                        message: note.taskContext || note.summary || note.content.slice(0, 140),
                        urgency: note.safetyWarning ? 'WARNING' : 'INFO',
                        techNotes: [note],
                      });
                      return broadcastPeerPacket(packet);
                    }}
                    onNotify={showToast}
                  />
                </motion.div>
              )}

              {activeTab === 'profile' && (
                <motion.div
                  key="tab-profile"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                  className="min-w-0"
                >
                  <TechnicianProfileAdminView
                    profile={profile}
                    localSyncConfig={localSyncConfig}
                    peerSyncSnapshot={peerSyncSnapshot}
                    peerInbox={peerInbox}
                    workLogs={workLogs}
                    zones={zones}
                    machines={machines}
                    records={records}
                    spareParts={spareParts}
                    techNotes={techNotes}
                    onSaveProfile={saveProfile}
                    onSaveLocalSyncConfig={saveLocalSyncConfig}
                    onAddWorkShiftLog={addWorkShiftLog}
                    onDeleteWorkShiftLog={deleteWorkShiftLog}
                    onImportPeerPacket={importPeerPacket}
                    onBroadcastPeerPacket={broadcastPeerPacket}
                    onPingAndPullChannel={pingAndPullPeerChannel}
                    onMergeInboxPacket={mergeReceivedInboxPacket}
                    onClearInbox={clearPeerInbox}
                    onRequestPersistentStorage={refreshStorageDiagnostics}
                    onNotify={showToast}
                  />
                </motion.div>
              )}

              {activeTab === 'backup' && (
                <motion.div
                  key="tab-backup"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <BackupView
                    machines={machines}
                    records={records}
                    auditLogs={auditLogs}
                    spareParts={spareParts}
                    stockMovements={stockMovements}
                    zones={zones}
                    techNotes={techNotes}
                    workLogs={workLogs}
                    profile={profile}
                    overduePmCount={overduePmBadgeCount}
                    storageBackend={storageBackend}
                    storageDiagnostics={storageDiagnostics}
                    nexusLanConnected={nexusLanSync.isAuthenticated}
                    isNexusManaged={isNexusManaged}
                    nexusLanActorLabel={
                      nexusLanSync.session
                        ? `${nexusLanSync.session.actor.name} (${nexusLanSync.session.actor.role})`
                        : undefined
                    }
                    nexusLanHostUrl={nexusLanSync.hostUrl || nexusLanSync.defaultOrigin}
                    nexusLanPendingCount={nexusLanSync.outboxCounts.actionableCount}
                    nexusLanConflictCount={nexusLanSync.outboxCounts.conflict}
                    onOpenLanSyncSheet={() => setIsLanSyncOpen(true)}
                    onRequestPersistentStorage={refreshStorageDiagnostics}
                    onOpenQrScanner={() => setIsQrScannerOpen(true)}
                    onImportData={importData}
                    onImportExcelBatch={importExcelBatch}
                    onRestoreSeedData={handleRestoreSeed}
                    onClearEmptyFactory={handleClearEmptyFactory}
                  />
                </motion.div>
              )}
            </AnimatePresence>
            </Suspense>
          </div>

          <footer className="mt-5 pt-2.5 border-t border-slate-900/[0.06] text-center text-[10px] font-mono text-slate-500">
            Nexus GMAO · ISO 14224 · IEC 81346 · EN 13306 · eCl@ss
          </footer>
        </main>

        {/* FLOATING QUICK-ACTION COMMAND CARD + ROTATING FAB — LOCKED INSIDE 430px FRAME */}
        <QuickActionFabMenu
          isOpen={isQuickActionOpen}
          isVisible={showFab}
          activeMachineCode={
            activeDossierMachineId
              ? machineMap.get(activeDossierMachineId)?.code || null
              : null
          }
          t={t}
          onToggle={() => {
            triggerHaptic('light');
            setIsQuickActionOpen((prev) => !prev);
          }}
          onClose={() => setIsQuickActionOpen(false)}
          onSelectAction={handleSelectQuickAction}
        />

        {/* MATCHING 5-TAB FLOATING GLASS BOTTOM NAVIGATION */}
        <MobileBottomNav
          activeTab={activeTab}
          isCatalogSheetOpen={isNavigationSheetOpen}
          overduePmCount={overduePmBadgeCount}
          t={t}
          onSelectDashboard={() => {
            setIsNavigationSheetOpen(false);
            setIsQuickActionOpen(false);
            setActiveTab('dashboard');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectPreventive={() => {
            setIsNavigationSheetOpen(false);
            setIsQuickActionOpen(false);
            setPreventiveSubTab('calendar');
            setPmSubTabTrigger((n) => n + 1);
            setActiveTab('preventive');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectJournal={() => {
            setIsNavigationSheetOpen(false);
            setIsQuickActionOpen(false);
            setActiveTab('journal');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectMachines={() => {
            setIsNavigationSheetOpen(false);
            setIsQuickActionOpen(false);
            setActiveDossierMachineId(null);
            setActiveTab('machines');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenCatalogSheet={() => {
            setIsQuickActionOpen(false);
            setIsNavigationSheetOpen((prev) => !prev);
          }}
        />

        {/* CLEAN 4-CATALOG + TOOLBOX & PROFILE BOTTOM SHEET */}
        <MobileNavigationSheet
          isOpen={isNavigationSheetOpen}
          activeTab={activeTab}
          componentsCount={componentsCount}
          sparesCount={spareParts.length}
          pmPlansCount={pmPlansCount}
          correctiveCodesCount={correctiveCodesCount}
          techNotesCount={techNotes.length}
          t={t}
          onClose={() => setIsNavigationSheetOpen(false)}
          onSelectCatalog={(tab) => {
            if (tab === 'preventive') {
              setPreventiveSubTab('gammes');
              setPmSubTabTrigger((n) => n + 1);
            }
            setActiveTab(tab);
          }}
        />

        {/* IN-APP DETERMINISTIC NOTIFICATIONS CENTER BOTTOM SHEET */}
        <NotificationCenterSheet
          isOpen={isNotificationsOpen}
          items={fleetNotifications}
          readIds={readNotificationIdSet}
          dismissedIds={dismissedNotificationIdSet}
          unreadCount={unreadNotificationsCount}
          t={t}
          onClose={() => setIsNotificationsOpen(false)}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onDismissItem={handleDismissNotification}
          onTriggerAction={handleTriggerNotificationAction}
        />

        {/* NEXUS LAN ROUTER SYNC & DURABLE INDEXEDDB OUTBOX SHEET */}
        <NexusLanSyncSheet
          isOpen={isLanSyncOpen}
          isOnline={isOnline}
          lanSync={nexusLanSync}
          localCounts={{
            zones: zones.length,
            machines: machines.length,
            records: records.length,
            stockMovements: stockMovements.length,
          }}
          onPushCurrentReturn={handlePushCurrentReturnToNexusLan}
          onClose={() => setIsLanSyncOpen(false)}
        />

        {/* STEP-BY-STEP INTERVENTION WIZARD MODAL */}
        {isWizardOpen && (
          <Suspense fallback={null}>
            <EntryWizardModal
              isOpen={isWizardOpen}
              machines={machines}
              existingRecords={records}
              spareParts={spareParts}
              correctiveCatalog={correctiveCatalog}
              initialRecord={editingRecord}
              initialRecordType={wizardInitialType}
              preselectedMachineId={preselectedMachineId}
              defaultTechnicianSignature={technicianSignature}
              t={t}
              onSaveRecord={handleSaveRecord}
              onAddSparePart={(draft) => {
                const created = addSparePartToCatalogue(draft);
                showToast(`Pièce ${created.sku} (${created.groupNoun}) créée.`);
                return created;
              }}
              onClose={() => {
                setIsWizardOpen(false);
                setEditingRecord(null);
              }}
              onNavigateToMachines={() => {
                setIsWizardOpen(false);
                setActiveTab('machines');
              }}
            />
          </Suspense>
        )}

        {/* ARCHIVES ADVANCED FILTER BOTTOM SHEET */}
        <MobileFilterSheet
          isOpen={isMobileFilterSheetOpen}
          onClose={() => setIsMobileFilterSheetOpen(false)}
          filterCriteria={filterCriteria}
          onChangeFilters={setFilterCriteria}
          onResetAll={resetFilters}
          filteredCount={filteredRecords.length}
          machinesCount={machines.length}
          machineFilterOptions={machineFilterOptions}
          familyFilterOptions={familyFilterOptions}
          typeFilterOptions={typeFilterOptions}
          statusFilterOptions={statusFilterOptions}
          monthFilterOptions={monthFilterOptions}
        />

        <DeleteConfirmModal
          target={deleteTarget}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />

        {isQrScannerOpen && (
          <Suspense fallback={null}>
            <QrMachineScannerModal
              isOpen={isQrScannerOpen}
              machines={machines}
              onClose={() => setIsQrScannerOpen(false)}
              onMachineFound={(machine) => {
                setIsQrScannerOpen(false);
                handleOpenMachineDossier(machine.id);
                showToast(`Plaque QR reconnue : dossier ${machine.code} ouvert.`);
              }}
            />
          </Suspense>
        )}

        {activePrintRecord && (
          <Suspense fallback={null}>
            <A4ReportSheet
              record={
                records.find((r) => r.id === activePrintRecord.id) ||
                activePrintRecord
              }
              machine={activePrintMachine}
              spareParts={spareParts}
              companyName={profile.companyName}
              isModalOpen={isPrintModalOpen}
              onCloseModal={() => setIsPrintModalOpen(false)}
              onEditRecord={handleEditRecord}
              onApproveRecord={handleApproveRecord}
            />
          </Suspense>
        )}
      </div>
    </div>
  );
}
