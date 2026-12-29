import crypto from 'node:crypto';
import type http from 'node:http';
import os from 'node:os';
import type { Duplex } from 'node:stream';
import type express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const MAX_PACKET_BYTES = 512 * 1024;
const MAX_ROOM_HISTORY = 40;
const MAX_ROOMS = 32;

const ALLOWED_PACKET_KINDS = new Set([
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

interface ConnectedPeerSession {
  socket: WebSocket;
  deviceId: string;
  deviceAlias: string;
  technicianName: string;
  employeeId: string;
  role: string;
  zoneCode: string;
  ipAddress: string;
  connectedAt: string;
  lastSeenIso: string;
}

interface StoredRoomPacket {
  serverSeq: number;
  receivedAtServerIso: string;
  packet: Record<string, unknown>;
}

export interface SyncRoomState {
  roomCode: string;
  pinSalt: string | null;
  pinHashHex: string | null;
  seqCounter: number;
  peers: Map<WebSocket, ConnectedPeerSession>;
  history: StoredRoomPacket[];
  packetIds: Set<string>;
  updatedAtMs: number;
}

const rooms = new Map<string, SyncRoomState>();

function sanitizeShortText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  let buf = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    buf += code <= 0x1f || code === 0x7f ? ' ' : value[i];
  }
  const cleaned = buf.trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

export function normalizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
  return clean.length >= 3 ? clean : null;
}

function hashPin(pin: string, salt: string): string {
  return crypto.scryptSync(pin, salt, 32).toString('hex');
}

/** Minimum required length for a sync-room PIN, enforced in every environment. */
const MIN_SYNC_ROOM_PIN_LENGTH = 4;

function verifyPinMatch(pin: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPin(pin, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function isPrivateOrLoopbackHostname(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  const m172 = h.match(/^172\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

export function isAuthorizedSyncOrigin(req: http.IncomingMessage): boolean {
  const originHeader = req.headers.origin;
  if (typeof originHeader !== 'string' || !originHeader.trim()) {
    return true;
  }
  const cleanOrigin = originHeader.trim();
  if (cleanOrigin === 'null') return false;
  try {
    const parsedOrigin = new URL(cleanOrigin);
    if (parsedOrigin.protocol !== 'http:' && parsedOrigin.protocol !== 'https:') {
      return false;
    }
    if (isPrivateOrLoopbackHostname(parsedOrigin.hostname)) {
      return true;
    }
    const directHost = String(req.headers.host || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const forwardedHost = String(req.headers['x-forwarded-host'] || '')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const originHost = parsedOrigin.host.toLowerCase();
    const stripDefaultPort = (hostValue: string) =>
      parsedOrigin.protocol === 'https:'
        ? hostValue.replace(/:443$/, '')
        : hostValue.replace(/:80$/, '');

    if (directHost && originHost === stripDefaultPort(directHost)) return true;
    if (forwardedHost && originHost === stripDefaultPort(forwardedHost)) return true;
    return false;
  } catch {
    return false;
  }
}

function getOrCreateRoom(roomCode: string): SyncRoomState {
  const existing = rooms.get(roomCode);
  if (existing) {
    existing.updatedAtMs = Date.now();
    return existing;
  }

  if (rooms.size >= MAX_ROOMS) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, room] of rooms.entries()) {
      if (room.peers.size === 0 && room.updatedAtMs < oldestTime) {
        oldestTime = room.updatedAtMs;
        oldestKey = k;
      }
    }
    if (oldestKey) rooms.delete(oldestKey);
  }

  const created: SyncRoomState = {
    roomCode,
    pinSalt: null,
    pinHashHex: null,
    seqCounter: 0,
    peers: new Map(),
    history: [],
    packetIds: new Set(),
    updatedAtMs: Date.now(),
  };
  rooms.set(roomCode, created);
  return created;
}

function verifyExistingRoomPinOnly(room: SyncRoomState, providedPinRaw: unknown): boolean {
  if (!room.pinHashHex || !room.pinSalt) {
    return true;
  }
  const providedPin = typeof providedPinRaw === 'string' ? providedPinRaw.trim().slice(0, 32) : '';
  if (!providedPin) return false;
  return verifyPinMatch(providedPin, room.pinSalt, room.pinHashHex);
}

export function checkAndBindRoomPin(room: SyncRoomState, providedPinRaw: unknown): boolean {
  const providedPin = typeof providedPinRaw === 'string' ? providedPinRaw.trim().slice(0, 32) : '';
  if (!room.pinHashHex || !room.pinSalt) {
    // No PIN bound yet: only the first peer may bind one, and it must meet the
    // minimum length floor (4 chars) in every environment. An un-PIN'd room must
    // never be left open — fail closed when no PIN is supplied.
    if (!providedPin) return false;
    if (providedPin.length < MIN_SYNC_ROOM_PIN_LENGTH) return false;
    if (room.peers.size === 0) {
      const salt = crypto.randomBytes(16).toString('hex');
      room.pinSalt = salt;
      room.pinHashHex = hashPin(providedPin, salt);
    }
    return true;
  }
  if (!providedPin) return false;
  if (providedPin.length < MIN_SYNC_ROOM_PIN_LENGTH) return false;
  return verifyPinMatch(providedPin, room.pinSalt, room.pinHashHex);
}

function extractPinFromHeaders(req: express.Request): string {
  const pin =
    req.header('x-sync-pin') ||
    req.header('x-gmao-pin') ||
    (req.header('authorization') || '').replace(/^Bearer\s+/i, '');
  return typeof pin === 'string' ? pin.trim().slice(0, 32) : '';
}

function sanitizeIncomingPacket(
  raw: unknown
): { ok: true; packet: Record<string, unknown> } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Structure de paquet invalide.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schema !== 'GMAO_LAN_PEER_V1') {
    return { ok: false, error: 'Schéma GMAO_LAN_PEER_V1 requis.' };
  }
  if (typeof obj.kind !== 'string' || !ALLOWED_PACKET_KINDS.has(obj.kind)) {
    return { ok: false, error: 'Type de paquet non autorisé.' };
  }
  const packetId = sanitizeShortText(obj.packetId, 80, '');
  if (!packetId) {
    return { ok: false, error: 'packetId obligatoire.' };
  }

  const serialized = JSON.stringify(obj);
  if (Buffer.byteLength(serialized, 'utf8') > MAX_PACKET_BYTES) {
    return { ok: false, error: 'Paquet trop volumineux (max 512 Ko).' };
  }

  return {
    ok: true,
    packet: {
      ...obj,
      packetId,
      senderDeviceId: sanitizeShortText(obj.senderDeviceId, 64, 'GMAO-PEER'),
      senderDeviceAlias: sanitizeShortText(obj.senderDeviceAlias, 80, 'Terminal Pair'),
      senderName: sanitizeShortText(obj.senderName, 80, 'Technicien'),
      senderEmployeeId: sanitizeShortText(obj.senderEmployeeId, 32, 'TECH'),
      senderRole: sanitizeShortText(obj.senderRole, 80, 'Maintenance'),
      targetZoneCode:
        typeof obj.targetZoneCode === 'string'
          ? sanitizeShortText(obj.targetZoneCode, 24, '')
          : undefined,
      title: sanitizeShortText(obj.title, 140, 'Paquet GMAO Terrain'),
      message: sanitizeShortText(obj.message, 600, ''),
    },
  };
}

