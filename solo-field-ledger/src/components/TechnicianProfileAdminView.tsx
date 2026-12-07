import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Download,
  HardDrive,
  Inbox,
  Link2,
  Lock,
  MonitorSmartphone,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Send,
  Share2,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  EngineeringRecord,
  LocalPeerSyncConfig,
  Machine,
  PeerPacketKind,
  PeerSyncPacket,
  PlantZone,
  ReceivedPeerInboxItem,
  ShiftType,
  SparePartCatalogueItem,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
} from '../domain/types';
import {
  computeWorkHoursSummary,
  formatTechnicianSignature,
} from '../domain/profileAndZonesLogic';
import {
  buildPeerSyncPacket,
  normalizeSyncChannelCode,
  parseAndValidatePeerSyncPacket,
  serializePeerSyncPacket,
} from '../domain/peerSyncProtocol';
import {
  collectDeviceTelemetry,
  DeviceHardwareTelemetry,
  probeAndRequestCameraPermission,
  shareFilesOrTextNative,
} from '../platform/nativeBridge';
import { PeerSyncSnapshot } from '../platform/peerNetworkClient';
import {
  dispatchSystemNotification,
  requestGmaoNotificationPermission as requestNativeNotificationPermission,
} from '../utils/nativeNotifications';
import { OneUISelect, SelectOption } from './OneUISelect';

interface TechnicianProfileAdminViewProps {
  profile: TechnicianProfile;
  zones: PlantZone[];
  workLogs: WorkShiftLog[];
  records: EngineeringRecord[];
  machines: Machine[];
  spareParts: SparePartCatalogueItem[];
  techNotes: TechKnowledgeNote[];
  localSyncConfig: LocalPeerSyncConfig;
  peerSyncSnapshot: PeerSyncSnapshot;
  peerInbox: ReceivedPeerInboxItem[];
  onSaveProfile: (next: TechnicianProfile) => Promise<void>;
  onAddWorkShiftLog: (draft: Omit<WorkShiftLog, 'id' | 'createdAt'>) => Promise<WorkShiftLog>;
  onDeleteWorkShiftLog: (id: string) => Promise<void>;
  onSaveLocalSyncConfig: (next: LocalPeerSyncConfig) => Promise<void>;
  onImportPeerPacket: (packet: PeerSyncPacket) => Promise<void>;
  onBroadcastPeerPacket: (
    packet: PeerSyncPacket,
    targetDeviceId?: string
  ) => Promise<{
    sentLive: boolean;
    queuedOffline: boolean;
    deliveredCount: number;
    method: 'websocket' | 'http' | 'queued';
    error?: string;
  }>;
  onPingAndPullChannel: () => Promise<{ ok: boolean; latencyMs: number | null; error?: string }>;
  onMergeInboxPacket: (packetId: string) => Promise<void>;
  onClearInbox: () => void;
  onRequestPersistentStorage: () => Promise<void>;
  onNotify?: (msg: string) => void;
}

type ProfileSubTab = 'identity' | 'device' | 'lansync';

const SHIFT_LABELS: Record<ShiftType, string> = {
  MATIN_A: 'Équipe A · Matin (06h–14h)',
  MATIN: 'Équipe A · Matin (06h–14h)',
  APRES_MIDI_B: 'Équipe B · Après-midi (14h–22h)',
  APRES_MIDI: 'Équipe B · Après-midi (14h–22h)',
  NUIT_C: 'Équipe C · Nuit (22h–06h)',
  NUIT: 'Équipe C · Nuit (22h–06h)',
  JOUR_NORMAL: 'Journée Normale (08h–17h)',
  JOUR: 'Journée Normale (08h–17h)',
  ASTREINTE: 'Astreinte / Week-end',
};

const SHIFT_OPTIONS: SelectOption<ShiftType>[] = [
  { value: 'MATIN_A', badge: 'A · 06-14h', label: 'Équipe A · Matin (06h–14h)' },
  { value: 'APRES_MIDI_B', badge: 'B · 14-22h', label: 'Équipe B · Après-midi (14h–22h)' },
  { value: 'NUIT_C', badge: 'C · 22-06h', label: 'Équipe C · Nuit (22h–06h)' },
  { value: 'JOUR_NORMAL', badge: 'J · 08-17h', label: 'Journée Normale (08h–17h)' },
  { value: 'ASTREINTE', badge: 'AST', label: 'Astreinte / Week-end' },
];

const CARD_SURFACE_CLASS =
  'w-full min-w-0 overflow-hidden bg-white/95 border border-sky-900/[0.08] rounded-[26px] p-4 shadow-[0_8px_24px_-10px_rgba(3,105,161,0.12),0_1px_2px_rgba(15,23,42,0.04)]';

