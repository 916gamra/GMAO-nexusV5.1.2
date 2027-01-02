// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';
import type { FieldLedgerReturnPayloadV1 } from '../../core/workspace/soloFieldLedgerBridge';

const ADMIN_PASS = 'Admin_G9_Lan_2027!';
const TECH_PASS = 'Tech_G9_Lan_2027!';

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
}): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const bodyStr = params.body !== undefined ? JSON.stringify(params.body) : undefined;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: params.port,
        path: params.path,
        method: params.method,
        headers: {
          'x-gmao-client-origin': 'gmao-web-client',
          ...(bodyStr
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
          resolve({ status: res.statusCode || 0, json });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

describe('G9 — LAN Host & Field Ledger Production Readiness (Real SQLite + Express HTTP)', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let port = 0;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = null;
    }
    if (cleanupApp) {
      cleanupApp();
      cleanupApp = null;
    }
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = '';
    }
  });

  it('enforces 403 ACTOR_ARCHIVED on login/refresh, 400 envelope limits, idempotent envelope replay, and approved BT immutability', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-g9-lan-'));
    const secret = 'nexus-gmao-g9-lan-readiness-secret-0123456789abcdef';
    const initialState = {
      users: [
        {
          id: 'USR-ADMIN-G9',
          username: 'admin_g9',
          nom: 'Admin Usine',
          role: 'ADMIN',
          passwordHash: makePbkdf2Hash(ADMIN_PASS),
          is_active: true,
        },
      ],
      technicians: [
        {
          id: 'TECH-ACT-G9',
          id_technician: 'TECH-ACT-G9',
          username: 'tech_act_g9',
          nom: 'Karim Actif',
          role: 'TECHNICIEN',
          passwordHash: makePbkdf2Hash(TECH_PASS),
          is_active: true,
        },
        {
          id: 'TECH-ARC-G9',
          id_technician: 'TECH-ARC-G9',
          username: 'tech_arc_g9',
          nom: 'Omar Archive',
          role: 'TECHNICIEN',
          passwordHash: makePbkdf2Hash(TECH_PASS),
          is_active: false,
          statut: 'ARCHIVE',
        },
      ],
      zones: [{ id: 'Z-01', id_zone: 'Z-01', libelle: 'Atelier 1' }],
      machines: [
        {
          id: 'MCH-01',
          id_machine_registered: 'MCH-01',
          code_machine: 'MCH-01',
          designation: 'Presse 01',
          id_zone_default: 'Z-01',
          compteur_actuel: 500,
          status: 'ACTIVE',
        },
      ],
      rawStock: [
        { ref: 'PDR-01', designation: 'Courroie', stockInitial: 10, seuil: 2, prixUnitaire: 40 },
      ],
      mouvements: [],
      correctiveInterventions: [
        {
          id: 'BT-IMMUT-G9',
          num_bt: 'BT-IMMUT-G9',
          code_machine: 'MCH-01',
          statut: 'CLOTURE',
          action_fermee: 'OUI',
          validation_status: 'APPROVED',
          stock_deducted: true,
          action_realisee: 'Action validée définitivement',
        },
      ],
      preventiveTasks: [],
      preventiveExecutions: [],
      sortieDemands: [],
    };

    const instance = createGmaoApiApp({
      dataDir: tempDir,
      port: 0,
      isProduction: false,
      sessionSecret: secret,
      initialState,
    });
    cleanupApp = instance.cleanup;

    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });

    // 1) Archived technician denied on /auth/login with 403 ACTOR_ARCHIVED
    const archivedLogin = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username: 'tech_arc_g9', password: TECH_PASS },
    });
    expect(archivedLogin.status).toBe(403);
    expect(archivedLogin.json?.code).toBe('ACTOR_ARCHIVED');

    // 2) Active technician logs in and obtains signed server session token
    const activeLogin = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username: 'tech_act_g9', password: TECH_PASS },
    });
    expect(activeLogin.status).toBe(200);
    const techToken = activeLogin.json?.token;
    expect(typeof techToken).toBe('string');

    // 3) Envelope exceeding array limit returns 400 FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED
    const oversizedRecords = Array.from({ length: 501 }, (_, idx) => ({
      id: `REC-${idx}`,
      type: 'corrective',
      machineId: 'MCH-01',
      title: 'Overflow',
      date: '2027-01-02',
    }));
    const oversizedRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        exportedAt: new Date().toISOString(),
        source: 'FIELD_LEDGER',
        envelopeId: 'ENV-OVERFLOW-G9',
        operator: { fullName: 'Karim Actif', employeeId: 'TECH-ACT-G9', role: 'TECHNICIEN' },
        zones: [],
        machines: [],
        records: oversizedRecords,
        stockMovements: [],
      },
    });
    expect(oversizedRes.status).toBe(400);
    expect(oversizedRes.json?.code).toBe('FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED');

    // 4) Valid field return: approved BT stays immutable, new BT clamped to PENDING_VALIDATION, replay is idempotent
    const validPayload: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      exportedAt: new Date().toISOString(),
      source: 'FIELD_LEDGER',
      envelopeId: 'ENV-IDEMPOTENT-G9',
      operator: { fullName: 'Karim Actif', employeeId: 'TECH-ACT-G9', role: 'TECHNICIEN' },
      zones: [],
      machines: [],
      records: [
        {
          id: 'BT-IMMUT-G9',
          refNumber: 'BT-IMMUT-G9',
          type: 'corrective',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          title: 'Tentative écrasement illégal',
          actions: 'Hack',
          status: 'En cours',
          date: '2027-01-02',
          technician: 'Karim Actif',
        } as any,
        {
          id: 'BT-NEW-FIELD-G9',
          refNumber: 'BT-NEW-FIELD-G9',
          type: 'corrective',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          title: 'Nouvelle anomalie terrain',
          actions: 'Remplacement capteur',
          status: 'Opérationnel',
          date: '2027-01-02',
          technician: 'Karim Actif',
        } as any,
      ],
      stockMovements: [],
    };

    const firstReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: validPayload,
    });
    expect(firstReturn.status).toBe(201);
    expect(firstReturn.json?.alreadyIngested).toBeFalsy();

    const secondReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: validPayload,
    });
    expect(secondReturn.status).toBe(200);
    expect(secondReturn.json?.alreadyIngested).toBe(true);
    expect(secondReturn.json?.duplicate).toBe(true);

    // Verify approved BT was NOT overwritten & new BT clamped to PENDING_VALIDATION
    const adminLogin = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username: 'admin_g9', password: ADMIN_PASS },
    });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.json?.token;

    const btsRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/correctiveInterventions',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(btsRes.status).toBe(200);
    const btsList = Array.isArray(btsRes.json?.data) ? btsRes.json.data : btsRes.json;
    const approvedBt = btsList.find((b: any) => b.id === 'BT-IMMUT-G9');
    const newFieldBt = btsList.find(
      (b: any) => b.num_bt === 'BT-NEW-FIELD-G9' || b.id === 'BT-NEW-FIELD-G9'
    );
    expect(approvedBt?.action_realisee).toBe('Action validée définitivement');
    expect(approvedBt?.validation_status).toBe('APPROVED');
    expect(newFieldBt?.validation_status).toBe('PENDING_VALIDATION');
    expect(newFieldBt?.stock_deducted).toBe(false);

    // 5) Admin archives TECH-ACT-G9 mid-session -> tech's /auth/refresh and /field-ledger/return are immediately denied with 403 ACTOR_ARCHIVED
    const archiveRes = await sendHttpRequest({
      port,
      method: 'PUT',
      path: '/api/gmao/technicians/TECH-ACT-G9',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: {
        id: 'TECH-ACT-G9',
        id_technician: 'TECH-ACT-G9',
        username: 'tech_act_g9',
        nom: 'Karim Actif',
        role: 'TECHNICIEN',
        is_active: false,
        statut: 'ARCHIVE',
      },
    });
    expect(archiveRes.status).toBe(200);

    const archivedReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: { ...validPayload, envelopeId: 'ENV-AFTER-ARCHIVE-G9' },
    });
    expect(archivedReturn.status).toBe(403);
    expect(archivedReturn.json?.code).toBe('ACTOR_ARCHIVED');

    const revokedRefresh = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/refresh',
      body: { token: techToken },
    });
    expect(revokedRefresh.status).toBe(403);
    expect(revokedRefresh.json?.code).toBe('ACTOR_ARCHIVED');

    // Once /auth/refresh revoked the session ID, any replay of the token is rejected as SERVER_SESSION_INVALID
    const postRevokeReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: { ...validPayload, envelopeId: 'ENV-POST-REVOKE-G9' },
    });
    expect(postRevokeReturn.status).toBe(403);
    expect(postRevokeReturn.json?.code).toBe('SERVER_SESSION_INVALID');

    // 6) G9-M1: Non-session request bearing archived actor identity headers ALSO returns 403 with canonical code: 'ACTOR_ARCHIVED'
    const nonSessionArchivedRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/machines',
      headers: {
        'x-gmao-actor-id': 'TECH-ARC-G9',
        'x-gmao-actor': 'Omar Archive',
        'x-gmao-role': 'TECHNICIEN',
      },
    });
    expect(nonSessionArchivedRes.status).toBe(403);
    expect(nonSessionArchivedRes.json?.code).toBe('ACTOR_ARCHIVED');
  });
});