function serializeRoomPeers(room: SyncRoomState) {
  return Array.from(room.peers.values()).map((peer) => ({
    id: peer.deviceId,
    deviceId: peer.deviceId,
    alias: peer.deviceAlias,
    technicianName: peer.technicianName,
    employeeId: peer.employeeId,
    role: peer.role,
    zoneCode: peer.zoneCode,
    ipAddress: peer.ipAddress,
    connectedAt: peer.connectedAt,
    lastSeenIso: peer.lastSeenIso,
  }));
}

function broadcastToRoom(
  room: SyncRoomState,
  payload: unknown,
  excludeSocket?: WebSocket,
  targetDeviceId?: string
) {
  const message = JSON.stringify(payload);
  let deliveredCount = 0;
  for (const [sock, session] of room.peers.entries()) {
    if (sock === excludeSocket) continue;
    if (targetDeviceId && session.deviceId !== targetDeviceId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(message);
      deliveredCount += 1;
    }
  }
  return deliveredCount;
}

function appendPacketToRoom(room: SyncRoomState, packet: Record<string, unknown>): StoredRoomPacket {
  const packetId = String(packet.packetId);
  if (room.packetIds.has(packetId)) {
    const existing = room.history.find((item) => item.packet.packetId === packetId);
    if (existing) return existing;
  }

  room.seqCounter += 1;
  const entry: StoredRoomPacket = {
    serverSeq: room.seqCounter,
    receivedAtServerIso: new Date().toISOString(),
    packet,
  };
  room.history.push(entry);
  room.packetIds.add(packetId);
  while (room.history.length > MAX_ROOM_HISTORY) {
    const removed = room.history.shift();
    if (removed?.packet.packetId) {
      room.packetIds.delete(String(removed.packet.packetId));
    }
  }
  room.updatedAtMs = Date.now();
  return entry;
}

function detectServerLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

