import {
  LocalPeerSyncConfig,
  PeerSyncPacket,
  TechnicianProfile,
  TrustedPeerNode,
} from '../domain/types';
import {
  normalizeSyncChannelCode,
  parseAndValidatePeerSyncPacket,
} from '../domain/peerSyncProtocol';

export type PeerLinkStatus = 'connected' | 'connecting' | 'offline' | 'auth_error';

export interface PeerOutboxEntry {
  packetId: string;
  roomCode: string;
  targetDeviceId?: string;
  packet: PeerSyncPacket;
  queuedAtIso: string;
}

export interface PeerSyncSnapshot {
  status: PeerLinkStatus;
  roomCode: string;
  pinProtected: boolean;
  latencyMs: number | null;
  livePeers: TrustedPeerNode[];
  lanUrls: string[];
  latestServerSeq: number;
  outboxCount: number;
  lastSyncIso: string | null;
  lastError: string | null;
}

const OUTBOX_STORAGE_KEY = 'gmao_peer_outbox_v1';
const SEEN_PACKETS_KEY = 'gmao_peer_seen_ids_v1';
const BROADCAST_CHANNEL_NAME = 'gmao_peer_sync_v1';

function loadOutbox(): PeerOutboxEntry[] {
  try {
    const raw = localStorage.getItem(OUTBOX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOutbox(entries: PeerOutboxEntry[]): void {
  try {
    localStorage.setItem(OUTBOX_STORAGE_KEY, JSON.stringify(entries.slice(0, 40)));
  } catch {
    // Ignore quota limits
  }
}

function loadSeenIds(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_PACKETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSeenIds(ids: Set<string>): void {
  try {
    localStorage.setItem(SEEN_PACKETS_KEY, JSON.stringify(Array.from(ids).slice(-200)));
  } catch {
    // Ignore quota limits
  }
}

export class PeerNetworkClient {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectAttempt = 0;
  private destroyed = false;
  private lastPingSentAt = 0;

  private profile: TechnicianProfile;
  private syncConfig: LocalPeerSyncConfig;
  private outbox: PeerOutboxEntry[] = loadOutbox();
  private seenPacketIds = new Set<string>(loadSeenIds());

  private snapshot: PeerSyncSnapshot;
  private onStateChange: (next: PeerSyncSnapshot) => void;
  private onPacketReceived: (
    packet: PeerSyncPacket,
    meta: { transport: 'websocket' | 'broadcast' | 'http'; serverSeq?: number }
  ) => void;

  constructor(params: {
    profile: TechnicianProfile;
    syncConfig: LocalPeerSyncConfig;
    onStateChange: (next: PeerSyncSnapshot) => void;
    onPacketReceived: (
      packet: PeerSyncPacket,
      meta: { transport: 'websocket' | 'broadcast' | 'http'; serverSeq?: number }
    ) => void;
  }) {
    this.profile = params.profile;
    this.syncConfig = params.syncConfig;
    this.onStateChange = params.onStateChange;
    this.onPacketReceived = params.onPacketReceived;

    const roomCode = normalizeSyncChannelCode(params.syncConfig.syncChannelCode);
    this.snapshot = {
      status: typeof navigator !== 'undefined' && navigator.onLine ? 'connecting' : 'offline',
      roomCode,
      pinProtected: Boolean(params.syncConfig.syncChannelPin?.trim()),
      latencyMs: null,
      livePeers: [],
      lanUrls: [],
      latestServerSeq: 0,
      outboxCount: this.outbox.length,
      lastSyncIso: params.syncConfig.lastLocalSyncIso || null,
      lastError: null,
    };

    this.initBroadcastChannel();
  }

  public getSnapshot(): PeerSyncSnapshot {
    return this.snapshot;
  }

  public start(): void {
    this.destroyed = false;
    this.connectWebSocket();
    void this.probeHealth();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
    }
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    if (this.bc) {
      try {
        this.bc.close();
      } catch {
        // Ignore
      }
      this.bc = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
  }

  public updateCredentials(profile: TechnicianProfile, syncConfig: LocalPeerSyncConfig): void {
    const prevRoom = normalizeSyncChannelCode(this.syncConfig.syncChannelCode);
    const nextRoom = normalizeSyncChannelCode(syncConfig.syncChannelCode);
    const prevPin = (this.syncConfig.syncChannelPin || '').trim();
    const nextPin = (syncConfig.syncChannelPin || '').trim();
    const identityChanged =
      prevRoom !== nextRoom ||
      prevPin !== nextPin ||
      this.profile.fullName !== profile.fullName ||
      this.profile.employeeId !== profile.employeeId ||
      this.profile.deviceAlias !== profile.deviceAlias ||
      this.profile.assignedZoneCode !== profile.assignedZoneCode;

    this.profile = profile;
    this.syncConfig = syncConfig;
    this.updateSnapshot({ roomCode: nextRoom });

    if (identityChanged) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendHello();
      } else {
        this.connectWebSocket();
      }
    }
  }

  public async pingAndPullNow(): Promise<{ ok: boolean; latencyMs: number | null; error?: string }> {
    const t0 = performance.now();
    try {
      const healthRes = await fetch('/api/sync/health', { cache: 'no-store' });
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      if (!healthRes.ok) {
        throw new Error(`HTTP ${healthRes.status}`);
      }
      const health = (await healthRes.json()) as { lanUrls?: string[] };

      const roomCode = normalizeSyncChannelCode(this.syncConfig.syncChannelCode);
      const headers: Record<string, string> = {};
      if (this.syncConfig.syncChannelPin?.trim()) {
        const cleanPin = this.syncConfig.syncChannelPin.trim();
        headers['x-sync-pin'] = cleanPin;
        headers['x-gmao-pin'] = cleanPin;
      }

      const roomRes = await fetch(
        `/api/sync/room/${encodeURIComponent(roomCode)}/state?sinceSeq=${this.snapshot.latestServerSeq}`,
        { headers, cache: 'no-store' }
      );
      if (roomRes.status === 403) {
        this.updateSnapshot({
          status: 'auth_error',
          latencyMs: rtt,
          lastError: 'Code PIN atelier incorrect pour ce canal.',
        });
        return { ok: false, latencyMs: rtt, error: 'Code PIN atelier incorrect.' };
      }
      if (roomRes.status === 404) {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
          this.connectWebSocket();
        } else {
          this.sendHello();
        }
        return { ok: true, latencyMs: rtt };
      }
      if (!roomRes.ok) {
        throw new Error(`HTTP ${roomRes.status}`);
      }

      const roomState = (await roomRes.json()) as {
        peers?: TrustedPeerNode[];
        latestSeq?: number;
        pinProtected?: boolean;
        packets?: Array<{ serverSeq: number; packet: unknown }>;
      };

      const normalizedPeers = (roomState.peers || []).map((p) => ({
        ...p,
        isSelf: p.deviceId === this.profile.deviceId,
      }));

      this.updateSnapshot({
        latencyMs: rtt,
        lanUrls: Array.isArray(health.lanUrls) ? health.lanUrls : this.snapshot.lanUrls,
        livePeers: normalizedPeers,
        pinProtected: Boolean(roomState.pinProtected),
        latestServerSeq: Math.max(this.snapshot.latestServerSeq, roomState.latestSeq || 0),
        lastSyncIso: new Date().toISOString(),
        lastError: null,
      });

      if (Array.isArray(roomState.packets)) {
        for (const item of roomState.packets) {
          this.handleIncomingRawPacket(item.packet, 'http', item.serverSeq);
        }
      }

      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        this.connectWebSocket();
      } else {
        this.sendPingFrame();
      }

      await this.flushOutbox();
      return { ok: true, latencyMs: rtt };
    } catch (err) {
      const msg = (err as Error)?.message || 'Serveur de synchronisation injoignable.';
      this.updateSnapshot({
        status: navigator.onLine ? 'offline' : 'offline',
        lastError: msg,
      });
      return { ok: false, latencyMs: null, error: msg };
    }
  }

  public async sendPacket(
    packet: PeerSyncPacket,
    targetDeviceId?: string
  ): Promise<{
    sentLive: boolean;
    queuedOffline: boolean;
    deliveredCount: number;
    method: 'websocket' | 'http' | 'queued';
    error?: string;
  }> {
    const roomCode = normalizeSyncChannelCode(this.syncConfig.syncChannelCode);

    // Mark our own packet as seen so local BroadcastChannel echo doesn't re-import it into ourselves
    this.markSeen(packet.packetId);

    // Always notify other tabs on the same browser immediately via BroadcastChannel
    if (this.bc) {
      try {
        this.bc.postMessage({
          type: 'packet:broadcast',
          roomCode,
          packet,
          targetDeviceId,
        });
      } catch {
        // Ignore BroadcastChannel restriction
      }
    }

    // 1) Try active WebSocket first
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(
          JSON.stringify({
            type: 'packet:broadcast',
            targetDeviceId,
            packet,
          })
        );
        this.updateSnapshot({
          lastSyncIso: new Date().toISOString(),
          lastError: null,
        });
        return {
          sentLive: true,
          queuedOffline: false,
          deliveredCount: Math.max(0, this.snapshot.livePeers.filter((p) => !p.isSelf).length),
          method: 'websocket',
        };
      } catch {
        // Fall through to HTTP / Outbox
      }
    }

    // 2) Try REST relay fallback if online
    if (typeof navigator === 'undefined' || navigator.onLine) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.syncConfig.syncChannelPin?.trim()) {
          headers['x-gmao-pin'] = this.syncConfig.syncChannelPin.trim();
        }
        const res = await fetch(`/api/sync/room/${encodeURIComponent(roomCode)}/packet`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ packet, targetDeviceId }),
        });
        if (res.ok) {
          const data = (await res.json()) as { deliveredCount?: number; serverSeq?: number };
          this.updateSnapshot({
            latestServerSeq: Math.max(this.snapshot.latestServerSeq, data.serverSeq || 0),
            lastSyncIso: new Date().toISOString(),
            lastError: null,
          });
          return {
            sentLive: true,
            queuedOffline: false,
            deliveredCount: data.deliveredCount ?? 0,
            method: 'http',
          };
        }
      } catch {
        // Queue offline
      }
    }

    // 3) Queue durably in Offline Outbox (auto-flushed on reconnect)
    if (!this.outbox.some((entry) => entry.packetId === packet.packetId)) {
      this.outbox.push({
        packetId: packet.packetId,
        roomCode,
        targetDeviceId,
        packet,
        queuedAtIso: new Date().toISOString(),
      });
      saveOutbox(this.outbox);
      this.updateSnapshot({ outboxCount: this.outbox.length });
    }

    return {
      sentLive: false,
      queuedOffline: true,
      deliveredCount: 0,
      method: 'queued',
      error: 'Réseau indisponible : paquet placé en file d’envoi hors-ligne.',
    };
  }

  private handleOnline = () => {
    this.reconnectAttempt = 0;
    this.connectWebSocket();
    void this.flushOutbox();
  };

  private handleOffline = () => {
    this.updateSnapshot({
      status: 'offline',
      latencyMs: null,
    });
  };

  private initBroadcastChannel(): void {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      this.bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.bc.onmessage = (event) => {
        const data = event.data as {
          type?: string;
          roomCode?: string;
          packet?: unknown;
          targetDeviceId?: string;
        };
        if (!data || data.type !== 'packet:broadcast') return;
        const currentRoom = normalizeSyncChannelCode(this.syncConfig.syncChannelCode);
        if (data.roomCode !== currentRoom) return;
        if (data.targetDeviceId && data.targetDeviceId !== this.profile.deviceId) return;
        this.handleIncomingRawPacket(data.packet, 'broadcast');
      };
    } catch {
      this.bc = null;
    }
  }

  private async probeHealth(): Promise<void> {
    try {
      const t0 = performance.now();
      const res = await fetch('/api/sync/health', { cache: 'no-store' });
      const rtt = Math.max(1, Math.round(performance.now() - t0));
      if (!res.ok) return;
      const data = (await res.json()) as { lanUrls?: string[] };
      this.updateSnapshot({
        latencyMs: this.snapshot.latencyMs ?? rtt,
        lanUrls: Array.isArray(data.lanUrls) ? data.lanUrls : [],
      });
    } catch {
      // Ignore offline probe
    }
  }

  private connectWebSocket(): void {
    if (this.destroyed || typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.updateSnapshot({ status: 'offline', latencyMs: null });
      return;
    }

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/peer-sync`;
    this.updateSnapshot({ status: 'connecting', lastError: null });

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.destroyed || this.ws !== socket) return;
        this.reconnectAttempt = 0;
        this.sendHello();
        this.sendPingFrame();
        this.startHeartbeat();
      };

      socket.onmessage = (evt) => {
        if (this.destroyed || this.ws !== socket) return;
        try {
          const msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
          this.handleSocketMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (this.ws === socket) {
          this.ws = null;
        }
        this.stopHeartbeat();
        if (this.destroyed) return;
        if (this.snapshot.status !== 'auth_error') {
          this.updateSnapshot({
            status: typeof navigator !== 'undefined' && navigator.onLine ? 'connecting' : 'offline',
            latencyMs: null,
          });
          this.scheduleReconnect();
        }
      };

      socket.onerror = () => {
        // onclose handles reconnect
      };
    } catch {
      this.updateSnapshot({ status: 'offline', lastError: 'WebSocket non initialisé.' });
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.reconnectTimer !== null) return;
    const baseDelay = Math.min(15000, 1000 * Math.pow(1.6, this.reconnectAttempt));
    let jitter = (this.reconnectAttempt * 137) % 600;
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const buf = new Uint16Array(1);
      globalThis.crypto.getRandomValues(buf);
      jitter = buf[0] % 600;
    }
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connectWebSocket();
    }, baseDelay + jitter);
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendPingFrame();
      }
    }, 15000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sendPingFrame(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.lastPingSentAt = performance.now();
    this.ws.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
  }

  private sendHello(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const roomCode = normalizeSyncChannelCode(this.syncConfig.syncChannelCode);
    this.ws.send(
      JSON.stringify({
        type: 'hello',
        roomCode,
        roomPin: (this.syncConfig.syncChannelPin || '').trim(),
        deviceId: this.profile.deviceId,
        deviceAlias: this.profile.deviceAlias,
        technicianName: this.profile.fullName,
        employeeId: this.profile.employeeId,
        role: this.profile.role,
        zoneCode: this.profile.assignedZoneCode,
        sinceSeq: this.snapshot.latestServerSeq,
      })
    );
  }

  private handleSocketMessage(msg: Record<string, unknown>): void {
    if (msg.type === 'pong') {
      const measured =
        this.lastPingSentAt > 0
          ? Math.max(1, Math.round(performance.now() - this.lastPingSentAt))
          : this.snapshot.latencyMs;
      this.updateSnapshot({ latencyMs: measured });
      return;
    }

    if (msg.type === 'auth:error') {
      this.updateSnapshot({
        status: 'auth_error',
        lastError: typeof msg.error === 'string' ? msg.error : 'PIN atelier refusé.',
      });
      return;
    }

    if (msg.type === 'error') {
      this.updateSnapshot({
        lastError: typeof msg.error === 'string' ? msg.error : 'Erreur réseau sync.',
      });
      return;
    }

    if (msg.type === 'welcome') {
      const peers = Array.isArray(msg.peers)
        ? (msg.peers as TrustedPeerNode[]).map((p) => ({
            ...p,
            isSelf: p.deviceId === this.profile.deviceId,
          }))
        : [];
      const lanUrls = Array.isArray(msg.lanUrls)
        ? (msg.lanUrls as string[])
        : this.snapshot.lanUrls;
      const latestSeq =
        typeof msg.latestSeq === 'number'
          ? Math.max(this.snapshot.latestServerSeq, msg.latestSeq)
          : this.snapshot.latestServerSeq;

      this.updateSnapshot({
        status: 'connected',
        pinProtected: Boolean(msg.pinProtected),
        livePeers: peers,
        lanUrls,
        latestServerSeq: latestSeq,
        lastSyncIso: new Date().toISOString(),
        lastError: null,
      });

      if (Array.isArray(msg.history)) {
        for (const item of msg.history as Array<{ serverSeq?: number; packet?: unknown }>) {
          this.handleIncomingRawPacket(item.packet, 'websocket', item.serverSeq);
        }
      }

      void this.flushOutbox();
      return;
    }

    if (msg.type === 'presence:update') {
      const peers = Array.isArray(msg.peers)
        ? (msg.peers as TrustedPeerNode[]).map((p) => ({
            ...p,
            isSelf: p.deviceId === this.profile.deviceId,
          }))
        : [];
      this.updateSnapshot({ livePeers: peers });
      return;
    }

    if (msg.type === 'packet:ack') {
      const packetId = typeof msg.packetId === 'string' ? msg.packetId : '';
      const serverSeq = typeof msg.serverSeq === 'number' ? msg.serverSeq : 0;
      if (packetId) {
        this.outbox = this.outbox.filter((entry) => entry.packetId !== packetId);
        saveOutbox(this.outbox);
      }
      this.updateSnapshot({
        outboxCount: this.outbox.length,
        latestServerSeq: Math.max(this.snapshot.latestServerSeq, serverSeq),
        lastSyncIso: new Date().toISOString(),
      });
      return;
    }

    if (msg.type === 'packet:delivered') {
      const serverSeq = typeof msg.serverSeq === 'number' ? msg.serverSeq : undefined;
      this.handleIncomingRawPacket(msg.packet, 'websocket', serverSeq);
    }
  }

  private handleIncomingRawPacket(
    raw: unknown,
    transport: 'websocket' | 'broadcast' | 'http',
    serverSeq?: number
  ): void {
    if (!raw || typeof raw !== 'object') return;
    const validation = parseAndValidatePeerSyncPacket(JSON.stringify(raw));
    if (!validation.ok || !validation.packet) return;

    const pkt = validation.packet;
    if (serverSeq && serverSeq > this.snapshot.latestServerSeq) {
      this.updateSnapshot({ latestServerSeq: serverSeq });
    }

    // Never re-apply packets generated by this exact device or already processed
    if (pkt.senderDeviceId === this.profile.deviceId) return;
    if (this.seenPacketIds.has(pkt.packetId)) return;

    this.markSeen(pkt.packetId);
    this.updateSnapshot({ lastSyncIso: new Date().toISOString() });
    this.onPacketReceived(pkt, { transport, serverSeq });
  }

  private markSeen(packetId: string): void {
    this.seenPacketIds.add(packetId);
    if (this.seenPacketIds.size > 250) {
      const first = this.seenPacketIds.values().next().value;
      if (first) this.seenPacketIds.delete(first);
    }
    saveSeenIds(this.seenPacketIds);
  }

  private async flushOutbox(): Promise<void> {
    if (this.outbox.length === 0) return;
    const pending = [...this.outbox];
    for (const item of pending) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'packet:broadcast',
            targetDeviceId: item.targetDeviceId,
            packet: item.packet,
          })
        );
      } else {
        break;
      }
    }
  }

  private updateSnapshot(partial: Partial<PeerSyncSnapshot>): void {
    this.snapshot = {
      ...this.snapshot,
      ...partial,
    };
    this.onStateChange(this.snapshot);
  }
}
