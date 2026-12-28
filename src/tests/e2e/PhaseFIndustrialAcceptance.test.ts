// @vitest-environment node
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { DatabaseSync } from 'node:sqlite';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';
import { verifyServerAuditChain } from '../../core/security/auditChain';
import { StockCalculationService } from '../../domain/pdr/services/StockCalculationService';
import { IncrementalStockIndex } from '../../application/IncrementalStockIndex';
import { WorkOrderStateMachine } from '../../domain/corrective/services/WorkOrderStateMachine';
import {
  filterActiveMachines,
  transitionMachineLifecycle,
} from '../../utils/activeMachines';
import { DataGateway } from '../../application/DataGateway';
import { useGmaoStore } from '../../store/useGmaoStore';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { storageService } from '../../utils/storageService';
import { accessLogService } from '../../utils/AccessLogService';
import { serverSyncService } from '../../services/serverSyncService';
import {
  fetchNexusFieldSnapshot,
  loginToNexusHost,
  logoutFromNexusHost,
  pushNexusFieldReturn,
} from '../../../solo-field-ledger/src/platform/nexusLanClient';
import type { FieldLedgerReturnPayloadV1 } from '../../../solo-field-ledger/src/domain/soloNexusBridge';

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
}): Promise<{ status: number; json: any; raw: string }> {
  return new Promise((resolve, reject) => {
    const bodyStr = params.body !== undefined ? JSON.stringify(params.body) : undefined;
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
          resolve({ status: res.statusCode || 0, json, raw });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr !== undefined) req.write(bodyStr);
    req.end();
  });
}