function resolveClientIp(req: http.IncomingMessage): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return (req.socket.remoteAddress || '127.0.0.1').replace(/^::ffff:/, '').slice(0, 64);
}

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: MAX_PACKET_BYTES,
});

let wssInitialized = false;

function ensureWssHandlers(defaultPort: number) {
  if (wssInitialized) return;
  wssInitialized = true;

  wss.on('connection', (ws, req) => {
    const clientIp = resolveClientIp(req);
    let activeRoom: SyncRoomState | null = null;

    const detachFromCurrentRoom = () => {
      if (!activeRoom) return;
      activeRoom.peers.delete(ws);
      const remainingPeers = serializeRoomPeers(activeRoom);
      broadcastToRoom(activeRoom, {
        type: 'presence:update',
        roomCode: activeRoom.roomCode,
        peers: remainingPeers,
      });
      if (activeRoom.peers.size === 0 && activeRoom.history.length === 0) {
        activeRoom.pinHashHex = null;
        activeRoom.pinSalt = null;
      }
      activeRoom = null;
    };

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        ws.send(JSON.stringify({ type: 'error', error: 'Trame JSON invalide.' }));
        return;
      }

      if (msg.type === 'ping') {
        if (activeRoom) {
          const peer = activeRoom.peers.get(ws);
          if (peer) peer.lastSeenIso = new Date().toISOString();
        }
        ws.send(
          JSON.stringify({
            type: 'pong',
            clientTs: typeof msg.clientTs === 'number' ? msg.clientTs : Date.now(),
            serverTs: Date.now(),
          })
        );
        return;
      }

      if (msg.type === 'hello') {
        const roomCode = normalizeRoomCode(msg.roomCode);
        if (!roomCode) {
          ws.send(JSON.stringify({ type: 'error', error: 'Code canal invalide (min 3 car.).' }));
          return;
        }
        if (activeRoom && activeRoom.roomCode !== roomCode) {
          detachFromCurrentRoom();
        }
        const room = getOrCreateRoom(roomCode);
        if (!checkAndBindRoomPin(room, msg.roomPin)) {
          ws.send(
            JSON.stringify({
              type: 'auth:error',
              error: 'Code PIN atelier refusé pour ce canal.',
            })
          );
          return;
        }

        const nowIso = new Date().toISOString();
        const deviceId = sanitizeShortText(
          msg.deviceId,
          64,
          `NODE-${crypto.randomBytes(3).toString('hex')}`
        );
        const session: ConnectedPeerSession = {
          socket: ws,
          deviceId,
          deviceAlias: sanitizeShortText(msg.deviceAlias, 80, 'Terminal Maintenance'),
          technicianName: sanitizeShortText(msg.technicianName, 80, 'Technicien'),
          employeeId: sanitizeShortText(msg.employeeId, 32, 'TECH'),
          role: sanitizeShortText(msg.role, 80, 'Maintenance'),
          zoneCode: sanitizeShortText(msg.zoneCode, 24, 'USINE'),
          ipAddress: clientIp,
          connectedAt: nowIso,
          lastSeenIso: nowIso,
        };

        for (const [otherSock, otherSession] of room.peers.entries()) {
          if (otherSock !== ws && otherSession.deviceId === deviceId) {
            room.peers.delete(otherSock);
            try {
              otherSock.close(4001, 'Session remplacée');
            } catch {
              // ignore
            }
          }
        }

        room.peers.set(ws, session);
        activeRoom = room;

        const sinceSeq =
          typeof msg.sinceSeq === 'number' && Number.isFinite(msg.sinceSeq) ? msg.sinceSeq : 0;
        const missedPackets = room.history.filter((item) => item.serverSeq > sinceSeq);
        const peersList = serializeRoomPeers(room);

        ws.send(
          JSON.stringify({
            type: 'welcome',
            roomCode,
            pinProtected: Boolean(room.pinHashHex),
            latestSeq: room.seqCounter,
            peers: peersList,
            history: missedPackets,
            lanUrls: detectServerLanUrls(defaultPort),
          })
        );

        broadcastToRoom(
          room,
          {
            type: 'presence:update',
            roomCode,
            peers: peersList,
          },
          ws
        );
        return;
      }

      if (msg.type === 'packet:broadcast') {
        if (!activeRoom) {
          ws.send(JSON.stringify({ type: 'error', error: 'Rejoignez un canal avant de diffuser.' }));
          return;
        }
        const validated = sanitizeIncomingPacket(msg.packet);
        if (validated.ok === false) {
          ws.send(JSON.stringify({ type: 'error', error: validated.error }));
          return;
        }

        const senderPeer = activeRoom.peers.get(ws);
        if (senderPeer) senderPeer.lastSeenIso = new Date().toISOString();

        const stored = appendPacketToRoom(activeRoom, validated.packet);
        const targetDeviceId =
          typeof msg.targetDeviceId === 'string' && msg.targetDeviceId.trim()
            ? msg.targetDeviceId.trim().slice(0, 64)
            : undefined;

        const deliveredCount = broadcastToRoom(
          activeRoom,
          {
            type: 'packet:delivered',
            roomCode: activeRoom.roomCode,
            serverSeq: stored.serverSeq,
            receivedAtServerIso: stored.receivedAtServerIso,
            packet: stored.packet,
          },
          ws,
          targetDeviceId
        );

        ws.send(
          JSON.stringify({
            type: 'packet:ack',
            packetId: stored.packet.packetId,
            serverSeq: stored.serverSeq,
            deliveredCount,
          })
        );
      }
    });

    ws.on('close', detachFromCurrentRoom);
    ws.on('error', detachFromCurrentRoom);
  });
}

