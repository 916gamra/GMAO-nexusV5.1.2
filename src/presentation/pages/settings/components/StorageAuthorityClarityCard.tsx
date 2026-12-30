import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Server,
  HardDrive,
  FolderOpen,
  History,
  CheckCircle2,
  AlertTriangle,
  Lock,
  MinusCircle,
  RefreshCw,
  ArrowRight,
  Database,
  ShieldCheck,
} from 'lucide-react';
import { useGmaoStore } from '../../../../store/useGmaoStore';
import { networkConfigService, type NetworkHostInfo } from '../../../../services/networkConfigService';
import { serverSyncService } from '../../../../services/serverSyncService';
import { syncQueueService } from '../../../../services/syncQueueService';
import type { FolderSyncStatusSnapshot } from '../../../../application/folderStore';
import {
  buildStorageAuthoritySummary,
  type BrowserPersistenceEngine,
  type StorageAuthorityLayerId,
  type StorageAuthorityTone,
} from '../../../../application/services/settings/storageAuthorityStatus';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES } from './settingsUi';

export interface StorageAuthorityClarityCardProps {
  folderSnap: FolderSyncStatusSnapshot;
  browserEngine: BrowserPersistenceEngine;
  browserFailedKeysCount: number;
  browserPersisted: boolean;
  linkedFileName?: string | null;
  variant?: 'full' | 'compact';
  onOpenOverviewTab?: () => void;
  onOpenDirectoryTab?: () => void;
  onOpenBackupAuditTab?: () => void;
  onOpenBackupManager?: () => void;
  onOpenIntegrityTab?: () => void;
}

function getLayerIcon(id: StorageAuthorityLayerId) {
  switch (id) {
    case 'host_sqlite':
      return <Server className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />;
    case 'browser_datagateway':
      return <HardDrive className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />;
    case 'disk_folder_excel':
      return <FolderOpen className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />;
    case 'temporal_audit':
      return <History className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />;
  }
}

function getStatusPresentation(tone: StorageAuthorityTone) {
  switch (tone) {
    case 'active':
      return {
        textClass: 'text-emerald-700 dark:text-emerald-400',
        icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      };
    case 'ready':
      return {
        textClass: 'text-sky-700 dark:text-sky-400',
        icon: <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      };
    case 'warning':
      return {
        textClass: 'text-amber-700 dark:text-amber-400',
        icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      };
    case 'offline':
      return {
        textClass: 'text-slate-500 dark:text-slate-400',
        icon: <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      };
    case 'readonly':
    default:
      return {
        textClass: 'text-slate-600 dark:text-slate-400',
        icon: <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
      };
  }
}

