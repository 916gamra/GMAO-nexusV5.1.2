import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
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

interface SyncRoomState {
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
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function normalizeRoomCode(raw: unknown): string | null {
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

function verifyPinMatch(pin: string, salt: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(hashPin(pin, salt), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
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

function checkAndBindRoomPin(room: SyncRoomState, providedPinRaw: unknown): boolean {
  const providedPin = typeof providedPinRaw === 'string' ? providedPinRaw.trim().slice(0, 32) : '';
  if (!room.pinHashHex || !room.pinSalt) {
    if (providedPin && room.peers.size === 0) {
      const salt = crypto.randomBytes(16).toString('hex');
      room.pinSalt = salt;
      room.pinHashHex = hashPin(providedPin, salt);
    }
    return true;
  }
  if (!providedPin) return false;
  return verifyPinMatch(providedPin, room.pinSalt, room.pinHashHex);
}

function sanitizeIncomingPacket(raw: unknown): { ok: true; packet: Record<string, unknown> } | { ok: false; error: string } {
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

function broadcastToRoom(room: SyncRoomState, payload: unknown, excludeSocket?: WebSocket, targetDeviceId?: string) {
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

function detectServerLanUrls(): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const ifaceList of Object.values(interfaces)) {
    if (!ifaceList) continue;
    for (const info of ifaceList) {
      if (info.family === 'IPv4' && !info.internal && info.address) {
        urls.push(`http://${info.address}:${PORT}`);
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

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/sync/health', (_req, res) => {
    let totalConnectedPeers = 0;
    for (const room of rooms.values()) {
      totalConnectedPeers += room.peers.size;
    }
    res.json({
      ok: true,
      serverTimeIso: new Date().toISOString(),
      uptimeSec: Math.round(process.uptime()),
      lanUrls: detectServerLanUrls(),
      activeRooms: rooms.size,
      totalConnectedPeers,
    });
  });

  app.get('/api/sync/room/:roomCode/state', (req, res) => {
    const roomCode = normalizeRoomCode(req.params.roomCode);
    if (!roomCode) {
      res.status(400).json({ ok: false, error: 'Code canal invalide (3–32 caractères A-Z/0-9).' });
      return;
    }
    const room = getOrCreateRoom(roomCode);
    const pinHeader = req.header('x-gmao-pin') || '';
    if (!checkAndBindRoomPin(room, pinHeader)) {
      res.status(403).json({ ok: false, error: 'Code PIN atelier incorrect pour ce canal.' });
      return;
    }

    const sinceSeqRaw = Number(req.query.sinceSeq);
    const sinceSeq = Number.isFinite(sinceSeqRaw) && sinceSeqRaw > 0 ? sinceSeqRaw : 0;
    const packets = room.history.filter((p) => p.serverSeq > sinceSeq);

    res.json({
      ok: true,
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
    const pinHeader = req.header('x-gmao-pin') || '';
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

  const httpServer = http.createServer(app);
  const hmrDisabled = process.env.DISABLE_HMR === 'true';

  if (IS_PRODUCTION) {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        next();
        return;
      }
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build dist/index.html introuvable. Exécutez npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: hmrDisabled ? false : true,
        ws: {
          server: httpServer,
          path: '/vite-hmr',
        },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PACKET_BYTES,
  });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (reqUrl.pathname === '/ws/peer-sync') {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req);
        });
        return;
      }

      // Let Vite handle its own WebSocket upgrades on /vite-hmr (vite-hmr / vite-ping)
      const wsProtocol = req.headers['sec-websocket-protocol'];
      if (
        !IS_PRODUCTION &&
        (reqUrl.pathname === '/vite-hmr' ||
          wsProtocol === 'vite-hmr' ||
          wsProtocol === 'vite-ping')
      ) {
        return;
      }

      socket.destroy();
    } catch {
      socket.destroy();
    }
  });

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
        const deviceId = sanitizeShortText(msg.deviceId, 64, `NODE-${crypto.randomBytes(3).toString('hex')}`);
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

        // Replace any stale socket with the same deviceId in the same room
        for (const [otherSock, otherSession] of room.peers.entries()) {
          if (otherSock !== ws && otherSession.deviceId === deviceId) {
            room.peers.delete(otherSock);
            try {
              otherSock.close(4001, 'Session remplacée');
            } catch {
              // Ignore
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
            lanUrls: detectServerLanUrls(),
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`GMAO Field Ledger server + WS peer sync running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
