import { useState, useEffect } from 'react';
import {
  HardDrive,
  Database,
  CheckCircle2,
  ShieldAlert,
  Lock,
  Sparkles,
  Layers,
  Wrench,
  MapPin,
  Users,
  Calendar,
  FileSpreadsheet,
  Download,
} from 'lucide-react';
import { indexedDBService } from '../../../../utils/indexedDBService';
import { storageService } from '../../../../utils/storageService';
import { STORAGE_KEYS } from '../../../../infrastructure/persistence/storageKeys';
import { AutoBackupService } from '../../../../core/backup/AutoBackupService';
import { folderSyncService, type FolderSyncStatusSnapshot } from '../../../../application/folderStore';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES } from './settingsUi';
import StorageAuthorityClarityCard from './StorageAuthorityClarityCard';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService, type AuthActor } from '../../../../core/security/AuthorizationService';

const STORAGE_CEILING_KEY = STORAGE_KEYS.STORAGE_CEILING_MB;

export interface SettingsOverviewTabProps {
  storageUsage?: { kb?: number | string } | null;
  localStorageSizeKB?: number | string;
  totalUsedMB?: number | string;
  allocatedCacheCeilingMB?: number;
  idbQuotaInfo?: unknown;
  handleCeilingChange?: (newCeiling: number) => void;
  storagePercentage?: number | string;
  rawStockCount?: number;
  rawStock?: unknown[];
  mouvementsCount?: number;
  mouvements?: unknown[];
  machinesCount?: number;
  machines?: unknown[];
  zonesCount?: number;
  zones?: unknown[];
  techniciansCount?: number;
  technicians?: unknown[];
  operations?: unknown[];
  warehouseItems?: unknown[];
  sortiesExterne?: unknown[];
  preventiveCount?: number;
  preventiveTasks?: unknown[];
  correctiveInterventions?: unknown[];
  linkedFileName?: string | null;
  fileDetails?: unknown;
  linkedFileHandle?: unknown;
  onDownloadBlankTemplate?: () => void;
  onExportExcel?: () => void;
  onOpenDirectoryTab?: () => void;
  onOpenBackupAuditTab?: () => void;
  onOpenBackupManager?: () => void;
  onOpenIntegrityTab?: () => void;
  canBackup?: boolean;
  canManageSettings?: boolean;
  canExportWorkbook?: boolean;
  showToast?: (message: string, type?: string) => void;
}

/**
 * Overview Tab — Storage Authority Contract (SSOT), Browser IndexedDB Diagnostics,
 * Data Volume Counters, Quick Snapshot & Excel Twin Export.
 * Full Disk Folder (GMAO_Data/) & SQLite Host controls are centralized in Backups & Audit and LAN Directory.
 */
