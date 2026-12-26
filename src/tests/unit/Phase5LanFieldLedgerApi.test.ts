// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { DatabaseSync } from 'node:sqlite';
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
}): Promise<{ status: number; headers: http.IncomingHttpHeaders; json: any; raw: string }> {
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
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

describe('Phase 5 — LAN Field-Ledger API (Snapshot, Dual Attribution, Idempotency & Maker-Checker)', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let port = 0;

  const COORD_PASS = 'Coord_FieldLedger_2026!';
  const TECH_PASS = 'Tech_FieldLedger_2026!';
  const VIEWER_PASS = 'Viewer_FieldLedger_2026!';
  const TEST_SECRET = 'nexus-gmao-phase5-field-ledger-secret-0123456789abcdef';

  const makeInitialState = () => ({
    users: [
      {
        id: 'USR-COORD',
        username: 'coord_rachid',
        nom: 'Rachid Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
        passwordHash: makePbkdf2Hash(COORD_PASS),
        is_active: true,
      },
      {
        id: 'USR-VIEW',
        username: 'viewer_audit',
        nom: 'Salma Audit',
        role: 'VIEWER',
        passwordHash: makePbkdf2Hash(VIEWER_PASS),
        is_active: true,
      },
    ],
    technicians: [
      {
        id: 'TECH-01',
        id_technician: 'TECH-01',
        username: 'karim_tech',
        nom: 'Karim Terrain',
        specialite: 'Électromécanique',
        id_zone: 'Z-01',
        role: 'TECHNICIEN',
        passwordHash: makePbkdf2Hash(TECH_PASS),
        is_active: true,
      },
      {
        id: 'TECH-02',
        id_technician: 'TECH-02',
        nom: 'Nadia Atelier',
        specialite: 'Mécanique',
        id_zone: 'Z-01',
        is_active: true,
      },
      {
        id: 'TECH-ARCH',
        id_technician: 'TECH-ARCH',
        nom: 'Ancien Tech',
        is_active: false,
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
      {
        id: 'MCH-OLD',
        id_machine_registered: 'MCH-OLD',
        code_machine: 'MCH-OLD',
        designation: 'Ancienne Presse',
        id_zone_default: 'Z-01',
        status: 'ARCHIVEE',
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
    stock: [
      {
        ref: 'PDR-6205',
        designation: 'Roulement SKF 6205-2RS',
        stockInitial: 10,
        prixUnitaire: 120,
        seuil: 2,
      },
    ],
    mouvements: [
      {
        id: 'MVT-SEED-1',
        code_bon: 'BS-SEED-1',
        date: '2026-04-01',
        ref: 'PDR-6205',
        designation: 'Roulement SKF 6205-2RS',
        quantite: 3,
        type: 'Sortie',
      },
    ],
    correctiveInterventions: [],
    preventiveTasks: [],
    preventiveExecutions: [],
    sortieDemands: [],
    auditEvents: [],
  });

  const startInstance = async (opts: {
    dataDir: string;
    initialState?: Record<string, any>;
    storageEngine?: 'sqlite' | 'json';
  }) => {
    const instance = createGmaoApiApp({
      dataDir: opts.dataDir,
      port: 0,
      isProduction: false,
      sessionSecret: TEST_SECRET,
      initialState: opts.initialState,
      storageEngine: opts.storageEngine,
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

  const loginAs = async (username: string, password: string): Promise<string> => {
    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username, password },
    });
    expect(res.status).toBe(200);
    expect(typeof res.json?.token).toBe('string');
    return String(res.json.token);
  };

  afterEach(async () => {
    await stopInstance();
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
      tempDir = '';
    }
  });

  it('enforces fail-closed auth on snapshot, return, and envelopes endpoints', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-auth-'));
    await startInstance({ dataDir: tempDir, initialState: makeInitialState() });

    // 1. Unauthenticated snapshot & return -> 403 SERVER_SESSION_REQUIRED
    const unauthSnap = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/snapshot',
    });
    expect(unauthSnap.status).toBe(403);
    expect(unauthSnap.json?.code).toBe('SERVER_SESSION_REQUIRED');

    const unauthReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      body: {},
    });
    expect(unauthReturn.status).toBe(403);

    // 2. VIEWER cannot submit return envelope
    const viewerToken = await loginAs('viewer_audit', VIEWER_PASS);
    const viewerReturn = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: {},
    });
    expect(viewerReturn.status).toBe(403);

    // 3. TECHNICIEN cannot read coordinator envelope audit history
    const techToken = await loginAs('karim_tech', TECH_PASS);
    const techEnvelopes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/envelopes',
      headers: { Authorization: `Bearer ${techToken}` },
    });
    expect(techEnvelopes.status).toBe(403);

    // 4. Malformed payload rejected with 400 for verified coordinator
    const coordToken = await loginAs('coord_rachid', COORD_PASS);
    const malformed = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: { schema: 'WRONG', envelopeId: '' },
    });
    expect(malformed.status).toBe(400);
    expect(malformed.json?.code).toBe('INVALID_FIELD_LEDGER_PAYLOAD');
  });

  it('serves live canonical stock balances, active machines, and clean fieldRoster on GET /field-ledger/snapshot', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-snap-'));
    await startInstance({ dataDir: tempDir, initialState: makeInitialState() });

    const coordToken = await loginAs('coord_rachid', COORD_PASS);
    const snapRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/snapshot',
      headers: { Authorization: `Bearer ${coordToken}` },
    });

    expect(snapRes.status).toBe(200);
    expect(snapRes.json?.success).toBe(true);
    expect(snapRes.json?.data?.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');

    // Live stockActuel = 10 initial - 3 sortie = 7
    const pdr = snapRes.json.data.spareParts.find((s: any) => s.sku === 'PDR-6205');
    expect(pdr?.stockQty).toBe(7);

    // Archived machine excluded
    const machineCodes = snapRes.json.data.machines.map((m: any) => m.code);
    expect(machineCodes).toContain('MCH-01');
    expect(machineCodes).not.toContain('MCH-OLD');

    // Active fieldRoster excludes archived tech & contains zero credential fields
    const roster = snapRes.json.data.fieldRoster;
    expect(roster.map((r: any) => r.id)).toEqual(['TECH-01', 'TECH-02']);
    expect(roster.every((r: any) => !('passwordHash' in r) && !('pin' in r))).toBe(true);
  });

  it('ingests Coordinator return envelope with Dual Attribution, atomic stock deduction, and durable restart-safe idempotency', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-coord-'));
    const instance = await startInstance({ dataDir: tempDir, initialState: makeInitialState() });
    const coordToken = await loginAs('coord_rachid', COORD_PASS);

    const envelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-SHIFT-20260420-01',
      exportedAt: '2026-04-20T18:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Karim Terrain', employeeId: 'TECH-01', role: 'TECHNICIEN' },
      zones: [{ id: 'Z-02', code: 'Z-02', name: 'Atelier Emballage' }],
      machines: [{ id: 'MCH-01', code: 'MCH-01', name: 'Presse Hydraulique 01', operatingHours: 1265 }],
      records: [
        {
          id: 'REC-C-01',
          refNumber: 'BT-FL-01',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-20',
          title: 'Fuite raccord hydraulique',
          status: 'Opérationnel',
          technician: 'Karim Terrain',
          actions: 'Serrage raccord + remplacement joint',
        },
        {
          id: 'REC-P-01',
          refNumber: 'PM-FL-01',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'preventive',
          date: '2026-04-20',
          title: 'Contrôle niveau huile',
          status: 'Opérationnel',
          technician: 'Nadia Atelier',
        },
      ],
      stockMovements: [
        {
          id: 'MOV-FL-01',
          sku: 'PDR-6205',
          kind: 'SORTIE',
          delta: -2,
          actor: 'Karim Terrain',
          reason: 'Remplacement roulement',
          recordRef: 'BT-FL-01',
          machineCode: 'MCH-01',
          timestamp: '2026-04-20T16:30:00.000Z',
        },
      ],
    };

    const res1 = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: envelope,
    });

    expect(res1.status).toBe(201);
    expect(res1.json?.governanceMode).toBe('COORDINATOR_DIRECT');
    expect(res1.json?.alreadyIngested).toBe(false);
    expect(res1.json?.summary?.zonesAdded).toBe(1);
    expect(res1.json?.summary?.metersUpdated).toBe(1);
    expect(res1.json?.summary?.correctiveAdded).toBe(1);
    expect(res1.json?.summary?.preventiveAdded).toBe(1);
    expect(res1.json?.summary?.movementsAdded).toBe(1);

    // Server-stamped Dual Attribution on BT, PM, and movement
    const bt = instance.dbState.correctiveInterventions[0];
    expect(bt.statut).toBe('CLOTURE');
    expect(bt.recorded_by_id).toBe('USR-COORD');
    expect(bt.executed_by_id).toBe('TECH-01');
    expect(bt.entry_channel).toBe('COORDINATOR_PROXY');

    const pm = instance.dbState.preventiveExecutions[0];
    expect(pm.validation_status).toBe('APPROVED');
    expect(pm.recorded_by_id).toBe('USR-COORD');
    expect(pm.executed_by_id).toBe('TECH-02');
    expect(pm.entry_channel).toBe('COORDINATOR_PROXY');

    const mov = instance.dbState.mouvements[0];
    expect(mov.ref).toBe('PDR-6205');
    expect(mov.quantite).toBe(2);
    expect(mov.recorded_by_id).toBe('USR-COORD');
    expect(mov.executed_by_id).toBe('TECH-01');
    // Stock math invariant: rawStock.stockInitial untouched (10), live balance = 10 - 3 - 2 = 5
    expect((instance.dbState.rawStock[0] as any).stockInitial).toBe(10);

    // Envelopes history endpoint shows ingested envelope from indexed SQLite table
    const envHistory = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/envelopes',
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(envHistory.status).toBe(200);
    expect(envHistory.json.data[0].envelopeId).toBe('ENV-SHIFT-20260420-01');
    expect(envHistory.json.data[0].source).toBe('FIELD_LEDGER');
    // Zero auditEvents bloat in SQLite mode!
    expect(instance.dbState.auditEvents).toHaveLength(0);
    expect(instance.getStorageInfo().schemaVersion).toBe(3);

    // Direct SQLite verification: row exists in gmao_field_ledger_envelopes with primary key index
    const rawDb = new DatabaseSync(instance.dbFile, { readOnly: true });
    try {
      const row = rawDb
        .prepare(
          'SELECT envelope_id, governance_mode, actor_id FROM gmao_field_ledger_envelopes WHERE envelope_id = ?'
        )
        .get('ENV-SHIFT-20260420-01') as Record<string, unknown> | undefined;
      expect(row?.envelope_id).toBe('ENV-SHIFT-20260420-01');
      expect(row?.governance_mode).toBe('COORDINATOR_DIRECT');
      expect(row?.actor_id).toBe('USR-COORD');
    } finally {
      rawDb.close();
    }

    // Duplicate replay immediately -> 200 alreadyIngested: true, zero duplication
    const resDup = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: envelope,
    });
    expect(resDup.status).toBe(200);
    expect(resDup.json?.alreadyIngested).toBe(true);
    expect(resDup.json?.duplicate).toBe(true);
    expect(instance.dbState.correctiveInterventions).toHaveLength(1);
    expect(instance.dbState.mouvements).toHaveLength(2); // 1 seed + 1 ingested

    // Restart server from persisted SQLite DB and replay -> STILL idempotent!
    await stopInstance();
    await startInstance({ dataDir: tempDir });
    const coordToken2 = await loginAs('coord_rachid', COORD_PASS);
    const resAfterRestart = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken2}` },
      body: envelope,
    });
    expect(resAfterRestart.status).toBe(200);
    expect(resAfterRestart.json?.alreadyIngested).toBe(true);
  });

  it('atomically rolls back the entire envelope with 409 STOCK_NEGATIVE_PREVENTED when a sortie overdraws live stock', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-stock-'));
    const instance = await startInstance({ dataDir: tempDir, initialState: makeInitialState() });
    const coordToken = await loginAs('coord_rachid', COORD_PASS);

    const overdrawEnvelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-OVERDRAW-01',
      exportedAt: '2026-04-20T18:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Karim Terrain', employeeId: 'TECH-01' },
      zones: [{ id: 'Z-99', code: 'Z-99', name: 'Zone Should Rollback' }],
      machines: [{ id: 'MCH-01', code: 'MCH-01', name: 'Presse 01', operatingHours: 9999 }],
      records: [
        {
          id: 'REC-ROLLBACK-1',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-20',
          title: 'Should roll back on stock deficit',
          status: 'Opérationnel',
        },
      ],
      stockMovements: [
        {
          id: 'MOV-OVER-1',
          sku: 'PDR-6205',
          kind: 'SORTIE',
          delta: -50, // Only 7 available!
          actor: 'Karim Terrain',
          reason: 'Overdraw test',
          timestamp: '2026-04-20T17:00:00.000Z',
        },
      ],
    };

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: overdrawEnvelope,
    });

    expect(res.status).toBe(409);
    expect(res.json?.code).toBe('STOCK_NEGATIVE_PREVENTED');
    // Full atomic rollback verified across ALL collections
    expect(instance.dbState.zones).toHaveLength(1);
    expect((instance.dbState.machines[0] as any).compteur_actuel).toBe(1200);
    expect(instance.dbState.correctiveInterventions).toHaveLength(0);
    expect(instance.dbState.mouvements).toHaveLength(1);
    expect(instance.dbState.auditEvents).toHaveLength(0);
  });

  it('clamps TECHNICIEN submissions to PENDING_VALIDATION, strips impersonation, and converts SORTIE into pending sortieDemands', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-tech-'));
    const instance = await startInstance({ dataDir: tempDir, initialState: makeInitialState() });
    const techToken = await loginAs('karim_tech', TECH_PASS);

    const techEnvelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-TECH-MOBILE-01',
      exportedAt: '2026-04-20T19:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Nadia Atelier', employeeId: 'TECH-02' }, // Impersonation attempt!
      zones: [{ id: 'Z-UNAUTH', code: 'Z-UNAUTH', name: 'Unauthorized Zone' }],
      machines: [],
      records: [
        {
          id: 'REC-TECH-BT',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-20',
          title: 'Tentative clôture directe technicien',
          status: 'Opérationnel', // Self-approval attempt!
          technician: 'Nadia Atelier', // Impersonation attempt!
        },
        {
          id: 'REC-TECH-PM',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'preventive',
          date: '2026-04-20',
          title: 'Ronde graissage mobile',
          status: 'Opérationnel',
          technician: 'Nadia Atelier',
        },
      ],
      stockMovements: [
        {
          id: 'MOV-TECH-SORTIE',
          sku: 'PDR-6205',
          kind: 'SORTIE',
          delta: -2,
          actor: 'Nadia Atelier',
          reason: 'Prélèvement terrain',
          machineCode: 'MCH-01',
          timestamp: '2026-04-20T18:30:00.000Z',
        },
        {
          id: 'MOV-TECH-ENTREE',
          sku: 'PDR-6205',
          kind: 'ENTREE',
          delta: 5, // Unauthorized direct stock entry!
          actor: 'Karim Terrain',
          reason: 'Tentative entrée directe',
          timestamp: '2026-04-20T18:35:00.000Z',
        },
      ],
    };

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${techToken}` },
      body: techEnvelope,
    });

    expect(res.status).toBe(201);
    expect(res.json?.governanceMode).toBe('MAKER_CHECKER_PENDING');
    expect(res.json?.summary?.zonesAdded).toBe(0);
    expect(res.json?.summary?.movementsAdded).toBe(0);
    expect(res.json?.summary?.pendingSortieDemandsCreated).toBe(1);
    expect(res.json?.summary?.skippedUnauthorizedMovements).toBe(1);

    // Zone blocked
    expect(instance.dbState.zones).toHaveLength(1);

    // BT clamped & pinned to authenticated actor TECH-01 (zero impersonation!)
    const bt = instance.dbState.correctiveInterventions[0];
    expect(bt.statut).toBe('EN_COURS');
    expect(bt.action_fermee).toBe('NON');
    expect(bt.validation_status).toBe('PENDING_VALIDATION');
    expect(bt.recorded_by_id).toBe('TECH-01');
    expect(bt.executed_by_id).toBe('TECH-01');
    expect(bt.entry_channel).toBe('MOBILE_FIELD');

    // PM execution clamped to PENDING_VALIDATION & pinned to TECH-01
    const pm = instance.dbState.preventiveExecutions[0];
    expect(pm.validation_status).toBe('PENDING_VALIDATION');
    expect(pm.executed_by_id).toBe('TECH-01');

    // Stock ledger untouched (still 1 seed movement); SORTIE routed to pending sortieDemands
    expect(instance.dbState.mouvements).toHaveLength(1);
    expect(instance.dbState.sortieDemands).toHaveLength(1);
    const demand = instance.dbState.sortieDemands[0];
    expect(demand.validation_status).toBe('PENDING_VALIDATION');
    expect(demand.stock_deducted).toBe(false);
    expect(demand.executed_by_id).toBe('TECH-01');
  });

  it('backfills legacy auditEvents envelopes into gmao_field_ledger_envelopes without deleting legacy history and prevents replay', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-legacy-'));
    const seededState = makeInitialState();
    seededState.auditEvents = [
      {
        id: 'AUD-FL-LEGACY-1',
        ts: '2026-04-10T10:00:00.000Z',
        actorId: 'USR-COORD',
        actorName: 'Rachid Coordinateur',
        actorRole: 'RESPONSABLE_MAINTENANCE',
        actionType: 'FIELD_LEDGER_RETURN_INGESTED',
        entityType: 'FIELD_LEDGER_ENVELOPE',
        entityId: 'ENV-LEGACY-001',
        before: null,
        after: { totalApplied: 3, correctiveAdded: 1 },
        meta: {
          envelopeId: 'ENV-LEGACY-001',
          source: 'FIELD_LEDGER',
          governanceMode: 'COORDINATOR_DIRECT',
          operatorName: 'Karim Terrain',
        },
      },
    ] as any;

    const instance = await startInstance({ dataDir: tempDir, initialState: seededState });
    const coordToken = await loginAs('coord_rachid', COORD_PASS);

    // Legacy entry remains readable in auditEvents AND indexed in gmao_field_ledger_envelopes
    expect(instance.dbState.auditEvents).toHaveLength(1);
    const envHistory = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/field-ledger/envelopes',
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(envHistory.status).toBe(200);
    expect(envHistory.json.data.map((e: any) => e.envelopeId)).toContain('ENV-LEGACY-001');

    // Replaying the legacy envelopeId returns 200 duplicate without re-applying data
    const replay = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-LEGACY-001',
        exportedAt: '2026-04-10T10:05:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [{ id: 'Z-DUP', code: 'Z-DUP', name: 'Should Not Be Added' }],
        machines: [],
        records: [],
        stockMovements: [],
      },
    });
    expect(replay.status).toBe(200);
    expect(replay.json?.alreadyIngested).toBe(true);
    expect(instance.dbState.zones).toHaveLength(1);

    // Rejects oversized envelopeId (> 200 chars) to prevent primary-key truncation collisions
    const oversized = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'E'.repeat(201),
        exportedAt: '2026-04-20T12:00:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [],
      },
    });
    expect(oversized.status).toBe(400);
    expect(oversized.json?.code).toBe('INVALID_FIELD_LEDGER_PAYLOAD');
  });

  it('does not record rolled-back envelopeId in SQLite and allows retry with valid stock', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-retry-'));
    const instance = await startInstance({ dataDir: tempDir, initialState: makeInitialState() });
    const coordToken = await loginAs('coord_rachid', COORD_PASS);

    const failRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-RETRY-AFTER-409',
        exportedAt: '2026-04-20T18:00:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [
          {
            id: 'MOV-TOO-BIG',
            sku: 'PDR-6205',
            kind: 'SORTIE',
            delta: -99,
            timestamp: '2026-04-20T17:00:00.000Z',
          },
        ],
      },
    });
    expect(failRes.status).toBe(409);

    // Table must remain empty after rollback
    const rawDb = new DatabaseSync(instance.dbFile, { readOnly: true });
    try {
      const cnt = Number(
        (rawDb.prepare('SELECT COUNT(*) AS cnt FROM gmao_field_ledger_envelopes').get() as any)?.cnt || 0
      );
      expect(cnt).toBe(0);
    } finally {
      rawDb.close();
    }

    // Retry with valid delta (2 <= 7 available) succeeds cleanly
    const okRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-RETRY-AFTER-409',
        exportedAt: '2026-04-20T18:01:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [
          {
            id: 'MOV-VALID',
            sku: 'PDR-6205',
            kind: 'SORTIE',
            delta: -2,
            timestamp: '2026-04-20T17:01:00.000Z',
          },
        ],
      },
    });
    expect(okRes.status).toBe(201);
    expect(okRes.json?.alreadyIngested).toBe(false);
    expect(instance.dbState.auditEvents).toHaveLength(0);
  });

  it('uses crypto.randomUUID() for fallback auditEvent IDs in JSON storage mode', async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-json-'));
    const instance = await startInstance({
      dataDir: tempDir,
      storageEngine: 'json',
      initialState: makeInitialState(),
    });
    const coordToken = await loginAs('coord_rachid', COORD_PASS);

    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-JSON-FALLBACK-01',
        exportedAt: '2026-04-20T18:00:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [],
      },
    });

    expect(res.status).toBe(201);
    expect(instance.dbState.auditEvents).toHaveLength(1);
    expect(String(instance.dbState.auditEvents[0].id)).toMatch(
      /^AUD-FL-\d+-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const dup = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/field-ledger/return',
      headers: { Authorization: `Bearer ${coordToken}` },
      body: {
        schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
        envelopeId: 'ENV-JSON-FALLBACK-01',
        exportedAt: '2026-04-20T18:01:00.000Z',
        source: 'FIELD_LEDGER',
        zones: [],
        machines: [],
        records: [],
        stockMovements: [],
      },
    });
    expect(dup.status).toBe(200);
    expect(dup.json?.alreadyIngested).toBe(true);
  });
});
