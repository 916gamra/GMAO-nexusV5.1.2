import {
  EngineeringRecord,
  Machine,
  PeerPacketKind,
  PeerSyncPacket,
  PlantZone,
  SparePartCatalogueItem,
  TechKnowledgeNote,
  TechnicianProfile,
} from './types';
import { createUniqueId } from './ledgerLogic';

/**
 * Pure Peer-to-Peer Local Sync Packet Protocol (.gmao.peer.json).
 * Works TODAY via Android Native Share (Quick Share, Wi-Fi Direct, WhatsApp, Bluetooth)
 * AND serves as the exact wire schema for future Capacitor/Android local LAN HTTP/FTP sync.
 */

export function buildPeerSyncPacket(params: {
  profile: TechnicianProfile;
  kind: PeerPacketKind;
  title?: string;
  message?: string;
  urgency?: 'INFO' | 'WARNING' | 'CRITICAL';
  zoneCode?: string;
  targetZoneCode?: string;
  machines?: Machine[];
  records?: EngineeringRecord[];
  spareParts?: SparePartCatalogueItem[];
  zones?: PlantZone[];
  techNotes?: TechKnowledgeNote[];
}): PeerSyncPacket {
  return {
    schema: 'GMAO_LAN_PEER_V1',
    packetId: createUniqueId('peer'),
    kind: params.kind,
    createdAt: new Date().toISOString(),
    senderDeviceId: params.profile.deviceId,
    senderDeviceAlias: params.profile.deviceAlias,
    senderName: params.profile.fullName,
    senderEmployeeId: params.profile.employeeId,
    senderRole: params.profile.role,
    targetZoneCode: params.targetZoneCode || params.zoneCode || params.profile.assignedZoneCode,
    urgency: params.urgency || 'INFO',
    title: (params.title || 'Paquet GMAO Terrain').trim(),
    message: (params.message || '').trim(),
    machines: params.machines,
    records: params.records,
    spareParts: params.spareParts,
    zones: params.zones,
    techNotes: params.techNotes,
  };
}

export function serializePeerSyncPacket(packet: PeerSyncPacket): File {
  const json = JSON.stringify(packet, null, 2);
  const stamp = packet.createdAt.slice(0, 10);
  const fileName = `GMAO-Peer-${packet.kind}-${stamp}.gmao.peer.json`;
  return new File([json], fileName, { type: 'application/json' });
}

export type ParsePeerPacketResult =
  | { valid: true; ok: true; packet: PeerSyncPacket; error?: string }
  | { valid: false; ok: false; error: string; packet?: undefined };

const ALLOWED_PACKET_KINDS = new Set<PeerPacketKind>([
  'SHIFT_HANDOFF',
  'MACHINE_DOSSIER',
  'TECH_ALERT',
  'KNOWLEDGE_NOTE',
  'ALERT_BROADCAST',
  'TECH_NOTE_SHARE',
  'FULL_DELTA_SYNC',
  'MACHINE',
  'RECORD_ALERT',
  'TECH_NOTE',
]);

export function parseAndValidatePeerSyncPacket(rawJson: string): ParsePeerPacketResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      ok: false,
      error: 'Fichier paquet pair JSON invalide ou corrompu.',
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, ok: false, error: 'Structure de paquet pair invalide.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schema !== 'GMAO_LAN_PEER_V1' && obj.protocol !== 'GMAO_LAN_PEER_V1') {
    return {
      valid: false,
      ok: false,
      error: 'Protocole non reconnu (attendu : GMAO_LAN_PEER_V1).',
    };
  }

  const kind = obj.kind as PeerPacketKind;
  if (!ALLOWED_PACKET_KINDS.has(kind)) {
    return { valid: false, ok: false, error: 'Type de paquet pair inconnu.' };
  }

  const senderName =
    typeof obj.senderName === 'string'
      ? obj.senderName
      : typeof (obj.sender as Record<string, unknown> | undefined)?.technicianName === 'string'
      ? String((obj.sender as Record<string, unknown>).technicianName)
      : 'Collègue Maintenance';

  const senderDeviceId =
    typeof obj.senderDeviceId === 'string'
      ? obj.senderDeviceId
      : typeof (obj.sender as Record<string, unknown> | undefined)?.deviceId === 'string'
      ? String((obj.sender as Record<string, unknown>).deviceId)
      : 'GMAO-PEER';

  const packet: PeerSyncPacket = {
    schema: 'GMAO_LAN_PEER_V1',
    packetId: typeof obj.packetId === 'string' ? obj.packetId : createUniqueId('peer'),
    kind,
    createdAt:
      typeof obj.createdAt === 'string'
        ? obj.createdAt
        : typeof obj.sentAt === 'string'
        ? obj.sentAt
        : new Date().toISOString(),
    senderDeviceId,
    senderDeviceAlias:
      typeof obj.senderDeviceAlias === 'string' ? obj.senderDeviceAlias : 'Terminal Pair',
    senderName,
    senderEmployeeId:
      typeof obj.senderEmployeeId === 'string' ? obj.senderEmployeeId : 'TECH',
    senderRole:
      typeof obj.senderRole === 'string' ? obj.senderRole : 'Technicien Maintenance',
    targetZoneCode:
      typeof obj.targetZoneCode === 'string' ? obj.targetZoneCode : undefined,
    urgency:
      obj.urgency === 'CRITICAL' || obj.urgency === 'WARNING' || obj.urgency === 'INFO'
        ? obj.urgency
        : 'INFO',
    title: typeof obj.title === 'string' ? obj.title : 'Partage Pair GMAO',
    message: typeof obj.message === 'string' ? obj.message : '',
    machines: Array.isArray(obj.machines) ? (obj.machines as Machine[]) : [],
    records: Array.isArray(obj.records) ? (obj.records as EngineeringRecord[]) : [],
    spareParts: Array.isArray(obj.spareParts)
      ? (obj.spareParts as SparePartCatalogueItem[])
      : [],
    zones: Array.isArray(obj.zones) ? (obj.zones as PlantZone[]) : [],
    techNotes: Array.isArray(obj.techNotes)
      ? (obj.techNotes as TechKnowledgeNote[])
      : [],
  };

  return {
    valid: true,
    ok: true,
    packet,
  };
}

export function normalizeSyncChannelCode(raw: string | null | undefined): string {
  if (typeof raw !== 'string') return 'CIOB-ATELIER-01';
  const normalized = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  return normalized.length >= 3 ? normalized : 'CIOB-ATELIER-01';
}

export function validatePeerSyncPacketObject(obj: unknown): ParsePeerPacketResult {
  if (!obj || typeof obj !== 'object') {
    return { valid: false, ok: false, error: 'Structure de paquet pair invalide.' };
  }
  return parseAndValidatePeerSyncPacket(JSON.stringify(obj));
}

/**
 * Validates that a Local LAN Host IP is strictly private/RFC1918 or loopback (never public internet).
 */
export function isPrivateLanHost(host: string | null | undefined): boolean {
  if (typeof host !== 'string') return false;
  const clean = host.trim().toLowerCase();
  if (!clean) return false;
  if (clean === 'localhost' || clean.endsWith('.local')) return true;
  const ipv4Match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const octets = ipv4Match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}