export default function SettingsOverviewTab({
  storageUsage,
  localStorageSizeKB,
  allocatedCacheCeilingMB,
  handleCeilingChange: onParentCeilingChange,
  rawStockCount,
  rawStock,
  mouvementsCount,
  mouvements,
  machinesCount,
  machines,
  zonesCount,
  zones,
  techniciansCount,
  technicians,
  preventiveCount,
  preventiveTasks,
  linkedFileName,
  onDownloadBlankTemplate,
  onExportExcel,
  onOpenDirectoryTab,
  onOpenBackupAuditTab,
  onOpenBackupManager,
  onOpenIntegrityTab,
  canBackup,
  canManageSettings,
  canExportWorkbook,
  showToast,
}: SettingsOverviewTabProps) {
  const auth = useAuth();
  const effectiveUser = (auth?.user ?? auth?.currentUser ?? null) as AuthActor | null;
  const effectiveCanManage =
    typeof canManageSettings === 'boolean'
      ? canManageSettings
      : Boolean(effectiveUser) &&
        AuthorizationService.hasPermission(effectiveUser, 'settings.manage');
  const effectiveCanBackup =
    typeof canBackup === 'boolean'
      ? canBackup
      : Boolean(effectiveUser) &&
        (AuthorizationService.hasPermission(effectiveUser, 'settings.backup') ||
          AuthorizationService.hasPermission(effectiveUser, 'settings.manage'));
  const effectiveCanConfigureStorage = effectiveCanManage || effectiveCanBackup;
  const effectiveCanExportWorkbook =
    typeof canExportWorkbook === 'boolean'
      ? canExportWorkbook
      : effectiveCanConfigureStorage &&
        Boolean(effectiveUser) &&
        (AuthorizationService.hasPermission(effectiveUser, 'report.export') ||
          AuthorizationService.hasPermission(effectiveUser, 'stock.export'));

  const effectiveStorageKb = Number(storageUsage?.kb ?? localStorageSizeKB ?? 0);
  const effectiveRawStockCount = rawStockCount ?? (Array.isArray(rawStock) ? rawStock.length : 0);
  const effectiveMouvementsCount =
    mouvementsCount ?? (Array.isArray(mouvements) ? mouvements.length : 0);
  const effectiveMachinesCount = machinesCount ?? (Array.isArray(machines) ? machines.length : 0);
  const effectiveZonesCount = zonesCount ?? (Array.isArray(zones) ? zones.length : 0);
  const effectiveTechniciansCount =
    techniciansCount ?? (Array.isArray(technicians) ? technicians.length : 0);
  const effectivePreventiveCount =
    preventiveCount ?? (Array.isArray(preventiveTasks) ? preventiveTasks.length : 0);

  const [folderSnap, setFolderSnap] = useState<FolderSyncStatusSnapshot>(() =>
    folderSyncService.getSnapshot()
  );

  useEffect(() => {
    return folderSyncService.subscribe((next) => setFolderSnap(next));
  }, []);

  const [localCeilingMB, setLocalCeilingMB] = useState(() => {
    const canonical = storageService.getItem(STORAGE_CEILING_KEY);
    if (canonical) return Number(canonical) || 1024;
    const legacy = storageService.getItem(STORAGE_KEYS.CACHE_CEILING_MB);
    if (legacy) {
      const migrated = Number(legacy) || 1024;
      storageService.setItem(STORAGE_CEILING_KEY, migrated);
      storageService.removeItem(STORAGE_KEYS.CACHE_CEILING_MB);
      return migrated;
    }
    return 1024;
  });

  const ceilingMB =
    typeof allocatedCacheCeilingMB === 'number' && allocatedCacheCeilingMB > 0
      ? allocatedCacheCeilingMB
      : localCeilingMB;

  const [idbInfo, setIdbInfo] = useState({
    activeTier: 'IndexedDB',
    usageMB: 0,
    quotaMB: 0,
    usagePercent: 0,
    isPersisted: false,
  });

  const [requestingPersist, setRequestingPersist] = useState(false);
  const [persistenceDiag, setPersistenceDiag] = useState(() =>
    storageService.getPersistenceDiagnostics()
  );

  useEffect(() => {
    let mounted = true;
    const loadIdbStats = async () => {
      try {
        const info = await indexedDBService.getStorageInfo();
        let persisted = false;
        let realBrowserQuotaMB = 0;
        if (typeof navigator !== 'undefined' && navigator.storage) {
          if (navigator.storage.persisted) {
            persisted = await navigator.storage.persisted();
          }
          if (navigator.storage.estimate) {
            const estimate = await navigator.storage.estimate();
            if (typeof estimate.quota === 'number' && estimate.quota > 0) {
              realBrowserQuotaMB = Math.round(estimate.quota / (1024 * 1024));
            }
          }
        }
        if (mounted) {
          setIdbInfo({
            ...info,
            quotaMB: realBrowserQuotaMB,
            isPersisted: persisted,
          });
          setPersistenceDiag(storageService.getPersistenceDiagnostics());
        }
      } catch {
        // Ignore fallback
      }
    };
    void loadIdbStats();
    const refreshDiag = () => {
      if (mounted) {
        setPersistenceDiag(storageService.getPersistenceDiagnostics());
      }
    };
    window.addEventListener('gmao:storage_health_changed', refreshDiag);
    window.addEventListener('gmao:idb_hydrated', refreshDiag);
    return () => {
      mounted = false;
      window.removeEventListener('gmao:storage_health_changed', refreshDiag);
      window.removeEventListener('gmao:idb_hydrated', refreshDiag);
    };
  }, [effectiveRawStockCount, effectiveMouvementsCount]);

  const handleCeilingChange = async (newCeiling: number) => {
    if (!effectiveCanConfigureStorage) {
      showToast?.(
        'Accès refusé : privilèges Administrateur ou Sauvegarde requis pour modifier le seuil de stockage.',
        'error'
      );
      return;
    }
    setLocalCeilingMB(newCeiling);
    if (typeof onParentCeilingChange === 'function') {
      onParentCeilingChange(newCeiling);
    } else {
      storageService.setItem(STORAGE_CEILING_KEY, newCeiling);
      storageService.removeItem(STORAGE_KEYS.CACHE_CEILING_MB);
    }
    setRequestingPersist(true);
    try {
      const granted = await indexedDBService.requestPersistentStorage();
      setIdbInfo((prev) => ({ ...prev, isPersisted: granted }));
      if (!onParentCeilingChange && showToast) {
        showToast(
          `Seuil d'alerte visuel fixé à ${newCeiling >= 1024 ? `${newCeiling / 1024} Go` : `${newCeiling} Mo`} (persistance navigateur ${granted ? 'verrouillée' : 'standard'})`,
          'success'
        );
      }
    } finally {
      setRequestingPersist(false);
    }
  };

  const handleRequestPersistentOnly = async () => {
    if (!effectiveCanConfigureStorage) {
      showToast?.(
        'Accès refusé : privilèges Administrateur ou Sauvegarde requis pour verrouiller la persistance.',
        'error'
      );
      return;
    }
    setRequestingPersist(true);
    try {
      const granted = await indexedDBService.requestPersistentStorage();
      setIdbInfo((prev) => ({ ...prev, isPersisted: granted }));
      showToast?.(
        granted
          ? 'Stockage persistant navigateur verrouillé (protection contre purge automatique).'
          : "Le navigateur n'a pas encore accordé le verrouillage persistant (ajoutez le site en favori ou utilisez un dossier local PC).",
        granted ? 'success' : 'warning'
      );
    } finally {
      setRequestingPersist(false);
    }
  };

  const l1MB = Number((effectiveStorageKb / 1024).toFixed(2));
  const totalUsedMB = Number(Math.max(l1MB, idbInfo.usageMB || l1MB).toFixed(2));
  const effectiveQuotaMB = ceilingMB;
  const effectivePercent = Math.min(100, Number(((totalUsedMB / effectiveQuotaMB) * 100).toFixed(2)));

  const metricTiles = [
    { label: 'Articles PDR', count: effectiveRawStockCount, icon: Database },
    { label: 'Mouvements', count: effectiveMouvementsCount, icon: Layers },
    { label: 'Machines', count: effectiveMachinesCount, icon: Wrench },
    { label: 'Zones', count: effectiveZonesCount, icon: MapPin },
    { label: 'Intervenants', count: effectiveTechniciansCount, icon: Users },
    { label: 'Tâches Prév.', count: effectivePreventiveCount, icon: Calendar },
  ];

  return (
    <div className="space-y-6">
      {/* 0. Unified Storage Authority Contract (SSOT Clarity Surface) */}
      <StorageAuthorityClarityCard
        folderSnap={folderSnap}
        browserEngine={persistenceDiag.engine}
        browserFailedKeysCount={
          Array.isArray(persistenceDiag.failedKeys) ? persistenceDiag.failedKeys.length : 0
        }
        browserPersisted={idbInfo.isPersisted}
        linkedFileName={linkedFileName}
        onOpenDirectoryTab={onOpenDirectoryTab}
        onOpenBackupAuditTab={onOpenBackupAuditTab}
        onOpenBackupManager={effectiveCanBackup ? onOpenBackupManager : undefined}
        onOpenIntegrityTab={onOpenIntegrityTab}
      />

      {/* 1. Browser Storage Diagnostics & Volume Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SettingsSectionCard
          title="Moteur de Stockage Navigateur (IndexedDB & localStorage)"
          description="Stockage interne du navigateur (cache rapide localStorage + base IndexedDB gérée dynamiquement par l'OS)."
          icon={<HardDrive />}
          headerRight={
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-3 py-1 rounded-full border ${
                persistenceDiag.engine === 'memory-degraded'
                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-800/70'
                  : 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              {persistenceDiag.engine === 'indexeddb-primary'
                ? 'IndexedDB Principal'
                : persistenceDiag.engine === 'memory-degraded'
                  ? 'Mémoire dégradée (RAM)'
                  : 'Fallback localStorage'}
            </span>
          }
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-xs font-bold">
                <span className="text-slate-600 dark:text-slate-300">
                  Volume Utilisé :{' '}
                  <b className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                    {effectiveStorageKb} KB
                  </b>{' '}
                  ({totalUsedMB} MB)
                </span>
                <span
                  className={`font-mono tabular-nums ${
                    effectivePercent > 80
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-sky-800 dark:text-sky-400'
                  }`}
                >
                  {effectivePercent}% du seuil (
                  {ceilingMB >= 1024 ? `${ceilingMB / 1024} Go` : `${ceilingMB} Mo`})
                </span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-200/80 dark:border-slate-700">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    effectivePercent > 80
                      ? 'bg-rose-500'
                      : effectivePercent > 50
                        ? 'bg-amber-500'
                        : 'bg-sky-700 dark:bg-sky-500'
                  }`}
                  style={{ width: `${Math.max(2, Math.min(100, effectivePercent))}%` }}
                />
              </div>
            </div>

            {/* Visual Monitoring Threshold + Real Browser Persistent Storage Lock */}
            <div className="bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl p-3.5 border border-slate-200/80 dark:border-slate-700/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                  Seuil d&apos;Alerte Visuel (Jauge) &amp; Persistance
                </span>
                {idbInfo.isPersisted ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-800/70">
                    <Lock className="w-2.5 h-2.5" /> Stockage Persistant Verrouillé
                  </span>
                ) : (
                  <button
                    type="button"
                    data-testid="overview-request-persist-btn"
                    disabled={requestingPersist || !effectiveCanConfigureStorage}
                    onClick={handleRequestPersistentOnly}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-800 dark:text-sky-300 bg-white dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-slate-700 px-2.5 py-0.5 rounded-full border border-sky-200 dark:border-sky-800/70 cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Lock className="w-2.5 h-2.5" />
                    Verrouiller (Quota OS :{' '}
                    {idbInfo.quotaMB > 0
                      ? idbInfo.quotaMB >= 1024
                        ? `${(idbInfo.quotaMB / 1024).toFixed(1)} Go`
                        : `${idbInfo.quotaMB} Mo`
                      : 'Auto'}
                    )
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: '50 Mo', val: 50 },
                  { label: '250 Mo', val: 250 },
                  { label: '1 Go', val: 1024 },
                  { label: '2 Go', val: 2048 },
                ].map((tier) => (
                  <button
                    key={tier.val}
                    type="button"
                    data-testid={`overview-ceiling-btn-${tier.val}`}
                    disabled={requestingPersist || !effectiveCanConfigureStorage}
                    onClick={() => handleCeilingChange(tier.val)}
                    className={`py-2 px-2.5 rounded-xl text-xs font-semibold transition-all duration-150 border cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      ceilingMB === tier.val
                        ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white border-sky-700/75 dark:border-sky-500 ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                        : 'bg-white/70 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-slate-200/90 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>
              <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Le quota réel IndexedDB est alloué dynamiquement par le navigateur (
                {idbInfo.quotaMB > 0
                  ? idbInfo.quotaMB >= 1024
                    ? `${(idbInfo.quotaMB / 1024).toFixed(1)} Go disponibles`
                    : `${idbInfo.quotaMB} Mo disponibles`
                  : 'selon espace disque'}
                ). Ces boutons règlent uniquement le seuil d&apos;alerte de la jauge et demandent la protection anti-purge navigateur.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="bg-slate-50/70 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  Base Principale Durable
                </div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-1 flex items-center gap-2">
                  <Database className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                  <span>
                    {persistenceDiag.isIdbSupported ? 'IndexedDB Principal' : idbInfo.activeTier}
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-1">
                  {persistenceDiag.offloadedCount > 0
                    ? `${persistenceDiag.offloadedCount} table(s) lourde(s) déchargée(s) d'office`
                    : 'Déchargement auto > 128 Ko + Snapshot IDB'}
                </div>
              </div>
              <div className="bg-slate-50/70 dark:bg-slate-800/50 p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
                <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
                  Config &amp; Préférences
                </div>
                <div className="text-sm font-bold text-slate-800 dark:text-slate-100 mt-1 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>localStorage ({effectiveStorageKb} KB)</span>
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                  Réservé aux réglages légers &amp; démarrage rapide
                </div>
              </div>
            </div>

            {persistenceDiag.failedKeys.length > 0 && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <span>
                  Alerte persistance : {persistenceDiag.failedKeys.length} clé(s) n&apos;ont pas pu être confirmées sur disque. Exportez un Snapshot JSON de sécurité.
                </span>
              </div>
            )}
          </div>
        </SettingsSectionCard>

        <SettingsSectionCard
          title="Volumétrie des Référentiels & Données (SSOT)"
          description="Décompte en temps réel des enregistrements actifs stockés dans la base locale."
          icon={<Layers />}
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {metricTiles.map((tile) => {
              const TileIcon = tile.icon;
              return (
                <div
                  key={tile.label}
                  className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600 hover:bg-white dark:hover:bg-slate-800 transition-all duration-150 flex items-center gap-3.5"
                >
                  <TileIcon className="w-5 h-5 text-sky-700 dark:text-sky-400 shrink-0" />
                  <div>
                    <div className="text-lg font-black text-slate-900 dark:text-slate-100 font-mono tabular-nums leading-none">
                      {tile.count}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-1">
                      {tile.label}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </SettingsSectionCard>
      </div>

      {/* 2. A3 Operational Snapshot Banner (Quick JSON Backup & Restore) */}
      <SettingsSectionCard
        testId="a3-operational-snapshot-card"
        title="Sauvegarde Opérationnelle Instantanée (Snapshot JSON Complet)"
        description="Téléchargez une copie complète de toutes les tables de l'usine (Machines, Stock PDR, Mouvements, Bons de Travail, Préventif, Entrepôt) en un clic avant toute opération majeure."
        icon={<ShieldAlert />}
        headerRight={
          <div className="flex flex-wrap items-center gap-2.5">
            {effectiveCanBackup && (
              <button
                type="button"
                data-testid="overview-export-snapshot-btn"
                onClick={() => {
                  const ok = AutoBackupService.exportFullBackupJSON();
                  if (showToast) {
                    showToast(
                      ok
                        ? 'Snapshot JSON opérationnel téléchargé avec succès.'
                        : "Erreur lors de l'export du Snapshot JSON.",
                      ok ? 'success' : 'error'
                    );
                  }
                }}
                className={SETTINGS_BUTTON_STYLES.primary}
              >
                <Download className="w-4 h-4" />
                <span>Exporter Snapshot JSON</span>
              </button>
            )}
            {effectiveCanBackup && onOpenBackupManager && (
              <button
                type="button"
                data-testid="overview-open-backup-manager-btn"
                onClick={onOpenBackupManager}
                className={SETTINGS_BUTTON_STYLES.secondary}
              >
                <Database className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <span>Restaurer / Gérer Snapshots</span>
              </button>
            )}
          </div>
        }
      >
        <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/50 px-4 py-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
          <span>
            Format d&apos;archive standardisé compatible avec la restauration locale et le serveur LAN.
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Inclut : Stock PDR • Entrepôt • Parc Machines • BT • Préventif
          </span>
        </div>
      </SettingsSectionCard>

      {/* 3. Twin Excel Workbook Exporter (Type B External Mirror) */}
      <SettingsSectionCard
        title="Générateur de Classeur Miroir Excel (.xlsx — Type B)"
        description="Exportez un classeur Excel structuré (15 feuilles reliées par formules natives) pour la consultation externe ou l'audit comptable (non réimportable — utilisez Mode B Type A pour importer)."
        icon={<FileSpreadsheet />}
        headerRight={
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onDownloadBlankTemplate}
              className={SETTINGS_BUTTON_STYLES.secondary}
              title="Type B : Gabarit miroir multi-feuilles (consultation externe uniquement, non réimportable)"
            >
              <FileSpreadsheet className="w-4 h-4 text-slate-500 dark:text-slate-400" />
              <span>Modèle Miroir Vide (Type B)</span>
            </button>

            {effectiveCanExportWorkbook && onExportExcel && (
              <button
                type="button"
                data-testid="overview-export-excel-btn"
                onClick={onExportExcel}
                className={SETTINGS_BUTTON_STYLES.primary}
                title="Type B : Classeur miroir complet (consultation externe uniquement, non réimportable)"
              >
                <Download className="w-4 h-4" />
                <span>Exporter Classeur Actuel (.xlsx — Type B)</span>
              </button>
            )}
          </div>
        }
      >
        <div className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50/70 dark:bg-slate-800/50 px-4 py-3 rounded-xl border border-slate-200/80 dark:border-slate-700/80">
          Note d&apos;architecture : Le classeur miroir est strictement <b>Type B</b> (sortant) ; pour importer ou mettre à jour des catalogues/machines, utilisez l&apos;onglet <b>Injection &amp; Mode Démo ➔ Mode B (Type A)</b>.
        </div>
      </SettingsSectionCard>
    </div>
  );
}
