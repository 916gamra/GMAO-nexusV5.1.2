import { useState, useEffect, useMemo } from 'react';
import {
  FolderSync,
  CheckCircle2,
  Zap,
  Save,
  Wifi,
  Server,
  Smartphone,
  QrCode,
  Copy,
  RefreshCw,
  Radio,
  Globe,
  Link2,
  ShieldCheck,
  AlertTriangle,
  Database,
  Lock,
  Clock,
  HardDriveDownload,
} from 'lucide-react';
import SyncButtons from '../../../components/common/SyncButtons';
import Action3DButton from '../../../components/common/Action3DButton';
import {
  networkConfigService,
  type NetworkHostInfo,
  type NetworkNodeMode,
} from '../../../../services/networkConfigService';
import { serverSyncService } from '../../../../services/serverSyncService';
import type { ServerSecretStatusValue, ServerSecurityEnvStatus } from '../../../../server/types';
import { SettingsSectionCard, SETTINGS_BUTTON_STYLES, SETTINGS_INPUT_CLASS } from './settingsUi';
import { useAuth } from '../../../../context/AuthContext';
import { AuthorizationService, type AuthActor } from '../../../../core/security/AuthorizationService';

const AUTO_BACKUP_INTERVAL_PRESETS = [
  { label: '1h', minutes: 60 },
  { label: '6h', minutes: 360 },
  { label: '12h', minutes: 720 },
  { label: '24h', minutes: 1440 },
] as const;

