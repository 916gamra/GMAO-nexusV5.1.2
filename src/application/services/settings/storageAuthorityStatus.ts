export type StorageAuthorityLayerId =
  | 'host_sqlite'
  | 'browser_datagateway'
  | 'disk_folder_excel'
  | 'temporal_audit';

export type StorageAuthorityTone = 'active' | 'ready' | 'offline' | 'readonly' | 'warning';

export type StorageSyncStatus = 'IDLE' | 'SYNCING' | 'SUCCESS' | 'ERROR' | 'CONFLICT';

export type BrowserPersistenceEngine =
  | 'indexeddb-primary'
  | 'localstorage-fallback'
  | 'memory-degraded';

export interface StorageAuthorityInput {
  hostOnline: boolean;
  hostVersion: number | null;
  hostConnectedClients: number;
  hostPrimaryIp: string | null;
  nodeMode: 'HOST' | 'LAN_CLIENT';
  lastSyncAt: string | null;
  lastSyncStatus: StorageSyncStatus;
  hasUnresolvedConflict: boolean;
  browserEngine: BrowserPersistenceEngine;
  browserPersisted: boolean;
  browserFailedKeysCount: number;
  pendingSyncQueueCount: number;
  folderConnected: boolean;
  folderLabel: string | null;
  folderDirtyFilesCount: number;
  folderLastSyncAt: string | null;
  linkedExcelFileName: string | null;
  auditEventsCount: number;
  hostEntityCount?: number;
}

export interface StorageAuthorityLayerRow {
  id: StorageAuthorityLayerId;
  title: string;
  roleLabel: string;
  writePolicy: string;
  statusLabel: string;
  detailLabel: string;
  tone: StorageAuthorityTone;
  isPrimaryWriter: boolean;
}

export interface StorageAuthoritySummary {
  activeWriterLabel: string;
  activeWriterTone: StorageAuthorityTone;
  headlineNote: string;
  hasAttentionWarning: boolean;
  attentionMessage: string | null;
  deviceLocalOnlyKeys: readonly string[];
  deviceLocalPolicyNote: string;
  layers: readonly StorageAuthorityLayerRow[];
}

export const DEFAULT_HOST_SQLITE_ENTITY_COUNT = 58;

/**
 * Operational browser-scoped keys intentionally excluded from the 58-entity LAN SQLite sync
 * per `docs/STORAGE_CONTRACT.md` (Section 4 — Device-Local Policy).
 */
export const DEVICE_LOCAL_ONLY_KEYS = ['cycle_count_sessions', 'sla_policy_config'] as const;

export const DEVICE_LOCAL_POLICY_NOTE =
  'Hors synchro LAN SQLite (local au poste uniquement) : sessions de comptage cyclique (cycle_count_sessions, purgées lors du reset usine) et politique SLA locale (sla_policy_config).';

