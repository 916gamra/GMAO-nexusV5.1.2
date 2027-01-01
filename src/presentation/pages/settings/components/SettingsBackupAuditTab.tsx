import { useState, useMemo, useEffect } from 'react';
import {
  Shield,
  Laptop,
  Activity,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Gauge,
  Bug,
  Globe,
  RefreshCw,
  Trash2,
  LogIn,
  LogOut as LogOutIcon,
  Database,
  Download,
  RotateCcw,
  Zap,
  CheckCircle2,
  AlertTriangle,
  Link2,
  Wifi,
  Lock,
  Filter,
  ArrowUpRight,
  Fingerprint,
  History,
} from 'lucide-react';
import TrustAndProofCenterModal from '../../../components/trust/TrustAndProofCenterModal';
import TimeTravelInspectorModal from '../../../components/trust/TimeTravelInspectorModal';
import TelemetryAuditPanel from '../../../components/settings/TelemetryAuditPanel';
import { confirmAction } from '../../../../utils/confirmAction';
import { performanceService } from '../../../../services/performanceService';
import { syncQueueService } from '../../../../services/syncQueueService';
import type { dataIntegrityService, IntegrityIssueRecord } from '../../../../services/dataIntegrityService';
import type { ErrorReport } from '../../../../services/ErrorTrackingService';
import type { AnalyticsEvent } from '../../../../services/AnalyticsService';
import type { IStockItem, IMouvement } from '../../../../types/domain';
import type { IAuditEvent } from '../../../../types/audit';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import Action3DButton from '../../../components/common/Action3DButton';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES } from './settingsUi';
import SqliteHostDatabaseCard from './SqliteHostDatabaseCard';
import DataFolderPhaseL1Card from './DataFolderPhaseL1Card';
import StorageAuthorityClarityCard from './StorageAuthorityClarityCard';
import { storageService } from '../../../../utils/storageService';
import {
  folderSyncService,
  type FolderSyncStatusSnapshot,
} from '../../../../application/folderStore';
import {
  mergeAndDeduplicateAuditEvents,
  countDeduplicatedAuditEvents,
} from '../utils/settingsAuditHelpers';
import { useAuth } from '../../../../context/AuthContext';
import {
  AuthorizationService,
  type AuthActor,
} from '../../../../core/security/AuthorizationService';
import { ROLES, normalizeRole } from '../../../../core/security/Roles';

export interface AccessLogEntry {
  id?: string;
  status?: string;
  userName?: string;
  userRole?: string;
  stationName?: string;
  deviceId?: string;
  ip?: string;
  os?: string;
  browser?: string;
  screenRes?: string;
  loginTime?: string | number;
  logoutTime?: string | number;
  durationMinutes?: number;
  [key: string]: unknown;
}

export interface LegacyAuditLogEntry {
  id?: string;
  ts?: string;
  timestamp?: string;
  actorId?: string;
  userId?: string;
  actorName?: string;
  actorRole?: string;
  actionType?: string;
  action?: string;
  entityType?: string;
  entity?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  meta?: Record<string, unknown> & { summary?: string };
  [key: string]: unknown;
}

export interface BackupSummaryEntry {
  id?: string;
  timestamp?: string | number;
  userId?: string;
  reason?: string;
}

export type IntegrityReportData = ReturnType<typeof dataIntegrityService.getIntegrityReport>;

export interface PerfStatsSummary {
  heapMB: number | string;
  recalcStats: ReturnType<typeof performanceService.getStats>;
}

export interface SettingsBackupAuditTabProps {
  auditSubTab: string;
  setAuditSubTab: (tab: string) => void;
  onOpenPerformanceTab?: () => void;
  onOpenOverviewTab?: () => void;
  onOpenDirectoryTab?: () => void;
  linkedFileName?: string | null;
  accessLogs?: AccessLogEntry[];
  auditLogs?: LegacyAuditLogEntry[];
  backupsList?: Array<BackupSummaryEntry | string>;
  errorReports?: ErrorReport[];
  analyticsEvents?: AnalyticsEvent[];
  loadAccessLogs?: () => void;
  handleClearAccessLogs?: () => void | Promise<void>;
  loadAuditLogs?: () => void | Promise<void>;
  loadingAudit?: boolean;
  loadBackups?: () => void | Promise<void>;
  setShowBackupManagerModal: (show: boolean) => void;
  handleExportBackup: (id: string) => void | Promise<void>;
  handleRestoreBackup: (id: string) => void | Promise<void>;
  runIntegrityCheck?: () => void;
  checkingIntegrity?: boolean;
  handleRepairData?: () => void | Promise<void>;
  integrityReport?: IntegrityReportData | null;
  rawStock?: IStockItem[];
  mouvements?: IMouvement[];
  currentChecksum?: string;
  preventiveOrphans?: unknown[];
  correctiveOrphans?: unknown[];
  systemGeneralBomLeaks?: unknown[];
  handlePurgePreventiveOrphans?: () => void | Promise<void>;
  handlePurgeCorrectiveOrphans?: () => void | Promise<void>;
  handlePurgeSystemGeneralBomLeaks?: () => void | Promise<void>;
  handleBulkRelink?: (entityType: 'preventive' | 'corrective') => void;
  refreshPerformanceMetrics?: () => void;
  runPerformanceBenchmark?: () => void | Promise<void>;
  perfStats?: PerfStatsSummary;
  syncQueueState?: ReturnType<typeof syncQueueService.getState>;
  refreshTelemetry?: () => void;
  handleExportErrorReports?: () => void;
  handleClearErrorReports?: () => void;
  handleClearAnalytics?: () => void;
  showToast?: (message: string, type?: string) => void;
  currentUser?: AuthActor | null;
  canManageSettings?: boolean;
  canBackupSettings?: boolean;
}

