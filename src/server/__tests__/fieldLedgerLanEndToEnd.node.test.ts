import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createGmaoApiApp } from '../../../server.ts';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto.ts';
import {
  fetchNexusFieldSnapshot,
  loginToNexusHost,
  logoutFromNexusHost,
  pushNexusFieldReturn,
} from '../../../solo-field-ledger/src/platform/nexusLanClient.ts';
import type { FieldLedgerReturnPayloadV1 } from '../../../solo-field-ledger/src/domain/soloNexusBridge.ts';

function makePbkdf2Hash(plainPassword: string): string {
  const salt = randomBytesHex(16);
  const iterations = 10_000;
  const derived = pbkdf2Sha256Hex(plainPassword, salt, iterations, 32);
  return `pbkdf2:v1:${salt}:${iterations}:${derived}`;
}

test('End-to-end Nexus LAN Router <-> solo-field-ledger client protocol (auth, snapshot pull, Maker-Checker push, idempotent replay, 409 stock guard, logout)', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-fl-lan-e2e-'));
  const gmao = createGmaoApiApp({
    dataDir: tmpDir,
    storageEngine: 'sqlite',
    isProduction: false,
  });

  const adminPass = 'NexusAdmin#2026';
  const techPass = 'FieldTech#2026';

  gmao.dbState.users = [
    {
      id: 'USR-ADMIN',
      username: 'admin-lan',
      nom: 'Admin Coordinateur',
      role: 'ADMIN',
      is_active: true,
      passwordHash: makePbkdf2Hash(adminPass),
    },
    {
      id: 'TECH-01',
      username: 'tech-lan',
      nom: 'Karim Atelier',
      role: 'TECHNICIEN',
      is_active: true,
      passwordHash: makePbkdf2Hash(techPass),
    },
  ];
  gmao.dbState.technicians = [
    {
      id_technician: 'TECH-01',
      id: 'TECH-01',
      nom: 'Karim Atelier',
      specialite: 'Électromécanique',
      is_active: true,
    },
  ];
  gmao.dbState.zones = [
    { id_zone: 'Z-ATELIER', code: 'Z-ATELIER', nom: 'Atelier Central' },
  ];
  gmao.dbState.machines = [
    {
      id_machine_registered: 'M-ELV-06',
      code: 'ELV-06',
      nom: 'Élévateur Principal 06',
      id_zone_default: 'Z-ATELIER',
      compteur_actuel: 1200,
      status: 'ACTIF',
    },
  ];
  gmao.dbState.rawStock = [
    {
      ref: 'PDR-ROUL-6205',
      designation: 'Roulement 6205-2RS',
      stockInitial: 5,
      stockMin: 2,
      prixUnitaire: 14.5,
      categorie: 'Mécanique',
    },
  ];
  gmao.dbState.mouvements = [];
  gmao.dbState.correctiveInterventions = [];
  gmao.dbState.preventiveExecutions = [];
  gmao.dbState.sortieDemands = [];

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const srv = gmao.app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  t.after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    gmao.cleanup();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const port = (server.address() as AddressInfo).port;
  const hostUrl = `http://127.0.0.1:${port}`;

  // 1. Snapshot without valid token is blocked
  const unauthSnap = await fetchNexusFieldSnapshot({
    hostUrl,
    token: 'GMAO1.fake.0000000000000000000000000000000000000000000000000000000000000000',
  });
  assert.equal(unauthSnap.ok, false);
  assert.equal(unauthSnap.status, 403);

  // 2. TECHNICIEN login -> pull live snapshot
  const techLogin = await loginToNexusHost({
    hostUrl,
    identifier: 'tech-lan',
    password: techPass,
  });
  assert.equal(techLogin.ok, true, techLogin.error ?? 'Expected tech login to succeed');
  assert.ok(techLogin.data?.token);
  assert.equal(techLogin.data?.actor.role, 'TECHNICIEN');

  const snapshot = await fetchNexusFieldSnapshot({
    hostUrl,
    token: techLogin.data!.token,
  });
  assert.equal(snapshot.ok, true, snapshot.error ?? 'Expected snapshot fetch to succeed');
  assert.equal(snapshot.data?.payload.schema, 'GMAO_NEXUS_SOLO_BRIDGE_V1');
  assert.equal(snapshot.data?.payload.machines?.length, 1);
  assert.equal(snapshot.data?.payload.spareParts?.length, 1);
  assert.equal(snapshot.data?.fieldRoster.length, 1);

  // 3. TECHNICIEN return push -> clamped to MAKER_CHECKER_PENDING (sortieDemands, zero direct rawStock deduction)
  const techEnvelope: FieldLedgerReturnPayloadV1 = {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId: 'env-tech-e2e-001',
    exportedAt: '2026-12-26T12:00:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Karim Atelier',
      employeeId: 'TECH-01',
      role: 'TECHNICIEN',
    },
    zones: [],
    machines: [
      {
        id: 'M-ELV-06',
        code: 'ELV-06',
        name: 'Élévateur Principal 06',
        operatingHours: 1245,
      },
    ],
    records: [
      {
        id: 'rec-tech-001',
        refNumber: 'BT-FL-001',
        machineId: 'M-ELV-06',
        machineCode: 'ELV-06',
        type: 'corrective',
        date: '2026-12-26',
        title: 'Vibration palier moteur ELV-06',
        status: 'Opérationnel',
        technician: 'Karim Atelier',
        summary: 'Remplacement roulement 6205-2RS',
      },
    ],
    stockMovements: [
      {
        id: 'mov-tech-001',
        sku: 'PDR-ROUL-6205',
        kind: 'SORTIE',
        delta: -2,
        actor: 'Karim Atelier',
        reason: 'Sortie terrain BT-FL-001',
        machineCode: 'ELV-06',
        timestamp: '2026-12-26T12:00:00.000Z',
      },
    ],
  };

  const firstPush = await pushNexusFieldReturn({
    hostUrl,
    token: techLogin.data!.token,
    payload: techEnvelope,
  });
  assert.equal(firstPush.kind, 'acked');
  if (firstPush.kind === 'acked') {
    assert.equal(firstPush.alreadyIngested, false);
    assert.equal(firstPush.governanceMode, 'MAKER_CHECKER_PENDING');
    assert.equal(firstPush.summary?.movementsAdded, 0);
    assert.equal(firstPush.summary?.pendingSortieDemandsCreated, 1);
    assert.ok((firstPush.summary?.makerCheckerClampedCount ?? 0) >= 1);
  }
  assert.equal((gmao.dbState.mouvements as unknown[]).length, 0);
  assert.equal((gmao.dbState.sortieDemands as unknown[]).length, 1);

  // 4. Duplicate envelopeId replay -> idempotent alreadyIngested = true, zero duplicate rows
  const replayPush = await pushNexusFieldReturn({
    hostUrl,
    token: techLogin.data!.token,
    payload: techEnvelope,
  });
  assert.equal(replayPush.kind, 'acked');
  if (replayPush.kind === 'acked') {
    assert.equal(replayPush.alreadyIngested, true);
  }
  assert.equal((gmao.dbState.sortieDemands as unknown[]).length, 1);

  // 5. Logout revokes token immediately
  const logoutRes = await logoutFromNexusHost({
    hostUrl,
    token: techLogin.data!.token,
  });
  assert.equal(logoutRes.ok, true);

  const afterLogoutSnap = await fetchNexusFieldSnapshot({
    hostUrl,
    token: techLogin.data!.token,
  });
  assert.equal(afterLogoutSnap.ok, false);
  assert.equal(afterLogoutSnap.status, 403);

  // 6. ADMIN login -> negative stock push triggers 409 conflict without corrupting state
  const adminLogin = await loginToNexusHost({
    hostUrl,
    identifier: 'admin-lan',
    password: adminPass,
  });
  assert.equal(adminLogin.ok, true, adminLogin.error ?? 'Expected admin login to succeed');

  const negativeStockEnvelope: FieldLedgerReturnPayloadV1 = {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId: 'env-admin-overdraw-001',
    exportedAt: '2026-12-26T12:10:00.000Z',
    source: 'FIELD_LEDGER',
    operator: {
      fullName: 'Admin Coordinateur',
      employeeId: 'USR-ADMIN',
      role: 'ADMIN',
    },
    zones: [],
    machines: [],
    records: [],
    stockMovements: [
      {
        id: 'mov-overdraw-001',
        sku: 'PDR-ROUL-6205',
        kind: 'SORTIE',
        delta: -99,
        actor: 'Admin Coordinateur',
        reason: 'Test sur-consommation bloquée',
        machineCode: 'ELV-06',
        timestamp: '2026-12-26T12:10:00.000Z',
      },
    ],
  };

  const conflictRes = await pushNexusFieldReturn({
    hostUrl,
    token: adminLogin.data!.token,
    payload: negativeStockEnvelope,
  });
  assert.equal(conflictRes.kind, 'conflict');
  if (conflictRes.kind === 'conflict') {
    assert.equal(conflictRes.httpStatus, 409);
    assert.equal(conflictRes.code, 'STOCK_NEGATIVE_PREVENTED');
  }
  assert.equal((gmao.dbState.mouvements as unknown[]).length, 0);
});