describe('Phase F — Final Industrial Acceptance Test (FAT-01..FAT-03)', () => {
  const tempDirs: string[] = [];
  const activeServers: Array<{ server: http.Server; cleanup: () => void }> = [];

  const ADMIN_PASS = 'FatAdmin#2026!';
  const SUP_PASS = 'FatSup#2026!';
  const TECH_PASS = 'FatTech#2026!';
  const FAT_SECRET = 'nexus-fat-session-secret-2026-secure-abcdef012345';
  const CLIENT_ORIGIN = 'gmao-web-client';

  const makeTempDir = (prefix: string): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  };

  const startHost = async (dataDir: string) => {
    const gmao = createGmaoApiApp({
      dataDir,
      storageEngine: 'sqlite',
      sessionSecret: FAT_SECRET,
      isProduction: false,
      backupRetention: 3,
    });
    const server = await new Promise<http.Server>((resolve) => {
      const srv = gmao.app.listen(0, '127.0.0.1', () => resolve(srv));
    });
    activeServers.push({ server, cleanup: gmao.cleanup });
    const port = (server.address() as AddressInfo).port;
    return { gmao, server, port, hostUrl: `http://127.0.0.1:${port}` };
  };

  const stopHost = async (entry: { server: http.Server; cleanup: () => void }) => {
    await new Promise<void>((resolve) => entry.server.close(() => resolve()));
    entry.cleanup();
    const idx = activeServers.findIndex((s) => s.server === entry.server);
    if (idx >= 0) activeServers.splice(idx, 1);
  };

  afterEach(async () => {
    while (activeServers.length > 0) {
      const item = activeServers.pop()!;
      await new Promise<void>((resolve) => item.server.close(() => resolve()));
      try {
        item.cleanup();
      } catch {
        // ignore cleanup errors
      }
    }
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  });

  it('FAT-01: enforces clean Factory-Empty boot with zero silent seed reinjection across server restart', async () => {
    const dir = makeTempDir('gmao-fat01-');
    const host1 = await startHost(dir);

    const stateRes1 = await sendHttpRequest({
      port: host1.port,
      method: 'GET',
      path: '/api/gmao/state',
      headers: {
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(stateRes1.status).toBe(200);
    const data1 = stateRes1.json?.data || {};
    expect(data1.machines || []).toHaveLength(0);
    expect(data1.rawStock || []).toHaveLength(0);
    expect(data1.mouvements || []).toHaveLength(0);
    expect(data1.preventiveTasks || []).toHaveLength(0);
    expect(data1.correctiveInterventions || []).toHaveLength(0);
    expect(data1.sortieDemands || []).toHaveLength(0);

    // Restart server against the exact same SQLite data directory
    await stopHost({ server: host1.server, cleanup: host1.gmao.cleanup });
    const host2 = await startHost(dir);

    const stateRes2 = await sendHttpRequest({
      port: host2.port,
      method: 'GET',
      path: '/api/gmao/state',
      headers: {
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(stateRes2.status).toBe(200);
    const data2 = stateRes2.json?.data || {};
    expect(data2.machines || []).toHaveLength(0);
    expect(data2.rawStock || []).toHaveLength(0);
    expect(data2.mouvements || []).toHaveLength(0);
    expect(data2.preventiveTasks || []).toHaveLength(0);
    expect(data2.correctiveInterventions || []).toHaveLength(0);
  });

  it('FAT-02: executes full factory day E2E (Assets -> PO Entry -> Mobile LAN Sync -> Maker-Checker -> Stock Parity -> Negative-Stock Guard -> Soft-Archive -> Hot Backup -> Audit Chain -> Restart Survival)', async () => {
    const dir = makeTempDir('gmao-fat02-');
    const host1 = await startHost(dir);

    // 1. Seed initial real factory master data (Users, Zone, Machine, Spare Part, PM Task)
    const initialState = {
      users: [
        {
          id: 'USR-ADMIN',
          username: 'admin-fat',
          nom: 'Directeur Usine',
          role: 'ADMIN',
          is_active: true,
          passwordHash: makePbkdf2Hash(ADMIN_PASS),
        },
        {
          id: 'USR-SUP',
          username: 'sup-fat',
          nom: 'Chef Maintenance',
          role: 'RESPONSABLE_MAINTENANCE',
          is_active: true,
          passwordHash: makePbkdf2Hash(SUP_PASS),
        },
        {
          id: 'TECH-01',
          username: 'tech-fat',
          nom: 'Karim Terrain',
          role: 'TECHNICIEN',
          is_active: true,
          passwordHash: makePbkdf2Hash(TECH_PASS),
        },
      ],
      technicians: [
        {
          id_technician: 'TECH-01',
          id: 'TECH-01',
          nom: 'Karim Terrain',
          specialite: 'Électromécanique',
          is_active: true,
        },
      ],
      zones: [{ id_zone: 'Z-PRESSES', code: 'Z-PRESSES', nom: 'Atelier Presses' }],
      machines: [
        {
          id: 'M-PRESS-01',
          id_machine_registered: 'M-PRESS-01',
          code: 'PRESS-01',
          designation: 'Presse Hydraulique 250T',
          id_zone_default: 'Z-PRESSES',
          compteur_actuel: 1000,
          status: 'En Service',
          is_active: true,
        },
      ],
      rawStock: [
        {
          id: 'STK-6205',
          ref: 'PDR-SKF-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 10,
          seuil: 3,
          stockMin: 3,
          prixUnitaire: 120,
        },
      ],
      stock: [
        {
          id: 'STK-6205',
          ref: 'PDR-SKF-6205',
          designation: 'Roulement SKF 6205-2RS',
          stockInitial: 10,
          stockActuel: 10,
          seuil: 3,
          prixUnitaire: 120,
        },
      ],
      preventiveTasks: [
        {
          id: 'PM-PRESS-01',
          id_machine: 'M-PRESS-01',
          code_machine: 'PRESS-01',
          operation: 'Graissage & contrôle palier',
          frequence: 'Mensuelle',
          statut: 'ACTIF',
          is_active: true,
        },
      ],
      mouvements: [],
      correctiveInterventions: [],
      preventiveExecutions: [],
      sortieDemands: [],
      auditEvents: [
        {
          id: 'AUD-INIT-01',
          timestamp: '2026-12-28T08:00:00.000Z',
          actor: 'Directeur Usine',
          action: 'FACTORY_BOOT',
          entity: 'system',
          summary: 'Initial factory commissioning',
        },
      ],
    };

    const bootstrapRes = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        'x-gmao-client-origin': CLIENT_ORIGIN,
        'x-gmao-role': 'ADMIN',
        'x-gmao-actor-id': 'USR-ADMIN',
      },
      body: { ...initialState, replaceAll: true },
    });
    expect(bootstrapRes.status).toBe(200);
    let currentVersion = bootstrapRes.json.version as number;

    // 2. Admin authenticates and posts a Replenishment ENTREE (+5 -> stock = 15)
    const adminLogin = await loginToNexusHost({
      hostUrl: host1.hostUrl,
      identifier: 'admin-fat',
      password: ADMIN_PASS,
    });
    expect(adminLogin.ok).toBe(true);
    const adminToken = adminLogin.data!.token;

    const poEntryMovement = {
      id: 'MVT-PO-001',
      code_bon: 'BE-2026-001',
      ref: 'PDR-SKF-6205',
      type: 'ENTREE',
      quantite: 5,
      date: '2026-12-28',
      prixUnitaire: 120,
      operateur: 'Directeur Usine',
    };

    const entryPush = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
      body: {
        expectedVersion: currentVersion,
        mouvements: [poEntryMovement],
      },
    });
    expect(entryPush.status).toBe(200);
    currentVersion = entryPush.json.version;

    // 3. Technician logs in from solo-field-ledger, pulls live snapshot, and pushes field return
    const techLogin = await loginToNexusHost({
      hostUrl: host1.hostUrl,
      identifier: 'tech-fat',
      password: TECH_PASS,
    });
    expect(techLogin.ok).toBe(true);
    const techToken = techLogin.data!.token;

    const snap = await fetchNexusFieldSnapshot({
      hostUrl: host1.hostUrl,
      token: techToken,
    });
    expect(snap.ok).toBe(true);
    expect(snap.data?.payload.machines?.length).toBe(1);
    expect(snap.data?.payload.spareParts?.length).toBe(1);

    const fieldEnvelope: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: 'env-fat-02-001',
      exportedAt: '2026-12-28T10:30:00.000Z',
      source: 'FIELD_LEDGER',
      operator: {
        fullName: 'Karim Terrain',
        employeeId: 'TECH-01',
        role: 'TECHNICIEN',
      },
      zones: [],
      machines: [
        {
          id: 'M-PRESS-01',
          code: 'PRESS-01',
          name: 'Presse Hydraulique 250T',
          operatingHours: 1150,
        },
      ],
      records: [
        {
          id: 'BT-FAT-001',
          refNumber: 'BT-FAT-001',
          machineId: 'M-PRESS-01',
          machineCode: 'PRESS-01',
          type: 'corrective',
          date: '2026-12-28',
          title: 'Échauffement palier principal',
          status: 'Opérationnel',
          technician: 'Karim Terrain',
          summary: 'Remplacement de 3 roulements SKF 6205-2RS',
        },
      ],
      stockMovements: [
        {
          id: 'mov-field-001',
          sku: 'PDR-SKF-6205',
          kind: 'SORTIE',
          delta: -3,
          actor: 'Karim Terrain',
          reason: 'Sortie terrain BT-FAT-001',
          machineCode: 'PRESS-01',
          timestamp: '2026-12-28T10:30:00.000Z',
        },
      ],
    };

    const techPush1 = await pushNexusFieldReturn({
      hostUrl: host1.hostUrl,
      token: techToken,
      payload: fieldEnvelope,
    });
    expect(techPush1.kind).toBe('acked');
    if (techPush1.kind === 'acked') {
      expect(techPush1.alreadyIngested).toBe(false);
      expect(techPush1.governanceMode).toBe('MAKER_CHECKER_PENDING');
      expect(techPush1.summary?.movementsAdded).toBe(0);
      expect(techPush1.summary?.pendingSortieDemandsCreated).toBe(1);
    }

    // Idempotent duplicate replay produces zero duplicates
    const techReplay = await pushNexusFieldReturn({
      hostUrl: host1.hostUrl,
      token: techToken,
      payload: fieldEnvelope,
    });
    expect(techReplay.kind).toBe('acked');
    if (techReplay.kind === 'acked') {
      expect(techReplay.alreadyIngested).toBe(true);
    }
    expect((host1.gmao.dbState.mouvements as unknown[]).length).toBe(1); // Only PO entry so far!
    expect((host1.gmao.dbState.sortieDemands as unknown[]).length).toBe(1);

    // Technician cannot self-approve via direct POST /api/gmao/state
    const selfApproveAttempt = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${techToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
      body: {
        correctiveInterventions: [
          {
            id: 'BT-FAT-001',
            num_bt: 'BT-FAT-001',
            id_machine: 'M-PRESS-01',
            statut: 'CLOTUREE',
            validation_status: 'APPROVED',
            stock_deducted: true,
          },
        ],
      },
    });
    expect(selfApproveAttempt.status).toBe(200);
    const clampedBt = (host1.gmao.dbState.correctiveInterventions as any[]).find(
      (b) => b.id === 'BT-FAT-001'
    );
    expect(clampedBt?.validation_status).toBe('PENDING_VALIDATION');
    expect(clampedBt?.stock_deducted).toBe(false);
    expect(clampedBt?.statut).not.toBe('CLOTUREE');

    // Technician logout immediately revokes token
    const techLogout = await logoutFromNexusHost({
      hostUrl: host1.hostUrl,
      token: techToken,
    });
    expect(techLogout.ok).toBe(true);
    const postLogoutSnap = await fetchNexusFieldSnapshot({
      hostUrl: host1.hostUrl,
      token: techToken,
    });
    expect(postLogoutSnap.ok).toBe(false);
    expect(postLogoutSnap.status).toBe(403);

    // 4. Supervisor validates WorkOrderStateMachine transitions and approves stock deduction (-3 -> stock = 12)
    const t1 = WorkOrderStateMachine.validateTransition(
      { id: 'BT-FAT-001', statut: 'DEMANDE', code_machine: 'PRESS-01', num_bt: 'BT-FAT-001' },
      'EN_COURS'
    );
    expect(t1.valid).toBe(true);
    const t2 = WorkOrderStateMachine.validateTransition(
      { id: 'BT-FAT-001', statut: 'EN_COURS', code_machine: 'PRESS-01', num_bt: 'BT-FAT-001' },
      'CLOTURE',
      { action_realisee: 'Remplacement de 3 roulements SKF 6205-2RS' }
    );
    expect(t2.valid).toBe(true);
    const tTerminal = WorkOrderStateMachine.validateTransition(
      { id: 'BT-FAT-001', statut: 'CLOTURE', code_machine: 'PRESS-01', num_bt: 'BT-FAT-001' },
      'EN_COURS'
    );
    expect(tTerminal.valid).toBe(false);

    const supLogin = await loginToNexusHost({
      hostUrl: host1.hostUrl,
      identifier: 'sup-fat',
      password: SUP_PASS,
    });
    expect(supLogin.ok).toBe(true);
    const supToken = supLogin.data!.token;

    const approvedSortieMovement = {
      id: 'MVT-BS-001',
      code_bon: 'BS-2026-001',
      ref: 'PDR-SKF-6205',
      type: 'SORTIE',
      quantite: 3,
      date: '2026-12-28',
      machine: 'M-PRESS-01',
      operateur: 'Chef Maintenance',
    };

    const latestBeforeApprove = await sendHttpRequest({
      port: host1.port,
      method: 'GET',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${supToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(latestBeforeApprove.status).toBe(200);
    currentVersion = latestBeforeApprove.json.version;

    const approveRes = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${supToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
      body: {
        expectedVersion: currentVersion,
        mouvements: [poEntryMovement, approvedSortieMovement],
        correctiveInterventions: [
          {
            id: 'BT-FAT-001',
            num_bt: 'BT-FAT-001',
            id_machine: 'M-PRESS-01',
            statut: 'CLOTURE',
            action_realisee: 'Remplacement de 3 roulements SKF 6205-2RS',
            validation_status: 'APPROVED',
            stock_deducted: true,
          },
        ],
      },
    });
    expect(approveRes.status).toBe(200);
    currentVersion = approveRes.json.version;

    // 5. Verify exact Stock Math Parity: 10 (initial) + 5 (entry) - 3 (exit) = 12
    const rawStockList = host1.gmao.dbState.rawStock as any[];
    const mouvementsList = host1.gmao.dbState.mouvements as any[];
    const calcStock = StockCalculationService.calculateStockActuel(rawStockList[0], mouvementsList);
    expect(calcStock).toBe(12);

    const incIndex = new IncrementalStockIndex();
    const initialMap = Object.fromEntries(
      rawStockList.map((item) => [String(item.ref), Number(item.stockInitial || 0)])
    );
    incIndex.rebuild(mouvementsList, initialMap);
    expect(incIndex.getStock('PDR-SKF-6205')).toBe(12);
    expect(incIndex.calculatePhysicalStock('PDR-SKF-6205')).toBe(12);

    // Negative stock overdraw (-15 when only 12 available) strictly rejected with 409
    const overdrawRes = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
      body: {
        expectedVersion: currentVersion,
        mouvements: [
          poEntryMovement,
          approvedSortieMovement,
          {
            id: 'MVT-OVERDRAW',
            ref: 'PDR-SKF-6205',
            type: 'SORTIE',
            quantite: 15,
            date: '2026-12-28',
          },
        ],
      },
    });
    expect(overdrawRes.status).toBe(409);
    expect(overdrawRes.json?.code).toBe('STOCK_NEGATIVE_PREVENTED');

    // 6. Soft-archive machine with history: suspends linked PM task, removes from active dropdowns, preserves movements/BTs
    const currentMachines = host1.gmao.dbState.machines as any[];
    const currentPm = host1.gmao.dbState.preventiveTasks as any[];
    const archiveOutcome = transitionMachineLifecycle({
      machine: currentMachines[0],
      targetStatus: 'ARCHIVEE',
      preventiveTasks: currentPm,
      actor: 'Directeur Usine',
      reason: 'Fin de vie presse',
    });
    expect(archiveOutcome.updatedMachine.lifecycle_state).toBe('ARCHIVED');
    expect(archiveOutcome.suspendedTasksCount).toBe(1);
    expect(filterActiveMachines([archiveOutcome.updatedMachine])).toHaveLength(0);

    const archivePush = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
      body: {
        expectedVersion: currentVersion,
        machines: [archiveOutcome.updatedMachine],
        preventiveTasks: archiveOutcome.updatedPreventiveTasks,
      },
    });
    expect(archivePush.status).toBe(200);
    currentVersion = archivePush.json.version;

    // 7. Hot SQLite VACUUM INTO backup + integrity verification
    const backupRes = await sendHttpRequest({
      port: host1.port,
      method: 'POST',
      path: '/api/gmao/db/backup',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(backupRes.status).toBe(201);
    const backupFilePath = String(backupRes.json?.data?.backupFile || '');
    expect(backupFilePath).toMatch(/\.db$/);
    expect(backupRes.json?.data?.sizeBytes).toBeGreaterThan(0);
    expect(fs.existsSync(backupFilePath)).toBe(true);
    const checkDb = new DatabaseSync(backupFilePath, { readOnly: true });
    try {
      const quickRow = checkDb.prepare('PRAGMA quick_check(1)').get() as Record<string, unknown>;
      expect(String(Object.values(quickRow)[0]).toLowerCase()).toBe('ok');
    } finally {
      checkDb.close();
    }

    // 8. Cryptographic Server Audit Chain Verification
    const auditRes = await sendHttpRequest({
      port: host1.port,
      method: 'GET',
      path: '/api/gmao/audit?limit=100',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(auditRes.status).toBe(200);
    expect(auditRes.json?.integrity?.isValid).toBe(true);
    const entries = [...(auditRes.json?.data || [])].reverse();
    expect(entries.length).toBeGreaterThanOrEqual(4);
    const chainCheck = verifyServerAuditChain(entries);
    expect(chainCheck.isValid).toBe(true);

    // 9. Restart Survival Verification against the exact same SQLite file
    await stopHost({ server: host1.server, cleanup: host1.gmao.cleanup });
    const host2 = await startHost(dir);

    const adminLogin2 = await loginToNexusHost({
      hostUrl: host2.hostUrl,
      identifier: 'admin-fat',
      password: ADMIN_PASS,
    });
    expect(adminLogin2.ok).toBe(true);

    const afterRestart = await sendHttpRequest({
      port: host2.port,
      method: 'GET',
      path: '/api/gmao/state',
      headers: {
        Authorization: `Bearer ${adminLogin2.data!.token}`,
        'x-gmao-client-origin': CLIENT_ORIGIN,
      },
    });
    expect(afterRestart.status).toBe(200);
    expect(afterRestart.json.version).toBe(currentVersion);
    const persistedRaw = afterRestart.json.data.rawStock as any[];
    const persistedMovs = afterRestart.json.data.mouvements as any[];
    expect(StockCalculationService.calculateStockActuel(persistedRaw[0], persistedMovs)).toBe(12);
    expect(filterActiveMachines(afterRestart.json.data.machines)).toHaveLength(0);
    expect((afterRestart.json.data.correctiveInterventions as any[]).length).toBeGreaterThanOrEqual(1);
    expect((afterRestart.json.data.auditEvents as any[]).some((e) => e.id === 'AUD-INIT-01')).toBe(
      true
    );
  });

  it('FAT-03: Demo Mode explicit injection and clearAllForRealFactory round-trip cleanly back to empty factory state', async () => {
    const memStore = new Map<string, string>();
    const prevStorage = (globalThis as Record<string, unknown>).localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        get length() {
          return memStore.size;
        },
        key: (index: number) => Array.from(memStore.keys())[index] ?? null,
        getItem: (key: string) => (memStore.has(key) ? memStore.get(key)! : null),
        setItem: (key: string, val: string) => {
          memStore.set(String(key), String(val));
        },
        removeItem: (key: string) => {
          memStore.delete(String(key));
        },
        clear: () => {
          memStore.clear();
        },
      },
    });
    try {
      const demoResult = DataGateway.loadDemoData(useGmaoStore.getState());
      expect(demoResult.pipelineReport.success).toBe(true);
      expect(demoResult.machinesCount).toBeGreaterThan(0);
      expect(demoResult.stockCount).toBeGreaterThan(0);
      const loadedState = useGmaoStore.getState();
      expect(loadedState.machines.length).toBeGreaterThan(0);
      expect(loadedState.rawStock.length).toBeGreaterThan(0);

      await DataGateway.clearAllForRealFactory(useGmaoStore.getState());
      const clearedState = useGmaoStore.getState();
      expect(clearedState.machines).toHaveLength(0);
      expect(clearedState.rawStock).toHaveLength(0);
      expect(clearedState.mouvements).toHaveLength(0);
      expect(clearedState.preventiveTasks).toHaveLength(0);
      expect(clearedState.correctiveInterventions).toHaveLength(0);
      expect(storageService.getItem(STORAGE_KEYS.START_MODE)).toBe('empty');
    } finally {
      if (prevStorage === undefined) {
        delete (globalThis as Record<string, unknown>).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          configurable: true,
          writable: true,
          value: prevStorage,
        });
      }
    }
  });

  it('FAT-04: AccessLogService operates 100% offline with zero external fetches and fetchServerState flags authRejected on HTTP 401', async () => {
    const originalFetch = global.fetch;
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({
        success: false,
        error: 'Unauthorized',
        message: 'API Token invalide ou manquant.',
      }),
    });
    global.fetch = fetchSpy as unknown as typeof fetch;

    try {
      // 1. Login access logging must make zero outbound external requests (no api.ipify.org beacon)
      const sessionId = await accessLogService.recordLogin({
        id: 'USR-ADMIN',
        name: 'Directeur Usine',
        role: 'ADMIN',
      });
      expect(sessionId).toMatch(/^SESS-/);
      expect(fetchSpy).not.toHaveBeenCalled();

      // 2. fetchServerState surfaces authRejected=true on HTTP 401 so background pollers pause cleanly
      const serverCheck = await serverSyncService.fetchServerState();
      expect(serverCheck.online).toBe(false);
      expect(serverCheck.authRejected).toBe(true);
    } finally {
      global.fetch = originalFetch;
    }
  });
});
