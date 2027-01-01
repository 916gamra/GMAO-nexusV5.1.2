// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';
import type { FieldLedgerReturnPayloadV1 } from '../../core/workspace/soloFieldLedgerBridge';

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

describe('G6 — Field Ledger LAN Return Hardening (Immutability, RBAC Meters, Archived Actor, SoD Attribution)', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let port = 0;

  const TECH_PASS = 'Tech_G6_Field_2026!';
  const STORE_PASS = 'Store_G6_Field_2026!';
  const COORD_PASS = 'Coord_G6_Field_2026!';
  const TEST_SECRET = 'nexus-gmao-g6-field-ledger-hardening-secret-0123456789';

  const makeInitialState = () => ({
    users: [
      {
        id: 'USR-COORD',
        username: 'coord_g6',
        nom: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
        passwordHash: makePbkdf2Hash(COORD_PASS),
        is_active: true,
      },
      {
        id: 'USR-STORE',
        username: 'magasinier_g6',
        nom: 'Hassan Magasinier',
        role: 'RESPONSABLE_MAGASIN',
        passwordHash: makePbkdf2Hash(STORE_PASS),
        is_active: true,
      },
    ],
    technicians: [
      {
        id: 'TECH-01',
        id_technician: 'TECH-01',
        username: 'karim_g6',
        nom: 'Karim Terrain',
        role: 'TECHNICIEN',
        passwordHash: makePbkdf2Hash(TECH_PASS),
        is_active: true,
      },
      {
        id: 'TECH-02',
        id_technician: 'TECH-02',
        username: 'nadia_g6',
        nom: 'Nadia Atelier',
        role: 'TECHNICIEN',
        passwordHash: makePbkdf2Hash(TECH_PASS),
        is_active: true,
      },
    ],
    zones: [{ id: 'Z-01', id_zone: 'Z-01', code: 'Z-01', libelle: 'Atelier Pressage' }],
    machines: [
      {
        id: 'MCH-01',
        id_machine_registered: 'MCH-01',
        code_machine: 'MCH-01',
        designation: 'Presse Hydraulique 01',
        id_zone_default: 'Z-01',
        compteur_actuel: 1200,
        status: 'ACTIVE',
      },
    ],
    rawStock: [
      {
        ref: 'PDR-6205',
        designation: 'Roulement SKF 6205-2RS',
        stockInitial: 10,
        prixUnitaire: 120,
        seuil: 2,
      },
    ],
    mouvements: [],
    correctiveInterventions: [
      {
        id: 'BT-APPROVED-G6',
        num_bt: 'BT-APPROVED-G6',
        code_machine: 'MCH-01',
        statut: 'CLOTURE',
        action_fermee: 'OUI',
        validation_status: 'APPROVED',
        stock_deducted: true,
        action_realisee: 'Action validée officiellement par superviseur',
        intervenant: 'Nadia Atelier',
        executed_by_id: 'TECH-02',
        executed_by_name: 'Nadia Atelier',
        recorded_by_id: 'USR-COORD',
        recorded_by_name: 'Rachid Coordinateur',
      },
      {
        id: 'BT-OTHER-TECH-G6',
        num_bt: 'BT-OTHER-TECH-G6',
        code_machine: 'MCH-01',
        statut: 'EN_COURS',
        action_fermee: 'NON',
        validation_status: 'PENDING_VALIDATION',
        stock_deducted: false,
        action_realisee: 'Travail en cours de Nadia',
        intervenant: 'Nadia Atelier',
        executed_by_id: 'TECH-02',
        submitted_by_id: 'TECH-02',
      },
    ],
    preventiveTasks: [],
    preventiveExecutions: [],
    sortieDemands: [],
    auditEvents: [],
  });

  const startInstance = async (initialState = makeInitialState()) => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-g6-fl-'));
    const instance = createGmaoApiApp({
      dataDir: tempDir,
      port: 0,
      isProduction: false,
      sessionSecret: TEST_SECRET,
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
    return instance;
  };

  const loginAs = async (username: string, password: string): Promise<string> => {
    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username, password },
    });
    expect(res.status).toBe(200);
    return String(res.json.token);
  };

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

  it('G6-C1 & G6-H3: prevents TECHNICIEN from overwriting approved/closed BTs or other tech BTs, and stamps submitted_by_* for SoD', async () => {
    const instance = await startInstance();
    const techToken = await loginAs('karim_g6', TECH_PASS);

    const payload: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-G6-IMMUTABLE-01',
      exportedAt: '2026-04-21T10:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Karim Terrain', employeeId: 'TECH-01', role: 'TECHNICIEN' },
      zones: [],
      machines: [],
      records: [
        {
          id: 'BT-APPROVED-G6',
          refNumber: 'BT-APPROVED-G6',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-21',
          title: 'Tentative altération BT approuvé',
          status: 'En cours',
          actions: 'Overwrite non autorisé',
          technician: 'Karim Terrain',
        },
        {
          id: 'BT-OTHER-TECH-G6',
          refNumber: 'BT-OTHER-TECH-G6',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-21',
          title: 'Tentative prise de contrôle BT Nadia',
          status: 'Opérationnel',
          actions: 'Hijack non autorisé',
          technician: 'Karim Terrain',
        },
        {
          id: 'BT-NEW-KARIM-G6',
          refNumber: 'BT-NEW-KARIM-G6',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-21',
          title: 'Nouvelle panne détectée par Karim',
          status: 'Opérationnel',
          actions: 'Diagnostic + demande validation',
          technician: 'Karim Terrain',
        },
        {
          id: 'REC-PM-KARIM-G6',
          refNumber: 'PM-NEW-KARIM-G6',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'preventive',
          date: '2026-04-21',
          title: 'Ronde graissage Karim',
          status: 'Opérationnel',
          technician: 'Karim Terrain',
        },
      ],
      stockMovements: [
        {
          id: 'MOV-G6-SORTIE-1',
          sku: 'PDR-6205',
          kind: 'SORTIE',
          delta: -1,
          actor: 'Karim Terrain',
          reason: 'Prélèvement terrain',
          machineCode: 'MCH-01',
          timestamp: '2026-04-21T09:30:00.000Z',
        },
      ],
    };

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: payload,
    });

    expect(res.status).toBe(201);
    expect(res.json?.summary?.correctiveAdded).toBe(1);
    expect(res.json?.summary?.correctiveUpdated).toBe(0);

    // 1. Approved BT must remain 100% intact
    const approvedBt = instance.dbState.correctiveInterventions.find((b: any) => b.id === 'BT-APPROVED-G6');
    expect(approvedBt.statut).toBe('CLOTURE');
    expect(approvedBt.validation_status).toBe('APPROVED');
    expect(approvedBt.stock_deducted).toBe(true);
    expect(approvedBt.action_realisee).toBe('Action validée officiellement par superviseur');
    expect(approvedBt.executed_by_id).toBe('TECH-02');
    expect(approvedBt.recorded_by_id).toBe('USR-COORD');

    // 2. Other technician's BT must remain 100% intact
    const otherBt = instance.dbState.correctiveInterventions.find((b: any) => b.id === 'BT-OTHER-TECH-G6');
    expect(otherBt.executed_by_id).toBe('TECH-02');
    expect(otherBt.action_realisee).toBe('Travail en cours de Nadia');

    // 3. New BT, PM execution, and Sortie Demand all stamp submitted_by_id / submitted_by_name / submitted_at
    const newBt = instance.dbState.correctiveInterventions.find((b: any) => b.num_bt === 'BT-NEW-KARIM-G6');
    expect(newBt.validation_status).toBe('PENDING_VALIDATION');
    expect(newBt.submitted_by_id).toBe('TECH-01');
    expect(newBt.submitted_by_name).toBe('Karim Terrain');
    expect(typeof newBt.submitted_at).toBe('string');

    const newPm = instance.dbState.preventiveExecutions[0];
    expect(newPm.validation_status).toBe('PENDING_VALIDATION');
    expect(newPm.submitted_by_id).toBe('TECH-01');
    expect(newPm.submitted_by_name).toBe('Karim Terrain');

    const newDemand = instance.dbState.sortieDemands[0];
    expect(newDemand.validation_status).toBe('PENDING_VALIDATION');
    expect(newDemand.stock_deducted).toBe(false);
    expect(newDemand.stock_effect).toBe('RESERVED');
    expect(newDemand.submitted_by_id).toBe('TECH-01');
    expect(newDemand.submitted_by_name).toBe('Karim Terrain');
  });

  it('G6-H1: blocks RESPONSABLE_MAGASIN from mutating machine operating meters via Field-Ledger return', async () => {
    const instance = await startInstance();
    const storeToken = await loginAs('magasinier_g6', STORE_PASS);

    const payload: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-G6-STORE-METER-01',
      exportedAt: '2026-04-21T11:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Hassan Magasinier', employeeId: 'USR-STORE', role: 'RESPONSABLE_MAGASIN' },
      zones: [],
      machines: [{ id: 'MCH-01', code: 'MCH-01', name: 'Presse Hydraulique 01', operatingHours: 9999 }],
      records: [],
      stockMovements: [
        {
          id: 'MOV-STORE-G6-1',
          sku: 'PDR-6205',
          kind: 'SORTIE',
          delta: -1,
          actor: 'Hassan Magasinier',
          reason: 'Sortie magasin validée',
          machineCode: 'MCH-01',
          timestamp: '2026-04-21T10:45:00.000Z',
        },
      ],
    };

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${storeToken}` },
      body: payload,
    });

    expect(res.status).toBe(201);
    expect(res.json?.governanceMode).toBe('STOREKEEPER_DIRECT');
    expect(res.json?.summary?.metersUpdated).toBe(0);
    expect(res.json?.summary?.movementsAdded).toBe(1);
    // Machine meter strictly unchanged!
    expect((instance.dbState.machines[0] as any).compteur_actuel).toBe(1200);
  });

  it('G6-H2: rejects mid-shift archived actor with explicit 403 ACTOR_ARCHIVED on /snapshot and /return', async () => {
    const instance = await startInstance();
    const techToken = await loginAs('karim_g6', TECH_PASS);

    // Archive TECH-01 in live server registry while token is still unexpired
    (instance.dbState.technicians[0] as any).is_active = false;
    (instance.dbState.technicians[0] as any).status = 'ARCHIVEE';

    const snapRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/snapshot',
      headers: { Authorization: `Bearer ${techToken}` },
    });
    expect(snapRes.status).toBe(403);
    expect(snapRes.json?.code).toBe('ACTOR_ARCHIVED');

    const returnRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-G6-ARCHIVED-01',
        exportedAt: '2026-04-21T12:00:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [],
      },
    });
    expect(returnRes.status).toBe(403);
    expect(returnRes.json?.code).toBe('ACTOR_ARCHIVED');
  });

  it('G6-M2: rejects oversized Field-Ledger envelope arrays with 400 FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED', async () => {
    await startInstance();
    const coordToken = await loginAs('coord_g6', COORD_PASS);

    const oversizedRecords = Array.from({ length: 501 }, (_, idx) => ({
      id: `REC-OVER-${idx}`,
      machineId: 'MCH-01',
      machineCode: 'MCH-01',
      type: 'corrective' as const,
      date: '2026-04-21',
      title: `Anomalie #${idx}`,
    }));

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-G6-OVERSIZED-01',
        exportedAt: '2026-04-21T13:00:00.000Z',
        source: 'FIELD_LEDGER',
        operator: { fullName: 'Admin G6', employeeId: 'USR-COORD', role: 'ADMIN' },
        zones: [],
        machines: [],
        records: oversizedRecords,
        stockMovements: [],
      },
    });

    expect(res.status).toBe(400);
    expect(res.json?.code).toBe('FIELD_LEDGER_ENVELOPE_LIMIT_EXCEEDED');
    expect(res.json?.field).toBe('records');
    expect(res.json?.limit).toBe(500);
    expect(res.json?.received).toBe(501);
  });
});
