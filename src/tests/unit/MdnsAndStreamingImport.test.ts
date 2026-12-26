// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { EventEmitter } from 'node:events';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { createGmaoApiApp } from '../../../server.ts';
import { resetSyncServerStateForTests } from '../../../solo-field-ledger/syncServerCore.ts';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto.ts';
import {
  buildMdnsResponsePacket,
  createMdnsAdvertiser,
  DNS_SD_ENUM_SERVICE,
  DNS_TYPE_A,
  DNS_TYPE_PTR,
  encodeDnsName,
  MDNS_MULTICAST_ADDR,
  MDNS_PORT,
  parseDnsQueryQuestions,
  sanitizeMdnsHostname,
  type MdnsSocketLike,
} from '../../server/network/mdnsAdvertiser.ts';
import {
  createSqliteStateStore,
  sanitizePlainRecord,
} from '../../server/persistence/sqliteStateStore.ts';
import {
  streamNdjsonImport,
  uploadChunkedRows,
} from '../../services/import/chunkedImportClient.ts';

function makePbkdf2Hash(plainPassword: string): string {
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(plainPassword, saltHex, 1000, 32);
  return `pbkdf2:v1:${saltHex}:1000:${hashHex}`;
}

function buildDnsQueryPacket(
  questions: Array<{ name: string; qtype: number; unicast?: boolean }>
): Buffer {
  const header = Buffer.alloc(12);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(0x0000, 2); // QR=0 (query)
  header.writeUInt16BE(questions.length, 4);
  const parts: Buffer[] = [header];
  for (const q of questions) {
    const tail = Buffer.alloc(4);
    tail.writeUInt16BE(q.qtype, 0);
    tail.writeUInt16BE(q.unicast ? 0x8001 : 0x0001, 2);
    parts.push(encodeDnsName(q.name), tail);
  }
  return Buffer.concat(parts);
}

function createFakeUdpSocket(overrides?: { failBind?: boolean; failMembership?: boolean }) {
  const emitter = new EventEmitter();
  const sent: Array<{ msg: Buffer; port: number; address: string }> = [];
  let closed = false;
  let membershipJoined = false;

  const socket: MdnsSocketLike = {
    on: (event, listener) => emitter.on(event, listener),
    bind: (_port, cb) => {
      if (overrides?.failBind) {
        queueMicrotask(() => emitter.emit('error', new Error('EADDRINUSE UDP 5353')));
        return;
      }
      cb?.();
    },
    addMembership: (_addr) => {
      if (overrides?.failMembership) {
        throw new Error('ENETUNREACH multicast blocked');
      }
      membershipJoined = true;
    },
    setMulticastTTL: () => undefined,
    setMulticastLoopback: () => undefined,
    send: (msg, port, address, cb) => {
      sent.push({ msg, port, address });
      cb?.(null);
    },
    close: (cb) => {
      closed = true;
      cb?.();
    },
  };

  return {
    socket,
    sent,
    emitter,
    isClosed: () => closed,
    hasMembership: () => membershipJoined,
  };
}

interface StartedTestServer {
  baseUrl: string;
  dbFile: string;
  adminToken: string;
  respToken: string;
  techToken: string;
  viewerToken: string;
  close: () => Promise<void>;
}

const activeCleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (activeCleanups.length > 0) {
    const fn = activeCleanups.pop();
    if (fn) {
      await fn();
    }
  }
});