function formatBackupIntervalLabel(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '6h';
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1 ? '24h' : `${days}j`;
  }
  if (minutes % 60 === 0) {
    return `${minutes / 60}h`;
  }
  if (minutes > 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${m}min`;
  }
  return `${minutes} min`;
}

function formatBackupTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export interface SettingsDirectoryTabProps {
  linkedFileHandle?: unknown;
  linkedFileName?: string | null;
  sharedFolderPath?: string;
  setSharedFolderPath?: (val: string) => void;
  autoWriteExcel?: boolean;
  setAutoWriteExcel?: (val: boolean) => void;
  pollingInterval?: string;
  setPollingInterval?: (val: string) => void;
  onDirectLink?: () => void;
  handleSaveSettings?: () => void;
  showToast?: (message: string, type?: string) => void;
  canManageSettings?: boolean;
  canBackupSettings?: boolean;
}

/**
 * Shared Network Folder, Auto-Write Mirroring, LAN Host / Client Mode & Polling Interval Configuration.
 */
export default function SettingsDirectoryTab({
  linkedFileName,
  sharedFolderPath,
  setSharedFolderPath,
  autoWriteExcel,
  setAutoWriteExcel,
  pollingInterval,
  setPollingInterval,
  onDirectLink,
  handleSaveSettings,
  showToast,
  canManageSettings,
  canBackupSettings,
}: SettingsDirectoryTabProps) {
  const auth = useAuth();
  const effectiveUser = (auth?.user ?? auth?.currentUser ?? null) as AuthActor | null;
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

  const [nodeMode, setNodeModeState] = useState<NetworkNodeMode>(() =>
    networkConfigService.getNodeMode()
  );
  const [remoteHostInput, setRemoteHostInput] = useState<string>(() =>
    networkConfigService.getRemoteHostUrl()
  );
  const [customIpInput, setCustomIpInput] = useState<string>(() =>
    networkConfigService.getCustomHostIp()
  );
  const [hostInfo, setHostInfo] = useState<NetworkHostInfo | null>(null);
  const [loadingNetInfo, setLoadingNetInfo] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [qrTargetMode, setQrTargetMode] = useState<'mobile' | 'solo' | 'desktop'>('mobile');
  const [securityEnvStatus, setSecurityEnvStatus] = useState<ServerSecurityEnvStatus | null>(null);
  const [mdnsEnabledDraft, setMdnsEnabledDraft] = useState(false);
  const [mdnsHostnameDraft, setMdnsHostnameDraft] = useState('nexus-gmao');
  const [savingMdns, setSavingMdns] = useState(false);
  const [backupRetentionDraft, setBackupRetentionDraft] = useState('10');
  const [requireSyncPinDraft, setRequireSyncPinDraft] = useState(false);
  const [autoBackupEnabledDraft, setAutoBackupEnabledDraft] = useState(true);
  const [autoBackupIntervalDraft, setAutoBackupIntervalDraft] = useState('360');
  const [savingHostConfig, setSavingHostConfig] = useState(false);
  const [triggeringBackup, setTriggeringBackup] = useState(false);

  const refreshHostInfo = async () => {
    setLoadingNetInfo(true);
    try {
      const [info, envStatus] = await Promise.all([
        networkConfigService.fetchHostNetworkInfo(),
        networkConfigService.fetchSecurityEnvStatus(),
      ]);
      if (info) {
        setHostInfo(info);
        if (info.online) {
          setSseConnected(true);
        }
        if (info.mdns) {
          setMdnsEnabledDraft(info.mdns.enabled);
          setMdnsHostnameDraft(info.mdns.hostname);
        }
      }
      const effectiveHostConfig = info?.hostConfig || envStatus?.hostConfig;
      if (effectiveHostConfig) {
        setBackupRetentionDraft(String(effectiveHostConfig.backupRetention));
        setRequireSyncPinDraft(Boolean(effectiveHostConfig.requireSyncPin));
        setAutoBackupEnabledDraft(Boolean(effectiveHostConfig.autoBackupEnabled));
        setAutoBackupIntervalDraft(String(effectiveHostConfig.autoBackupIntervalMinutes ?? 360));
      }
      setSecurityEnvStatus(envStatus);
    } finally {
      setLoadingNetInfo(false);
    }
  };

  const handleApplyMdnsConfig = async () => {
    if (!effectiveCanManage) {
      showToast?.('Accès refusé : privilèges Administrateur requis pour modifier mDNS.', 'error');
      return;
    }
    setSavingMdns(true);
    try {
      const updated = await networkConfigService.updateMdnsConfig({
        enabled: mdnsEnabledDraft,
        hostname: mdnsHostnameDraft,
      });
      setMdnsEnabledDraft(updated.enabled);
      setMdnsHostnameDraft(updated.hostname);
      setHostInfo((prev) => (prev ? { ...prev, mdns: updated } : prev));
      setSecurityEnvStatus((prev) => (prev ? { ...prev, mdns: updated } : prev));
      let mdnsToastMsg = 'Découverte automatique mDNS désactivée';
      if (updated.active) {
        mdnsToastMsg = `Découverte mDNS active sur http://${updated.fqdn}:${updated.port}`;
      } else if (updated.enabled) {
        mdnsToastMsg =
          'mDNS enregistré mais indisponible (UDP 5353 bloqué) — QR Code & IP restent actifs';
      }
      showToast?.(mdnsToastMsg, updated.active ? 'success' : 'info');
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Impossible de mettre à jour mDNS (rôle ADMIN requis)',
        'error'
      );
    } finally {
      setSavingMdns(false);
    }
  };

  const handleApplyHostConfig = async () => {
    if (!effectiveCanManage) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour modifier la configuration Hôte.',
        'error'
      );
      return;
    }
    const parsedRetention = Number.parseInt(backupRetentionDraft.trim(), 10);
    const minRetention = hostInfo?.hostConfig?.minBackupRetention ?? 1;
    const maxRetention = hostInfo?.hostConfig?.maxBackupRetention ?? 100;
    if (
      !Number.isInteger(parsedRetention) ||
      parsedRetention < minRetention ||
      parsedRetention > maxRetention
    ) {
      showToast?.(
        `La rétention doit être un entier entre ${minRetention} et ${maxRetention} sauvegardes.`,
        'error'
      );
      return;
    }

    const parsedInterval = Number.parseInt(autoBackupIntervalDraft.trim(), 10);
    const minInterval = hostInfo?.hostConfig?.minAutoBackupIntervalMinutes ?? 15;
    const maxInterval = hostInfo?.hostConfig?.maxAutoBackupIntervalMinutes ?? 10080;
    if (
      !Number.isInteger(parsedInterval) ||
      parsedInterval < minInterval ||
      parsedInterval > maxInterval
    ) {
      showToast?.(
        `L'intervalle d'auto-sauvegarde doit être un entier entre ${minInterval} et ${maxInterval} minutes.`,
        'error'
      );
      return;
    }

    setSavingHostConfig(true);
    try {
      const updated = await networkConfigService.updateHostConfig({
        backupRetention: parsedRetention,
        requireSyncPin: requireSyncPinDraft,
        autoBackupEnabled: autoBackupEnabledDraft,
        autoBackupIntervalMinutes: parsedInterval,
      });
      setBackupRetentionDraft(String(updated.backupRetention));
      setRequireSyncPinDraft(updated.requireSyncPin);
      setAutoBackupEnabledDraft(updated.autoBackupEnabled);
      setAutoBackupIntervalDraft(String(updated.autoBackupIntervalMinutes));
      setHostInfo((prev) => (prev ? { ...prev, hostConfig: updated } : prev));
      setSecurityEnvStatus((prev) => (prev ? { ...prev, hostConfig: updated } : prev));
      showToast?.(
        `Configuration Hôte appliquée : auto-backup ${
          updated.autoBackupEnabled
            ? `actif (${formatBackupIntervalLabel(updated.autoBackupIntervalMinutes)})`
            : 'désactivé'
        }, rétention ${updated.backupRetention} fichiers, PIN sync ${
          updated.requireSyncPin ? 'obligatoire' : 'optionnel'
        }`,
        'success'
      );
    } catch (err) {
      showToast?.(
        err instanceof Error
          ? err.message
          : 'Impossible de mettre à jour la configuration Hôte (rôle ADMIN requis)',
        'error'
      );
    } finally {
      setSavingHostConfig(false);
    }
  };

  const handleTriggerManualSqliteBackup = async () => {
    if (!effectiveCanBackup) {
      showToast?.(
        'Accès refusé : privilèges Sauvegarde ou Administrateur requis pour lancer une sauvegarde SQLite.',
        'error'
      );
      return;
    }
    setTriggeringBackup(true);
    try {
      const res = await serverSyncService.triggerDatabaseBackup();
      if (!res.success || !res.data) {
        showToast?.(res.message || 'Échec de la sauvegarde SQLite à chaud', 'error');
        return;
      }
      showToast?.(
        `Sauvegarde SQLite créée : ${res.data.fileName} (${res.data.retainedBackups} conservée(s))`,
        'success'
      );
      await refreshHostInfo();
    } catch (err) {
      showToast?.(
        err instanceof Error ? err.message : 'Échec de la sauvegarde SQLite à chaud',
        'error'
      );
    } finally {
      setTriggeringBackup(false);
    }
  };

  const renderSecretStatusBadge = (status: ServerSecretStatusValue) => {
    if (status === 'CONFIGURED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
          <CheckCircle2 className="w-3 h-3" />
          Configuré (Fort)
        </span>
      );
    }
    if (status === 'WEAK') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/70">
          <AlertTriangle className="w-3 h-3" />
          Faible / Repli Dev
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/70">
        <AlertTriangle className="w-3 h-3" />
        Manquant
      </span>
    );
  };

  useEffect(() => {
    void refreshHostInfo();
    const unsub = networkConfigService.subscribeToRevisionStream((payload) => {
      setSseConnected(true);
      if (payload.type === 'STATE_UPDATED') {
        setHostInfo((prev) =>
          prev
            ? {
                ...prev,
                version: payload.version,
                updatedAt: payload.updatedAt,
              }
            : prev
        );
      }
    });
    return () => unsub();
  }, []);

  const effectiveLanIp = useMemo(() => {
    if (customIpInput.trim()) return customIpInput.trim();
    if (hostInfo?.primaryIp && hostInfo.primaryIp !== '127.0.0.1') return hostInfo.primaryIp;
    if (typeof window !== 'undefined' && window.location?.hostname) {
      return window.location.hostname;
    }
    return 'localhost';
  }, [customIpInput, hostInfo]);

  const effectivePort = useMemo(() => {
    if (hostInfo?.port) return hostInfo.port;
    if (typeof window !== 'undefined' && window.location?.port) {
      return Number(window.location.port) || 3000;
    }
    return 3000;
  }, [hostInfo]);

  const shareUrls = useMemo(
    () => networkConfigService.buildShareUrls(effectiveLanIp, effectivePort),
    [effectiveLanIp, effectivePort]
  );
  const desktopLanUrl = shareUrls.desktop;
  const mobileLanUrl = shareUrls.mobile;
  const soloMobileLanUrl = shareUrls.soloMobile;
  const activeQrUrl =
    qrTargetMode === 'mobile'
      ? mobileLanUrl
      : qrTargetMode === 'solo'
        ? soloMobileLanUrl
        : desktopLanUrl;

  const qrMatrix = useMemo(
    () => networkConfigService.generateDeterministicQrMatrix(activeQrUrl),
    [activeQrUrl]
  );

  const handleSwitchNodeMode = (mode: NetworkNodeMode) => {
    if (!effectiveCanManage) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour changer le mode Hôte / Client LAN.',
        'error'
      );
      return;
    }
    networkConfigService.setNodeMode(mode);
    setNodeModeState(mode);
    showToast?.(
      mode === 'HOST'
        ? 'Mode Poste Hôte Principal (Serveur Usine) activé'
        : 'Mode Poste Client LAN (Connexion à un hôte distant) activé',
      'info'
    );
  };

  const handleSaveLanClientUrl = () => {
    if (!effectiveCanManage) {
      showToast?.(
        'Accès refusé : privilèges Administrateur requis pour modifier le serveur Hôte LAN.',
        'error'
      );
      return;
    }
    const normalized = networkConfigService.setRemoteHostUrl(remoteHostInput);
    setRemoteHostInput(normalized);
    void refreshHostInfo();
    showToast?.(
      normalized
        ? `Serveur Hôte LAN configuré sur : ${normalized}`
        : 'URL Hôte LAN réinitialisée (Serveur local utilisé)',
      'success'
    );
  };

  const handleSaveCustomIp = (val: string) => {
    if (!effectiveCanManage) {
      showToast?.(
        "Accès refusé : privilèges Administrateur requis pour modifier l'IP LAN Hôte.",
        'error'
      );
      return;
    }
    setCustomIpInput(val);
    networkConfigService.setCustomHostIp(val);
  };

  const handleCopyUrl = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast?.(`Lien ${label} copié : ${url}`, 'success');
    } catch {
      showToast?.(`Lien ${label} : ${url}`, 'info');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Explicit Server Sync Card (gmao_state.json) */}
      <SyncButtons showToast={showToast} />

      {/* 2. Multi-Station LAN & Mobile Field Architecture */}
      <SettingsSectionCard
        title="Architecture Multi-Postes LAN & Terminaux Mobiles (Wi-Fi Usine)"
        description="Connectez les tablettes/smartphones des techniciens et les PC secondaires au serveur hôte de l'usine sur le réseau local, sans cloud externe."
        icon={<Server />}
        headerRight={
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border ${
                sseConnected
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/70'
              }`}
            >
              <Radio
                className={`w-3.5 h-3.5 ${
                  sseConnected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              {sseConnected ? 'Flux Temps Réel SSE Actif' : 'Mode Polling Standard'}
            </span>
            <button
              type="button"
              onClick={refreshHostInfo}
              disabled={loadingNetInfo}
              className={SETTINGS_BUTTON_STYLES.secondary}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingNetInfo ? 'animate-spin' : ''}`} />
              <span>Actualiser Réseau</span>
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Node Role Switcher & IP Configuration */}
          <div className="lg:col-span-7 space-y-4">
            {/* Role Selector: HOST vs LAN_CLIENT */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="lan-mode-host-btn"
                disabled={!effectiveCanManage}
                onClick={() => handleSwitchNodeMode('HOST')}
                className={`p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-start gap-3 ${
                  nodeMode === 'HOST'
                    ? 'bg-white dark:bg-slate-800 border-sky-700/75 dark:border-sky-500 text-slate-950 dark:text-white shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)] ring-1 ring-sky-700/15 dark:ring-sky-500/25'
                    : 'bg-slate-50/75 dark:bg-slate-800/40 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <Server
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    nodeMode === 'HOST' ? 'text-sky-700 dark:text-sky-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <div>
                  <div className="text-xs font-extrabold flex items-center gap-1.5">
                    <span>Poste Hôte Principal (Serveur)</span>
                    {nodeMode === 'HOST' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    Ce PC héberge la base SQLite ACID (<code className="font-mono">ciob_gmao.db</code>) et dessert 1–4 PC + smartphones sur le Wi-Fi usine.
                  </p>
                </div>
              </button>

              <button
                type="button"
                data-testid="lan-mode-client-btn"
                disabled={!effectiveCanManage}
                onClick={() => handleSwitchNodeMode('LAN_CLIENT')}
                className={`p-4 rounded-xl border text-left transition-all duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed flex items-start gap-3 ${
                  nodeMode === 'LAN_CLIENT'
                    ? 'bg-white dark:bg-slate-800 border-sky-700/75 dark:border-sky-500 text-slate-950 dark:text-white shadow-[0_2px_8px_-2px_rgba(15,23,42,0.08)] ring-1 ring-sky-700/15 dark:ring-sky-500/25'
                    : 'bg-slate-50/75 dark:bg-slate-800/40 border-slate-200/90 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <Globe
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    nodeMode === 'LAN_CLIENT'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <div>
                  <div className="text-xs font-extrabold flex items-center gap-1.5">
                    <span>Poste Client / Terminal LAN</span>
                    {nodeMode === 'LAN_CLIENT' && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                    Se connecte à l&apos;adresse IP d&apos;un Poste Hôte distant sur le réseau Wi-Fi/Ethernet.
                  </p>
                </div>
              </button>
            </div>

            {/* Detected Network Interfaces & URLs */}
            {nodeMode === 'HOST' ? (
              <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <Wifi className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Interfaces Réseau IPv4 Détectées sur l&apos;Hôte</span>
                  </div>
                  {hostInfo?.hostname && (
                    <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-900 px-2.5 py-0.5 rounded-full border border-slate-200 dark:border-slate-700">
                      Machine : {hostInfo.hostname} (v{hostInfo.version || 1})
                    </span>
                  )}
                </div>

                {hostInfo?.interfaces && hostInfo.interfaces.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {hostInfo.interfaces.map((iface) => (
                      <button
                        key={`${iface.name}-${iface.address}`}
                        type="button"
                        onClick={() => handleSaveCustomIp(iface.address)}
                        className={`px-3 py-1.5 rounded-full text-xs font-mono border transition-all cursor-pointer flex items-center gap-1.5 ${
                          effectiveLanIp === iface.address
                            ? 'bg-white dark:bg-slate-900 border-sky-700/75 dark:border-sky-500 text-slate-950 dark:text-white font-bold ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-2xs'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                        <span>{iface.name}:</span>
                        <b>{iface.address}</b>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Saisissez ci-dessous l&apos;adresse IPv4 locale du PC Hôte (ex:{' '}
                    <code className="font-mono text-sky-800 dark:text-sky-300 font-semibold">
                      192.168.1.50
                    </code>{' '}
                    via <code className="font-mono">ipconfig</code>) pour générer les liens et le QR Code des techniciens.
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                      IP LAN Hôte (Auto ou Manuelle)
                    </label>
                    <input
                      type="text"
                      disabled={!effectiveCanManage}
                      value={customIpInput}
                      onChange={(e) => handleSaveCustomIp(e.target.value)}
                      placeholder={hostInfo?.primaryIp || 'Ex: 192.168.1.50'}
                      className={`${SETTINGS_INPUT_CLASS} bg-white dark:bg-slate-900 font-mono disabled:opacity-50`}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase mb-1">
                      Lien Direct Mobile Terrain (QR)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={activeQrUrl}
                        aria-label="Lien LAN actif"
                        className={`${SETTINGS_INPUT_CLASS} bg-white dark:bg-slate-900 font-mono text-sky-900 dark:text-sky-300 select-all`}
                      />
                      <Action3DButton
                        variant="circle"
                        color="sky"
                        icon={Copy}
                        onClick={() =>
                          handleCopyUrl(
                            activeQrUrl,
                            qrTargetMode === 'solo'
                              ? 'Solo Field PWA'
                              : qrTargetMode === 'mobile'
                                ? 'Mobile Terrain'
                                : 'PC Bureau'
                          )
                        }
                        title="Copier le lien actif"
                        ariaLabel="Copier le lien actif"
                        className="!w-9 !h-9"
                      />
                    </div>
                  </div>
                </div>

                {/* Optional mDNS (UDP 5353) Discovery Status + ADMIN Live Control + Guaranteed QR/IP Fallback */}
                <div className="mt-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2.5 text-[11px]">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <Radio
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          hostInfo?.mdns?.active
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      <div className="min-w-0 text-slate-600 dark:text-slate-300 leading-snug">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          Découverte automatique mDNS (.local / UDP 5353) :{' '}
                        </span>
                        {hostInfo?.mdns?.active && (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold font-mono">
                            Actif — http://{hostInfo.mdns.fqdn}:{hostInfo.mdns.port}
                          </span>
                        )}
                        {!hostInfo?.mdns?.active && hostInfo?.mdns?.enabled && (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            Indisponible (UDP 5353 bloqué ou occupé)
                          </span>
                        )}
                        {!hostInfo?.mdns?.active && !hostInfo?.mdns?.enabled && (
                          <span className="text-slate-600 dark:text-slate-400 font-semibold">
                            Désactivé (optionnel)
                          </span>
                        )}
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Certains VLANs industriels bloquent UDP 5353 : le <b>QR Code</b> et l&apos;<b>IP manuelle</b> ci-contre restent le mode garanti.
                        </div>
                      </div>
                    </div>
                    {hostInfo?.mdns?.active && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyUrl(
                            `http://${hostInfo.mdns!.fqdn}:${hostInfo.mdns!.port}`,
                            'mDNS (.local)'
                          )
                        }
                        className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        <Copy className="w-3 h-3" />
                        <span>{hostInfo.mdns.fqdn}</span>
                      </button>
                    )}
                  </div>

                  {securityEnvStatus && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center gap-2.5">
                      <label className="inline-flex items-center gap-2 cursor-pointer shrink-0 font-semibold text-slate-800 dark:text-slate-100">
                        <input
                          type="checkbox"
                          checked={mdnsEnabledDraft}
                          onChange={(e) => setMdnsEnabledDraft(e.target.checked)}
                          className="rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 w-4 h-4 cursor-pointer"
                        />
                        <span>Activer mDNS</span>
                      </label>
                      <div className="flex items-center gap-1 flex-1 min-w-0">
                        <input
                          type="text"
                          value={mdnsHostnameDraft}
                          onChange={(e) => setMdnsHostnameDraft(e.target.value)}
                          placeholder="nexus-gmao"
                          aria-label="Nom d'hôte mDNS"
                          className={`${SETTINGS_INPUT_CLASS} py-1.5 px-2.5 text-[11px] font-mono flex-1 min-w-0`}
                        />
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          .local
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleApplyMdnsConfig}
                        disabled={savingMdns || !effectiveCanManage}
                        className={`${SETTINGS_BUTTON_STYLES.secondary} py-1.5 px-3 text-[11px] shrink-0`}
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{savingMdns ? 'Application...' : 'Appliquer mDNS'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Host Runtime Governance: Scheduled SQLite Auto-Backup (VACUUM INTO), Retention & Mobile Sync PIN */}
                <div
                  className="mt-2 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 space-y-2.5 text-[11px]"
                  data-testid="lan-host-runtime-config-section"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <Database className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-700 dark:text-sky-400" />
                      <div className="min-w-0 text-slate-600 dark:text-slate-300 leading-snug">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          Gouvernance Hôte LAN &amp; Auto-Sauvegarde SQLite (VACUUM INTO) :{' '}
                        </span>
                        {hostInfo?.hostConfig ? (
                          <>
                            <span
                              className={`font-semibold ${
                                hostInfo.hostConfig.autoBackupEnabled
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {hostInfo.hostConfig.autoBackupEnabled
                                ? `Actif (${formatBackupIntervalLabel(
                                    hostInfo.hostConfig.autoBackupIntervalMinutes
                                  )})`
                                : 'Désactivé'}
                            </span>
                            {' • '}
                            <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                              {hostInfo.hostConfig.backupRetention} sauvegardes conservées
                            </span>
                            {' • '}
                            <span
                              className={`font-semibold ${
                                hostInfo.hostConfig.requireSyncPin
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              PIN sync mobile{' '}
                              {hostInfo.hostConfig.requireSyncPin ? 'obligatoire' : 'optionnel'}
                            </span>
                          </>
                        ) : (
                          <span className="text-slate-500 dark:text-slate-400">
                            Session serveur LAN non connectée (connectez-vous en ADMIN sur l&apos;hôte pour piloter l&apos;auto-sauvegarde)
                          </span>
                        )}
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
                          Écrit directement des copies SQLite atomiques sur le <b>disque du serveur Hôte</b> (<code className="font-mono">data/backups/*.db</code>) — indépendant des snapshots navigateur (<code className="font-mono">localStorage</code> / IndexedDB).
                        </div>
                      </div>
                    </div>
                  </div>

                  {hostInfo?.hostConfig?.autoBackupStatus && (
                    <div
                      data-testid="lan-host-auto-backup-status"
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/70 text-[10.5px] text-slate-600 dark:text-slate-300"
                    >
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Clock className="w-3 h-3 text-sky-700 dark:text-sky-400 shrink-0" />
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Dernière sauvegarde :
                        </span>{' '}
                        {hostInfo.hostConfig.autoBackupStatus.lastSuccessAt
                          ? formatBackupTimestamp(hostInfo.hostConfig.autoBackupStatus.lastSuccessAt)
                          : 'Aucune encore'}
                        {hostInfo.hostConfig.autoBackupStatus.lastBackupFile && (
                          <code className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            ({hostInfo.hostConfig.autoBackupStatus.lastBackupFile})
                          </code>
                        )}
                      </span>
                      {hostInfo.hostConfig.autoBackupStatus.nextRunAt && (
                        <span className="tabular-nums">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            Prochaine :
                          </span>{' '}
                          {formatBackupTimestamp(hostInfo.hostConfig.autoBackupStatus.nextRunAt)}
                        </span>
                      )}
                      {hostInfo.hostConfig.autoBackupStatus.lastError && (
                        <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{hostInfo.hostConfig.autoBackupStatus.lastError}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {securityEnvStatus && (
                    <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 space-y-3">
                      {/* Row 1: Scheduled Auto-Backup toggle + interval presets + custom minutes */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800 dark:text-slate-100">
                          <input
                            type="checkbox"
                            data-testid="lan-host-auto-backup-checkbox"
                            checked={autoBackupEnabledDraft}
                            onChange={(e) => setAutoBackupEnabledDraft(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 w-4 h-4 cursor-pointer shrink-0"
                          />
                          <span>Planifier l&apos;auto-sauvegarde disque SQLite (VACUUM INTO)</span>
                        </label>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {AUTO_BACKUP_INTERVAL_PRESETS.map((preset) => {
                            const isSelected =
                              Number.parseInt(autoBackupIntervalDraft.trim(), 10) === preset.minutes;
                            return (
                              <button
                                key={preset.minutes}
                                type="button"
                                onClick={() => setAutoBackupIntervalDraft(String(preset.minutes))}
                                disabled={!autoBackupEnabledDraft}
                                className={`px-2 py-1 rounded-lg text-[10.5px] font-bold border transition-colors cursor-pointer disabled:opacity-50 ${
                                  isSelected
                                    ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-600 dark:border-sky-400 text-sky-800 dark:text-sky-200'
                                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                          <div className="flex items-center gap-1">
                            <input
                              id="lan-host-auto-backup-interval-input"
                              data-testid="lan-host-auto-backup-interval-input"
                              type="number"
                              min={hostInfo?.hostConfig?.minAutoBackupIntervalMinutes ?? 15}
                              max={hostInfo?.hostConfig?.maxAutoBackupIntervalMinutes ?? 10080}
                              step={15}
                              disabled={!autoBackupEnabledDraft}
                              value={autoBackupIntervalDraft}
                              onChange={(e) => setAutoBackupIntervalDraft(e.target.value)}
                              aria-label="Intervalle d'auto-sauvegarde SQLite en minutes"
                              className={`${SETTINGS_INPUT_CLASS} py-1 px-2 text-[11px] font-mono tabular-nums w-20 text-center disabled:opacity-50`}
                            />
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              min
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Row 2: Retention cap + Sync PIN */}
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex items-center gap-2 shrink-0">
                          <label
                            htmlFor="lan-host-backup-retention-input"
                            className="font-semibold text-slate-800 dark:text-slate-100 whitespace-nowrap"
                          >
                            Rétention SQLite
                          </label>
                          <input
                            id="lan-host-backup-retention-input"
                            data-testid="lan-host-backup-retention-input"
                            type="number"
                            min={hostInfo?.hostConfig?.minBackupRetention ?? 1}
                            max={hostInfo?.hostConfig?.maxBackupRetention ?? 100}
                            step={1}
                            value={backupRetentionDraft}
                            onChange={(e) => setBackupRetentionDraft(e.target.value)}
                            aria-label="Nombre de sauvegardes SQLite conservées"
                            className={`${SETTINGS_INPUT_CLASS} py-1.5 px-2.5 text-[11px] font-mono tabular-nums w-20 text-center`}
                          />
                        </div>

                        <label className="inline-flex items-center gap-2 cursor-pointer flex-1 min-w-0 font-semibold text-slate-800 dark:text-slate-100">
                          <input
                            type="checkbox"
                            data-testid="lan-host-require-sync-pin-checkbox"
                            checked={requireSyncPinDraft}
                            onChange={(e) => setRequireSyncPinDraft(e.target.checked)}
                            className="rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 w-4 h-4 cursor-pointer shrink-0"
                          />
                          <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                          <span className="leading-snug">
                            Exiger un code PIN pour la synchronisation mobile LAN
                          </span>
                        </label>
                      </div>

                      {/* Row 3: Action bar */}
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                        <button
                          type="button"
                          data-testid="lan-host-trigger-backup-btn"
                          onClick={handleTriggerManualSqliteBackup}
                          disabled={triggeringBackup || !effectiveCanBackup}
                          className={`${SETTINGS_BUTTON_STYLES.secondary} py-1.5 px-3 text-[11px]`}
                        >
                          <HardDriveDownload className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                          <span>
                            {triggeringBackup ? 'Sauvegarde...' : 'Sauvegarder maintenant'}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid="lan-host-apply-config-btn"
                          onClick={handleApplyHostConfig}
                          disabled={savingHostConfig || !effectiveCanManage}
                          className={`${SETTINGS_BUTTON_STYLES.primary} py-1.5 px-3 text-[11px]`}
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingHostConfig ? 'Application...' : 'Appliquer Hôte'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-slate-50/70 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Globe className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>Connexion au Serveur Hôte Distant (LAN)</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Indiquez l&apos;adresse IP et le port du PC Principal de l&apos;usine (ex:{' '}
                  <code className="font-mono text-sky-800 dark:text-sky-300 font-semibold">
                    nexus-host.local:3000
                  </code>
                  ). Toutes les synchronisations pointeront vers cet hôte.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    data-testid="lan-remote-host-input"
                    disabled={!effectiveCanManage}
                    value={remoteHostInput}
                    onChange={(e) => setRemoteHostInput(e.target.value)}
                    placeholder="nexus-host.local:3000"
                    className={`${SETTINGS_INPUT_CLASS} flex-1 bg-white dark:bg-slate-900 font-mono disabled:opacity-50`}
                  />
                  <button
                    type="button"
                    data-testid="lan-remote-host-save-btn"
                    disabled={!effectiveCanManage}
                    onClick={handleSaveLanClientUrl}
                    className={SETTINGS_BUTTON_STYLES.primary}
                  >
                    Connecter à l&apos;Hôte
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Offline SVG QR Code Generator for Field Technicians */}
          <div className="lg:col-span-5 bg-slate-50/70 dark:bg-slate-800/50 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row items-center gap-4">
            {/* Keep white quiet-zone strictly white even in Dark Mode so mobile cameras scan reliably */}
            <div className="bg-[#ffffff] dark:bg-[#ffffff] p-3 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-600 shrink-0">
              <svg
                viewBox={`0 0 ${qrMatrix.length} ${qrMatrix.length}`}
                className="w-28 h-28"
                shapeRendering="crispEdges"
                role="img"
                aria-label={`QR Code LAN ${activeQrUrl}`}
              >
                <rect
                  x={0}
                  y={0}
                  width={qrMatrix.length}
                  height={qrMatrix.length}
                  fill="#ffffff"
                />
                {qrMatrix.map((row, rIdx) =>
                  row.map((cell, cIdx) =>
                    cell ? (
                      <rect
                        key={`${rIdx}-${cIdx}`}
                        x={cIdx}
                        y={rIdx}
                        width={1}
                        height={1}
                        fill="#0f172a"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>

            <div className="space-y-2.5 text-center sm:text-left min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
                <QrCode className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                <span>Accès Rapide Techniciens (Wi-Fi Local)</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                Scannez sur le Wi-Fi usine pour ouvrir l&apos;interface <b className="text-slate-900 dark:text-slate-100">Mobile Shell (/#mobile)</b>, le carnet hors-ligne <b className="text-slate-900 dark:text-slate-100">Field Ledger (/solo-mobile/)</b> ou la <b className="text-slate-900 dark:text-slate-100">Vue PC</b>.
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
                <button
                  type="button"
                  data-testid="qr-target-mobile"
                  aria-pressed={qrTargetMode === 'mobile'}
                  onClick={() => setQrTargetMode('mobile')}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 border ${
                    qrTargetMode === 'mobile'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white border-sky-700/75 dark:border-sky-500 ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'bg-white/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Smartphone
                    className={`w-3 h-3 ${
                      qrTargetMode === 'mobile'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>Mobile Shell (/#mobile)</span>
                </button>
                <button
                  type="button"
                  data-testid="qr-target-solo"
                  aria-pressed={qrTargetMode === 'solo'}
                  onClick={() => setQrTargetMode('solo')}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 border ${
                    qrTargetMode === 'solo'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white border-sky-700/75 dark:border-sky-500 ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'bg-white/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Zap
                    className={`w-3 h-3 ${
                      qrTargetMode === 'solo'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>Field Ledger (/solo-mobile/)</span>
                </button>
                <button
                  type="button"
                  data-testid="qr-target-desktop"
                  aria-pressed={qrTargetMode === 'desktop'}
                  onClick={() => setQrTargetMode('desktop')}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-semibold transition-all duration-150 cursor-pointer flex items-center gap-1.5 border ${
                    qrTargetMode === 'desktop'
                      ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white border-sky-700/75 dark:border-sky-500 ring-1 ring-sky-700/15 dark:ring-sky-500/25 shadow-[0_1px_3px_rgba(15,23,42,0.08)]'
                      : 'bg-white/70 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                  }`}
                >
                  <Server
                    className={`w-3 h-3 ${
                      qrTargetMode === 'desktop'
                        ? 'text-sky-700 dark:text-sky-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  />
                  <span>Vue PC</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <div
                  data-testid="lan-qr-active-url"
                  className="flex-1 min-w-0 text-[11px] font-mono text-sky-900 dark:text-sky-300 font-semibold truncate bg-white dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  {activeQrUrl}
                </div>
                <button
                  type="button"
                  data-testid="lan-qr-copy-active-url"
                  onClick={() =>
                    handleCopyUrl(
                      activeQrUrl,
                      qrTargetMode === 'solo'
                        ? 'Field Ledger (/solo-mobile/)'
                        : qrTargetMode === 'mobile'
                          ? 'Mobile Shell (/#mobile)'
                          : 'Vue PC'
                    )
                  }
                  title="Copier cette URL"
                  aria-label="Copier l'URL du QR actif"
                  className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-sky-700 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 cursor-pointer shrink-0 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                Compatibilité shell : <code className="font-mono">/#mobile</code> et{' '}
                <code className="font-mono">/?shell=mobile</code> ouvrent le Compagnon Mobile ;{' '}
                <code className="font-mono">/solo-mobile/</code> ouvre le Carnet Terrain Field Ledger.
              </div>
            </div>
          </div>
        </div>

        {/* Local Factory Topology Guide (Standalone PC vs Wi-Fi LAN 1-4 PC + 5-6 Mobiles) */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px] text-slate-600 dark:text-slate-300">
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
            <div className="font-bold text-slate-800 dark:text-slate-100 mb-1">
              Mode 1 PC Autonome (Sans serveur LAN)
            </div>
            <p className="leading-relaxed">
              Les données résident durablement dans <b>IndexedDB Principal</b> (capacité Go). Utilisez le dossier local PC (<code className="font-mono">GMAO_Data/</code>) dans <b>Sauvegardes &amp; Audit</b> pour vos sauvegardes disque.
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80">
            <div className="font-bold text-slate-800 dark:text-slate-100 mb-1">
              Mode Wi-Fi Usine (1–4 PC + 5–6 Smartphones)
            </div>
            <p className="leading-relaxed">
              Hébergez <code className="font-mono">ciob_gmao.db</code> sur le disque local du PC/Serveur Hôte (copiez ses sauvegardes <code className="font-mono">backups/</code> vers le dossier partagé) et connectez les autres PC et téléphones via le lien Wi-Fi / QR Code.
            </p>
          </div>
        </div>
      </SettingsSectionCard>

      {/* 3. Shared Folder & Excel Mirror File Binding */}
      <SettingsSectionCard
        title="Dossier Partagé Entreprise & Fichier Miroir Excel (.xlsx — Sortant)"
        description="Reliez un classeur Excel sur ce poste ou sur un lecteur réseau monté comme miroir/archive de sauvegarde. Pour l'accès simultané PC + mobiles, utilisez le serveur Wi-Fi Hôte ci-dessus."
        icon={<FolderSync />}
        headerRight={
          linkedFileName ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Fichier lié : <span className="font-mono">{linkedFileName}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
              Aucun fichier local lié en direct
            </span>
          )
        }
        footer={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Note : Pour des raisons de sécurité navigateur (Sandbox), l&apos;écriture directe sur disque utilise le bouton <b>Lier Fichier Local (.xlsx)</b> ou le serveur LAN Hôte.
            </span>
            <button
              type="button"
              disabled={!effectiveCanManage}
              onClick={handleSaveSettings}
              className={SETTINGS_BUTTON_STYLES.primary}
            >
              <Save className="w-4 h-4" />
              <span>Enregistrer la Configuration</span>
            </button>
          </div>
        }
      >
        <div className="max-w-3xl space-y-5">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                Libellé Indicatif du Dossier Partagé Usine
              </label>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800/70">
                Mémo indicatif OS (non monté par le navigateur)
              </span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                placeholder="Ex: \\SERVEUR-USINE\GMAO_Partage\ ou Z:\Maintenance_2026\"
                value={sharedFolderPath}
                onChange={(e) => setSharedFolderPath(e.target.value)}
                className={`${SETTINGS_INPUT_CLASS} flex-1 font-mono`}
              />
              {onDirectLink && (
                <button
                  type="button"
                  onClick={onDirectLink}
                  className={SETTINGS_BUTTON_STYLES.secondary}
                >
                  <Link2 className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                  <span>
                    {linkedFileName
                      ? `Changer (${linkedFileName})`
                      : 'Lier Fichier Local (.xlsx)'}
                  </span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
              Ce champ texte sert uniquement de mémo documentaire. Pour écrire sur disque depuis Chrome/Edge PC, utilisez <b>Lier Fichier Local (.xlsx)</b> ou le <b>Dossier Local PC (GMAO_Data/)</b> dans Sauvegardes &amp; Audit.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
              <label className="flex items-center justify-between cursor-pointer gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Synchronisation Automatique Miroir Serveur (LAN)
                </span>
                <input
                  type="checkbox"
                  checked={autoWriteExcel}
                  onChange={(e) => setAutoWriteExcel(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-sky-700 focus:ring-sky-600 w-4 h-4 cursor-pointer shrink-0"
                />
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Pousse automatiquement les changements vers le serveur local LAN (base hôte &amp; miroir serveur) après chaque mouvement ou intervention. L&apos;écriture du fichier <code className="font-mono">.xlsx</code> lié côté navigateur reste déclenchée lors d&apos;un export.
              </p>
            </div>

            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-800/50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-sky-700 dark:text-sky-400" />
                  Fréquence de Synchronisation LAN
                </span>
                <select
                  value={pollingInterval}
                  onChange={(e) => setPollingInterval(e.target.value)}
                  aria-label="Fréquence de synchronisation LAN"
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 focus:outline-none focus:border-sky-600 focus:ring-2 focus:ring-sky-100 dark:focus:ring-sky-500/20"
                >
                  <option value="5s">Temps Réel (5 sec)</option>
                  <option value="10s">Rapide (10 sec)</option>
                  <option value="30s">Standard (30 sec)</option>
                  <option value="off">Manuel uniquement</option>
                </select>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Vérifie périodiquement si un autre poste a mis à jour l&apos;état partagé sur le serveur LAN.
              </p>
            </div>
          </div>
        </div>
      </SettingsSectionCard>

      {/* 4. Read-Only Server Security Environment Diagnostics (ADMIN Verified Only — Never Displays or Edits Secrets) */}
      {securityEnvStatus && (
        <SettingsSectionCard
          title="État de Sécurité de l'Environnement Serveur (Lecture Seule)"
          description="Indicateur de conformité des clés serveur réservé à l'ADMIN. Aucune valeur secrète n'est jamais affichée ni modifiable depuis l'interface."
          icon={<ShieldCheck />}
          headerRight={
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 uppercase">
              {securityEnvStatus.environment} • {securityEnvStatus.storageEngine}
            </span>
          }
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3">
              <div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  GMAO_API_TOKEN
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Jeton serveur de protection des écritures LAN
                </div>
              </div>
              {renderSecretStatusBadge(securityEnvStatus.apiToken.status)}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-3">
              <div>
                <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  GMAO_SESSION_SECRET
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Signature des sessions ({securityEnvStatus.sessionSecret.source})
                </div>
              </div>
              {renderSecretStatusBadge(securityEnvStatus.sessionSecret.status)}
            </div>
          </div>
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {securityEnvStatus.clientViteKeysNote}
          </p>
        </SettingsSectionCard>
      )}
    </div>
  );
}
