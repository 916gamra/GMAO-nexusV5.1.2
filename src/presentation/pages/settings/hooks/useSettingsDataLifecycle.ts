import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { backupService } from '../../../../utils/BackupService';
import { auditService } from '../../../../utils/AuditService';
import { accessLogService } from '../../../../utils/AccessLogService';
import { logger } from '../../../../utils/Logger';
import { Logger } from '../../../../core/logger/LoggerService';
import { dataIntegrityService } from '../../../../services/dataIntegrityService';
import { performanceService } from '../../../../services/performanceService';
import { syncQueueService } from '../../../../services/syncQueueService';
import { errorTracker } from '../../../../services/ErrorTrackingService';
import { analytics } from '../../../../services/AnalyticsService';
import { StockCalculationService } from '../../../../domain/pdr/services/StockCalculationService';
import { stockIndex } from '../../../../application/IncrementalStockIndex';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { confirmAction } from '../../../../utils/confirmAction';
import type {
  IStockItem,
  IMouvement,
  IMachine,
  IMachineFamily,
  IMachineTemplate,
  IZone,
  ITechnician,
  IOperation,
  StockType,
  IWarehouseItem,
} from '../../../../types/domain';
import type {
  PreventiveTaskItem,
  CorrectiveInterventionItem,
  MachineElement,
  SortieExterneItem,
  StateUpdater,
} from '../../../../types/store';

export interface BackupSnapshotSummary {
  id: string;
  timestamp: string | number;
  userId: string;
  reason?: string;
}

export interface SettingsPerformanceStats {
  heapMB: number | string;
  recalcStats: ReturnType<typeof performanceService.getStats>;
}

export interface LifecycleAccountSummary {
  id: string;
  code?: string;
  username?: string;
  name?: string;
  libelle?: string;
  role: string;
  personnelId?: string | null;
  isActive?: boolean;
}

export interface UseSettingsDataLifecycleParams {
  activeTab: string;
  canManageSettings: boolean;
  canBackupSettings: boolean;
  rawStock: IStockItem[];
  setRawStock?: (val: StateUpdater<IStockItem[]>) => void;
  mouvements: IMouvement[];
  machines: IMachine[];
  families: IMachineFamily[];
  templates: IMachineTemplate[];
  zones: IZone[];
  technicians: ITechnician[];
  operations: IOperation[];
  types: Array<StockType | string>;
  warehouseItems: IWarehouseItem[];
  sortiesExterne: SortieExterneItem[];
  preventiveTasks: PreventiveTaskItem[];
  setPreventiveTasks?: (val: StateUpdater<PreventiveTaskItem[]>) => void;
  correctiveInterventions: CorrectiveInterventionItem[];
  setCorrectiveInterventions?: (val: StateUpdater<CorrectiveInterventionItem[]>) => void;
  machineElementsLedger: MachineElement[];
  setMachineElementsLedger?: (val: StateUpdater<MachineElement[]>) => void;
  accountsList: LifecycleAccountSummary[];
  showToast?: (message: string, type?: string) => void;
}