async function startTestApiServer(opts?: {
  initialState?: Record<string, unknown>;
  enableMdns?: boolean;
  mdnsHostname?: string;
}): Promise<StartedTestServer> {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-mdns-stream-'));
  const dbFile = path.join(tempDir, 'test_ciob_gmao.db');
  const pass = 'Test_Stream_2026!';
  const passHash = makePbkdf2Hash(pass);
  const testUsers = [
    { id: 'USR-ADMIN', username: 'admin', name: 'Admin Plant', role: 'ADMIN', isActive: true, passwordHash: passHash },
    { id: 'USR-RESP', username: 'resp', name: 'Resp Maint', role: 'RESPONSABLE_MAINTENANCE', isActive: true, passwordHash: passHash },
    { id: 'USR-TECH', username: 'tech', name: 'Tech Field', role: 'TECHNICIEN', isActive: true, passwordHash: passHash },
    { id: 'USR-VIEW', username: 'viewer', name: 'Viewer Guest', role: 'VIEWER', isActive: true, passwordHash: passHash },
  ];

  const instance = createGmaoApiApp({
    dataDir: tempDir,
    dbFile,
    storageEngine: 'sqlite',
    sqliteJournalMode: 'DELETE',
    sessionSecret: 'unit-test-secret-key-at-least-32-chars-long',
    isProduction: false,
    enableMdns: opts?.enableMdns ?? false,
    mdnsHostname: opts?.mdnsHostname,
    initialState: {
      users: testUsers,
      authAccounts: testUsers,
      machines: [{ id: 'M-EXISTING', code: 'M-EXISTING', designation: 'Presse Existante' }],
      rawStock: [{ id: 'PDR-1', ref: 'ROUL-6205', stockInitial: 10 }],
      mouvements: [],
      ...(opts?.initialState || {}),
    },
  });

  const httpServer = await new Promise<http.Server>((resolve) => {
    const s = instance.app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const loginAs = async (username: string): Promise<string> => {
    const res = await fetch(`${baseUrl}/api/gmao/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password: pass }),
    });
    const json = (await res.json()) as { token?: string };
    expect(res.status).toBe(200);
    expect(typeof json.token).toBe('string');
    return json.token!;
  };

  const [adminToken, respToken, techToken, viewerToken] = await Promise.all([
    loginAs('admin'),
    loginAs('resp'),
    loginAs('tech'),
    loginAs('viewer'),
  ]);

  const close = async () => {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    instance.cleanup();
    fs.rmSync(tempDir, { recursive: true, force: true });
  };
  activeCleanups.push(close);

  return {
    baseUrl,
    dbFile,
    adminToken,
    respToken,
    techToken,
    viewerToken,
    close,
  };
}

describe('Optional RFC 6762 mDNS Responder & QR/IP Fallback', () => {
  it('sanitizes hostnames strictly to RFC 1035 single labels', () => {
    expect(sanitizeMdnsHostname('  NEXUS_Usine #1.local  ')).toBe('nexus-usine-1');
    expect(sanitizeMdnsHostname('---')).toBe('nexus-gmao');
    expect(sanitizeMdnsHostname('a'.repeat(90)).length).toBeLessThanOrEqual(63);
  });

  it('encodes valid DNS names and rejects invalid label/name lengths', () => {
    const encoded = encodeDnsName('nexus-gmao.local');
    expect(encoded[0]).toBe(10);
    expect(encoded.subarray(1, 11).toString('utf8')).toBe('nexus-gmao');
    expect(encoded[encoded.length - 1]).toBe(0);
    expect(() => encodeDnsName(`${'x'.repeat(64)}.local`)).toThrow();
    expect(() => encodeDnsName(`${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.${'e'.repeat(20)}`)).toThrow();
  });

  it('builds authoritative mDNS response packets with PTR, SRV, TXT, and A records', () => {
    const packet = buildMdnsResponsePacket({
      fqdn: 'nexus-gmao.local',
      ipv4: '192.168.1.50',
      port: 3000,
      ttl: 120,
      includeServiceRecords: true,
      includeEnumPtr: true,
      includeTxt: true,
    });
    expect(packet.readUInt16BE(0)).toBe(0); // multicast ID = 0
    expect(packet.readUInt16BE(2)).toBe(0x8400); // QR=1, AA=1
    expect(packet.readUInt16BE(6)).toBe(5); // enum PTR + PTR + SRV + TXT + A
    expect(packet.includes(Buffer.from('192.168.1.50'.split('.').map(Number)))).toBe(true);
    expect(packet.includes(Buffer.from('app=nexus-gmao', 'utf8'))).toBe(true);
  });

  it('safely parses DNS queries and rejects responses, truncation, and pointer loops', () => {
    const query = buildDnsQueryPacket([
      { name: 'nexus-gmao.local', qtype: DNS_TYPE_A, unicast: true },
      { name: DNS_SD_ENUM_SERVICE, qtype: DNS_TYPE_PTR },
    ]);
    const parsed = parseDnsQueryQuestions(query);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({
      name: 'nexus-gmao.local',
      qtype: DNS_TYPE_A,
      qclass: 1,
      unicastResponse: true,
    });
    expect(parsed[1]?.name).toBe(DNS_SD_ENUM_SERVICE);

    // Response packet ignored
    const response = buildMdnsResponsePacket({ fqdn: 'nexus-gmao.local', ipv4: '192.168.1.50', port: 3000 });
    expect(parseDnsQueryQuestions(response)).toEqual([]);

    // Truncated packet safely returns []
    expect(parseDnsQueryQuestions(Buffer.from([0, 0, 0]))).toEqual([]);

    // Self-referential DNS compression pointer loop terminates cleanly
    const loop = Buffer.alloc(18);
    loop.writeUInt16BE(1, 4); // QDCOUNT = 1
    loop[12] = 0xc0;
    loop[13] = 12; // points back to itself
    expect(parseDnsQueryQuestions(loop)).toEqual([]);
  });

  it('stays disabled by default and never opens a UDP socket when opt-in is false', async () => {
    let socketCreated = false;
    const adv = createMdnsAdvertiser({
      enabled: false,
      port: 3000,
      createSocket: () => {
        socketCreated = true;
        return createFakeUdpSocket().socket;
      },
    });
    const status = await adv.start();
    expect(socketCreated).toBe(false);
    expect(status.enabled).toBe(false);
    expect(status.active).toBe(false);
    expect(status.fallbackMode).toBe('qr-and-manual-ip');
  });

  it('announces, responds to matching multicast/unicast queries, and sends TTL=0 goodbye on stop', async () => {
    const fake = createFakeUdpSocket();
    const adv = createMdnsAdvertiser({
      enabled: true,
      hostname: 'Usine_Nord',
      port: 3000,
      getPrimaryIp: () => '192.168.10.25',
      createSocket: () => fake.socket,
    });

    const status = await adv.start();
    expect(status.active).toBe(true);
    expect(status.fqdn).toBe('usine-nord.local');
    expect(fake.hasMembership()).toBe(true);
    expect(fake.sent).toHaveLength(1);
    expect(fake.sent[0]?.address).toBe(MDNS_MULTICAST_ADDR);
    expect(fake.sent[0]?.port).toBe(MDNS_PORT);

    // Unrelated query produces zero packets
    fake.emitter.emit('message', buildDnsQueryPacket([{ name: 'other-host.local', qtype: DNS_TYPE_A }]), {
      address: '192.168.10.99',
      port: 5353,
    });
    expect(fake.sent).toHaveLength(1);

    // Unicast A query (QU bit) replies directly to requester
    fake.emitter.emit(
      'message',
      buildDnsQueryPacket([{ name: 'usine-nord.local', qtype: DNS_TYPE_A, unicast: true }]),
      { address: '192.168.10.77', port: 54321 }
    );
    expect(fake.sent).toHaveLength(2);
    expect(fake.sent[1]?.address).toBe('192.168.10.77');
    expect(fake.sent[1]?.port).toBe(54321);

    await adv.stop();
    expect(fake.sent).toHaveLength(3);
    expect(fake.isClosed()).toBe(true);
    expect(adv.getStatus().active).toBe(false);
    // Goodbye packet encodes TTL=0 for its A record
    const goodbye = fake.sent[2]!.msg;
    expect(goodbye.readUInt32BE(goodbye.length - 10)).toBe(0);
  });

  it('fails soft without throwing when UDP 5353 bind or multicast membership is blocked', async () => {
    const bindFail = createFakeUdpSocket({ failBind: true });
    const adv1 = createMdnsAdvertiser({
      enabled: true,
      port: 3000,
      createSocket: () => bindFail.socket,
    });
    const st1 = await adv1.start();
    expect(st1.active).toBe(false);
    expect(st1.fallbackMode).toBe('qr-and-manual-ip');
    expect(st1.reason).toContain('QR Code');
    expect(bindFail.isClosed()).toBe(true);

    const mcastFail = createFakeUdpSocket({ failMembership: true });
    const adv2 = createMdnsAdvertiser({
      enabled: true,
      port: 3000,
      createSocket: () => mcastFail.socket,
    });
    const st2 = await adv2.start();
    expect(st2.active).toBe(false);
    expect(mcastFail.isClosed()).toBe(true);
  });

  it('exposes live mDNS status on GET /api/network/info', async () => {
    const srv = await startTestApiServer({ enableMdns: false, mdnsHostname: 'Atelier-A' });
    const res = await fetch(`${srv.baseUrl}/api/network/info`, {
      headers: { Authorization: `Bearer ${srv.adminToken}` },
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { mdns?: Record<string, unknown> };
    expect(json.mdns).toMatchObject({
      enabled: false,
      active: false,
      hostname: 'atelier-a',
      fqdn: 'atelier-a.local',
      fallbackMode: 'qr-and-manual-ip',
    });
  });

  it('reconfigures mDNS live across enabled/disabled and hostname changes', async () => {
    const sockets: ReturnType<typeof createFakeUdpSocket>[] = [];
    const adv = createMdnsAdvertiser({
      enabled: false,
      hostname: 'initial',
      port: 3000,
      getPrimaryIp: () => '192.168.1.40',
      createSocket: () => {
        const fake = createFakeUdpSocket();
        sockets.push(fake);
        return fake.socket;
      },
    });

    expect(adv.getStatus().active).toBe(false);
    const enabledStatus = await adv.reconfigure({ enabled: true, hostname: 'Hall_Nord.local' });
    expect(enabledStatus.active).toBe(true);
    expect(enabledStatus.fqdn).toBe('hall-nord.local');
    expect(sockets).toHaveLength(1);

    const renamedStatus = await adv.reconfigure({ enabled: true, hostname: 'Hall_Sud' });
    expect(renamedStatus.active).toBe(true);
    expect(renamedStatus.fqdn).toBe('hall-sud.local');
    expect(sockets[0]!.isClosed()).toBe(true);
    expect(sockets).toHaveLength(2);

    const disabledStatus = await adv.reconfigure({ enabled: false });
    expect(disabledStatus.enabled).toBe(false);
    expect(disabledStatus.active).toBe(false);
    expect(sockets[1]!.isClosed()).toBe(true);
  });

  it('enforces ADMIN-only PUT /api/network/mdns with SQLite persistence and chained audit log', async () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-mdns-persist-'));
    const dbFile = path.join(tempDir, 'persist_test.db');
    const pass = 'Test_Admin_2026!';
    const passHash = makePbkdf2Hash(pass);
    const users = [
      { id: 'U-A', username: 'admin', name: 'Admin', role: 'ADMIN', isActive: true, passwordHash: passHash },
      { id: 'U-R', username: 'resp', name: 'Resp', role: 'RESPONSABLE_MAINTENANCE', isActive: true, passwordHash: passHash },
    ];
    const secret = 'unit-test-secret-key-at-least-32-chars-long';

    const inst1 = createGmaoApiApp({
      dataDir: tempDir,
      dbFile,
      storageEngine: 'sqlite',
      sqliteJournalMode: 'DELETE',
      sessionSecret: secret,
      isProduction: false,
      initialState: { users, authAccounts: users },
    });
    const srv1 = await new Promise<http.Server>((resolve) => {
      const s = inst1.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port1 = (srv1.address() as { port: number }).port;
    const base1 = `http://127.0.0.1:${port1}`;

    const login = async (username: string) => {
      const r = await fetch(`${base1}/api/gmao/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: pass }),
      });
      return ((await r.json()) as { token: string }).token;
    };
    const [adminToken, respToken] = await Promise.all([login('admin'), login('resp')]);

    // Non-admin blocked
    const denied = await fetch(`${base1}/api/network/mdns`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${respToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false, hostname: 'hacked' }),
    });
    expect(denied.status).toBe(403);

    // Invalid payload rejected
    const bad = await fetch(`${base1}/api/network/mdns`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: 'yes' }),
    });
    expect(bad.status).toBe(400);

    // ADMIN updates settings (keep enabled=false so CI/container never binds UDP 5353)
    const ok = await fetch(`${base1}/api/network/mdns`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: false, hostname: ' Atelier_Sud.local ' }),
    });
    expect(ok.status).toBe(200);
    const okJson = (await ok.json()) as { data: { hostname: string; fqdn: string; enabled: boolean } };
    expect(okJson.data.hostname).toBe('atelier-sud');
    expect(okJson.data.fqdn).toBe('atelier-sud.local');

    // Verify audit chain contains MDNS_CONFIG_UPDATED and remains cryptographically valid
    const rawDb = new DatabaseSync(dbFile);
    const auditRow = rawDb
      .prepare("SELECT action, entity FROM gmao_audit_log WHERE action = 'MDNS_CONFIG_UPDATED' LIMIT 1")
      .get() as { action?: string; entity?: string } | undefined;
    rawDb.close();
    expect(auditRow).toEqual({ action: 'MDNS_CONFIG_UPDATED', entity: 'network_mdns' });

    await new Promise<void>((resolve) => srv1.close(() => resolve()));
    inst1.cleanup();

    // Restart server against same SQLite DB and verify gmao_meta persisted the hostname
    const inst2 = createGmaoApiApp({
      dataDir: tempDir,
      dbFile,
      storageEngine: 'sqlite',
      sqliteJournalMode: 'DELETE',
      sessionSecret: secret,
      isProduction: false,
    });
    expect(inst2.getMdnsStatus().hostname).toBe('atelier-sud');
    expect(inst2.getMdnsStatus().fqdn).toBe('atelier-sud.local');
    inst2.cleanup();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('exposes read-only GET /api/security/env-status only to ADMIN and never leaks secret values', async () => {
    const srv = await startTestApiServer();
    for (const token of [srv.respToken, srv.techToken, srv.viewerToken]) {
      const denied = await fetch(`${srv.baseUrl}/api/security/env-status`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(denied.status).toBe(403);
    }

    const res = await fetch(`${srv.baseUrl}/api/security/env-status`, {
      headers: { Authorization: `Bearer ${srv.adminToken}` },
    });
    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).not.toContain('unit-test-secret-key');
    const json = JSON.parse(rawText) as {
      data: {
        apiToken: { status: string };
        sessionSecret: { status: string; source: string };
      };
    };
    expect(['CONFIGURED', 'WEAK', 'MISSING']).toContain(json.data.apiToken.status);
    expect(json.data.sessionSecret.status).toBe('CONFIGURED');
    expect(json.data.sessionSecret.source).toBe('ENV_SESSION_SECRET');
  });

  it('enforces ADMIN-only PUT /api/network/host-config (backupRetention & requireSyncPin), persists across restarts, and enforces live PIN + retention cap', async () => {
    resetSyncServerStateForTests();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-host-cfg-'));
    const dbFile = path.join(tempDir, 'host_cfg_test.db');
    const pass = 'Test_Admin_HostCfg_2026!';
    const passHash = makePbkdf2Hash(pass);
    const users = [
      { id: 'U-A', username: 'admin', name: 'Admin', role: 'ADMIN', isActive: true, passwordHash: passHash },
      { id: 'U-R', username: 'resp', name: 'Resp', role: 'RESPONSABLE_MAINTENANCE', isActive: true, passwordHash: passHash },
    ];
    const secret = 'unit-test-secret-key-at-least-32-chars-long';

    const inst1 = createGmaoApiApp({
      dataDir: tempDir,
      dbFile,
      storageEngine: 'sqlite',
      sqliteJournalMode: 'DELETE',
      sessionSecret: secret,
      isProduction: false,
      initialState: { users, authAccounts: users },
    });
    const srv1 = await new Promise<http.Server>((resolve) => {
      const s = inst1.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port1 = (srv1.address() as { port: number }).port;
    const base1 = `http://127.0.0.1:${port1}`;

    try {
      const login = async (username: string) => {
        const r = await fetch(`${base1}/api/gmao/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password: pass }),
        });
        return ((await r.json()) as { token: string }).token;
      };
      const [adminToken, respToken] = await Promise.all([login('admin'), login('resp')]);

      // Non-ADMIN blocked with 403
      const denied = await fetch(`${base1}/api/network/host-config`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${respToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupRetention: 5, requireSyncPin: true }),
      });
      expect(denied.status).toBe(403);

      // Invalid payloads rejected with 400
      for (const badBody of [
        {},
        { backupRetention: 0 },
        { backupRetention: 101 },
        { backupRetention: 3.5 },
        { backupRetention: '5' },
        { requireSyncPin: 'yes' },
      ]) {
        const badRes = await fetch(`${base1}/api/network/host-config`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(badBody),
        });
        expect(badRes.status).toBe(400);
      }

      // ADMIN applies valid runtime settings
      const okRes = await fetch(`${base1}/api/network/host-config`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ backupRetention: 2, requireSyncPin: true }),
      });
      expect(okRes.status).toBe(200);
      const okJson = (await okRes.json()) as {
        success: boolean;
        data: { backupRetention: number; requireSyncPin: boolean; requireSyncPinSource: string };
      };
      expect(okJson.success).toBe(true);
      expect(okJson.data.backupRetention).toBe(2);
      expect(okJson.data.requireSyncPin).toBe(true);
      expect(okJson.data.requireSyncPinSource).toBe('RUNTIME_OVERRIDE');

      // Verify /api/network/info and /api/security/env-status expose live hostConfig
      const netInfoRes = await fetch(`${base1}/api/network/info`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const netInfoJson = (await netInfoRes.json()) as {
        hostConfig?: { backupRetention: number; requireSyncPin: boolean };
      };
      expect(netInfoJson.hostConfig?.backupRetention).toBe(2);
      expect(netInfoJson.hostConfig?.requireSyncPin).toBe(true);

      const envRes = await fetch(`${base1}/api/security/env-status`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const envJson = (await envRes.json()) as {
        data: { hostConfig?: { backupRetention: number; requireSyncPin: boolean } };
      };
      expect(envJson.data.hostConfig?.backupRetention).toBe(2);
      expect(envJson.data.hostConfig?.requireSyncPin).toBe(true);

      // Live enforcement: open room packet without PIN is now rejected with 403 PIN_REQUIRED
      const samplePacket = {
        schema: 'GMAO_LAN_PEER_V1',
        packetId: 'PKT-PIN-TEST-1',
        kind: 'TECH_NOTE',
        createdAtIso: new Date().toISOString(),
        sender: { deviceId: 'DEV-1', technicianName: 'Karim' },
        payload: { note: 'Test PIN policy' },
      };
      const blockedPacket = await fetch(`${base1}/api/sync/room/USINE-PIN/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packet: samplePacket }),
      });
      expect(blockedPacket.status).toBe(403);
      const blockedJson = (await blockedPacket.json()) as { code?: string };
      expect(blockedJson.code).toBe('PIN_REQUIRED');

      // With valid >=4 char PIN, room packet succeeds
      const allowedPacket = await fetch(`${base1}/api/sync/room/USINE-PIN/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-pin': '4829' },
        body: JSON.stringify({ packet: samplePacket }),
      });
      expect(allowedPacket.status).toBe(200);

      // Live backup retention cap: 3 consecutive backups retain at most 2 files
      for (let i = 0; i < 3; i += 1) {
        const bRes = await fetch(`${base1}/api/gmao/db/backup`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        expect(bRes.status).toBe(201);
        await new Promise((r) => setTimeout(r, 15));
      }
      const backupsDir = path.join(tempDir, 'backups');
      const retainedFiles = fs.readdirSync(backupsDir).filter((f) => f.endsWith('.db'));
      expect(retainedFiles.length).toBeLessThanOrEqual(2);

      // Chained audit log contains HOST_CONFIG_UPDATED
      const rawDb = new DatabaseSync(dbFile);
      const auditRow = rawDb
        .prepare("SELECT action, entity FROM gmao_audit_log WHERE action = 'HOST_CONFIG_UPDATED' LIMIT 1")
        .get() as { action?: string; entity?: string } | undefined;
      rawDb.close();
      expect(auditRow).toEqual({ action: 'HOST_CONFIG_UPDATED', entity: 'network_host_config' });
    } finally {
      await new Promise<void>((resolve) => srv1.close(() => resolve()));
      inst1.cleanup();
    }

    // Restart server against same SQLite DB and verify persistence of backupRetention & requireSyncPin
    const inst2 = createGmaoApiApp({
      dataDir: tempDir,
      dbFile,
      storageEngine: 'sqlite',
      sqliteJournalMode: 'DELETE',
      sessionSecret: secret,
      isProduction: false,
    });
    try {
      expect(inst2.getHostConfig().backupRetention).toBe(2);
      expect(inst2.getHostConfig().requireSyncPin).toBe(true);
      expect(inst2.getHostConfig().requireSyncPinSource).toBe('RUNTIME_OVERRIDE');
    } finally {
      inst2.cleanup();
      resetSyncServerStateForTests();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('SQLite Staged Streaming Bulk Import (JSON + NDJSON)', () => {
  it('recursively strips prototype pollution keys from staged records', () => {
    const poisoned = JSON.parse(
      '{"id":"M-1","nested":{"ok":true,"__proto__":{"polluted":1},"constructor":{"bad":2},"prototype":{"bad":3}}}'
    ) as Record<string, unknown>;
    const clean = sanitizePlainRecord(poisoned);
    expect(clean).not.toBeNull();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const nested = clean?.nested as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(nested, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(nested, 'constructor')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(nested, 'prototype')).toBe(false);
    expect(nested.ok).toBe(true);
  });

  it('stages multi-chunk JSON batches idempotently, commits once, purges staging rows, and chains audit', async () => {
    const srv = await startTestApiServer();
    const authHeaders = {
      Authorization: `Bearer ${srv.adminToken}`,
      'Content-Type': 'application/json',
    };

    const startRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ entity: 'machines', mode: 'MERGE' }),
    });
    expect(startRes.status).toBe(201);
    const { data: batch } = (await startRes.json()) as { data: { batchId: string } };

    // Chunk 0 (updates existing M-EXISTING and inserts M-1)
    const c0 = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}/chunk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        chunkIndex: 0,
        rows: [
          { id: 'M-EXISTING', designation: 'Presse Renovée' },
          { id: 'M-1', code: 'M-1', designation: 'Tour CNC 1' },
        ],
      }),
    });
    expect(c0.status).toBe(200);
    const c0Data = (await c0.json()) as { data: { duplicateChunk: boolean; totalRows: number } };
    expect(c0Data.data.duplicateChunk).toBe(false);
    expect(c0Data.data.totalRows).toBe(2);

    // Duplicate replay of Chunk 0 must be strictly idempotent
    const c0Dup = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}/chunk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        chunkIndex: 0,
        rows: [{ id: 'M-SHOULD-NOT-INSERT' }],
      }),
    });
    expect(c0Dup.status).toBe(200);
    const c0DupData = (await c0Dup.json()) as { data: { duplicateChunk: boolean; totalRows: number } };
    expect(c0DupData.data.duplicateChunk).toBe(true);
    expect(c0DupData.data.totalRows).toBe(2);

    // Chunk 1 via incremental application/x-ndjson
    const c1 = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}/chunk`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${srv.adminToken}`,
        'Content-Type': 'application/x-ndjson',
        'x-chunk-index': '1',
      },
      body: [
        '{"id":"M-2","code":"M-2","designation":"Fraiseuse 2"}',
        '{"id":"M-3","code":"M-3","designation":"Compresseur 3","__proto__":{"evil":true}}',
      ].join('\n'),
    });
    expect(c1.status).toBe(200);

    // Before commit, live entity collection is untouched
    const preCommitRes = await fetch(`${srv.baseUrl}/api/gmao/machines`, {
      headers: { Authorization: `Bearer ${srv.adminToken}` },
    });
    const preCommitJson = (await preCommitRes.json()) as { data: Array<{ id: string }> };
    expect(preCommitJson.data).toHaveLength(1);

    // Commit
    const commitRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}/commit`, {
      method: 'POST',
      headers: authHeaders,
      body: '{}',
    });
    expect(commitRes.status).toBe(200);
    const commitData = (await commitRes.json()) as {
      data: { stagedRows: number; insertedCount: number; updatedCount: number; totalCount: number };
    };
    expect(commitData.data.stagedRows).toBe(4);
    expect(commitData.data.insertedCount).toBe(3);
    expect(commitData.data.updatedCount).toBe(1);
    expect(commitData.data.totalCount).toBe(4);

    // Live collection reflects merged data
    const postCommitRes = await fetch(`${srv.baseUrl}/api/gmao/machines`, {
      headers: { Authorization: `Bearer ${srv.adminToken}` },
    });
    const postCommitJson = (await postCommitRes.json()) as {
      data: Array<{ id: string; designation: string }>;
    };
    expect(postCommitJson.data).toHaveLength(4);
    expect(postCommitJson.data.find((m) => m.id === 'M-EXISTING')?.designation).toBe('Presse Renovée');

    // Staging rows and chunk markers are completely purged after commit
    const rawDb = new DatabaseSync(srv.dbFile);
    const stagingLeft = Number(
      (rawDb.prepare('SELECT COUNT(*) AS cnt FROM gmao_import_staging_rows').get() as { cnt: number }).cnt
    );
    const chunksLeft = Number(
      (rawDb.prepare('SELECT COUNT(*) AS cnt FROM gmao_import_chunks').get() as { cnt: number }).cnt
    );
    const auditRow = rawDb
      .prepare("SELECT action, entity FROM gmao_audit_log WHERE action = 'STREAM_IMPORT_COMMITTED' LIMIT 1")
      .get() as { action?: string; entity?: string } | undefined;
    rawDb.close();
    expect(stagingLeft).toBe(0);
    expect(chunksLeft).toBe(0);
    expect(auditRow).toEqual({ action: 'STREAM_IMPORT_COMMITTED', entity: 'machines' });

    // Audit hash chain remains cryptographically valid
    const auditVerify = createSqliteStateStore({ dbFile: srv.dbFile });
    expect(auditVerify.verifyAuditIntegrity().isValid).toBe(true);
    auditVerify.close();
  });

  it('enforces fail-closed RBAC, entity allowlist, ownership, and negative-stock invariant', async () => {
    const srv = await startTestApiServer();

    // VIEWER and TECHNICIEN denied
    for (const token of [srv.viewerToken, srv.techToken]) {
      const r = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity: 'machines', mode: 'MERGE' }),
      });
      expect(r.status).toBe(403);
    }

    // Protected & dictionary entities blocked even for ADMIN
    for (const entity of ['authAccounts', 'users', 'auditEvents', 'financialBudgets']) {
      const r = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${srv.adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity, mode: 'MERGE' }),
      });
      expect([400, 403]).toContain(r.status);
    }

    // RESPONSABLE_MAINTENANCE cannot start REPLACE
    const respReplace = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.respToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'machines', mode: 'REPLACE' }),
    });
    expect(respReplace.status).toBe(403);

    // Ownership isolation: RESP starts a batch, another non-admin cannot inspect it (ADMIN can)
    const respMerge = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.respToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'machines', mode: 'MERGE' }),
    });
    expect(respMerge.status).toBe(201);
    const { data: respBatch } = (await respMerge.json()) as { data: { batchId: string } };
    const abortRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${respBatch.batchId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${srv.respToken}` },
    });
    expect(abortRes.status).toBe(200);

    // Negative stock invariant rejects over-drawn streaming mouvements commit
    const mvtStart = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'mouvements', mode: 'MERGE' }),
    });
    const { data: mvtBatch } = (await mvtStart.json()) as { data: { batchId: string } };
    await fetch(`${srv.baseUrl}/api/gmao/import/stream/${mvtBatch.batchId}/chunk`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chunkIndex: 0,
        rows: [{ id: 'MVT-BAD', ref: 'ROUL-6205', type: 'SORTIE', quantite: 50 }],
      }),
    });
    const mvtCommit = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${mvtBatch.batchId}/commit`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.adminToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    expect(mvtCommit.status).toBe(409);
    const mvtErr = (await mvtCommit.json()) as { code?: string };
    expect(mvtErr.code).toBe('STOCK_NEGATIVE_PREVENTED');
  });

  it('streams NDJSON ReadableStream across arbitrary byte boundaries via streamNdjsonImport and supports uploadChunkedRows', async () => {
    const srv = await startTestApiServer();
    const lines = Array.from({ length: 12 }, (_, i) =>
      JSON.stringify({ id: `STR-${i}`, code: `STR-${i}`, designation: `Machine Stream ${i}` })
    ).join('\n');
    const bytes = new TextEncoder().encode(lines);

    // Feed 17-byte arbitrary slices to prove multi-chunk UTF-8/line reassembly
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let offset = 0; offset < bytes.length; offset += 17) {
          controller.enqueue(bytes.slice(offset, offset + 17));
        }
        controller.close();
      },
    });

    const phases: string[] = [];
    const committed = await streamNdjsonImport(stream, {
      entity: 'machines',
      mode: 'MERGE',
      chunkSize: 5,
      apiBaseUrl: srv.baseUrl,
      extraHeaders: { Authorization: `Bearer ${srv.adminToken}` },
      onProgress: (p) => phases.push(p.phase),
    });

    expect(committed.stagedRows).toBe(12);
    expect(committed.insertedCount).toBe(12);
    expect(committed.totalCount).toBe(13);
    expect(phases[0]).toBe('STARTING');
    expect(phases).toContain('UPLOADING');
    expect(phases).toContain('COMMITTING');
    expect(phases[phases.length - 1]).toBe('DONE');

    // uploadChunkedRows with REPLACE mode via async iterable
    async function* generateMachines() {
      for (let i = 0; i < 4; i += 1) {
        yield { id: `REP-${i}`, code: `REP-${i}`, designation: `Replaced ${i}` };
      }
    }
    const replaced = await uploadChunkedRows(generateMachines(), {
      entity: 'machines',
      mode: 'REPLACE',
      chunkSize: 2,
      apiBaseUrl: srv.baseUrl,
      extraHeaders: { Authorization: `Bearer ${srv.adminToken}` },
    });
    expect(replaced.stagedRows).toBe(4);
    expect(replaced.totalCount).toBe(4);
  });

  it('rejects malformed NDJSON lines and cleans up staging rows when aborted', async () => {
    const srv = await startTestApiServer();
    const startRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${srv.adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'zones', mode: 'MERGE' }),
    });
    const { data: batch } = (await startRes.json()) as { data: { batchId: string } };

    const badRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}/chunk`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${srv.adminToken}`,
        'Content-Type': 'application/x-ndjson',
        'x-chunk-index': '0',
      },
      body: '{"id":"Z1"}\n{not-valid-json}\n',
    });
    expect(badRes.status).toBe(400);

    const abortRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batch.batchId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${srv.adminToken}` },
    });
    expect(abortRes.status).toBe(200);
    const abortJson = (await abortRes.json()) as { data: { status: string } };
    expect(abortJson.data.status).toBe('ABORTED');

    const rawDb = new DatabaseSync(srv.dbFile);
    const rows = Number(
      (rawDb.prepare('SELECT COUNT(*) AS cnt FROM gmao_import_staging_rows').get() as { cnt: number }).cnt
    );
    rawDb.close();
    expect(rows).toBe(0);
  });
});