function formatShortTime(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function sanitizeCount(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

/**
 * Pure projection of NEXUS GMAO's STORAGE_CONTRACT.md onto the 4 operational
 * storage surfaces shown in Settings Overview and Backups & Audit.
 * Zero side effects, zero DOM access, strictly deterministic from real diagnostics.
 */
export function buildStorageAuthoritySummary(
  input: StorageAuthorityInput
): StorageAuthoritySummary {
  const entityCount =
    typeof input.hostEntityCount === 'number' && input.hostEntityCount > 0
      ? Math.floor(input.hostEntityCount)
      : DEFAULT_HOST_SQLITE_ENTITY_COUNT;

  const connectedClients = sanitizeCount(input.hostConnectedClients);
  const failedKeysCount = sanitizeCount(input.browserFailedKeysCount);
  const pendingQueueCount = sanitizeCount(input.pendingSyncQueueCount);
  const dirtyFilesCount = sanitizeCount(input.folderDirtyFilesCount);
  const auditEventsCount = sanitizeCount(input.auditEventsCount);
  const versionNumber =
    typeof input.hostVersion === 'number' && Number.isFinite(input.hostVersion) && input.hostVersion >= 0
      ? Math.floor(input.hostVersion)
      : null;

  const isMemoryDegraded = input.browserEngine === 'memory-degraded';
  const hasSyncConflict = input.hasUnresolvedConflict || input.lastSyncStatus === 'CONFLICT';
  const hasSyncError = input.lastSyncStatus === 'ERROR';
  const hasStorageIssue = failedKeysCount > 0 || isMemoryDegraded;
  const hasAttentionWarning = hasSyncConflict || hasSyncError || hasStorageIssue;

  let attentionMessage: string | null = null;
  if (hasSyncConflict) {
    attentionMessage =
      'Conflit de révision détecté avec le serveur LAN : vérifiez la synchronisation dans Réseau LAN & SQLite.';
  } else if (isMemoryDegraded) {
    attentionMessage =
      failedKeysCount > 0
        ? `Mode mémoire dégradée (RAM non persistée, ${failedKeysCount} clé(s) en échec) : exportez un Snapshot JSON ou connectez le serveur LAN avant de fermer l’onglet.`
        : 'Mode mémoire dégradée (RAM non persistée) : le stockage disque navigateur est indisponible — exportez un Snapshot JSON ou connectez le serveur LAN avant de fermer l’onglet.';
  } else if (failedKeysCount > 0) {
    attentionMessage = `${failedKeysCount} clé(s) de persistance locale en échec : vérifiez l’espace navigateur ou lancez une sauvegarde.`;
  } else if (hasSyncError) {
    attentionMessage =
      'Dernière synchronisation LAN en erreur : vos modifications restent sécurisées dans la base locale.';
  }

  const lastSyncShort = formatShortTime(input.lastSyncAt);

  // Layer 1: Host SQLite LAN (Team SSOT)
  let hostStatusLabel: string;
  let hostDetailParts: string[] = [];
  let hostTone: StorageAuthorityTone;

  if (input.hostOnline) {
    hostStatusLabel = hasSyncConflict
      ? 'En ligne · Conflit à arbitrer'
      : hasSyncError
        ? 'En ligne · Synchro à relancer'
        : 'En ligne · Source active';
    hostTone = hasSyncConflict || hasSyncError ? 'warning' : 'active';

    if (versionNumber !== null) {
      hostDetailParts.push(`v${versionNumber}`);
    }
    hostDetailParts.push(input.nodeMode === 'HOST' ? 'Poste Hôte' : 'Client LAN');
    if (connectedClients > 0) {
      hostDetailParts.push(`${connectedClients} poste(s)`);
    }
    if (input.hostPrimaryIp) {
      hostDetailParts.push(input.hostPrimaryIp);
    }
    if (lastSyncShort) {
      hostDetailParts.push(`synchro ${lastSyncShort}`);
    }
  } else {
    hostStatusLabel = 'Hors ligne / Mode autonome';
    hostTone = hasSyncConflict ? 'warning' : 'offline';
    hostDetailParts = [
      versionNumber !== null ? `Dernière rév. connue v${versionNumber}` : 'Aucun serveur LAN détecté',
      input.nodeMode === 'LAN_CLIENT' ? 'Client LAN en attente' : 'Mode poste autonome',
    ];
  }

  // Layer 2: Browser DataGateway (Local SSOT / Offline cache)
  const isBrowserPrimary = !input.hostOnline;
  const engineLabel =
    input.browserEngine === 'indexeddb-primary'
      ? 'IndexedDB'
      : isMemoryDegraded
        ? 'Mémoire dégradée (RAM — volatil)'
        : 'Fallback localStorage';
  const persistLabel = isMemoryDegraded
    ? 'Non persisté'
    : input.browserPersisted
      ? 'Verrouillé OS'
      : 'Standard';

  let browserStatusLabel: string;
  let browserTone: StorageAuthorityTone;

  if (isMemoryDegraded) {
    browserStatusLabel =
      failedKeysCount > 0
        ? `Mémoire dégradée (${failedKeysCount} échec(s))`
        : 'Mémoire dégradée (volatil)';
    browserTone = 'warning';
  } else if (failedKeysCount > 0) {
    browserStatusLabel = `${failedKeysCount} erreur(s) d'écriture`;
    browserTone = 'warning';
  } else if (isBrowserPrimary) {
    browserStatusLabel = 'Actif · Source locale';
    browserTone = 'active';
  } else {
    browserStatusLabel = pendingQueueCount > 0 ? `${pendingQueueCount} op. en file` : 'Relais synchronisé';
    browserTone = pendingQueueCount > 0 ? 'warning' : 'ready';
  }

  const browserDetailParts = [
    engineLabel,
    persistLabel,
    pendingQueueCount > 0 ? `${pendingQueueCount} en attente LAN` : 'File d’envoi vide',
  ];

  // Layer 3: Disk Folder (GMAO_Data/) & Excel Twin
  const folderSyncShort = formatShortTime(input.folderLastSyncAt);
  let diskStatusLabel: string;
  let diskTone: StorageAuthorityTone;
  const diskDetailParts: string[] = [];

  if (input.folderConnected) {
    diskStatusLabel =
      dirtyFilesCount > 0 ? `Lié · ${dirtyFilesCount} fichier(s) à écrire` : 'Dossier PC lié';
    diskTone = dirtyFilesCount > 0 ? 'warning' : 'ready';
    diskDetailParts.push(input.folderLabel?.trim() || 'GMAO_Data/');
    if (folderSyncShort) {
      diskDetailParts.push(`miroir ${folderSyncShort}`);
    }
  } else if (input.linkedExcelFileName) {
    diskStatusLabel = 'Classeur Excel lié';
    diskTone = 'ready';
    diskDetailParts.push(input.linkedExcelFileName);
  } else {
    diskStatusLabel = 'Non lié (optionnel)';
    diskTone = 'offline';
    diskDetailParts.push('Export manuel Type A / Type B');
  }

  // Layer 4: Temporal Audit History (.nxwl) — Strictly Read-Only
  const auditStatusLabel =
    auditEventsCount > 0 ? `${auditEventsCount} événement(s) d’audit` : 'Prêt · Journal vide';
  const auditDetailLabel =
    'Reconstitution chronologique & preuve d’intégrité SHA-256 (.nxwl)';

  const layers: StorageAuthorityLayerRow[] = [
    {
      id: 'host_sqlite',
      title: 'Base Équipe — Serveur Hôte SQLite',
      roleLabel: `SSOT Équipe · ${entityCount} tables`,
      writePolicy: 'Écriture autoritaire (LAN)',
      statusLabel: hostStatusLabel,
      detailLabel: hostDetailParts.join(' · '),
      tone: hostTone,
      isPrimaryWriter: input.hostOnline,
    },
    {
      id: 'browser_datagateway',
      title: 'Base Locale Navigateur (DataGateway)',
      roleLabel: isBrowserPrimary ? 'SSOT Local (mode autonome)' : 'Cache & relais hors-ligne',
      writePolicy: isBrowserPrimary ? 'Écriture active (local)' : 'Relais puis synchro serveur',
      statusLabel: browserStatusLabel,
      detailLabel: browserDetailParts.join(' · '),
      tone: browserTone,
      isPrimaryWriter: isBrowserPrimary,
    },
    {
      id: 'disk_folder_excel',
      title: 'Dossier Disque (GMAO_Data/) & Excel',
      roleLabel: 'Miroir sortant (LOCAL_FOLDER_MIRROR) & Import Type A',
      writePolicy: 'Miroir uniquement (non-SSOT · sans auto-chargement au boot)',
      statusLabel: diskStatusLabel,
      detailLabel: diskDetailParts.join(' · '),
      tone: diskTone,
      isPrimaryWriter: false,
    },
    {
      id: 'temporal_audit',
      title: 'Historique Temporel d’Audit (.nxwl)',
      roleLabel: 'Preuve d’audit & consultation passée',
      writePolicy: 'Lecture seule stricte',
      statusLabel: auditStatusLabel,
      detailLabel: auditDetailLabel,
      tone: 'readonly',
      isPrimaryWriter: false,
    },
  ];

  const activeWriterLabel = input.hostOnline
    ? 'Base Équipe SQLite (Serveur LAN)'
    : input.browserEngine === 'indexeddb-primary'
      ? 'Base Locale Navigateur (IndexedDB)'
      : isMemoryDegraded
        ? 'Mémoire Navigateur Dégradée (Volatil — Non persisté)'
        : 'Base Locale Navigateur (Fallback localStorage)';

  const activeWriterTone: StorageAuthorityTone = hasAttentionWarning
    ? 'warning'
    : input.hostOnline
      ? 'active'
      : 'ready';

  const headlineNote = input.hostOnline
    ? 'Le serveur SQLite LAN arbitre toutes les écritures métier (Stock, BT, PM, Indicateurs Usine) ; le navigateur maintient un relais local sécurisé.'
    : isMemoryDegraded
      ? 'Serveur LAN non connecté et stockage navigateur dégradé en mémoire vive (RAM) : exportez immédiatement un Snapshot JSON ou reconnectez le poste hôte.'
      : 'Serveur LAN non connecté : le navigateur enregistre vos opérations localement dans DataGateway et synchronisera dès qu’un poste hôte est disponible.';

  return {
    activeWriterLabel,
    activeWriterTone,
    headlineNote,
    hasAttentionWarning,
    attentionMessage,
    deviceLocalOnlyKeys: DEVICE_LOCAL_ONLY_KEYS,
    deviceLocalPolicyNote: DEVICE_LOCAL_POLICY_NOTE,
    layers,
  };
}