export default function StorageAuthorityClarityCard({
  folderSnap,
  browserEngine,
  browserFailedKeysCount,
  browserPersisted,
  linkedFileName = null,
  variant = 'full',
  onOpenOverviewTab,
  onOpenDirectoryTab,
  onOpenBackupAuditTab,
  onOpenBackupManager,
  onOpenIntegrityTab,
}: StorageAuthorityClarityCardProps) {
  const auditEventsCount = useGmaoStore((state) =>
    Array.isArray(state.auditEvents) ? state.auditEvents.length : 0
  );

  const [hostInfo, setHostInfo] = useState<NetworkHostInfo | null>(null);
  const [syncSnap, setSyncSnap] = useState(() => serverSyncService.getOperationalSyncStatus());
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refreshDiagnostics = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [nextHostInfo, queueItems] = await Promise.all([
        networkConfigService.fetchHostNetworkInfo().catch(() => null),
        syncQueueService.getQueue().catch(() => []),
      ]);
      setHostInfo(nextHostInfo);
      setPendingQueueCount(Array.isArray(queueItems) ? queueItems.length : 0);
      setSyncSnap(serverSyncService.getOperationalSyncStatus());
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const [nextHostInfo, queueItems] = await Promise.all([
          networkConfigService.fetchHostNetworkInfo().catch(() => null),
          syncQueueService.getQueue().catch(() => []),
        ]);
        if (!active) return;
        setHostInfo(nextHostInfo);
        setPendingQueueCount(Array.isArray(queueItems) ? queueItems.length : 0);
        setSyncSnap(serverSyncService.getOperationalSyncStatus());
      } catch {
        // Keep safe offline fallback
      }
    };
    void loadInitial();

    const handleSyncUpdated = () => {
      if (!active) return;
      setSyncSnap(serverSyncService.getOperationalSyncStatus());
    };
    window.addEventListener('gmao:server-sync-updated', handleSyncUpdated);
    window.addEventListener('online', handleSyncUpdated);
    window.addEventListener('offline', handleSyncUpdated);
    return () => {
      active = false;
      window.removeEventListener('gmao:server-sync-updated', handleSyncUpdated);
      window.removeEventListener('online', handleSyncUpdated);
      window.removeEventListener('offline', handleSyncUpdated);
    };
  }, []);

  const nodeMode = networkConfigService.getNodeMode();

  const summary = useMemo(
    () =>
      buildStorageAuthoritySummary({
        hostOnline: Boolean(hostInfo?.online),
        hostVersion:
          typeof hostInfo?.version === 'number'
            ? hostInfo.version
            : syncSnap.lastServerVersion > 0
              ? syncSnap.lastServerVersion
              : null,
        hostConnectedClients: hostInfo?.connectedClients ?? 0,
        hostPrimaryIp: hostInfo?.primaryIp ?? null,
        nodeMode,
        lastSyncAt: syncSnap.lastSyncAt,
        lastSyncStatus: syncSnap.lastSyncStatus,
        hasUnresolvedConflict: syncSnap.hasUnresolvedConflict,
        browserEngine,
        browserPersisted,
        browserFailedKeysCount,
        pendingSyncQueueCount: pendingQueueCount,
        folderConnected: folderSnap.connectionState === 'CONNECTED',
        folderLabel: folderSnap.activeAdapterLabel || null,
        folderDirtyFilesCount: folderSnap.dirtyFiles.length,
        folderLastSyncAt: folderSnap.lastSyncAt,
        linkedExcelFileName: linkedFileName || null,
        auditEventsCount,
      }),
    [
      hostInfo,
      syncSnap,
      nodeMode,
      browserEngine,
      browserPersisted,
      browserFailedKeysCount,
      pendingQueueCount,
      folderSnap,
      linkedFileName,
      auditEventsCount,
    ]
  );

  const activeStatus = getStatusPresentation(summary.activeWriterTone);

  const isCompact = variant === 'compact';

  return (
    <SettingsSectionCard
      testId={isCompact ? 'backup-storage-authority-compact' : 'overview-storage-hub-summary'}
      title={
        isCompact
          ? 'Repère SSOT : Base Hôte SQLite vs Miroir Disque vs Snapshots Navigateur'
          : 'Où sont enregistrées vos données ? (Contrat SSOT)'
      }
      description={
        isCompact
          ? 'Distinction opérationnelle entre sauvegardes SQLite hôte (VACUUM INTO), miroir dossier PC (GMAO_Data/) et snapshots locaux navigateur.'
          : 'Source d’écriture unique active et rôle autorisé de chaque couche de stockage — sans base métier parallèle.'
      }
      icon={<Database />}
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="storage-authority-refresh-btn"
            onClick={() => void refreshDiagnostics()}
            disabled={isRefreshing}
            className={SETTINGS_BUTTON_STYLES.secondary}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
          {isCompact && onOpenOverviewTab && (
            <button
              type="button"
              data-testid="storage-authority-open-overview-btn"
              onClick={onOpenOverviewTab}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <span>Contrat complet (Vue d&apos;ensemble)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onOpenDirectoryTab && (
            <button
              type="button"
              data-testid="storage-authority-open-lan-btn"
              onClick={onOpenDirectoryTab}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <span>Réseau LAN &amp; SQLite</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {!isCompact && onOpenBackupManager ? (
            <button
              type="button"
              data-testid="storage-authority-open-backups-btn"
              onClick={onOpenBackupManager}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <span>Sauvegardes Disque</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            !isCompact &&
            onOpenBackupAuditTab && (
              <button
                type="button"
                data-testid="storage-authority-open-backups-btn"
                onClick={onOpenBackupAuditTab}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <span>Sauvegardes &amp; Audit</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )
          )}
          {!isCompact && onOpenIntegrityTab && (
            <button
              type="button"
              data-testid="storage-authority-open-integrity-btn"
              onClick={onOpenIntegrityTab}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <span>Audit d&apos;Intégrité</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Single-line Active Write Authority summary */}
        <div
          data-testid="storage-authority-active-summary"
          className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-950/50 px-4 py-3 flex flex-col gap-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                Source d&apos;écriture active :
              </span>
              <span
                data-testid="storage-authority-active-writer"
                className={`inline-flex items-center gap-1.5 font-bold ${activeStatus.textClass}`}
              >
                {activeStatus.icon}
                <span>{summary.activeWriterLabel}</span>
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              1 seul arbitre d&apos;écriture actif · 4 couches supervisées
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {summary.headlineNote}
          </p>
          {summary.hasAttentionWarning && summary.attentionMessage && (
            <p
              data-testid="storage-authority-warning"
              className="text-xs font-semibold text-amber-700 dark:text-amber-400 flex items-center gap-1.5 pt-1"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{summary.attentionMessage}</span>
            </p>
          )}
        </div>

        {/* 4-Layer Contract Matrix (Compact Grid in Backup/Audit, Full Table in Overview) */}
        {isCompact ? (
          <div
            data-testid="storage-authority-compact-grid"
            className="grid grid-cols-1 md:grid-cols-2 gap-2.5"
          >
            {summary.layers.map((layer) => {
              const statusUi = getStatusPresentation(layer.tone);
              return (
                <div
                  key={layer.id}
                  data-testid={`storage-authority-row-${layer.id}`}
                  className={`rounded-xl border px-3.5 py-2.5 flex items-start justify-between gap-2.5 ${
                    layer.isPrimaryWriter
                      ? 'border-sky-300/80 dark:border-sky-800/80 bg-sky-50/50 dark:bg-sky-950/25'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/50'
                  }`}
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="mt-0.5">{getLayerIcon(layer.id)}</span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {layer.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                        {layer.writePolicy}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                        {layer.detailLabel}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums ${statusUi.textClass}`}
                  >
                    {statusUi.icon}
                    <span>{layer.statusLabel}</span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800/90">
            <table
              data-testid="storage-authority-table"
              className="w-full min-w-[640px] text-left border-collapse"
            >
              <thead>
                <tr className="bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th scope="col" className="py-2.5 pl-4 pr-3">
                    Couche de stockage
                  </th>
                  <th scope="col" className="py-2.5 px-3">
                    Rôle autorisé
                  </th>
                  <th scope="col" className="py-2.5 px-3">
                    Politique d&apos;écriture
                  </th>
                  <th scope="col" className="py-2.5 pl-3 pr-4 text-right">
                    État en direct
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                {summary.layers.map((layer) => {
                  const statusUi = getStatusPresentation(layer.tone);
                  return (
                    <tr
                      key={layer.id}
                      data-testid={`storage-authority-row-${layer.id}`}
                      className={
                        layer.isPrimaryWriter
                          ? 'bg-sky-50/50 dark:bg-sky-950/25'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors'
                      }
                    >
                      <td className="py-3 pl-4 pr-3 align-top">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="mt-0.5">{getLayerIcon(layer.id)}</span>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug">
                              {layer.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                              {layer.detailLabel}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-slate-700 dark:text-slate-300 font-medium tabular-nums">
                        {layer.roleLabel}
                      </td>
                      <td className="py-3 px-3 align-top text-slate-600 dark:text-slate-400 font-medium">
                        {layer.writePolicy}
                      </td>
                      <td className="py-3 pl-3 pr-4 align-top text-right whitespace-nowrap">
                        <span
                          className={`inline-flex items-center justify-end gap-1.5 font-semibold tabular-nums ${statusUi.textClass}`}
                        >
                          {statusUi.icon}
                          <span>{layer.statusLabel}</span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Explicit Device-Local Policy Notice (G0-06) */}
        <div
          data-testid="storage-authority-device-local-note"
          className="rounded-xl border border-slate-200/75 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed"
        >
          <span className="font-bold text-slate-800 dark:text-slate-100">
            Périmètre local au poste uniquement :
          </span>{' '}
          {summary.deviceLocalPolicyNote}
        </div>
      </div>
    </SettingsSectionCard>
  );
}
