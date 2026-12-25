// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';
import { sanitizeBulkStateForRole } from '../../core/security/serverRbacPolicy';
import {
  isDirectExecutionAllowedForActor,
  isSoloDirectAllowedForActor,
  normalizeWorkspaceProfile,
} from '../../core/workspace/workspaceProfile';
import {
  isFieldLedgerReturnPayload,
  type FieldLedgerReturnPayloadV1,
} from '../../core/workspace/soloFieldLedgerBridge';
import {
  fetchFieldLedgerSnapshot,
  postFieldLedgerReturn,
  tryFetchLanFieldLedgerSnapshot,
  tryPostLanFieldLedgerReturn,
  launchFieldLedgerPreferLan,
} from '../../services/fieldLedgerLanClient';

function makePbkdf2Hash(plainPassword: string): string {
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(plainPassword, saltHex, 1000, 32);
  return `pbkdf2:v1:${saltHex}:1000:${hashHex}`;
}

describe('Phase 5 — Field Ledger LAN Client, Server Policy & Phase 1-2 Regression Suite', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let baseUrl = '';

  const ADMIN_PASS = 'Admin_FieldLedger_2026!';
  const COORD_PASS = 'Coord_FieldLedger_2026!';
  const TECH_PASS = 'Tech_FieldLedger_2026!';
  const TEST_SECRET = 'nexus-gmao-phase5-client-lan-secret-abcdef0123456789';

  const makeInitialState = () => ({
    users: [
      {
        id: 'USR-ADMIN',
        username: 'admin_root',
        nom: 'Admin Usine',
        role: 'ADMIN',
        passwordHash: makePbkdf2Hash(ADMIN_PASS),
        is_active: true,
      },
      {
        id: 'USR-COORD',
        username: 'coord_central',
        nom: 'Youssef Coordinateur',
        role: 'RESPONSABLE_MAINTENANCE',
        passwordHash: makePbkdf2Hash(COORD_PASS),
        is_active: true,
      },
    ],
    technicians: [
      {
        id: 'TECH-01',
        id_technician: 'TECH-01',
        username: 'ali_tech',
        nom: 'Ali Terrain',
        specialite: 'Mécanique',
        id_zone: 'Z-01',
        role: 'TECHNICIEN',
        passwordHash: makePbkdf2Hash(TECH_PASS),
        is_active: true,
      },
    ],
    zones: [{ id: 'Z-01', id_zone: 'Z-01', code: 'Z-01', libelle: 'Hall Production' }],
    machines: [
      {
        id: 'MCH-01',
        id_machine_registered: 'MCH-01',
        code_machine: 'MCH-01',
        designation: 'Compresseur Atlas 01',
        id_zone_default: 'Z-01',
        compteur_actuel: 500,
        status: 'ACTIVE',
      },
      {
        id: 'MCH-ARCH',
        id_machine_registered: 'MCH-ARCH',
        code_machine: 'MCH-ARCH',
        designation: 'Machine Hors Service',
        id_zone_default: 'Z-01',
        status: 'ARCHIVEE',
      },
    ],
    rawStock: [
      {
        ref: 'PDR-FILT-01',
        designation: 'Filtre Huile HP',
        stockInitial: 6,
        prixUnitaire: 85,
        seuil: 2,
      },
    ],
    stock: [
      {
        ref: 'PDR-FILT-01',
        designation: 'Filtre Huile HP',
        stockInitial: 6,
        prixUnitaire: 85,
        seuil: 2,
      },
    ],
    mouvements: [],
    correctiveInterventions: [],
    preventiveTasks: [],
    preventiveExecutions: [],
    sortieDemands: [],
    auditEvents: [],
  });

  const startInstance = async (initialState?: Record<string, any>) => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-p5-lan-client-'));
    const instance = createGmaoApiApp({
      dataDir: tempDir,
      port: 0,
      isProduction: false,
      sessionSecret: TEST_SECRET,
      initialState: initialState ?? makeInitialState(),
    });
    cleanupApp = instance.cleanup;
    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server?.address();
        const port = typeof addr === 'object' && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
    return instance;
  };

  const login = async (username: string, password: string): Promise<string> => {
    const res = await fetch(`${baseUrl}/api/gmao/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gmao-client-origin': 'gmao-web-client',
      },
      body: JSON.stringify({ username, password }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    return String(json.token);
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
    baseUrl = '';
  });

  it('1-2. Rejects unauthenticated snapshot/return and serves GMAO_NEXUS_SOLO_BRIDGE_V1 without archived machines to ADMIN and RESPONSABLE_MAINTENANCE', async () => {
    await startInstance();

    const unauthSnap = await fetch(`${baseUrl}/api/gmao/field-ledger/snapshot`, {
      headers: { 'x-gmao-client-origin': 'gmao-web-client' },
    });
    expect([401, 403]).toContain(unauthSnap.status);

    const unauthReturn = await fetch(`${baseUrl}/api/gmao/field-ledger/return`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gmao-client-origin': 'gmao-web-client',
      },
      body: JSON.stringify({}),
    });
    expect([401, 403]).toContain(unauthReturn.status);

    for (const [user, pass] of [
      ['admin_root', ADMIN_PASS],
      ['coord_central', COORD_PASS],
    ] as const) {
      const token = await login(user, pass);
      const snap = await fetchFieldLedgerSnapshot({
        baseUrl,
        skipSessionRefresh: true,
        headers: { Authorization: `Bearer ${token}` },
      });
      expect(snap.success).toBe(true);
      expect(snap.data.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
      const codes = (snap.data.machines || []).map((m) => m.code);
      expect(codes).toContain('MCH-01');
      expect(codes).not.toContain('MCH-ARCH');
    }
  });

  it('3. Client postFieldLedgerReturn ingests once and returns duplicate:true with zero double stock/BT on replay', async () => {
    const instance = await startInstance();
    const coordToken = await login('coord_central', COORD_PASS);

    const envelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-CLIENT-IDEMPOTENT-01',
      exportedAt: '2026-04-22T17:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Ali Terrain', employeeId: 'TECH-01', role: 'TECHNICIEN' },
      zones: [],
      machines: [{ id: 'MCH-01', code: 'MCH-01', name: 'Compresseur Atlas 01', operatingHours: 540 }],
      records: [
        {
          id: 'BT-LAN-01',
          refNumber: 'BT-LAN-01',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-22',
          title: 'Remplacement filtre huile',
          status: 'Opérationnel',
          technician: 'Ali Terrain',
        },
      ],
      stockMovements: [
        {
          id: 'MVT-LAN-01',
          sku: 'PDR-FILT-01',
          kind: 'SORTIE',
          delta: -2,
          actor: 'Ali Terrain',
          reason: 'Vidange compresseur',
          machineCode: 'MCH-01',
          timestamp: '2026-04-22T16:45:00.000Z',
        },
      ],
    };

    expect(isFieldLedgerReturnPayload(envelope)).toBe(true);

    const first = await postFieldLedgerReturn(envelope, {
      baseUrl,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(first.success).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.summary.correctiveAdded).toBe(1);
    expect(first.summary.movementsAdded).toBe(1);

    const second = await postFieldLedgerReturn(envelope, {
      baseUrl,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(second.success).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(second.summary.totalApplied).toBe(0);
    expect(instance.dbState.correctiveInterventions).toHaveLength(1);
    expect(instance.dbState.mouvements).toHaveLength(1);
  });

  it('4. TECHNICIEN return attempting self-approval and stock deduction is clamped via clampMakerCheckerRecordForRole', async () => {
    const instance = await startInstance();
    const techToken = await login('ali_tech', TECH_PASS);

    const techEnvelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-TECH-CLAMP-01',
      exportedAt: '2026-04-22T18:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Ali Terrain', employeeId: 'TECH-01', role: 'TECHNICIEN' },
      zones: [],
      machines: [],
      records: [
        {
          id: 'BT-TECH-SPOOF',
          machineId: 'MCH-01',
          machineCode: 'MCH-01',
          type: 'corrective',
          date: '2026-04-22',
          title: 'Clôture non autorisée',
          status: 'Opérationnel',
          technician: 'Youssef Coordinateur',
        },
      ],
      stockMovements: [
        {
          id: 'MVT-TECH-SPOOF',
          sku: 'PDR-FILT-01',
          kind: 'SORTIE',
          delta: -1,
          actor: 'Ali Terrain',
          reason: 'Sortie terrain',
          machineCode: 'MCH-01',
          timestamp: '2026-04-22T17:50:00.000Z',
        },
      ],
    };

    const res = await postFieldLedgerReturn(techEnvelope, {
      baseUrl,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${techToken}` },
    });

    expect(res.governanceMode).toBe('MAKER_CHECKER_PENDING');
    expect(res.summary.movementsAdded).toBe(0);
    expect(res.summary.pendingSortieDemandsCreated).toBe(1);

    const bt = instance.dbState.correctiveInterventions[0];
    expect(bt.statut).toBe('EN_COURS');
    expect(bt.validation_status).toBe('PENDING_VALIDATION');
    expect(bt.stock_deducted).toBe(false);
    expect(bt.entry_channel).toBe('MOBILE_FIELD');

    const demand = instance.dbState.sortieDemands[0];
    expect(demand.validation_status).toBe('PENDING_VALIDATION');
    expect(demand.stock_deducted).toBe(false);
    expect(instance.dbState.mouvements).toHaveLength(0);
  });

  it('5-6. Phase 1 replaceAll lock (ADMIN only) and Phase 2 isDirectExecutionAllowedForActor matrix remain intact', async () => {
    await startInstance();
    const coordToken = await login('coord_central', COORD_PASS);

    // Phase 1 policy unit + HTTP check: RESPONSABLE_MAINTENANCE cannot run replaceAll
    const policyRes = sanitizeBulkStateForRole('RESPONSABLE_MAINTENANCE', { replaceAll: true });
    expect(policyRes.allowed).toBe(false);

    const httpRes = await fetch(`${baseUrl}/api/gmao/state`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-gmao-client-origin': 'gmao-web-client',
        Authorization: `Bearer ${coordToken}`,
      },
      body: JSON.stringify({ replaceAll: true, machines: [] }),
    });
    expect(httpRes.status).toBe(403);

    // Phase 2 direct execution matrix smoke
    const soloProfile = normalizeWorkspaceProfile({ preset: 'SOLO_EXPERT' });
    const coordProfile = normalizeWorkspaceProfile({ preset: 'CENTRAL_COORDINATOR' });
    const teamProfile = normalizeWorkspaceProfile({ preset: 'TEAM_FULL' });
    expect(isSoloDirectAllowedForActor('ADMIN', soloProfile)).toBe(true);
    expect(isSoloDirectAllowedForActor('RESPONSABLE_MAINTENANCE', soloProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE_MAINTENANCE', coordProfile)).toBe(true);
    expect(isDirectExecutionAllowedForActor('ADMIN', coordProfile)).toBe(true);
    expect(isDirectExecutionAllowedForActor('TECHNICIEN', coordProfile)).toBe(false);
    expect(isDirectExecutionAllowedForActor('RESPONSABLE_MAINTENANCE', teamProfile)).toBe(false);
  });

  it('7. Client fallback helpers fall back to local on offline/network error, but NEVER bypass server 409 stock rejection', async () => {
    await startInstance();
    const coordToken = await login('coord_central', COORD_PASS);

    // A) Offline / unreachable host -> fallbackToLocal: true
    const offlineSnap = await tryFetchLanFieldLedgerSnapshot({
      baseUrl: 'http://127.0.0.1:1',
      timeoutMs: 300,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(offlineSnap.ok).toBe(false);

    const overdrawEnvelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'ENV-CLIENT-409-01',
      exportedAt: '2026-04-22T19:00:00.000Z',
      source: 'FIELD_LEDGER',
      operator: { fullName: 'Ali Terrain', employeeId: 'TECH-01' },
      zones: [],
      machines: [],
      records: [],
      stockMovements: [
        {
          id: 'MVT-TOO-BIG',
          sku: 'PDR-FILT-01',
          kind: 'SORTIE',
          delta: -99,
          actor: 'Ali Terrain',
          reason: 'Overdraw check',
          timestamp: '2026-04-22T18:55:00.000Z',
        },
      ],
    };

    const offlineReturn = await tryPostLanFieldLedgerReturn(overdrawEnvelope, {
      baseUrl: 'http://127.0.0.1:1',
      timeoutMs: 300,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(offlineReturn.ok).toBe(false);
    if (!offlineReturn.ok) {
      expect(offlineReturn.fallbackToLocal).toBe(true);
    }

    // B) Server 409 STOCK_NEGATIVE_PREVENTED -> fallbackToLocal MUST BE false!
    const rejectedReturn = await tryPostLanFieldLedgerReturn(overdrawEnvelope, {
      baseUrl,
      skipSessionRefresh: true,
      headers: { Authorization: `Bearer ${coordToken}` },
    });
    expect(rejectedReturn.ok).toBe(false);
    if (!rejectedReturn.ok) {
      expect(rejectedReturn.status).toBe(409);
      expect(rejectedReturn.code).toBe('STOCK_NEGATIVE_PREVENTED');
      expect(rejectedReturn.fallbackToLocal).toBe(false);
    }

    // C) launchFieldLedgerPreferLan uses LAN when online and falls back to LOCAL when offline
    let navigatedUrl = '';
    const lanLaunch = await launchFieldLedgerPreferLan(
      { zones: [], machines: [], stockItems: [], correctiveInterventions: [], preventiveTasks: [] },
      {
        baseUrl,
        skipSessionRefresh: true,
        headers: { Authorization: `Bearer ${coordToken}` },
        navigate: (url) => {
          navigatedUrl = url;
        },
      }
    );
    expect(lanLaunch.transport).toBe('LAN');
    expect(lanLaunch.payload.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
    expect(navigatedUrl).toContain('/solo-mobile/');

    const localLaunch = await launchFieldLedgerPreferLan(
      { zones: [], machines: [], stockItems: [], correctiveInterventions: [], preventiveTasks: [] },
      {
        baseUrl: 'http://127.0.0.1:1',
        timeoutMs: 250,
        skipSessionRefresh: true,
        headers: { Authorization: `Bearer ${coordToken}` },
        navigate: () => {},
      }
    );
    expect(localLaunch.transport).toBe('LOCAL');
    expect(localLaunch.payload.schema).toBe('GMAO_NEXUS_SOLO_BRIDGE_V1');
  });
});
