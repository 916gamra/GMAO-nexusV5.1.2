// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { DatabaseSync } from 'node:sqlite';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';
import { createServerSessionStore } from '../../core/security/serverSessionStore';
import {
  attachSoloSyncRoutes,
  isAuthorizedSyncOrigin,
  resetSyncServerStateForTests,
} from '../../../solo-field-ledger/syncServerCore';
import { serverSyncService } from '../../services/serverSyncService';
import { storageService } from '../../utils/storageService';

function makePbkdf2Hash(plainPassword: string): string {
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(plainPassword, saltHex, 1000, 32);
  return `pbkdf2:v1:${saltHex}:1000:${hashHex}`;
}

function sendHttpRequest(params: {
  port: number;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
  rawBody?: string;
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; json: any; raw: string }> {
  return new Promise((resolve, reject) => {
    const bodyStr =
      params.rawBody !== undefined
        ? params.rawBody
        : params.body !== undefined
          ? JSON.stringify(params.body)
          : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: params.port,
        path: params.path,
        method: params.method,
        headers: {
          ...(bodyStr !== undefined
            ? {
                'Content-Type': 'application/json',
                'Content-Length': String(Buffer.byteLength(bodyStr)),
              }
            : {}),
          ...(params.headers || {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf-8');
          let json: any = null;
          try {
            json = raw ? JSON.parse(raw) : null;
          } catch {
            json = null;
          }
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            json,
            raw,
          });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

describe('Phase E — Deep LAN Security, Auth/RBAC, SQLite Backup & Sync Hardening (E-01..E-10)', () => {
  const tempDirs: string[] = [];
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let port = 0;

  const ADMIN_PASS = 'Admin_PhaseE_2026!';
  const SUP_PASS = 'Sup_PhaseE_2026!';
  const TECH_PASS = 'Tech_PhaseE_2026!';
  const TEST_SECRET = 'nexus-gmao-phase-e-hardening-secret-0123456789abcdef';

  const makeTempDir = (prefix: string): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  const makeSeededState = () => ({
    users: [
      {
        id: 'USR-ADMIN',
        username: 'admin',
        nom: 'Directeur Usine',
        role: 'ADMIN',
        passwordHash: makePbkdf2Hash(ADMIN_PASS),
        is_active: true,
      },
      {
        id: 'USR-SUP',
        username: 'superviseur',
        nom: 'Chef Maintenance',
        role: 'RESPONSABLE_MAINTENANCE',
        passwordHash: makePbkdf2Hash(SUP_PASS),
        is_active: true,
      },
    ],
    technicians: [
      {
        id: 'TECH-01',
        id_technician: 'TECH-01',
        username: 'tech_karim',
        nom: 'Karim Terrain',
        role: 'TECHNICIEN',
        passwordHash: makePbkdf2Hash(TECH_PASS),
        is_active: true,
      },
    ],
    authAccounts: [
      {
        id: 'ACC-ADMIN',
        username: 'admin',
        role: 'ADMIN',
        personnelId: 'USR-ADMIN',
        passwordHash: makePbkdf2Hash(ADMIN_PASS),
        is_active: true,
      },
    ],
    machines: [
      {
        id: 'MCH-01',
        designation: 'Presse Hydraulique 01',
        status: 'ACTIVE',
      },
    ],
    rawStock: [
      {
        id: 'STK-01',
        ref: 'PDR-01',
        designation: 'Roulement SKF 6205',
        stockInitial: 10,
      },
    ],
    stock: [
      {
        id: 'STK-01',
        ref: 'PDR-01',
        designation: 'Roulement SKF 6205',
        stockInitial: 10,
      },
    ],
    mouvements: [],
    correctiveInterventions: [],
    preventiveExecutions: [],
    sortieDemands: [],
    auditEvents: [
      {
        id: 'AUD-IMMUTABLE-01',
        ts: '2026-12-27T10:00:00.000Z',
        actionType: 'STOCK_ADJUSTED',
        entityType: 'STOCK',
        entityId: 'PDR-01',
      },
    ],
  });

  const startInstance = async (opts?: {
    dataDir?: string;
    initialState?: Record<string, any>;
    backupRetention?: number;
  }) => {
    const dir = opts?.dataDir ?? makeTempDir('gmao-phase-e-');
    const instance = createGmaoApiApp({
      dataDir: dir,
      port: 0,
      isProduction: false,
      sessionSecret: TEST_SECRET,
      initialState: opts?.initialState ?? makeSeededState(),
      backupRetention: opts?.backupRetention ?? 2,
    });
    cleanupApp = instance.cleanup;
    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
    return { instance, dir };
  };

  const stopInstance = async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (cleanupApp) {
      cleanupApp();
      cleanupApp = null;
    }
  };

  const loginAs = async (identifier: string, password: string): Promise<string> => {
    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
      body: { identifier, password },
    });
    expect(res.status).toBe(200);
    return String(res.json.token);
  };

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetSyncServerStateForTests();
    delete process.env.GMAO_TRUST_PROXY;
    await stopInstance();
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('E-01: blocks trailing-slash RBAC and session bypasses on sensitive endpoints', async () => {
    await startInstance();
    const techToken = await loginAs('TECH-01', TECH_PASS);
    const adminToken = await loginAs('USR-ADMIN', ADMIN_PASS);

    // Unauthenticated client with x-gmao-client-origin cannot bypass via trailing slash
    for (const sensitivePath of [
      '/api/gmao/authAccounts/',
      '/api/gmao/users/',
      '/api/gmao/audit/',
      '/api/gmao/auditEvents/',
      '/api/gmao/db/info/',
      '/api/gmao/field-ledger/envelopes/',
    ]) {
      const unauth = await sendHttpRequest({
        port,
        method: 'GET',
        path: sensitivePath,
        headers: { 'x-gmao-client-origin': 'gmao-web-client' },
      });
      expect(unauth.status, `Unauth ${sensitivePath}`).toBe(403);
    }

    // Verified TECHNICIEN cannot read ADMIN/SUPERVISOR endpoints via trailing slash
    for (const forbiddenForTech of [
      '/api/gmao/authAccounts/',
      '/api/gmao/audit/',
      '/api/gmao/auditEvents/',
      '/api/gmao/db/info/',
      '/api/gmao/field-ledger/envelopes/',
    ]) {
      const techRes = await sendHttpRequest({
        port,
        method: 'GET',
        path: forbiddenForTech,
        headers: { Authorization: `Bearer ${techToken}` },
      });
      expect(techRes.status, `Tech ${forbiddenForTech}`).toBe(403);
    }

    // Verified ADMIN succeeds even with trailing slash
    const adminAuthAccounts = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/authAccounts/',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminAuthAccounts.status).toBe(200);
  });

  it('E-02: blocks ticketless unauthenticated SSE stream subscriptions and enforces single-use tickets', async () => {
    await startInstance();
    const adminToken = await loginAs('USR-ADMIN', ADMIN_PASS);

    // Ticketless unauthenticated client with only client-origin header must be rejected
    const unauthEvents = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/events',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
    });
    expect(unauthEvents.status).toBe(403);
    expect(unauthEvents.json?.code).toBe('SERVER_SESSION_REQUIRED');

    const unauthEventsSlash = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/events/',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
    });
    expect(unauthEventsSlash.status).toBe(403);

    // Authenticated session obtains a single-use ticket and connects once
    const ticketRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/events/ticket',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(ticketRes.status).toBe(200);
    const ticket = String(ticketRes.json?.ticket || '');
    expect(ticket.length).toBeGreaterThan(10);

    // First SSE connection with valid ticket succeeds (200 text/event-stream)
    const sseResult = await new Promise<{ status: number; contentType: string }>((resolve, reject) => {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: `/api/gmao/events?ticket=${encodeURIComponent(ticket)}`,
          method: 'GET',
        },
        (res) => {
          const status = res.statusCode || 0;
          const contentType = String(res.headers['content-type'] || '');
          res.destroy();
          resolve({ status, contentType });
        }
      );
      req.on('error', reject);
      req.end();
    });
    expect(sseResult.status).toBe(200);
    expect(sseResult.contentType).toContain('text/event-stream');

    // Replaying consumed ticket is rejected with 401 SSE_TICKET_INVALID
    const replayRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: `/api/gmao/events?ticket=${encodeURIComponent(ticket)}`,
    });
    expect(replayRes.status).toBe(401);
    expect(replayRes.json?.code).toBe('SSE_TICKET_INVALID');
  });

  it('E-03: clamps Maker-Checker self-approval across status aliases and mixed case on single and bulk routes', async () => {
    const { instance } = await startInstance();
    const techToken = await loginAs('TECH-01', TECH_PASS);

    const aliasPayloads = [
      { id: 'BT-ALIAS-1', statut: 'CLOSED', action_fermee: 'OUI' },
      { id: 'BT-ALIAS-2', statut: 'CLÔTURÉ', action_fermee: 'OUI' },
      { id: 'BT-ALIAS-3', statut: 'ferme', status: 'FERME' },
      { id: 'BT-ALIAS-4', statut: 'EN_COURS', validation_status: 'approved', stock_deducted: true },
    ];

    for (const payload of aliasPayloads) {
      const res = await sendHttpRequest({
        port,
        method: 'POST',
        path: '/api/gmao/correctiveInterventions',
        headers: { Authorization: `Bearer ${techToken}` },
        body: payload,
      });
      expect(res.status).toBe(201);
      expect(res.json.data.validation_status).toBe('PENDING_VALIDATION');
      expect(res.json.data.stock_deducted).toBe(false);
      expect(res.json.data.statut).toBe('EN_COURS');
    }

    // Also verify bulk /api/gmao/state clamps aliases on correctiveInterventions & preventiveExecutions
    const bulkRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        merge: true,
        correctiveInterventions: [
          { id: 'BT-BULK-ALIAS', statut: 'Terminé', action_fermee: 'OUI', validation_status: 'Approved' },
        ],
        preventiveExecutions: [
          { id: 'PM-BULK-ALIAS', validation_status: 'approved', stock_deducted: true },
        ],
      },
    });
    expect(bulkRes.status).toBe(200);

    const savedBt = instance.dbState.correctiveInterventions.find((x: any) => x.id === 'BT-BULK-ALIAS');
    expect(savedBt?.statut).toBe('EN_COURS');
    expect(savedBt?.action_fermee).toBe('NON');
    expect(savedBt?.validation_status).toBe('PENDING_VALIDATION');
    expect(savedBt?.stock_deducted).toBe(false);

    const savedPm = instance.dbState.preventiveExecutions.find((x: any) => x.id === 'PM-BULK-ALIAS');
    expect(savedPm?.validation_status).toBe('PENDING_VALIDATION');
    expect(savedPm?.stock_deducted).toBe(false);
  });

  it('E-04: filters deletedIdsByEntity by role RBAC and protects append-only auditEvents from deletion', async () => {
    const { instance } = await startInstance();
    const techToken = await loginAs('TECH-01', TECH_PASS);
    const supToken = await loginAs('USR-SUP', SUP_PASS);
    const adminToken = await loginAs('USR-ADMIN', ADMIN_PASS);

    // TECHNICIEN tries to delete protected machines, users, and auditEvents via deletedIdsByEntity
    const techBulk = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        merge: true,
        machines: [],
        users: [],
        auditEvents: [],
        deletedIdsByEntity: {
          machines: ['MCH-01'],
          users: ['USR-ADMIN'],
          auditEvents: ['AUD-IMMUTABLE-01'],
        },
      },
    });
    expect(techBulk.status).toBe(200);
    expect(instance.dbState.machines.some((m: any) => m.id === 'MCH-01')).toBe(true);
    expect(instance.dbState.users.some((u: any) => u.id === 'USR-ADMIN')).toBe(true);
    expect(instance.dbState.auditEvents.some((a: any) => a.id === 'AUD-IMMUTABLE-01')).toBe(true);

    // RESPONSABLE_MAINTENANCE & ADMIN (non-replaceAll) cannot delete append-only auditEvents
    const supBulk = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: { Authorization: `Bearer ${supToken}` },
      body: {
        merge: true,
        auditEvents: [],
        deletedIdsByEntity: { auditEvents: ['AUD-IMMUTABLE-01'] },
      },
    });
    expect(supBulk.status).toBe(200);
    expect(instance.dbState.auditEvents.some((a: any) => a.id === 'AUD-IMMUTABLE-01')).toBe(true);

    const adminBulk = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        merge: true,
        auditEvents: [],
        deletedIdsByEntity: { auditEvents: ['AUD-IMMUTABLE-01'] },
      },
    });
    expect(adminBulk.status).toBe(200);
    expect(instance.dbState.auditEvents.some((a: any) => a.id === 'AUD-IMMUTABLE-01')).toBe(true);
  });

  it('E-05: refuses matching missing fields against "undefined" and sanitizes prototype pollution keys on dictionary routes', async () => {
    const { instance } = await startInstance();
    const adminToken = await loginAs('USR-ADMIN', ADMIN_PASS);

    // MCH-01 has `id: 'MCH-01'` but no `code` and no `ref` -> DELETE /machines/undefined MUST return 404
    const delUndef = await sendHttpRequest({
      port,
      method: 'DELETE',
      path: '/api/gmao/machines/undefined',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(delUndef.status).toBe(404);
    expect(instance.dbState.machines).toHaveLength(1);
    expect(instance.dbState.machines[0].id).toBe('MCH-01');

    // Prototype pollution attempt on dictionary entity `financialBudgets`
    const dictRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/financialBudgets',
      headers: { Authorization: `Bearer ${adminToken}` },
      rawBody: '{"fiscalYear":2026,"__proto__":{"pollutedPhaseE":true},"constructor":"bad"}',
    });
    expect(dictRes.status).toBe(201);
    expect(({} as Record<string, unknown>).pollutedPhaseE).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(instance.dbState.financialBudgets, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(instance.dbState.financialBudgets, 'constructor')).toBe(false);
    expect((instance.dbState.financialBudgets as Record<string, unknown>).fiscalYear).toBe(2026);
  });

  it('E-06: resets loginThrottleMap failure counter after resetAt window expires', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
    vi.setSystemTime(new Date('2026-12-28T10:00:00.000Z'));

    await startInstance();

    // 10 failed login attempts trigger the 15-minute lockout
    for (let i = 0; i < 10; i++) {
      const res = await sendHttpRequest({
        port,
        method: 'POST',
        path: '/api/gmao/auth/login',
        headers: { 'x-gmao-client-origin': 'gmao-web-client' },
        body: { identifier: 'USR-ADMIN', password: 'WrongPassword123!' },
      });
      expect(res.status).toBe(401);
    }

    // 11th attempt during active lock returns 429
    const lockedRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
      body: { identifier: 'USR-ADMIN', password: 'WrongPassword123!' },
    });
    expect(lockedRes.status).toBe(429);

    // Advance system clock past the 15-minute lockout + resetAt window
    vi.setSystemTime(new Date('2026-12-28T10:16:00.000Z'));

    // First typo after expiry must NOT re-lock immediately (returns 401, and a second typo also returns 401)
    const afterExpiry1 = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
      body: { identifier: 'USR-ADMIN', password: 'WrongPassword123!' },
    });
    expect(afterExpiry1.status).toBe(401);

    const afterExpiry2 = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
      body: { identifier: 'USR-ADMIN', password: 'WrongPassword123!' },
    });
    expect(afterExpiry2.status).toBe(401);
  });

  it('E-07: handles concurrent persistSync and persistAsync in serverSessionStore without temp-file races', async () => {
    const dir = makeTempDir('gmao-sess-store-');
    const store = createServerSessionStore({ dataDir: dir });
    const futureExp = Math.floor(Date.now() / 1000) + 3600;

    // Interleave concurrent async & sync revocations
    const asyncTasks: Promise<void>[] = [];
    for (let i = 0; i < 8; i++) {
      store.revokeSession(`sid-sync-${i}`, futureExp, { actorId: 'USR-ADMIN' });
      asyncTasks.push(store.persistAsync());
      if (i % 2 === 0) {
        store.persistSync();
      }
    }
    await Promise.all(asyncTasks);

    // No orphan .tmp files left behind
    const files = fs.readdirSync(dir);
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
    expect(files).toContain('gmao_revoked_sessions.json');

    // Fresh store instance reloads all revoked sessions cleanly
    const reloaded = createServerSessionStore({ dataDir: dir });
    for (let i = 0; i < 8; i++) {
      expect(reloaded.revokedSessionIds.has(`sid-sync-${i}`)).toBe(true);
    }
  });

  it('E-08: verifies SQLite hot backup via PRAGMA quick_check and retains valid snapshots', async () => {
    const { dir } = await startInstance({ backupRetention: 2 });
    const adminToken = await loginAs('USR-ADMIN', ADMIN_PASS);

    const b1 = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/db/backup',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(b1.status).toBe(201);
    const backupPath = String(b1.json?.data?.backupFile || '');
    expect(fs.existsSync(backupPath)).toBe(true);
    expect(b1.json.data.sizeBytes).toBeGreaterThan(0);

    // Independently confirm the backup DB passes PRAGMA quick_check
    const checkDb = new DatabaseSync(backupPath, { readOnly: true });
    try {
      const row = checkDb.prepare('PRAGMA quick_check(1);').get() as Record<string, unknown>;
      expect(String(Object.values(row)[0]).toLowerCase()).toBe('ok');
    } finally {
      checkDb.close();
    }
    expect(fs.existsSync(path.join(dir, 'backups'))).toBe(true);
  });

  it('E-09: ignores spoofed X-Forwarded-For and X-Forwarded-Host on solo sync server unless GMAO_TRUST_PROXY=true', async () => {
    // 1. Spoofed X-Forwarded-Host must NOT authorize an external origin when GMAO_TRUST_PROXY is unset
    const spoofedReq = {
      headers: {
        origin: 'https://evil.example',
        host: '127.0.0.1:3000',
        'x-forwarded-host': 'evil.example',
      },
    } as unknown as http.IncomingMessage;
    expect(isAuthorizedSyncOrigin(spoofedReq)).toBe(false);

    // 2. Spoofed rotating X-Forwarded-For must NOT bypass PIN lockout on syncServerCore
    const app = express();
    app.use(express.json());
    attachSoloSyncRoutes(app, 0);
    const syncSrv = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const syncPort = (syncSrv.address() as AddressInfo).port;
      const seedRes = await sendHttpRequest({
        port: syncPort,
        method: 'POST',
        path: '/api/sync/room/USINE99/packet',
        headers: { 'x-sync-pin': '7391' },
        body: {
          packet: {
            schema: 'GMAO_LAN_PEER_V1',
            kind: 'TECH_ALERT',
            packetId: 'pkt-seed-e09',
            title: 'Seed',
            message: 'Init room',
          },
        },
      });
      expect(seedRes.status).toBe(200);

      for (let i = 0; i < 4; i++) {
        const failRes = await sendHttpRequest({
          port: syncPort,
          method: 'GET',
          path: '/api/sync/room/USINE99/state',
          headers: {
            'x-sync-pin': `111${i}`,
            'x-forwarded-for': `203.0.113.${i + 1}`,
          },
        });
        expect(failRes.status).toBe(403);
      }

      // 5th attempt with a brand-new spoofed X-Forwarded-For MUST still lock out (429)
      const fifthRes = await sendHttpRequest({
        port: syncPort,
        method: 'GET',
        path: '/api/sync/room/USINE99/state',
        headers: {
          'x-sync-pin': '1119',
          'x-forwarded-for': '203.0.113.99',
        },
      });
      expect(fifthRes.status).toBe(429);
      expect(fifthRes.json?.code).toBe('RATE_LIMITED');
    } finally {
      await new Promise<void>((resolve) => syncSrv.close(() => resolve()));
    }
  });

  it('E-10: serverSyncService.pushToServer surfaces 409 STOCK_NEGATIVE_PREVENTED as error rather than bogus SERVER_NEWER conflict', async () => {
    const originalFetch = global.fetch;
    try {
      vi.spyOn(storageService, 'getItem').mockImplementation((key: string) => {
        if (key === 'gmao_active_user') {
          return { id: 'USR-ADMIN', nom: 'Admin', role: 'ADMIN' };
        }
        return null;
      });
      vi.spyOn(storageService, 'setItem').mockImplementation(() => true);
      vi.spyOn(storageService, 'removeItem').mockImplementation(() => true);

      const stockErrMessage = 'Stock négatif interdit pour PDR-01.';
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({
          success: false,
          error: 'Conflict',
          code: 'STOCK_NEGATIVE_PREVENTED',
          message: stockErrMessage,
          violations: [{ ref: 'PDR-01', availableBefore: 2, projectedBalance: -3, deficit: 3 }],
          version: 5,
        }),
      }) as any;

      serverSyncService.clearUnresolvedConflict();
      const res = await serverSyncService.pushToServer({
        force: true,
        skipOfflineQueue: true,
        customState: {
          rawStock: [{ ref: 'PDR-01', stockInitial: 2 }],
          mouvements: [{ id: 'MVT-BAD', ref: 'PDR-01', type: 'SORTIE', quantite: 5 }],
        },
      });

      expect(res.success).toBe(false);
      expect(res.conflict).toBeUndefined();
      expect(res.error).toBe(stockErrMessage);
      const opStatus = serverSyncService.getOperationalSyncStatus();
      expect(opStatus.hasUnresolvedConflict).toBe(false);
      expect(opStatus.lastSyncStatus).toBe('ERROR');
      expect(opStatus.lastSyncError).toBe(stockErrMessage);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