/**
 * Access Logs, Data Audits, Restore Points, Data Integrity, Offline Sync Queue & Telemetry Hub.
 */
export default function SettingsBackupAuditTab({
  auditSubTab,
  setAuditSubTab,
  onOpenPerformanceTab,
  onOpenOverviewTab,
  onOpenDirectoryTab,
  linkedFileName = null,
  accessLogs = [],
  auditLogs = [],
  backupsList = [],
  errorReports = [],
  analyticsEvents = [],
  loadAccessLogs,
  handleClearAccessLogs,
  loadAuditLogs,
  loadingAudit,
  loadBackups,
  setShowBackupManagerModal,
  handleExportBackup,
  handleRestoreBackup,
  runIntegrityCheck,
  checkingIntegrity,
  handleRepairData,
  integrityReport,
  rawStock = [],
  mouvements = [],
  currentChecksum,
  preventiveOrphans = [],
  correctiveOrphans = [],
  systemGeneralBomLeaks = [],
  handlePurgePreventiveOrphans,
  handlePurgeCorrectiveOrphans,
  handlePurgeSystemGeneralBomLeaks,
  handleBulkRelink,
  refreshPerformanceMetrics,
  runPerformanceBenchmark,
  perfStats = { heapMB: 0, recalcStats: null },
  syncQueueState = {
    isOnline: true,
    isProcessing: false,
    queueLength: 0,
    pendingCount: 0,
    deferredBackoffCount: 0,
    failedCount: 0,
    durableCount: 0,
    ephemeralCount: 0,
    lastSuccessAt: null,
    lastError: null,
    lastErrorAt: null,
    items: [],
  },
  refreshTelemetry,
  handleExportErrorReports,
  handleClearErrorReports,
  handleClearAnalytics,
  showToast,
  currentUser,
  canManageSettings,
  canBackupSettings,
}: SettingsBackupAuditTabProps) {
  const auth = useAuth();
  const effectiveUser = (
    currentUser !== undefined ? currentUser : auth?.user ?? auth?.currentUser ?? null
  ) as AuthActor | null;
  const isAdmin =
    Boolean(effectiveUser) &&
    normalizeRole(effectiveUser.role) === ROLES.ADMIN &&
    AuthorizationService.hasPermission(effectiveUser, 'settings.manage') &&
    AuthorizationService.hasPermission(effectiveUser, 'users.manage');
  const effectiveCanManage =
    typeof canManageSettings === 'boolean'
      ? canManageSettings
      : Boolean(effectiveUser) &&
        AuthorizationService.hasPermission(effectiveUser, 'settings.manage');
  const effectiveCanBackup =
    typeof canBackupSettings === 'boolean'
      ? canBackupSettings || effectiveCanManage
      : Boolean(effectiveUser) &&
        (AuthorizationService.hasPermission(effectiveUser, 'settings.backup') ||
          AuthorizationService.hasPermission(effectiveUser, 'settings.manage'));

  const storeAuditEvents = useGmaoStore((s) => s.auditEvents);
  const [entityTypeFilter, setEntityTypeFilter] = useState<string>('ALL');
  const [showTrustCenter, setShowTrustCenter] = useState(false);
  const [showTimeTravelModal, setShowTimeTravelModal] = useState(false);
  const [folderSnap, setFolderSnap] = useState<FolderSyncStatusSnapshot>(() =>
    folderSyncService.getSnapshot()
  );
  const [persistenceDiag, setPersistenceDiag] = useState(() =>
    storageService.getPersistenceDiagnostics()
  );
  const [browserPersisted, setBrowserPersisted] = useState(false);

  useEffect(() => {
    let mounted = true;
    const unsubFolder = folderSyncService.subscribe((next) => {
      if (mounted) setFolderSnap(next);
    });
    const refreshDiag = () => {
      if (mounted) setPersistenceDiag(storageService.getPersistenceDiagnostics());
    };
    window.addEventListener('gmao:storage_health_changed', refreshDiag);
    window.addEventListener('gmao:idb_hydrated', refreshDiag);
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      void navigator.storage
        .persisted()
        .then((persisted) => {
          if (mounted) setBrowserPersisted(Boolean(persisted));
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
      unsubFolder();
      window.removeEventListener('gmao:storage_health_changed', refreshDiag);
      window.removeEventListener('gmao:idb_hydrated', refreshDiag);
    };
  }, []);

  const totalDeduplicatedAuditCount = useMemo(
    () => countDeduplicatedAuditEvents(storeAuditEvents, auditLogs),
    [storeAuditEvents, auditLogs]
  );

  const allDeduplicatedAuditEvents = useMemo<Array<IAuditEvent | LegacyAuditLogEntry>>(
    () => mergeAndDeduplicateAuditEvents(storeAuditEvents, auditLogs, 'ALL'),
    [storeAuditEvents, auditLogs]
  );

  const combinedAuditEvents = useMemo<Array<IAuditEvent | LegacyAuditLogEntry>>(
    () => mergeAndDeduplicateAuditEvents(storeAuditEvents, auditLogs, entityTypeFilter),
    [storeAuditEvents, auditLogs, entityTypeFilter]
  );

  const getSubTabClass = (isActive: boolean) =>
    `px-3.5 py-2 rounded-lg text-xs font-semibold transition-all duration-150 flex items-center gap-1.5 cursor-pointer select-none border ${
      isActive
        ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white border-slate-200/90 dark:border-slate-700 shadow-[0_1px_3px_rgba(15,23,42,0.07)]'
        : 'bg-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800/60 border-transparent'
    }`;

  return (
    <div className="space-y-6 max-w-full overflow-hidden">
      {/* Top Subtabs Switcher Card */}
      <SettingsSectionCard
        title="Traçabilité, Sécurité & Journal des Accès (Audit Logs)"
        description="Surveillance en temps réel des sessions de connexion, adresses IP des postes, points de restauration et intégrité relationnelle."
        icon={<Shield />}
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                data-testid="open-time-travel-inspector-btn"
                onClick={() => setShowTimeTravelModal(true)}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <History className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                <span>Historique Temporel &amp; Preuve Audit</span>
              </button>
            )}
            <button
              type="button"
              data-testid="open-trust-proof-center-btn"
              onClick={() => setShowTrustCenter(true)}
              className={SETTINGS_BUTTON_STYLES.primary}
            >
              <Fingerprint className="w-3.5 h-3.5" />
              <span>Centre de Preuve &amp; Zero-Trust</span>
            </button>
          </div>
        }
      >
        <div
          role="tablist"
          aria-label="Sous-sections Sauvegarde et Audit"
          className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/85 dark:bg-slate-950/70 rounded-xl border border-slate-200/90 dark:border-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'access'}
            onClick={() => setAuditSubTab('access')}
            className={getSubTabClass(auditSubTab === 'access')}
          >
            <Laptop
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'access'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span className="tabular-nums">Connexions &amp; Postes ({accessLogs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'events'}
            onClick={() => setAuditSubTab('events')}
            className={getSubTabClass(auditSubTab === 'events')}
          >
            <Activity
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'events'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span data-testid="audit-events-count-badge" className="tabular-nums">
              Actions &amp; Données ({totalDeduplicatedAuditCount})
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'backups'}
            onClick={() => setAuditSubTab('backups')}
            className={getSubTabClass(auditSubTab === 'backups')}
          >
            <Clock
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'backups'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span className="tabular-nums">Points de Restauration ({backupsList.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'integrity'}
            onClick={() => {
              setAuditSubTab('integrity');
              runIntegrityCheck?.();
            }}
            className={getSubTabClass(auditSubTab === 'integrity')}
          >
            <ShieldCheck
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'integrity'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span>Intégrité des Données</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'performance'}
            onClick={() => {
              setAuditSubTab('performance');
              refreshPerformanceMetrics?.();
            }}
            className={getSubTabClass(auditSubTab === 'performance')}
          >
            <Wifi
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'performance'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span className="tabular-nums">
              File Offline &amp; Sync
              {(syncQueueState?.pendingCount || 0) > 0 ? ` (${syncQueueState.pendingCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={auditSubTab === 'telemetry'}
            onClick={() => {
              setAuditSubTab('telemetry');
              refreshTelemetry?.();
            }}
            className={getSubTabClass(auditSubTab === 'telemetry')}
          >
            <Bug
              className={`w-3.5 h-3.5 ${
                auditSubTab === 'telemetry'
                  ? 'text-sky-700 dark:text-sky-400'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            />
            <span className="tabular-nums">Erreurs &amp; Analytics ({errorReports.length})</span>
          </button>
        </div>
      </SettingsSectionCard>

      {/* SUBTAB 1: ACCESS LOGS & SESSIONS */}
      {auditSubTab === 'access' && (
        <SettingsSectionCard
          title="Surveillance des Postes & Historique de Connexion"
          description="Enregistre l'adresse IP, le nom du poste/ordinateur, le navigateur, l'heure d'entrée et la durée d'utilisation."
          icon={<Globe className="w-4 h-4" />}
          headerRight={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadAccessLogs}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualiser</span>
              </button>
              <button
                type="button"
                disabled={!effectiveCanManage}
                onClick={() => {
                  if (!effectiveCanManage) {
                    showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
                    return;
                  }
                  void handleClearAccessLogs?.();
                }}
                className={SETTINGS_BUTTON_STYLES.dangerSoft}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Vider</span>
              </button>
            </div>
          }
          bodyClassName="p-0"
        >
          <div className="overflow-x-auto max-h-[500px]">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-bold uppercase sticky top-0 z-10 text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Statut &amp; Session</th>
                  <th className="px-3.5 py-2.5">Utilisateur Connecté</th>
                  <th className="px-3.5 py-2.5">Poste / Ordinateur</th>
                  <th className="px-3.5 py-2.5">Adresse IP</th>
                  <th className="px-3.5 py-2.5">Système &amp; Navigateur</th>
                  <th className="px-3.5 py-2.5">Heure Connexion</th>
                  <th className="px-3.5 py-2.5">Heure Déconnexion</th>
                  <th className="px-3.5 py-2.5 text-right">Durée Session</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {accessLogs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      Aucune session enregistrée dans l&apos;historique des accès.
                    </td>
                  </tr>
                ) : (
                  accessLogs.map((log: AccessLogEntry, idx: number) => (
                    <tr
                      key={`${log.id || log.loginTime || 'access'}-${idx}`}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            log.status === 'En cours'
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              log.status === 'En cours' ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
                            }`}
                          />
                          {log.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="font-bold text-slate-900 dark:text-slate-100">{log.userName}</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{log.userRole}</div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-bold font-mono">
                          <Laptop className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span>{log.stationName || 'Station-Client'}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                          ID: {log.deviceId}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span className="font-mono text-sky-900 dark:text-sky-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-0.5 rounded-full font-bold text-[11px]">
                          {log.ip}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">{log.os}</div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {log.browser} • {log.screenRes}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-700 dark:text-slate-300">
                        <div className="flex items-center gap-1">
                          <LogIn className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            {log.loginTime ? new Date(log.loginTime).toLocaleString('fr-FR') : '—'}
                          </span>
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        {log.logoutTime ? (
                          <div className="flex items-center gap-1">
                            <LogOutIcon className="w-3 h-3 text-rose-500 dark:text-rose-400" />
                            <span>{new Date(log.logoutTime).toLocaleString('fr-FR')}</span>
                          </div>
                        ) : (
                          <span className="italic text-emerald-600 dark:text-emerald-400 font-sans text-xs">
                            Session active...
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap text-right font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                        {log.durationMinutes ? `${log.durationMinutes} min` : '< 1 min'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SettingsSectionCard>
      )}

      {/* SUBTAB 2: APPEND-ONLY ENTERPRISE DATA & AUDIT EVENTS (AUDIT-LEDGER-P0) */}
      {auditSubTab === 'events' && (
        <SettingsSectionCard
          title="Journal d'Audit Append-Only (Opérations Critiques Avant / Après)"
          description="Registre immuable (STOCK_ITEM, MACHINE, REPLENISHMENT_ORDER, VALIDATIONS, FINANCIAL_BUDGET) — Lecture seule."
          icon={<Lock className="w-4 h-4" />}
          headerRight={
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white dark:bg-slate-950 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs">
                <Filter className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                <select
                  aria-label="Filtrer par type d'entité"
                  value={entityTypeFilter}
                  onChange={(e) => setEntityTypeFilter(e.target.value)}
                  className="text-xs font-bold text-slate-700 dark:text-slate-200 bg-transparent focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="dark:bg-slate-900">
                    Toutes les entités ({totalDeduplicatedAuditCount})
                  </option>
                  <option value="STOCK_ITEM" className="dark:bg-slate-900">
                    Articles Stock (STOCK_ITEM)
                  </option>
                  <option value="MACHINE" className="dark:bg-slate-900">
                    Machines &amp; Archivage (MACHINE)
                  </option>
                  <option value="REPLENISHMENT_ORDER" className="dark:bg-slate-900">
                    Commandes d&apos;Achat (REPLENISHMENT_ORDER)
                  </option>
                  <option value="CORRECTIVE_BT" className="dark:bg-slate-900">
                    Validation BT Correctif (CORRECTIVE_BT)
                  </option>
                  <option value="PREVENTIVE_EXECUTION" className="dark:bg-slate-900">
                    Validation Préventif (PREVENTIVE_EXECUTION)
                  </option>
                  <option value="SORTIE_DEMAND" className="dark:bg-slate-900">
                    Demandes Sortie PDR (SORTIE_DEMAND)
                  </option>
                  <option value="FINANCIAL_BUDGET" className="dark:bg-slate-900">
                    Budgets Financiers (FINANCIAL_BUDGET)
                  </option>
                  <option value="CURRENCY_CONFIG" className="dark:bg-slate-900">
                    Devise &amp; Fiscalité (CURRENCY_CONFIG)
                  </option>
                  <option value="BACKUP_RESTORE" className="dark:bg-slate-900">
                    Restaurations (BACKUP_RESTORE)
                  </option>
                </select>
              </div>
              <button
                type="button"
                onClick={loadAuditLogs}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                <span>Actualiser</span>
              </button>
            </div>
          }
          bodyClassName="p-0"
        >
          <div className="max-h-[480px] overflow-y-auto overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase sticky top-0 z-10 text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Horodatage</th>
                  <th className="px-3.5 py-2.5">Action</th>
                  <th className="px-3.5 py-2.5">Entité &amp; ID</th>
                  <th className="px-3.5 py-2.5">Acteur (Rôle)</th>
                  <th className="px-3.5 py-2.5">Avant ➔ Après</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {combinedAuditEvents.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500 dark:text-slate-400"
                    >
                      Aucun événement d&apos;audit enregistré pour ce filtre
                    </td>
                  </tr>
                ) : (
                  combinedAuditEvents.slice(0, 100).map((log, idx: number) => {
                    const actionKey = String(log.actionType || '').trim().toUpperCase();
                    const actionBadgeTone =
                      actionKey === 'HSE_HABILITATION_OVERRIDE'
                        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-800/70'
                        : actionKey === 'PROXY_UNLINKED_SORTIE'
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800/70'
                          : actionKey === 'COORDINATOR_DIRECT_EXECUTION'
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-900 dark:text-sky-200 border-sky-300 dark:border-sky-800/70'
                            : 'bg-slate-100 dark:bg-slate-800 text-sky-900 dark:text-sky-300 border-slate-200 dark:border-slate-700';
                    const afterObj =
                      log.after && typeof log.after === 'object'
                        ? (log.after as Record<string, unknown>)
                        : null;
                    const recordedByName =
                      typeof afterObj?.recorded_by_name === 'string' && afterObj.recorded_by_name.trim()
                        ? afterObj.recorded_by_name.trim()
                        : '';
                    const executedByName =
                      typeof afterObj?.executed_by_name === 'string' && afterObj.executed_by_name.trim()
                        ? afterObj.executed_by_name.trim()
                        : '';
                    const entryChannel =
                      typeof afterObj?.entry_channel === 'string' && afterObj.entry_channel.trim()
                        ? afterObj.entry_channel.trim()
                        : '';

                    return (
                      <tr
                        key={`${log.id || log.ts || 'audit'}-${idx}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                          {log.ts ? new Date(log.ts).toLocaleString('fr-FR') : '—'}
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[10px] font-bold font-mono ${actionBadgeTone}`}
                          >
                            {log.actionType}
                          </span>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <div className="font-bold text-slate-800 dark:text-slate-200">{log.entityType}</div>
                          <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                            {log.entityId}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          <div className="font-bold text-slate-700 dark:text-slate-200">{log.actorName}</div>
                          <div className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                            {log.actorRole}
                          </div>
                        </td>
                        <td className="px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 max-w-md">
                          {typeof log.meta?.summary === 'string' && log.meta.summary ? (
                            <div className="font-medium text-slate-800 dark:text-slate-100 mb-0.5">
                              {log.meta.summary}
                            </div>
                          ) : null}
                          {(recordedByName || executedByName) && (
                            <div
                              data-testid="audit-dual-attribution-line"
                              className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold text-slate-700 dark:text-slate-200 mb-0.5"
                            >
                              {recordedByName && <span>Saisi par : {recordedByName}</span>}
                              {executedByName && <span>• Exécuté par : {executedByName}</span>}
                              {entryChannel && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[9.5px] text-slate-600 dark:text-slate-300">
                                  {entryChannel}
                                </span>
                              )}
                            </div>
                          )}
                          <div
                            className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate"
                            title={`${JSON.stringify(log.before)} -> ${JSON.stringify(log.after)}`}
                          >
                            {log.before ? JSON.stringify(log.before) : '∅'} ➔{' '}
                            {log.after ? JSON.stringify(log.after) : '∅'}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </SettingsSectionCard>
      )}

      {/* SUBTAB 3: BACKUPS & RESTORE */}
      {auditSubTab === 'backups' && (
        <div className="space-y-4">
          <StorageAuthorityClarityCard
            variant="compact"
            folderSnap={folderSnap}
            browserEngine={persistenceDiag.engine}
            browserFailedKeysCount={
              Array.isArray(persistenceDiag.failedKeys) ? persistenceDiag.failedKeys.length : 0
            }
            browserPersisted={browserPersisted}
            linkedFileName={linkedFileName}
            onOpenOverviewTab={onOpenOverviewTab}
            onOpenDirectoryTab={onOpenDirectoryTab}
          />
          <SqliteHostDatabaseCard showToast={showToast} />
          <DataFolderPhaseL1Card
            showToast={showToast}
            onOpenIntegrityTab={() => setAuditSubTab('integrity')}
          />

          <SettingsSectionCard
            title="Points de Restauration Navigateur (localStorage / IndexedDB)"
            description="Snapshots locaux conservés dans ce navigateur pour restauration rapide ou export JSON. Distincts de l'auto-sauvegarde disque SQLite Hôte (VACUUM INTO) et du dossier PC GMAO_Data/."
            icon={<Database className="w-4 h-4" />}
            headerRight={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!effectiveCanBackup}
                  onClick={() => {
                    if (!effectiveCanBackup) {
                      showToast?.('Accès refusé : privilèges Sauvegarde ou Administrateur requis.', 'error');
                      return;
                    }
                    setShowBackupManagerModal(true);
                  }}
                  className={SETTINGS_BUTTON_STYLES.primary}
                >
                  <Database className="w-3.5 h-3.5" />
                  <span>Gestionnaire Avancé de Sauvegardes</span>
                </button>
                <button
                  type="button"
                  onClick={loadBackups}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Actualiser</span>
                </button>
              </div>
            }
            bodyClassName="p-0"
          >
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-bold uppercase text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Date &amp; Heure</th>
                  <th className="px-3.5 py-2.5">Utilisateur</th>
                  <th className="px-3.5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {backupsList.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      className="px-4 py-6 text-center text-slate-500 dark:text-slate-400"
                    >
                      Aucune sauvegarde disponible
                    </td>
                  </tr>
                ) : (
                  backupsList.map((b: BackupSummaryEntry | string, idx: number) => {
                    const backupId = typeof b === 'string' ? b : b?.id || `backup-${idx}`;
                    const rawTs = typeof b === 'object' ? b?.timestamp : null;
                    const displayDate = rawTs ? new Date(rawTs).toLocaleString('fr-FR') : backupId;
                    const displayUser =
                      typeof b === 'object' ? b?.userId || b?.reason || 'Système' : 'Système';
                    return (
                      <tr
                        key={`${backupId}-${idx}`}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <td className="px-3.5 py-2.5 whitespace-nowrap font-mono tabular-nums text-[11px] text-slate-800 dark:text-slate-200">
                          {displayDate}
                        </td>
                        <td className="px-3.5 py-2.5 truncate max-w-[180px] text-slate-700 dark:text-slate-300">
                          {displayUser}
                        </td>
                        <td className="px-3.5 py-2.5 text-right flex items-center justify-end gap-2">
                          <Action3DButton
                            variant="circle"
                            color="sky"
                            icon={Download}
                            disabled={!effectiveCanBackup}
                            onClick={() => handleExportBackup(backupId)}
                            title="Exporter en JSON"
                            ariaLabel="Exporter en JSON"
                            className="!w-8 !h-8"
                          />
                          <Action3DButton
                            variant="circle"
                            color="slate"
                            icon={RotateCcw}
                            disabled={!effectiveCanBackup}
                            onClick={() => handleRestoreBackup(backupId)}
                            title="Restaurer cette version"
                            ariaLabel="Restaurer cette version"
                            className="!w-8 !h-8"
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </SettingsSectionCard>
        </div>
      )}

      {/* SUBTAB 4: DATA INTEGRITY & TWIN EXCEL FORMULAS */}
      {auditSubTab === 'integrity' && (
        <div className="space-y-4">
          <SettingsSectionCard
            title="Diagnostic d'Intégrité des Données & Formules Jumelles"
            description="Vérifie la concordance mathématique (Stock Actuel = Initial + Entrées - Sorties), l'absence de valeurs négatives et l'empreinte Checksum."
            icon={<ShieldCheck className="w-4 h-4" />}
            headerRight={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={runIntegrityCheck}
                  disabled={checkingIntegrity}
                  className={SETTINGS_BUTTON_STYLES.primary}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingIntegrity ? 'animate-spin' : ''}`} />
                  <span>{checkingIntegrity ? 'Vérification...' : "Lancer l'Audit"}</span>
                </button>
                <button
                  type="button"
                  disabled={!effectiveCanManage}
                  onClick={handleRepairData}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  <Zap className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  <span>Réparer Auto</span>
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Statut Global</div>
                <div className="text-base font-black mt-1 flex items-center gap-1.5">
                  {integrityReport?.overall?.valid ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-300">100% Conforme</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      <span className="text-amber-700 dark:text-amber-300 tabular-nums">
                        {integrityReport?.overall?.totalErrors || 0} anomalie(s)
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Articles Contrôlés</div>
                <div className="text-base font-black text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
                  {rawStock.length} articles
                </div>
              </div>
              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Mouvements Audités</div>
                <div className="text-base font-black text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
                  {mouvements.length} lignes
                </div>
              </div>
              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">Empreinte Checksum</div>
                <div
                  className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 mt-1 truncate"
                  title={currentChecksum}
                >
                  0x{currentChecksum || 'N/A'}
                </div>
              </div>
            </div>
          </SettingsSectionCard>

          {/* Bulk Orphan Cleanup Panel */}
          <SettingsSectionCard
            title="Gestion des Liaisons Orphelines (Intégrité Relationnelle)"
            description="Détection et nettoyage des tâches ou interventions pointant vers des machines supprimées ou archivées."
            icon={<ShieldAlert className="w-4 h-4" />}
            headerRight={
              <span className="px-2.5 py-1 rounded-lg text-xs font-mono tabular-nums font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
                {preventiveOrphans.length + correctiveOrphans.length + systemGeneralBomLeaks.length}{' '}
                Anomalie(s) relationnelle(s)
              </span>
            }
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Preventive Orphans */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Tâches Préventives
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-bold border ${
                        preventiveOrphans.length > 0
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      }`}
                    >
                      {preventiveOrphans.length} orpheline(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Liées à des machines inexistantes ou archivées.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={handlePurgePreventiveOrphans}
                    disabled={!effectiveCanManage || preventiveOrphans.length === 0}
                    className={SETTINGS_BUTTON_STYLES.danger}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Purger Préventif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkRelink?.('preventive')}
                    disabled={!effectiveCanManage || preventiveOrphans.length === 0}
                    className={SETTINGS_BUTTON_STYLES.primary}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Relier en Masse</span>
                  </button>
                </div>
              </div>

              {/* Corrective Orphans */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Interventions Correctives &amp; BTs
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-bold border ${
                        correctiveOrphans.length > 0
                          ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      }`}
                    >
                      {correctiveOrphans.length} orpheline(s)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Demandes et ordres de travail sans machine active.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={handlePurgeCorrectiveOrphans}
                    disabled={!effectiveCanManage || correctiveOrphans.length === 0}
                    className={SETTINGS_BUTTON_STYLES.danger}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Purger Correctif</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkRelink?.('corrective')}
                    disabled={!effectiveCanManage || correctiveOrphans.length === 0}
                    className={SETTINGS_BUTTON_STYLES.primary}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Relier en Masse</span>
                  </button>
                </div>
              </div>

              {/* Système Général BOM Immunity */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between space-y-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                      Immunité BOM · Système Général
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-mono tabular-nums font-bold border ${
                        systemGeneralBomLeaks.length > 0
                          ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800/70'
                          : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                      }`}
                    >
                      {systemGeneralBomLeaks.length} fuite(s) BOM
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    Détecte si des organes BOM de production (machineElementsLedger) sont rattachés par erreur à un équipement Système Général.
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={handlePurgeSystemGeneralBomLeaks}
                    disabled={!effectiveCanManage || systemGeneralBomLeaks.length === 0}
                    className={SETTINGS_BUTTON_STYLES.danger}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Détacher Organes BOM</span>
                  </button>
                </div>
              </div>
            </div>
          </SettingsSectionCard>

          {/* Audit Results Table */}
          <SettingsSectionCard
            title={`Rapport d'Audit Détaillé (${integrityReport?.overall?.totalErrors || 0} Erreurs, ${
              integrityReport?.overall?.totalWarnings || 0
            } Avertissements)`}
            description="Détail des écarts mathématiques ou référentiels identifiés."
            icon={<CheckCircle2 className="w-4 h-4" />}
            headerRight={
              <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">
                Horodatage:{' '}
                {integrityReport?.timestamp
                  ? new Date(integrityReport.timestamp).toLocaleTimeString()
                  : 'En attente'}
              </span>
            }
            bodyClassName="p-0"
          >
            {!integrityReport ||
            (integrityReport.overall.totalErrors === 0 &&
              integrityReport.overall.totalWarnings === 0) ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <CheckCircle2 className="w-7 h-7 text-emerald-500 dark:text-emerald-400 mx-auto" />
                <div className="font-bold text-slate-800 dark:text-slate-100 mt-1.5">
                  Aucune anomalie détectée
                </div>
                <div>
                  Toutes les formules Excel Twin et les cohérences relationnelles sont parfaitement alignées.
                </div>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {integrityReport.stock?.errors?.map((err: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`se-${i}`}
                    className="p-3 bg-rose-50/50 dark:bg-rose-950/30 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-rose-900 dark:text-rose-200 font-mono">[{err.type}]</span>
                      <span className="ml-2 text-rose-800 dark:text-rose-300">{err.message}</span>
                    </div>
                  </div>
                ))}
                {integrityReport.stock?.warnings?.map((warn: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`sw-${i}`}
                    className="p-3 bg-amber-50/40 dark:bg-amber-950/25 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-amber-900 dark:text-amber-200 font-mono">[{warn.type}]</span>
                      <span className="ml-2 text-amber-800 dark:text-amber-300">{warn.message}</span>
                    </div>
                  </div>
                ))}
                {integrityReport.movements?.errors?.map((err: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`me-${i}`}
                    className="p-3 bg-rose-50/50 dark:bg-rose-950/30 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-rose-900 dark:text-rose-200 font-mono">
                        [MVT_{err.type}]
                      </span>
                      <span className="ml-2 text-rose-800 dark:text-rose-300">{err.message}</span>
                    </div>
                  </div>
                ))}
                {integrityReport.movements?.warnings?.map((warn: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`mw-${i}`}
                    className="p-3 bg-amber-50/40 dark:bg-amber-950/25 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-amber-900 dark:text-amber-200 font-mono">
                        [MVT_{warn.type}]
                      </span>
                      <span className="ml-2 text-amber-800 dark:text-amber-300">{warn.message}</span>
                    </div>
                  </div>
                ))}
                {integrityReport.referential?.errors?.map((err: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`re-${i}`}
                    className="p-3 bg-rose-50/50 dark:bg-rose-950/30 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-rose-900 dark:text-rose-200 font-mono">
                        [REF_{err.type}]
                      </span>
                      <span className="ml-2 text-rose-800 dark:text-rose-300">{err.message}</span>
                    </div>
                  </div>
                ))}
                {integrityReport.referential?.warnings?.map((warn: IntegrityIssueRecord, i: number) => (
                  <div
                    key={`rw-${i}`}
                    className="p-3 bg-amber-50/40 dark:bg-amber-950/25 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <span className="font-bold text-amber-900 dark:text-amber-200 font-mono">
                        [REF_{warn.type}]
                      </span>
                      <span className="ml-2 text-amber-800 dark:text-amber-300">{warn.message}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SettingsSectionCard>
        </div>
      )}

      {/* SUBTAB 5: OFFLINE SYNC QUEUE & TWIN RECALC BENCHMARK */}
      {auditSubTab === 'performance' && (
        <div className="space-y-4">
          <SettingsSectionCard
            title="File d'Attente Offline (SyncQueueService) & Benchmark Twin"
            description="Surveillance de la file d'écriture hors-ligne IndexedDB (opId idempotent, backoff exponentiel) et benchmark ponctuel du recalcul Twin."
            icon={<Wifi className="w-4 h-4" />}
            headerRight={
              <div className="flex flex-wrap items-center gap-2">
                {onOpenPerformanceTab && (
                  <button
                    type="button"
                    onClick={onOpenPerformanceTab}
                    className={SETTINGS_BUTTON_STYLES.secondary}
                  >
                    <Gauge className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                    <span>Onglet Performance &amp; Cache</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={runPerformanceBenchmark}
                  className={SETTINGS_BUTTON_STYLES.primary}
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>Tester le Recalcul</span>
                </button>
                <button
                  type="button"
                  onClick={() => performanceService.exportReport()}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exporter CSV</span>
                </button>
              </div>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Consommation Mémoire Heap
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white mt-1 font-mono tabular-nums">
                  {perfStats?.heapMB ? `${Number(perfStats.heapMB).toFixed(1)} Mo` : 'Non disponible'}
                </div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  Estimée via performance.memory
                </div>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  Recalcul Twin (Moyenne)
                </div>
                <div className="text-lg font-black text-sky-800 dark:text-sky-300 mt-1 font-mono tabular-nums">
                  {perfStats?.recalcStats?.avg ? `${perfStats.recalcStats.avg} ms` : 'À tester'}
                </div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                  Min: {perfStats?.recalcStats?.min ?? 'N/A'}ms • Max: {perfStats?.recalcStats?.max ?? 'N/A'}ms
                </div>
              </div>

              <div className="bg-slate-50/70 dark:bg-slate-800/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  File de Synchronisation
                </div>
                <div className="text-lg font-black mt-1 font-mono tabular-nums flex items-center gap-2">
                  <span
                    className={
                      syncQueueState?.isOnline
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }
                  >
                    {syncQueueState?.isOnline ? 'En ligne' : 'Hors-ligne'}
                  </span>
                  <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
                    ({syncQueueState?.pendingCount || 0} en attente)
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 tabular-nums">
                  {syncQueueState?.failedCount || 0} échec(s)
                  {syncQueueState?.deferredBackoffCount
                    ? ` • ${syncQueueState.deferredBackoffCount} différée(s)`
                    : ''}{' '}
                  • IndexedDB actif
                </div>
              </div>
            </div>
          </SettingsSectionCard>

          <SettingsSectionCard
            title="Gestionnaire de File d'Attente de Synchronisation"
            description="Le service SyncQueueService enregistre toute transaction d'écriture en mode hors-ligne dans IndexedDB avec clé d'idempotence (opId), backoff exponentiel avec gigue et reprise automatique au retour réseau ou premier plan."
            icon={<Wifi className="w-4 h-4" />}
            headerRight={
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!effectiveCanManage}
                  onClick={async () => {
                    if (!effectiveCanManage) {
                      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
                      return;
                    }
                    await syncQueueService.processQueue({ ignoreBackoff: true });
                    refreshPerformanceMetrics?.();
                  }}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  Rejouer la file
                </button>
                <button
                  type="button"
                  disabled={!effectiveCanManage}
                  onClick={async () => {
                    if (!effectiveCanManage) {
                      showToast?.('Accès refusé : privilèges Administrateur requis.', 'error');
                      return;
                    }
                    const ok = await confirmAction({
                      title: "Vider la file d'attente de synchronisation",
                      message:
                        'Êtes-vous sûr de vouloir supprimer les opérations hors-ligne en attente dans IndexedDB ?',
                      confirmText: 'Vider la file',
                      variant: 'danger',
                    });
                    if (ok) {
                      await syncQueueService.clearQueue();
                      refreshPerformanceMetrics?.();
                    }
                  }}
                  className={SETTINGS_BUTTON_STYLES.dangerSoft}
                >
                  Vider la file
                </button>
              </div>
            }
          >
            <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
              <span className="tabular-nums">
                État actuel :{' '}
                <b className="font-mono text-slate-800 dark:text-slate-100">
                  {syncQueueState?.pendingCount || 0} opération(s) en attente
                </b>{' '}
                •{' '}
                <b className="font-mono text-slate-800 dark:text-slate-100">
                  {syncQueueState?.failedCount || 0} échec(s)
                </b>
                {syncQueueState?.deferredBackoffCount ? (
                  <>
                    {' '}
                    •{' '}
                    <b className="font-mono text-amber-700 dark:text-amber-300">
                      {syncQueueState.deferredBackoffCount} en backoff
                    </b>
                  </>
                ) : null}
              </span>
              {syncQueueState?.lastSuccessAt && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                  Dernier succès : {new Date(syncQueueState.lastSuccessAt).toLocaleTimeString()}
                </span>
              )}
            </div>
          </SettingsSectionCard>
        </div>
      )}

      {/* SUBTAB 6: ERROR TRACKING & USAGE ANALYTICS */}
      {auditSubTab === 'telemetry' && (
        <TelemetryAuditPanel
          errorReports={errorReports}
          analyticsEvents={analyticsEvents}
          onExportErrors={handleExportErrorReports}
          onClearErrors={handleClearErrorReports}
          onClearAnalytics={handleClearAnalytics}
          onRefresh={refreshTelemetry}
        />
      )}

      <TrustAndProofCenterModal
        open={showTrustCenter}
        onClose={() => setShowTrustCenter(false)}
        initialTab="diagnostic"
        onNotify={showToast}
      />

      {isAdmin && (
        <TimeTravelInspectorModal
          open={showTimeTravelModal}
          onClose={() => setShowTimeTravelModal(false)}
          auditEvents={allDeduplicatedAuditEvents}
          currentUser={effectiveUser}
          onNotify={showToast}
        />
      )}
    </div>
  );
}