export function useSettingsDataLifecycle({
  activeTab,
  canManageSettings,
  canBackupSettings,
  rawStock,
  setRawStock,
  mouvements,
  machines,
  families,
  templates,
  zones,
  technicians,
  operations,
  types,
  warehouseItems,
  sortiesExterne,
  preventiveTasks,
  setPreventiveTasks,
  correctiveInterventions,
  setCorrectiveInterventions,
  machineElementsLedger,
  setMachineElementsLedger,
  accountsList,
  showToast,
}: UseSettingsDataLifecycleParams) {
  // Read-only JSON Inspector (Type B external consultation export)
  const [jsonTarget, setJsonTarget] = useState('rawStock');
  const [jsonText, setJsonText] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const originalJsonText = useMemo(() => {
    if (activeTab !== 'json-editor') return '';
    let targetData: unknown[] = [];
    if (jsonTarget === 'rawStock') targetData = rawStock;
    else if (jsonTarget === 'mouvements') targetData = mouvements;
    else if (jsonTarget === 'machines') targetData = machines;
    else if (jsonTarget === 'preventiveTasks' || jsonTarget === 'preventive')
      targetData = preventiveTasks;
    else if (jsonTarget === 'correctiveInterventions') targetData = correctiveInterventions;
    else if (jsonTarget === 'warehouseItems') targetData = warehouseItems;
    else if (jsonTarget === 'sortiesExterne') targetData = sortiesExterne;
    else if (jsonTarget === 'machineElementsLedger') targetData = machineElementsLedger;
    else if (jsonTarget === 'families') targetData = families;
    else if (jsonTarget === 'templates') targetData = templates;
    else if (jsonTarget === 'zones') targetData = zones;
    else if (jsonTarget === 'technicians') targetData = technicians;
    else if (jsonTarget === 'operations') targetData = operations;
    else if (jsonTarget === 'types') targetData = types;
    else if (jsonTarget === 'users')
      targetData = (accountsList || []).map((u) => ({
        id: u.id,
        username: u.username || u.code,
        name: u.name || u.libelle,
        role: u.role,
        personnelId: u.personnelId || null,
        isActive: u.isActive !== false,
      }));
    return JSON.stringify(targetData, null, 2);
  }, [
    activeTab,
    jsonTarget,
    rawStock,
    mouvements,
    machines,
    preventiveTasks,
    correctiveInterventions,
    warehouseItems,
    sortiesExterne,
    machineElementsLedger,
    families,
    templates,
    zones,
    technicians,
    operations,
    types,
    accountsList,
  ]);

  useEffect(() => {
    setJsonText(originalJsonText);
    setJsonError(null);
  }, [originalJsonText, activeTab]);

  const handleDownloadJSON = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour exporter les tables JSON.', 'error');
      return;
    }
    try {
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `gmao_typeB_${jsonTarget}_${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast?.(
        'Export JSON (Type B — consultation externe, non réimportable) téléchargé.',
        'success'
      );
    } catch {
      showToast?.('Erreur lors du téléchargement.', 'error');
    }
  };

  // Orphan & Integrity State
  const [backupsList, setBackupsList] = useState<BackupSnapshotSummary[]>([]);
  const [showBackupManagerModal, setShowBackupManagerModal] = useState(false);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [accessLogs, setAccessLogs] = useState<Array<Record<string, unknown>>>([]);
  const [auditSubTab, setAuditSubTab] = useState('access');
  const [integrityReport, setIntegrityReport] = useState<
    ReturnType<typeof dataIntegrityService.getIntegrityReport> | null
  >(null);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);
  const [currentChecksum, setCurrentChecksum] = useState('');
  const [syncQueueState, setSyncQueueState] = useState(() => syncQueueService.getState());
  const [perfStats, setPerfStats] = useState<SettingsPerformanceStats>({
    heapMB: 0,
    recalcStats: null,
  });
  const [errorReports, setErrorReports] = useState(() => errorTracker.getReports());
  const [analyticsEvents, setAnalyticsEvents] = useState(() => analytics.getEvents());

  const preventiveOrphans = useMemo(
    () =>
      dataIntegrityService
        .annotatePreventiveOrphans(preventiveTasks, machines)
        .filter((t) => Boolean(t._isOrphan)),
    [preventiveTasks, machines]
  );

  const correctiveOrphans = useMemo(
    () =>
      dataIntegrityService
        .annotateCorrectiveOrphans(correctiveInterventions, machines)
        .filter((i) => Boolean(i._isOrphan)),
    [correctiveInterventions, machines]
  );

  const systemGeneralBomLeaks = useMemo(
    () => dataIntegrityService.getSystemGeneralBomLeaks(machineElementsLedger, machines),
    [machineElementsLedger, machines]
  );

  const refreshTelemetry = useCallback(() => {
    setErrorReports(errorTracker.getReports());
    setAnalyticsEvents(analytics.getEvents());
  }, []);

  const handleExportErrorReports = () => {
    if (!canManageSettings && !canBackupSettings) {
      showToast?.('Accès refusé : privilèges Administrateur ou Sauvegarde requis.', 'error');
      return;
    }
    const jsonStr = errorTracker.exportReportsAsJson();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ciob_gmao_error_reports_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast?.("Rapport d'erreurs exporté en JSON", 'success');
  };

  const handleClearErrorReports = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour vider les erreurs.', 'error');
      return;
    }
    errorTracker.clearReports();
    refreshTelemetry();
    showToast?.('Journal des erreurs vidé avec succès', 'success');
  };

  const handleClearAnalytics = () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour réinitialiser les analytics.', 'error');
      return;
    }
    analytics.clearEvents();
    refreshTelemetry();
    showToast?.('Journal des événements analytics réinitialisé', 'success');
  };

  const runIntegrityCheck = useCallback(() => {
    setCheckingIntegrity(true);
    setTimeout(() => {
      try {
        const rep = dataIntegrityService.getIntegrityReport({
          stock: rawStock,
          movements: mouvements,
          machines,
          zones,
          technicians,
          operations,
          preventiveTasks,
          correctiveInterventions,
          machineElementsLedger,
        });
        const cs = dataIntegrityService.calculateChecksum({
          rawStock,
          mouvements,
          machines,
          families,
          zones,
          technicians,
        });
        setIntegrityReport(rep);
        setCurrentChecksum(cs);
      } catch (err) {
        Logger.error('Erreur diagnostic intégrité:', err, 'SettingsView');
      } finally {
        setCheckingIntegrity(false);
      }
    }, 120);
  }, [
    rawStock,
    mouvements,
    machines,
    zones,
    technicians,
    operations,
    preventiveTasks,
    correctiveInterventions,
    machineElementsLedger,
    families,
  ]);

  const handleRepairData = async () => {
    if (!canManageSettings) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour réparer la base.',
        'error'
      );
      return;
    }
    if (
      !(await confirmAction({
        title: 'Auto-réparation des anomalies',
        message:
          'Voulez-vous corriger automatiquement les anomalies de stocks négatifs, décalages de calculs Excel et valeurs manquantes ?',
        variant: 'warning',
      }))
    )
      return;
    const { repairedStock, fixedCount } = dataIntegrityService.autoHealData({
      rawStock,
      mouvements,
    });
    if (setRawStock) {
      setRawStock(repairedStock as IStockItem[]);
    } else {
      useGmaoStore.getState().setRawStock(repairedStock as IStockItem[]);
    }
    runIntegrityCheck();
    showToast?.(
      `${fixedCount} correction(s) et alignement(s) de formules appliqués avec succès.`,
      'success'
    );
  };

  const handlePurgeSystemGeneralBomLeaks = async () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    if (systemGeneralBomLeaks.length === 0) {
      showToast?.('Aucune fuite BOM sur Système Général détectée.', 'info');
      return;
    }
    if (
      await confirmAction({
        title: 'Détacher les éléments BOM de Système Général',
        message: `Supprimer ${systemGeneralBomLeaks.length} liaison(s) BOM de production rattachée(s) par erreur à un équipement Système Général ?`,
        variant: 'danger',
      })
    ) {
      const { kept, removedCount } = dataIntegrityService.purgeSystemGeneralBomLeaks(
        machineElementsLedger,
        machines
      );
      if (setMachineElementsLedger) {
        setMachineElementsLedger(kept as MachineElement[]);
      } else {
        useGmaoStore.getState().setMachineElementsLedger(kept as MachineElement[]);
      }
      runIntegrityCheck();
      showToast?.(
        `${removedCount} élément(s) BOM détaché(s) des équipements Système Général avec succès.`,
        'success'
      );
    }
  };

  const handlePurgePreventiveOrphans = async () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    const impact = dataIntegrityService.previewClearImpact({
      action: 'CLEAR_PREVENTIVE',
      machines,
      preventiveTasks,
      correctiveInterventions,
    });
    if (preventiveOrphans.length === 0) {
      showToast?.('Aucune tâche préventive orpheline à purger.', 'info');
      return;
    }
    if (
      await confirmAction({
        title: 'Purger les tâches orphelines',
        message: `Supprimer définitivement ${preventiveOrphans.length} tâche(s) préventive(s) orpheline(s) ?\n\n${impact.warnings[0] || ''}`,
        variant: 'danger',
      })
    ) {
      const { kept } = dataIntegrityService.purgeOrphanPreventiveTasks(preventiveTasks, machines);
      setPreventiveTasks?.(kept as PreventiveTaskItem[]);
      showToast?.(
        `${preventiveOrphans.length} tâche(s) orpheline(s) purgée(s) avec succès.`,
        'success'
      );
    }
  };

  const handlePurgeCorrectiveOrphans = async () => {
    if (!canManageSettings) {
      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
      return;
    }
    const impact = dataIntegrityService.previewClearImpact({
      action: 'CLEAR_CORRECTIVE',
      machines,
      preventiveTasks,
      correctiveInterventions,
    });
    if (correctiveOrphans.length === 0) {
      showToast?.('Aucune intervention corrective orpheline à purger.', 'info');
      return;
    }
    if (
      await confirmAction({
        title: 'Purger les interventions orphelines',
        message: `Supprimer définitivement ${correctiveOrphans.length} intervention(s) corrective(s) orpheline(s) ?\n\n${impact.warnings[0] || ''}`,
        variant: 'danger',
      })
    ) {
      const { kept } = dataIntegrityService.purgeOrphanCorrectiveInterventions(
        correctiveInterventions,
        machines
      );
      setCorrectiveInterventions?.(kept as CorrectiveInterventionItem[]);
      showToast?.(
        `${correctiveOrphans.length} intervention(s) orpheline(s) purgée(s) avec succès.`,
        'success'
      );
    }
  };

  const refreshPerformanceMetrics = useCallback(() => {
    setPerfStats({
      heapMB: performanceService.getMemoryUsage(),
      recalcStats: performanceService.getStats('Calcul_Formules_Twin_Stock'),
    });
    setSyncQueueState(syncQueueService.getState());
  }, []);

  const runPerformanceBenchmark = async () => {
    try {
      await performanceService.measure('Calcul_Formules_Twin_Stock', async () => {
        const mvtsMap = new Map<string, { in: number; out: number }>();
        for (const m of mouvements) {
          const r = String(m.ref || '').trim().toUpperCase();
          if (!r) continue;
          if (!mvtsMap.has(r)) mvtsMap.set(r, { in: 0, out: 0 });
          const item = mvtsMap.get(r)!;
          const normType: string = StockCalculationService.normalizeType(m.type);
          const qty = Math.max(0, Number(m.quantite) || 0);
          if (normType === 'ENTREE' || normType === 'RETOUR') {
            item.in += qty;
          } else if (normType === 'SORTIE') {
            item.out += qty;
          }
        }
        return rawStock.map((s: IStockItem) => {
          const r = String(s.ref || '').trim().toUpperCase();
          const mvt = mvtsMap.get(r);
          return {
            ...s,
            calc: (Number(s.stockInitial) || 0) + (mvt?.in || 0) - (mvt?.out || 0),
          };
        });
      });
      refreshPerformanceMetrics();
      showToast?.('Benchmark de performance calculé avec succès.', 'success');
    } catch (e) {
      Logger.error('Performance benchmark error:', e, 'SettingsView');
    }
  };

  const loadAccessLogs = useCallback(() => {
    const logs = accessLogService.getLogs();
    setAccessLogs(Array.isArray(logs) ? (logs as Array<Record<string, unknown>>) : []);
  }, []);

  const handleClearAccessLogs = async () => {
    if (!canManageSettings) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour vider le journal des accès.',
        'error'
      );
      return;
    }
    if (
      await confirmAction({
        title: 'Vider le journal des accès',
        message: 'Êtes-vous sûr de vouloir vider le journal des connexions et sessions ?',
        variant: 'danger',
      })
    ) {
      accessLogService.clearLogs();
      setAccessLogs([]);
      showToast?.('Journal des accès réinitialisé.', 'info');
    }
  };

  const loadBackups = useCallback(async () => {
    try {
      const list = await backupService.getBackupsList();
      setBackupsList(list || []);
    } catch (e) {
      Logger.error('Failed to load backups list:', e, 'SettingsView');
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    try {
      setLoadingAudit(true);
      const list = await auditService.getLog();
      setAuditLogs(Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []);
    } catch (e) {
      Logger.error('Failed to load audit logs:', e, 'SettingsView');
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  const runIntegrityCheckRef = useRef(runIntegrityCheck);
  useEffect(() => {
    runIntegrityCheckRef.current = runIntegrityCheck;
  }, [runIntegrityCheck]);

  useEffect(() => {
    if (activeTab === 'backup-audit') {
      loadBackups();
      loadAuditLogs();
      loadAccessLogs();
      runIntegrityCheckRef.current();
      refreshPerformanceMetrics();
    }
  }, [activeTab, loadBackups, loadAuditLogs, loadAccessLogs, refreshPerformanceMetrics]);

  const handleRestoreBackup = async (id: string) => {
    if (!canManageSettings && !canBackupSettings) {
      showToast?.('Accès refusé : privilèges Administrateur ou Sauvegarde requis.', 'error');
      return;
    }
    if (
      !(await confirmAction({
        title: 'Restaurer une sauvegarde',
        message:
          'Attention : Cette action va écraser toutes vos données actuelles. Confirmer ?',
        variant: 'danger',
      }))
    )
      return;
    try {
      const beforeSummary = {
        rawStockCount: rawStock.length,
        mouvementsCount: mouvements.length,
        machinesCount: machines.length,
      };
      const restored = await backupService.restoreBackup(id);
      if (!restored) {
        showToast?.('Sauvegarde introuvable ou impossible à restaurer.', 'error');
        return;
      }
      // Read freshly hydrated SSOT store and rebuild incremental stock index cleanly
      const store = useGmaoStore.getState();
      const restoredStock: IStockItem[] = Array.isArray(store.rawStock) ? store.rawStock : [];
      const restoredMvts: IMouvement[] = Array.isArray(store.mouvements) ? store.mouvements : [];
      const calcMap = new Map(
        StockCalculationService.calculateAllStocks(restoredStock, restoredMvts).map((c) => [
          String(c.ref || '').trim().toUpperCase(),
          c,
        ])
      );
      const recalculatedStock: IStockItem[] = restoredStock.map((art: IStockItem) => {
        const k = String(art?.ref || '').trim().toUpperCase();
        const c = calcMap.get(k);
        if (!c) return art;
        return {
          ...art,
          entrees: c.entrees,
          sorties: c.sorties,
          stockActuel: c.stockActuel,
          alerte: c.alerte,
        };
      });
      const initMap = new Map<string, number>();
      recalculatedStock.forEach((art: IStockItem) => {
        if (art?.ref) initMap.set(String(art.ref).trim().toUpperCase(), Number(art.stockInitial) || 0);
      });
      stockIndex.rebuild(restoredMvts, initMap);
      if (setRawStock) {
        setRawStock(recalculatedStock);
      } else {
        store.setRawStock(recalculatedStock);
      }
      store.appendAuditEvent?.({
        actionType: 'BACKUP_RESTORED',
        entityType: 'BACKUP_RESTORE',
        entityId: id,
        before: beforeSummary,
        after: {
          rawStockCount: recalculatedStock.length,
          mouvementsCount: restoredMvts.length,
          machinesCount: Array.isArray(store.machines) ? store.machines.length : 0,
        },
        meta: { summary: `Restauration du point de sauvegarde ${id}` },
      });
      await loadBackups();

      showToast?.('Restauration complète (SSOT + Stock recalculé) réussie !', 'success');
      logger.info('Backup restored manually', { backupId: id });
    } catch {
      showToast?.('Erreur lors de la restauration.', 'error');
    }
  };

  const handleExportBackup = async (id: string) => {
    if (!canManageSettings && !canBackupSettings) {
      showToast?.('Accès refusé : privilèges Administrateur ou Sauvegarde requis.', 'error');
      return;
    }
    try {
      await backupService.exportBackup(id);
      showToast?.('Export réussi !', 'success');
    } catch {
      showToast?.("Erreur lors de l'export.", 'error');
    }
  };

  return {
    jsonTarget,
    setJsonTarget,
    jsonText,
    jsonError,
    handleDownloadJSON,
    backupsList,
    showBackupManagerModal,
    setShowBackupManagerModal,
    auditLogs,
    loadingAudit,
    accessLogs,
    auditSubTab,
    setAuditSubTab,
    integrityReport,
    checkingIntegrity,
    currentChecksum,
    syncQueueState,
    perfStats,
    errorReports,
    analyticsEvents,
    preventiveOrphans,
    correctiveOrphans,
    systemGeneralBomLeaks,
    refreshTelemetry,
    handleExportErrorReports,
    handleClearErrorReports,
    handleClearAnalytics,
    runIntegrityCheck,
    handleRepairData,
    handlePurgeSystemGeneralBomLeaks,
    handlePurgePreventiveOrphans,
    handlePurgeCorrectiveOrphans,
    refreshPerformanceMetrics,
    runPerformanceBenchmark,
    loadAccessLogs,
    handleClearAccessLogs,
    loadBackups,
    loadAuditLogs,
    handleRestoreBackup,
    handleExportBackup,
  };
}