export function attachSoloSyncRoutes(app: express.Application, port = 3000): void {
  ensureWssHandlers(port);

  app.use('/api/sync', (req, res, next) => {
    if (!isAuthorizedSyncOrigin(req)) {
      res.status(403).json({
        ok: false,
        error: 'Origine non autorisée pour le service de synchronisation terrain.',
      });
      return;
    }
    next();
  });

  app.get('/api/sync/health', (_req, res) => {
    const nowIso = new Date().toISOString();
    res.json({
      ok: true,
      service: 'gmao-field-ledger-sync',
      timeIso: nowIso,
      serverTimeIso: nowIso,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/sync/room/:roomCode/state', (req, res) => {
    const roomCode = normalizeRoomCode(req.params.roomCode);
    if (!roomCode) {
      res.status(400).json({ ok: false, error: 'Code canal invalide (3–32 caractères A-Z/0-9).' });
      return;
    }

    const room = rooms.get(roomCode);
    if (!room) {
      res.status(404).json({
        ok: false,
        exists: false,
        roomCode,
        error: 'Canal non initialisé. Connectez un pair ou publiez un paquet pour ouvrir le canal.',
      });
      return;
    }

    const pinHeader = extractPinFromHeaders(req);
    if (!verifyExistingRoomPinOnly(room, pinHeader)) {
      res.status(403).json({ ok: false, error: 'Code PIN atelier incorrect pour ce canal.' });
      return;
    }

    const sinceSeqRaw = Number(req.query.sinceSeq);
    const sinceSeq = Number.isFinite(sinceSeqRaw) && sinceSeqRaw > 0 ? sinceSeqRaw : 0;
    const packets = room.history.filter((p) => p.serverSeq > sinceSeq);

    res.json({
      ok: true,
      exists: true,
      roomCode,
      pinProtected: Boolean(room.pinHashHex),
      latestSeq: room.seqCounter,
      peers: serializeRoomPeers(room),
      packets,
    });
  });

  app.post('/api/sync/room/:roomCode/packet', (req, res) => {
    const roomCode = normalizeRoomCode(req.params.roomCode);
    if (!roomCode) {
      res.status(400).json({ ok: false, error: 'Code canal invalide.' });
      return;
    }
    const room = getOrCreateRoom(roomCode);
    const pinHeader = extractPinFromHeaders(req);
    if (!checkAndBindRoomPin(room, pinHeader)) {
      res.status(403).json({ ok: false, error: 'Code PIN atelier incorrect pour ce canal.' });
      return;
    }

    const body = req.body as { packet?: unknown; targetDeviceId?: unknown };
    const validated = sanitizeIncomingPacket(body?.packet ?? req.body);
    if (validated.ok === false) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }

    const stored = appendPacketToRoom(room, validated.packet);
    const targetDeviceId =
      typeof body?.targetDeviceId === 'string' && body.targetDeviceId.trim()
        ? body.targetDeviceId.trim().slice(0, 64)
        : undefined;

    const deliveredCount = broadcastToRoom(
      room,
      {
        type: 'packet:delivered',
        roomCode,
        serverSeq: stored.serverSeq,
        receivedAtServerIso: stored.receivedAtServerIso,
        packet: stored.packet,
      },
      undefined,
      targetDeviceId
    );

    res.json({
      ok: true,
      roomCode,
      packetId: stored.packet.packetId,
      serverSeq: stored.serverSeq,
      deliveredCount,
    });
  });
}

export function handleSoloSyncWsUpgrade(
  req: http.IncomingMessage,
  socket: Duplex,
  head: Buffer,
  port = 3000
): boolean {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws/peer-sync') {
      return false;
    }
    if (!isAuthorizedSyncOrigin(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return true;
    }
    ensureWssHandlers(port);
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
    return true;
  } catch {
    socket.destroy();
    return true;
  }
}