const FIELD_INPUT_CLASS =
  'mt-1 w-full min-w-0 max-w-full box-border min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/15';

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const TechnicianProfileAdminView: React.FC<TechnicianProfileAdminViewProps> = ({
  profile,
  zones,
  workLogs,
  records,
  machines,
  spareParts,
  techNotes,
  localSyncConfig,
  peerSyncSnapshot,
  peerInbox,
  onSaveProfile,
  onAddWorkShiftLog,
  onDeleteWorkShiftLog,
  onSaveLocalSyncConfig,
  onImportPeerPacket,
  onBroadcastPeerPacket,
  onPingAndPullChannel,
  onMergeInboxPacket,
  onClearInbox,
  onRequestPersistentStorage,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<ProfileSubTab>('identity');

  // -------------------------------------------------------------------------
  // Tab 1: Technician Profile Form + Work Hours & CSV Export
  // -------------------------------------------------------------------------
  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [employeeId, setEmployeeId] = useState(profile?.employeeId || '');
  const [deviceAlias, setDeviceAlias] = useState(profile?.deviceAlias || '');
  const [role, setRole] = useState(profile?.role || '');
  const [department, setDepartment] = useState(profile?.department || '');
  const [companyName, setCompanyName] = useState(profile?.companyName || '');
  const [assignedZoneCode, setAssignedZoneCode] = useState(profile?.assignedZoneCode || 'Z-HYD-02');
  const [shiftLabel, setShiftLabel] = useState(profile?.shiftLabel || '');
  const [phoneExtension, setPhoneExtension] = useState(profile?.phoneExtension || '');
  const [certsText, setCertsText] = useState(
    Array.isArray(profile?.certifications) ? profile.certifications.join(', ') : ''
  );

  useEffect(() => {
    setFullName(profile?.fullName || '');
    setEmployeeId(profile?.employeeId || '');
    setDeviceAlias(profile?.deviceAlias || '');
    setRole(profile?.role || '');
    setDepartment(profile?.department || '');
    setCompanyName(profile?.companyName || '');
    setAssignedZoneCode(profile?.assignedZoneCode || 'Z-HYD-02');
    setShiftLabel(profile?.shiftLabel || '');
    setPhoneExtension(profile?.phoneExtension || '');
    setCertsText(
      Array.isArray(profile?.certifications) ? profile.certifications.join(', ') : ''
    );
  }, [profile]);

  const currentMonthPrefix = useMemo(() => new Date().toISOString().slice(0, 7), []);
  const hoursSummary = useMemo(
    () => computeWorkHoursSummary(workLogs, records, currentMonthPrefix),
    [workLogs, records, currentMonthPrefix]
  );

  const zoneOptions = useMemo<SelectOption<string>[]>(() => {
    if (zones.length === 0) {
      return [
        {
          value: assignedZoneCode || 'Z-HYD-02',
          badge: assignedZoneCode || 'Z-HYD-02',
          label: 'Zone Atelier Principale',
        },
      ];
    }
    return zones.map((z) => ({
      value: z.code,
      badge: z.code,
      label: z.name,
      description: z.building,
    }));
  }, [zones, assignedZoneCode]);

  // Quick Shift Pointage Form
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftType, setShiftType] = useState<ShiftType>('MATIN_A');
  const [regularHours, setRegularHours] = useState<string>('8');
  const [overtimeHours, setOvertimeHours] = useState<string>('0');
  const [shiftZone, setShiftZone] = useState(profile?.assignedZoneCode || 'Z-HYD-02');
  const [shiftNote, setShiftNote] = useState('');

  useEffect(() => {
    if (profile?.assignedZoneCode) {
      setShiftZone((prev) => prev || profile.assignedZoneCode);
    }
  }, [profile?.assignedZoneCode]);

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !employeeId.trim()) return;
    const certifications = certsText
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean);

    const nextProfile: TechnicianProfile = {
      ...profile,
      fullName: fullName.trim(),
      employeeId: employeeId.trim().toUpperCase(),
      deviceAlias: deviceAlias.trim() || profile.deviceAlias || 'Terminal Mobile Maintenance',
      role: role.trim() || 'Technicien Maintenance',
      department: department.trim() || 'Maintenance Industrielle',
      companyName: companyName.trim() || 'CIOB Industrie',
      assignedZoneCode: assignedZoneCode || 'Z-HYD-02',
      shiftLabel: shiftLabel.trim(),
      phoneExtension: phoneExtension.trim() || undefined,
      certifications,
      updatedAt: new Date().toISOString(),
    };
    await onSaveProfile(nextProfile);
    onNotify?.(
      `Profil enregistré : ${formatTechnicianSignature(nextProfile)} (synchro réseau mise à jour).`
    );
  };

  const handleAddShiftSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const reg = Math.max(0, Math.min(24, Number(regularHours) || 0));
    const ot = Math.max(0, Math.min(16, Number(overtimeHours) || 0));
    await onAddWorkShiftLog({
      date: shiftDate,
      shiftType,
      regularHours: reg,
      overtimeHours: ot,
      zoneCode: shiftZone || profile.assignedZoneCode,
      note: shiftNote.trim() || undefined,
    });
    setShiftNote('');
    onNotify?.(`Pointage du ${shiftDate} enregistré (${reg}h + ${ot}h HS).`);
  };

  const handleExportWorkHoursCsv = async () => {
    const header = ['Date', 'Technicien', 'Matricule', 'Equipe/Poste', 'Zone', 'Heures Normales', 'Heures Suppl. (HS)', 'Observation'];
    const rows = workLogs.map((log) => [
      log.date,
      profile.fullName,
      profile.employeeId,
      SHIFT_LABELS[log.shiftType] || log.shiftType,
      log.zoneCode,
      log.regularHours,
      log.overtimeHours,
      log.note || '',
    ]);
    rows.push([
      'TOTAL',
      profile.fullName,
      profile.employeeId,
      `${hoursSummary.totalDaysWorked} jours`,
      profile.assignedZoneCode,
      hoursSummary.totalRegularHours,
      hoursSummary.totalOvertimeHours,
      `Total cumulé ${hoursSummary.totalHours}h | GMAO terrain ${hoursSummary.loggedInterventionHours}h`,
    ]);

    const csvContent =
      '\uFEFF' +
      [header, ...rows]
        .map((line) => line.map((cell) => escapeCsvCell(cell)).join(';'))
        .join('\r\n');
    const fileName = `pointage_${profile.employeeId}_${new Date().toISOString().slice(0, 10)}.csv`;
    const file = new File([csvContent], fileName, { type: 'text/csv;charset=utf-8' });
    const res = await shareFilesOrTextNative({
      title: `Feuille d’heures ${profile.fullName}`,
      text: `Bilan pointage : ${hoursSummary.totalRegularHours}h normales + ${hoursSummary.totalOvertimeHours}h HS.`,
      files: [file],
      fallbackDownload: { blob: file, fileName },
    });
    onNotify?.(
      res.method === 'native-files' || res.method === 'WEB_SHARE_FILES'
        ? 'Feuille d’heures partagée.'
        : `Feuille d’heures « ${fileName} » exportée.`
    );
  };

  // -------------------------------------------------------------------------
  // Tab 2: Real Hardware Telemetry, Wake Lock & OS Permissions
  // -------------------------------------------------------------------------
  const [telemetry, setTelemetry] = useState<DeviceHardwareTelemetry | null>(null);
  const [cameraStatus, setCameraStatus] = useState<string>('Non testée sur ce terminal');
  const [isRefreshingTelemetry, setIsRefreshingTelemetry] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void>; released: boolean } | null>(
    null
  );

  const refreshTelemetry = async () => {
    setIsRefreshingTelemetry(true);
    try {
      const data = await collectDeviceTelemetry();
      setTelemetry(data);
    } finally {
      setIsRefreshingTelemetry(false);
    }
  };

  useEffect(() => {
    void refreshTelemetry();
    return () => {
      if (wakeLockSentinelRef.current && !wakeLockSentinelRef.current.released) {
        void wakeLockSentinelRef.current.release().catch(() => {});
      }
    };
  }, []);

  const handleRequestNotifications = async () => {
    const res = await requestNativeNotificationPermission();
    await refreshTelemetry();
    if (res === 'granted') {
      const notifResult = await dispatchSystemNotification({
        title: 'GMAO Field Ledger — Notifications Actives',
        body: `Terminal ${profile.deviceAlias} prêt pour les alertes PM et réseau atelier.`,
        tag: 'gmao-perm-test',
        url: '/?tab=profile',
      });
      onNotify?.(
        notifResult.ok
          ? 'Notifications OS activées et notification de test envoyée.'
          : 'Permission Notifications accordée.'
      );
    } else if (res === 'denied') {
      onNotify?.(
        'Notifications bloquées par le navigateur : autorisez-les depuis l’icône cadenas de la barre d’adresse.'
      );
    } else {
      onNotify?.(`Statut Notifications : ${res}`);
    }
  };

  const handleProbeCamera = async () => {
    setCameraStatus('Vérification capteur optique...');
    const res = await probeAndRequestCameraPermission();
    setCameraStatus(res.detail);
    await refreshTelemetry();
    onNotify?.(res.detail);
  };

  const handleRequestStoragePersist = async () => {
    await onRequestPersistentStorage();
    await refreshTelemetry();
    onNotify?.('Stockage persistant IndexedDB vérifié.');
  };

  const handleToggleWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (t: 'screen') => Promise<{ release: () => Promise<void>; released: boolean }>;
      };
    };
    if (!nav.wakeLock) {
      onNotify?.('Screen Wake Lock non supporté par ce navigateur.');
      return;
    }
    if (wakeLockActive && wakeLockSentinelRef.current) {
      try {
        await wakeLockSentinelRef.current.release();
      } catch {
        // Ignore
      }
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      onNotify?.('Maintien écran allumé désactivé.');
      return;
    }
    try {
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      onNotify?.('Écran maintenu allumé pour lecture de schémas sur site.');
    } catch {
      setWakeLockActive(false);
      onNotify?.('Impossible d’activer le maintien d’écran (mode économie d’énergie ?).');
    }
  };

  // -------------------------------------------------------------------------
  // Tab 3: REAL Multi-Device Network Sync (WebSocket + Broadcast + File Share)
  // -------------------------------------------------------------------------
  const [channelCode, setChannelCode] = useState(
    localSyncConfig?.syncChannelCode || 'CIOB-ATELIER-01'
  );
  const [channelPin, setChannelPin] = useState(localSyncConfig?.syncChannelPin || '');
  const [autoMergePackets, setAutoMergePackets] = useState(
    localSyncConfig?.autoMergeIncomingPackets !== false
  );

  useEffect(() => {
    setChannelCode(localSyncConfig?.syncChannelCode || 'CIOB-ATELIER-01');
    setChannelPin(localSyncConfig?.syncChannelPin || '');
    setAutoMergePackets(localSyncConfig?.autoMergeIncomingPackets !== false);
  }, [localSyncConfig]);

  const [peerKind, setPeerKind] = useState<PeerPacketKind>('SHIFT_HANDOFF');
  const [targetDeviceId, setTargetDeviceId] = useState<string>('ALL');
  const [peerMessage, setPeerMessage] = useState(
    'Relève fin de poste : interventions du jour & alertes actives.'
  );
  const [isPinging, setIsPinging] = useState(false);
  const peerFileInputRef = useRef<HTMLInputElement | null>(null);

  const otherLivePeers = useMemo(
    () => peerSyncSnapshot.livePeers.filter((p) => !p.isSelf),
    [peerSyncSnapshot.livePeers]
  );

  const peerTargetOptions = useMemo<SelectOption<string>[]>(
    () => [
      {
        value: 'ALL',
        badge: `${peerSyncSnapshot.livePeers.length} en ligne`,
        label: 'Tous les appareils du canal atelier',
      },
      ...otherLivePeers.map((p) => ({
        value: p.deviceId,
        badge: p.employeeId || 'PAIR',
        label: `${p.technicianName} (${p.alias})`,
        description: `${p.zoneCode || 'Usine'} · ${p.ipAddress}`,
      })),
    ],
    [otherLivePeers, peerSyncSnapshot.livePeers.length]
  );

  const peerKindOptions = useMemo<SelectOption<PeerPacketKind>[]>(
    () => [
      {
        value: 'SHIFT_HANDOFF',
        badge: 'Relève',
        label: 'Relève d’équipe (15 derniers rapports & consignes)',
      },
      {
        value: 'ALERT_BROADCAST',
        badge: 'Alerte',
        label: 'Alerte Terrain Urgente (Machine en panne / Attente PR)',
      },
      {
        value: 'TECH_NOTE_SHARE',
        badge: `${techNotes.length} fiches`,
        label: `Carnet de Savoir-Faire complet (${techNotes.length} leçons)`,
      },
      {
        value: 'FULL_DELTA_SYNC',
        badge: 'Delta',
        label: 'Synchronisation Complète Parc + Zones + Stock + Rapports',
      },
    ],
    [techNotes.length]
  );

  const buildCurrentOutgoingPacket = (): PeerSyncPacket =>
    buildPeerSyncPacket({
      profile,
      kind: peerKind,
      targetZoneCode: profile.assignedZoneCode,
      message: peerMessage.trim() || 'Synchronisation collègue terrain',
      machines:
        peerKind === 'FULL_DELTA_SYNC' || peerKind === 'MACHINE_DOSSIER'
          ? machines
          : undefined,
      records:
        peerKind === 'FULL_DELTA_SYNC' ||
        peerKind === 'SHIFT_HANDOFF' ||
        peerKind === 'ALERT_BROADCAST'
          ? records.slice(0, 15)
          : undefined,
      spareParts: peerKind === 'FULL_DELTA_SYNC' ? spareParts : undefined,
      techNotes:
        peerKind === 'TECH_NOTE_SHARE' || peerKind === 'FULL_DELTA_SYNC'
          ? techNotes
          : undefined,
      zones: peerKind === 'FULL_DELTA_SYNC' ? zones : undefined,
    });

  const handleSaveChannelConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeSyncChannelCode(channelCode);
    setChannelCode(normalized);
    const nextCfg: LocalPeerSyncConfig = {
      ...localSyncConfig,
      mode: 'LAN_WIFI_HTTP',
      syncChannelCode: normalized,
      syncChannelPin: channelPin.trim().slice(0, 32),
      autoMergeIncomingPackets: autoMergePackets,
      updatedAt: new Date().toISOString(),
    };
    await onSaveLocalSyncConfig(nextCfg);
    onNotify?.(`Canal réseau « ${normalized} » appliqué et connecté.`);
  };

  const handlePingAndPull = async () => {
    setIsPinging(true);
    try {
      const res = await onPingAndPullChannel();
      if (res.ok) {
        onNotify?.(
          `Liaison réseau vérifiée (${res.latencyMs ?? 1} ms) · ${otherLivePeers.length} autre(s) appareil(s) connecté(s).`
        );
      } else {
        onNotify?.(res.error || 'Serveur de synchronisation injoignable.');
      }
    } finally {
      setIsPinging(false);
    }
  };

  const handleBroadcastOverNetwork = async () => {
    const packet = buildCurrentOutgoingPacket();
    const res = await onBroadcastPeerPacket(
      packet,
      targetDeviceId !== 'ALL' ? targetDeviceId : undefined
    );
    if (res.sentLive) {
      onNotify?.(
        res.deliveredCount > 0
          ? `Paquet transmis en direct à ${res.deliveredCount} appareil(s) sur ${peerSyncSnapshot.roomCode}.`
          : `Paquet publié sur le canal ${peerSyncSnapshot.roomCode} (disponible pour les pairs à la connexion).`
      );
    } else {
      onNotify?.(
        res.error || 'Hors-ligne : paquet enregistré en file d’envoi automatique.'
      );
    }
  };

  const handleSharePeerPacketFile = async () => {
    const packet = buildCurrentOutgoingPacket();
    const packetFile = serializePeerSyncPacket(packet);

    const res = await shareFilesOrTextNative({
      title: `Paquet Collègue GMAO (${peerKind}) — ${profile.fullName}`,
      text: `[${profile.companyName}] Paquet GMAO de ${formatTechnicianSignature(
        profile
      )} : ${peerMessage}`,
      files: [packetFile],
    });

    if (res.method === 'DOWNLOAD_FALLBACK' || res.method === 'download') {
      onNotify?.(`Paquet collègue « ${packetFile.name} » généré et téléchargé.`);
    } else if (res.method === 'CLIPBOARD_FALLBACK' || res.method === 'clipboard') {
      onNotify?.('Résumé du paquet copié dans le presse-papiers.');
    } else {
      onNotify?.('Paquet collègue partagé via le système Android / Wi-Fi.');
    }
  };

  const handleSharePairingLink = async () => {
    const baseOrigin =
      peerSyncSnapshot.lanUrls[0] ||
      (typeof window !== 'undefined' ? window.location.origin : '');
    const room = normalizeSyncChannelCode(channelCode);
    const joinUrl = `${baseOrigin}/?tab=profile&syncRoom=${encodeURIComponent(room)}`;
    const res = await shareFilesOrTextNative({
      title: `Rejoindre le canal GMAO ${room}`,
      text: `Ouvrez ce lien sur un autre téléphone ou PC du même réseau pour synchroniser en direct sur le canal ${room} :\n${joinUrl}`,
    });
    if (res.method === 'clipboard' || res.method === 'CLIPBOARD_FALLBACK') {
      onNotify?.(`Lien d’appairage (${room}) copié dans le presse-papiers.`);
    } else {
      onNotify?.(`Lien d’appairage (${room}) prêt au partage.`);
    }
  };

  const handleImportPeerFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rawText = await file.text();
      const validation = parseAndValidatePeerSyncPacket(rawText);
      if (!validation.ok || !validation.packet) {
        onNotify?.(validation.error || 'Fichier collègue invalide.');
        return;
      }
      await onImportPeerPacket(validation.packet);
      onNotify?.(
        `Paquet reçu de ${validation.packet.senderName} (${validation.packet.senderEmployeeId}) fusionné avec succès.`
      );
    } catch {
      onNotify?.('Erreur lors de la lecture du paquet collègue.');
    } finally {
      if (peerFileInputRef.current) peerFileInputRef.current.value = '';
    }
  };

  const networkBadgeMeta = useMemo(() => {
    if (peerSyncSnapshot.status === 'connected') {
      return {
        label: peerSyncSnapshot.latencyMs
          ? `En ligne · ${peerSyncSnapshot.latencyMs} ms`
          : 'En ligne · WS actif',
        pillClass: 'bg-emerald-50 border-emerald-200 text-[#047857]',
        isOnline: true,
      };
    }
    if (peerSyncSnapshot.status === 'auth_error') {
      return {
        label: 'PIN refusé',
        pillClass: 'bg-rose-50 border-rose-200 text-[#BE123C]',
        isOnline: false,
      };
    }
    if (peerSyncSnapshot.status === 'connecting') {
      return {
        label: 'Connexion...',
        pillClass: 'bg-amber-50 border-amber-200 text-[#B45309]',
        isOnline: false,
      };
    }
    return {
      label: 'Hors-ligne',
      pillClass: 'bg-[#F2F4F7] border-slate-200 text-slate-600',
      isOnline: false,
    };
  }, [peerSyncSnapshot.status, peerSyncSnapshot.latencyMs]);

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip space-y-3 pb-8">
      {/* =====================================================================
       * STICKY SAMSUNG ONE UI 8 CAPSULE SUB-TAB BAR
       * ===================================================================== */}
      <div className="sticky top-[62px] z-20 w-full min-w-0 overflow-hidden rounded-[24px] p-2 bg-white/88 backdrop-blur-2xl backdrop-saturate-180 border border-white/95 ring-1 ring-slate-900/[0.08] shadow-[0_12px_26px_-10px_rgba(15,23,42,0.14)]">
        <div className="grid grid-cols-3 gap-1 p-0.5 rounded-full bg-[#F2F4F7] min-w-0">
          <button
            type="button"
            onClick={() => setSubTab('identity')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-w-0 ${
              subTab === 'identity'
                ? 'bg-[#0369A1] text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Profil</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('device')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-w-0 ${
              subTab === 'device'
                ? 'bg-[#0F766E] text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span>Appareil</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('lansync')}
            className={`min-h-[38px] px-2 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap min-w-0 ${
              subTab === 'lansync'
                ? 'bg-[#047857] text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <Wifi className="w-3.5 h-3.5 shrink-0" />
            <span>Sync LAN</span>
            {otherLivePeers.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-white/25 text-[9.5px] font-mono tabular-nums">
                {otherLivePeers.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ===================================================================
       * SUB-TAB 1: TECHNICIAN IDENTITY + WORK HOURS & OVERTIME
       * =================================================================== */}
      {subTab === 'identity' && (
        <div className="space-y-3 min-w-0">
          {/* Technician Identity Card */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3`}>
            <div className="flex items-start justify-between gap-2.5 min-w-0">
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-2xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10.5px] font-mono font-bold text-slate-500 uppercase tracking-wide truncate tabular-nums">
                    {profile.employeeId} · {profile.deviceAlias}
                  </div>
                  <h3 className="text-[15px] font-extrabold text-slate-900 leading-snug truncate">
                    {profile.fullName}
                  </h3>
                  <p className="text-xs text-slate-600 truncate">
                    {profile.role} · {profile.companyName}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] text-[#0369A1] font-mono text-[10px] font-extrabold shrink-0">
                {profile.assignedZoneCode}
              </span>
            </div>

            <div className="rounded-2xl bg-[#F8FAFC] border border-slate-200/80 px-3 py-2 flex flex-col gap-0.5 text-[11px] min-w-0">
              <span className="font-semibold text-slate-500">Signature auto rapports A4</span>
              <span className="font-mono font-bold text-[#047857] break-words">
                {formatTechnicianSignature(profile)}
              </span>
            </div>

            {Array.isArray(profile.certifications) && profile.certifications.length > 0 && (
              <div className="flex flex-wrap gap-1.5 min-w-0">
                {profile.certifications.slice(0, 5).map((cert) => (
                  <span
                    key={cert}
                    className="max-w-full truncate px-2.5 py-0.5 rounded-full bg-[#F2F4F7] border border-slate-200/70 text-[10px] font-semibold text-slate-700"
                  >
                    {cert}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Work Hours & Overtime Dashboard */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3.5`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0369A1] block truncate">
                  Temps de Travail & Heures Suppl.
                </span>
                <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5 leading-snug">
                  Bilan Pointage & Heures Terrain
                </h3>
              </div>
              <button
                type="button"
                onClick={handleExportWorkHoursCsv}
                className="min-h-[36px] px-3 rounded-full bg-[#F2F4F7] border border-slate-200/80 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 min-w-0">
              <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-[11px] font-semibold text-slate-500 truncate">
                  Jours Travaillés
                </div>
                <div className="text-base font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {hoursSummary.totalDaysWorked} j
                </div>
                <div className="text-[10.5px] font-semibold text-[#0369A1] truncate">
                  {hoursSummary.currentMonthDays} j ce mois
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-[11px] font-semibold text-slate-500 truncate">
                  Heures Normales
                </div>
                <div className="text-base font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {hoursSummary.totalRegularHours} h
                </div>
                <div className="text-[10.5px] font-semibold text-slate-500 truncate">
                  Cumul pointé
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-2xl bg-amber-50/80 border border-amber-200/80">
                <div className="text-[11px] font-semibold text-[#B45309] truncate">
                  Heures Suppl. (HS)
                </div>
                <div className="text-base font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  +{hoursSummary.totalOvertimeHours} h
                </div>
                <div className="text-[10.5px] font-semibold text-[#B45309] truncate">
                  Total {hoursSummary.totalHours} h
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80">
                <div className="text-[11px] font-semibold text-[#047857] truncate">
                  Heures Terrain
                </div>
                <div className="text-base font-mono font-extrabold text-slate-900 mt-0.5 tabular-nums">
                  {hoursSummary.loggedInterventionHours} h
                </div>
                <div className="text-[10.5px] font-semibold text-[#047857] truncate">
                  {records.length} fiches GMAO
                </div>
              </div>
            </div>

            {/* Quick Shift Pointage Form */}
            <form
              onSubmit={handleAddShiftSubmit}
              className="pt-3 border-t border-slate-200/80 space-y-2.5 min-w-0"
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                <Clock className="w-3.5 h-3.5 text-[#0369A1] shrink-0" />
                <span>Pointer une journée ou un poste</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
                <label className="block min-w-0">
                  <span className="text-[11px] font-bold text-slate-700">Date</span>
                  <input
                    type="date"
                    value={shiftDate}
                    onChange={(e) => setShiftDate(e.target.value)}
                    className={`${FIELD_INPUT_CLASS} font-mono`}
                  />
                </label>

                <div className="min-w-0">
                  <span className="block text-[11px] font-bold text-slate-700 mb-1">
                    Équipe / Poste
                  </span>
                  <OneUISelect
                    variant="field"
                    size="md"
                    ariaLabel="Équipe / Poste"
                    sheetTitle="Sélectionner l’équipe"
                    value={shiftType}
                    options={SHIFT_OPTIONS}
                    onChange={(v) => setShiftType(v as ShiftType)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 min-w-0">
                <label className="block min-w-0">
                  <span className="text-[11px] font-bold text-slate-700 block truncate">
                    Heures Normales (h)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="24"
                    value={regularHours}
                    onChange={(e) => setRegularHours(e.target.value)}
                    className={`${FIELD_INPUT_CLASS} font-mono tabular-nums`}
                  />
                </label>

                <label className="block min-w-0">
                  <span className="text-[11px] font-bold text-[#B45309] block truncate">
                    Heures Suppl. HS (h)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="16"
                    value={overtimeHours}
                    onChange={(e) => setOvertimeHours(e.target.value)}
                    className={`${FIELD_INPUT_CLASS} font-mono tabular-nums`}
                  />
                </label>
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-700 mb-1">
                  Zone d’intervention du poste
                </span>
                <OneUISelect
                  variant="field"
                  size="md"
                  ariaLabel="Zone du poste"
                  sheetTitle="Zone du poste pointé"
                  value={shiftZone}
                  options={zoneOptions}
                  onChange={setShiftZone}
                />
              </div>

              <div className="flex items-center gap-2 pt-0.5 min-w-0">
                <input
                  type="text"
                  value={shiftNote}
                  onChange={(e) => setShiftNote(e.target.value)}
                  placeholder="Note de poste (ex: Astreinte ELV-06)..."
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-full border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-[#0284C7]"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-full bg-[#0369A1] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-xs hover:opacity-95 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Pointer</span>
                </button>
              </div>
            </form>

            {/* Recent Shift Logs */}
            {workLogs.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200/70 min-w-0">
                <div className="text-[11px] font-bold text-slate-500">
                  Derniers pointages enregistrés ({workLogs.length})
                </div>
                {workLogs.slice(0, 6).map((log) => (
                  <div
                    key={log.id}
                    className="px-3 py-2.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-extrabold text-slate-900 tabular-nums">
                          {log.date}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-slate-700 tabular-nums">
                          {log.regularHours}h
                        </span>
                        {log.overtimeHours > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#B45309] text-[10px] font-extrabold tabular-nums">
                            +{log.overtimeHours}h HS
                          </span>
                        )}
                        <span className="text-[10px] font-mono font-semibold text-slate-500 truncate max-w-full">
                          {log.zoneCode} · {SHIFT_LABELS[log.shiftType] || log.shiftType}
                        </span>
                      </div>
                      {log.note && (
                        <p className="text-[11px] text-slate-600 truncate mt-0.5">{log.note}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteWorkShiftLog(log.id)}
                      className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#BE123C] hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                      title="Supprimer ce pointage"
                      aria-label={`Supprimer le pointage du ${log.date}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Technician Identity & Company Form */}
          <form onSubmit={handleSaveIdentity} className={`${CARD_SURFACE_CLASS} space-y-3`}>
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#0369A1]">
                Identité Technicien & Terminal
              </span>
              <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5">
                Paramètres Utilisateur & Pré-remplissage A4
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Nom & Prénom *</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Matricule / ID *</span>
                <input
                  type="text"
                  required
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  className={`${FIELD_INPUT_CLASS} font-mono uppercase`}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Nom de cet Appareil (Réseau)</span>
                <input
                  type="text"
                  value={deviceAlias}
                  onChange={(e) => setDeviceAlias(e.target.value)}
                  placeholder="Ex: Galaxy S24 — Youssef"
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-700 mb-1">
                  Zone Usine Affectée
                </span>
                <OneUISelect
                  variant="field"
                  size="md"
                  ariaLabel="Zone Usine Affectée"
                  sheetTitle="Zone d’affectation principale"
                  value={assignedZoneCode}
                  options={zoneOptions}
                  onChange={setAssignedZoneCode}
                />
              </div>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Entreprise / Usine</span>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Fonction / Rôle</span>
                <input
                  type="text"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Service / Département</span>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">Téléphone / DECT</span>
                <input
                  type="text"
                  value={phoneExtension}
                  onChange={(e) => setPhoneExtension(e.target.value)}
                  placeholder="Ex: Poste 412 / DECT"
                  className={FIELD_INPUT_CLASS}
                />
              </label>
            </div>

            <label className="block min-w-0">
              <span className="text-[11px] font-bold text-slate-700">Poste / Équipe</span>
              <input
                type="text"
                value={shiftLabel}
                onChange={(e) => setShiftLabel(e.target.value)}
                className={FIELD_INPUT_CLASS}
              />
            </label>

            <label className="block min-w-0">
              <span className="text-[11px] font-bold text-slate-700">
                Habilitations & Certifications (séparées par virgule)
              </span>
              <input
                type="text"
                value={certsText}
                onChange={(e) => setCertsText(e.target.value)}
                placeholder="Ex: Habilitation BR/BC/B2V, LOTO ISO 14118, ATEX"
                className={FIELD_INPUT_CLASS}
              />
            </label>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-full bg-[#0369A1] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>Enregistrer Profil & Pré-remplissage</span>
            </button>
          </form>
        </div>
      )}

      {/* ===================================================================
       * SUB-TAB 2: REAL HARDWARE TELEMETRY & NATIVE OS CONTROLS
       * =================================================================== */}
      {subTab === 'device' && (
        <div className="space-y-3 min-w-0">
          {/* Hardware Telemetry Card */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3.5`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0F766E] block truncate">
                  Télémétrie Matérielle Réelle (W3C)
                </span>
                <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5 truncate">
                  {profile.deviceAlias}
                </h3>
                <p className="text-[11px] font-mono text-slate-500 truncate">
                  {telemetry?.userAgentSummary || 'Détection...'} · {telemetry?.screenResolution || '—'} ({telemetry?.devicePixelRatio || 1}x)
                </p>
              </div>
              <button
                type="button"
                onClick={refreshTelemetry}
                disabled={isRefreshingTelemetry}
                className="min-h-[38px] px-3 rounded-full bg-[#F2F4F7] border border-slate-200/80 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRefreshingTelemetry ? 'animate-spin' : ''}`}
                />
                <span>Actualiser</span>
              </button>
            </div>

            {telemetry && (
              <div className="grid grid-cols-2 gap-2.5 min-w-0">
                <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#047857] flex items-center justify-center shrink-0">
                    <BatteryCharging className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-slate-500 truncate">Batterie</div>
                    <div className="text-xs font-mono font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
                      {telemetry.batteryLevelPercent !== null
                        ? `${telemetry.batteryLevelPercent}% ${
                            telemetry.batteryCharging ? '⚡' : ''
                          }`
                        : 'Gérée OS'}
                    </div>
                  </div>
                </div>

                <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
                    <Cpu className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-slate-500 truncate">CPU / RAM</div>
                    <div className="text-xs font-mono font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
                      {telemetry.hardwareConcurrency || '?'} cœurs ·{' '}
                      {telemetry.deviceMemoryGb ? `${telemetry.deviceMemoryGb} Go` : 'Auto'}
                    </div>
                  </div>
                </div>

                <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-violet-50 text-[#6D28D9] flex items-center justify-center shrink-0">
                    <HardDrive className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-slate-500 truncate">
                      IndexedDB
                    </div>
                    <div className="text-xs font-mono font-extrabold text-slate-900 tabular-nums mt-0.5 truncate">
                      {(telemetry.storageUsageBytes / (1024 * 1024)).toFixed(2)} Mo
                    </div>
                    <div className="text-[10px] font-semibold text-[#047857] truncate">
                      {telemetry.storagePersisted ? 'Persistant ✓' : 'Standard'}
                    </div>
                  </div>
                </div>

                <div className="min-w-0 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-start gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#B45309] flex items-center justify-center shrink-0">
                    <Activity className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-slate-500 truncate">PWA / SW</div>
                    <div className="text-xs font-mono font-extrabold text-slate-900 mt-0.5 truncate">
                      SW: {telemetry.serviceWorkerState}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 truncate">
                      {telemetry.pwaCacheCount} cache(s) · {telemetry.detectedCameraCount} cam.
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Samsung One UI Grouped Settings List for Hardware Permissions */}
          <div className="w-full min-w-0 bg-white/95 border border-sky-900/[0.08] rounded-[26px] overflow-hidden shadow-[0_8px_24px_-10px_rgba(3,105,161,0.12),0_1px_2px_rgba(15,23,42,0.04)]">
            <div className="px-4 pt-4 pb-2.5 border-b border-slate-200/70">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0F766E]">
                Autorisations Matérielles & OS
              </span>
              <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5">
                Contrôles Système du Terminal
              </h3>
            </div>

            <div className="divide-y divide-slate-200/70">
              <button
                type="button"
                onClick={handleRequestStoragePersist}
                className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-[#047857] flex items-center justify-center shrink-0 mt-0.5">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-[13px] font-extrabold text-slate-900 leading-snug">
                      Verrouiller le Stockage Persistant
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      Protège IndexedDB et les PDF contre la purge OS
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#047857] font-mono text-[10px] font-extrabold shrink-0">
                  {telemetry?.storagePersisted ? 'ACTIF ✓' : 'Activer'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleRequestNotifications}
                className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-2xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0 mt-0.5">
                    <Bell className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-[13px] font-extrabold text-slate-900 leading-snug">
                      Notifications Système & Barre d’état
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {telemetry?.notificationPermission === 'granted'
                        ? 'Actif — cliquez pour envoyer une notification test'
                        : telemetry?.notificationPermission === 'denied'
                        ? 'Bloquées dans le navigateur (cadenas URL)'
                        : 'Alertes PM échues, ruptures SKU et messages pairs'}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#E0F2FE] border border-sky-200 text-[#0369A1] font-mono text-[10px] font-extrabold shrink-0">
                  {telemetry?.notificationPermission === 'granted'
                    ? 'Tester ✓'
                    : telemetry?.notificationPermission || 'Vérifier'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleProbeCamera}
                className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-2xl bg-amber-50 text-[#B45309] flex items-center justify-center shrink-0 mt-0.5">
                    <Camera className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-[13px] font-extrabold text-slate-900 leading-snug">
                      Caméra Optique ({telemetry?.detectedCameraCount ?? 0} détectée)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug break-words">
                      {cameraStatus}
                    </div>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-[#B45309] font-mono text-[10px] font-extrabold shrink-0">
                  Tester
                </span>
              </button>

              <button
                type="button"
                onClick={handleToggleWakeLock}
                className="w-full min-h-[64px] px-4 py-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer min-w-0"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-[#4338CA] flex items-center justify-center shrink-0 mt-0.5">
                    <MonitorSmartphone className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs sm:text-[13px] font-extrabold text-slate-900 leading-snug">
                      Maintenir l’écran allumé (Schémas)
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {telemetry?.wakeLockSupported
                        ? 'Empêche la mise en veille pendant le dépannage'
                        : 'Non supporté sur cet appareil'}
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full font-mono text-[10px] font-extrabold shrink-0 border ${
                    wakeLockActive
                      ? 'bg-emerald-50 border-emerald-200 text-[#047857]'
                      : 'bg-[#F2F4F7] border-slate-200 text-slate-700'
                  }`}
                >
                  {wakeLockActive ? 'ACTIF ✓' : 'Activer'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================
       * SUB-TAB 3: REAL LIVE MULTI-DEVICE NETWORK SYNC & PEER INBOX
       * =================================================================== */}
      {subTab === 'lansync' && (
        <div className="space-y-3 min-w-0">
          {/* Live WebSocket Status & Connected Devices */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold inline-flex items-center gap-1 ${networkBadgeMeta.pillClass}`}
                  >
                    {networkBadgeMeta.isOnline ? (
                      <Wifi className="w-3 h-3 shrink-0" />
                    ) : (
                      <WifiOff className="w-3 h-3 shrink-0" />
                    )}
                    <span>{networkBadgeMeta.label}</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] font-mono text-[10px] font-extrabold truncate max-w-full">
                    Canal: {peerSyncSnapshot.roomCode}
                  </span>
                </div>
                <h3 className="text-[15px] font-extrabold text-slate-900 mt-1.5 leading-snug">
                  Terminaux Connectés en Direct ({peerSyncSnapshot.livePeers.length})
                </h3>
              </div>

              <button
                type="button"
                onClick={handlePingAndPull}
                disabled={isPinging}
                className="min-h-[38px] px-3 rounded-full bg-[#F2F4F7] border border-slate-200/80 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isPinging ? 'animate-spin' : ''}`} />
                <span>Tester & Sync</span>
              </button>
            </div>

            {peerSyncSnapshot.lastError && (
              <div className="px-3 py-2 rounded-2xl bg-rose-50 border border-rose-200 text-[11px] text-[#BE123C] font-bold break-words">
                {peerSyncSnapshot.lastError}
              </div>
            )}

            {peerSyncSnapshot.outboxCount > 0 && (
              <div className="px-3 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-[#B45309] font-bold">
                {peerSyncSnapshot.outboxCount} paquet(s) en file d’attente hors-ligne (envoi auto dès reconnexion).
              </div>
            )}

            {/* Real Live Peers List */}
            <div className="space-y-1.5 min-w-0">
              {peerSyncSnapshot.livePeers.length === 0 ? (
                <div className="px-3 py-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 text-xs text-slate-600">
                  Aucun terminal connecté au canal pour l’instant. Cliquez sur « Tester & Sync » ou ouvrez l’application sur un second appareil.
                </div>
              ) : (
                peerSyncSnapshot.livePeers.map((peer) => (
                  <div
                    key={peer.deviceId}
                    className="px-3 py-2.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs min-w-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-extrabold text-slate-900 truncate">
                          {peer.technicianName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-extrabold ${
                            peer.isSelf
                              ? 'bg-[#E0F2FE] text-[#0369A1]'
                              : 'bg-emerald-50 text-[#047857]'
                          }`}
                        >
                          {peer.isSelf ? 'CE TERMINAL' : peer.employeeId || 'EN LIGNE'}
                        </span>
                      </div>
                      <div className="text-[10.5px] font-mono text-slate-500 truncate mt-0.5">
                        {peer.alias} · {peer.zoneCode || 'Usine'} · {peer.ipAddress}
                      </div>
                    </div>
                    <CheckCircle2
                      className={`w-4 h-4 shrink-0 ${
                        peer.isSelf ? 'text-[#0369A1]' : 'text-[#047857]'
                      }`}
                    />
                  </div>
                ))
              )}
            </div>

            {/* Real LAN Address & 1-Tap Pairing Link */}
            <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="text-[10.5px] font-bold text-slate-500">
                  Adresse(s) réseau détectées par le serveur
                </div>
                <div className="text-[11px] font-mono font-bold text-slate-800 truncate">
                  {peerSyncSnapshot.lanUrls.length > 0
                    ? peerSyncSnapshot.lanUrls.join(' · ')
                    : typeof window !== 'undefined'
                    ? window.location.origin
                    : 'Local'}
                </div>
              </div>
              <button
                type="button"
                onClick={handleSharePairingLink}
                className="min-h-[38px] px-3 rounded-full bg-[#E0F2FE] text-[#0369A1] text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Lien appairage</span>
              </button>
            </div>
          </div>

          {/* 1-Tap Live Broadcast & Native File Share */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3.5`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#047857]">
                  Diffusion Temps Réel & Fichier Signé
                </span>
                <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5 leading-snug">
                  Transmettre Relève, Alerte ou Savoir
                </h3>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-[#047857] flex items-center justify-center shrink-0">
                <Radio className="w-4 h-4" />
              </div>
            </div>

            <div className="space-y-3 min-w-0">
              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-700 mb-1">
                  Contenu du paquet
                </span>
                <OneUISelect
                  variant="field"
                  size="md"
                  ariaLabel="Type de paquet pair"
                  sheetTitle="Contenu du paquet collègue"
                  value={peerKind}
                  options={peerKindOptions}
                  onChange={(v) => setPeerKind(v as PeerPacketKind)}
                />
              </div>

              <div className="min-w-0">
                <span className="block text-[11px] font-bold text-slate-700 mb-1">
                  Destinataire sur le réseau
                </span>
                <OneUISelect
                  variant="field"
                  size="md"
                  ariaLabel="Destinataire réseau"
                  sheetTitle="Choisir le terminal cible"
                  value={targetDeviceId}
                  options={peerTargetOptions}
                  onChange={setTargetDeviceId}
                />
              </div>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">
                  Message / Consigne pour l’équipe
                </span>
                <input
                  type="text"
                  value={peerMessage}
                  onChange={(e) => setPeerMessage(e.target.value)}
                  className={FIELD_INPUT_CLASS}
                />
              </label>

              <div className="grid grid-cols-1 gap-2 pt-0.5 min-w-0">
                <button
                  type="button"
                  onClick={handleBroadcastOverNetwork}
                  className="w-full min-h-[46px] px-4 rounded-full bg-[#047857] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span className="truncate">Diffuser en Direct sur le Réseau</span>
                </button>

                <button
                  type="button"
                  onClick={handleSharePeerPacketFile}
                  className="w-full min-h-[44px] px-4 rounded-full bg-[#E0F2FE] text-[#0369A1] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">Partager Fichier (.gmao.peer.json)</span>
                </button>

                <input
                  ref={peerFileInputRef}
                  type="file"
                  accept=".json,.peer.json"
                  onChange={handleImportPeerFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => peerFileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-4 rounded-full bg-[#F2F4F7] text-slate-800 border border-slate-200/80 text-xs font-extrabold flex items-center justify-center gap-2 hover:bg-slate-200/70 cursor-pointer"
                >
                  <Upload className="w-4 h-4 shrink-0" />
                  <span className="truncate">Importer un Fichier Paquet Collègue</span>
                </button>
              </div>
            </div>
          </div>

          {/* Real Incoming Network Packets Inbox */}
          <div className={`${CARD_SURFACE_CLASS} space-y-3`}>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <Inbox className="w-4 h-4 text-[#0369A1] shrink-0" />
                <h3 className="text-[14px] font-extrabold text-slate-900 truncate">
                  Boîte de Réception Réseau ({peerInbox.length})
                </h3>
              </div>
              {peerInbox.length > 0 && (
                <button
                  type="button"
                  onClick={onClearInbox}
                  className="text-[11px] font-bold text-slate-500 hover:text-[#BE123C] cursor-pointer shrink-0"
                >
                  Vider
                </button>
              )}
            </div>

            {peerInbox.length === 0 ? (
              <div className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 text-xs text-slate-500">
                Aucun paquet reçu sur cette session. Les envois depuis un autre onglet ou téléphone sur « {peerSyncSnapshot.roomCode} » apparaîtront ici en temps réel.
              </div>
            ) : (
              <div className="space-y-2 min-w-0">
                {peerInbox.map((item) => (
                  <div
                    key={item.packet.packetId}
                    className="p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-extrabold text-slate-900 truncate">
                        {item.packet.senderName} ({item.packet.senderEmployeeId})
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-extrabold shrink-0 ${
                          item.merged
                            ? 'bg-emerald-50 text-[#047857] border border-emerald-200'
                            : 'bg-amber-50 text-[#B45309] border border-amber-200'
                        }`}
                      >
                        {item.merged ? 'Fusionné ✓' : 'À fusionner'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-700 break-words">
                      [{item.packet.kind}] {item.packet.message}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500">
                      <span>
                        Via {item.transport} · {item.receivedAtIso.slice(11, 19)}
                      </span>
                      {!item.merged && (
                        <button
                          type="button"
                          onClick={() => onMergeInboxPacket(item.packet.packetId)}
                          className="px-2.5 py-1 rounded-full bg-[#0369A1] text-white font-bold cursor-pointer"
                        >
                          Fusionner
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Workshop Channel & Security Settings */}
          <form onSubmit={handleSaveChannelConfig} className={`${CARD_SURFACE_CLASS} space-y-3`}>
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="min-w-0 flex-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#0369A1]">
                  Canal & Sécurité Atelier
                </span>
                <h3 className="text-[15px] font-extrabold text-slate-900 mt-0.5">
                  Configuration du Canal Multi-Appareils
                </h3>
              </div>
              <div className="w-9 h-9 rounded-2xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0">
                <Lock className="w-4 h-4" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">
                  Code Canal Atelier *
                </span>
                <input
                  type="text"
                  required
                  value={channelCode}
                  onChange={(e) => setChannelCode(e.target.value)}
                  placeholder="CIOB-ATELIER-01"
                  className={`${FIELD_INPUT_CLASS} font-mono uppercase`}
                />
              </label>

              <label className="block min-w-0">
                <span className="text-[11px] font-bold text-slate-700">
                  Code PIN Équipe (optionnel)
                </span>
                <input
                  type="password"
                  value={channelPin}
                  onChange={(e) => setChannelPin(e.target.value)}
                  placeholder="Vide = ouvert LAN"
                  className={`${FIELD_INPUT_CLASS} font-mono`}
                />
              </label>
            </div>

            <label className="min-h-[48px] px-3.5 py-2.5 rounded-2xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-3 cursor-pointer min-w-0">
              <span className="text-xs font-bold text-slate-800 leading-snug">
                Fusionner automatiquement les paquets reçus dans IndexedDB
              </span>
              <input
                type="checkbox"
                checked={autoMergePackets}
                onChange={(e) => setAutoMergePackets(e.target.checked)}
                className="w-4 h-4 accent-[#0369A1] shrink-0"
              />
            </label>

            <button
              type="submit"
              className="w-full min-h-[46px] rounded-full bg-[#0369A1] text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-sm hover:opacity-95 cursor-pointer"
            >
              <Copy className="w-4 h-4 shrink-0" />
              <span>Appliquer & Rejoindre le Canal</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
