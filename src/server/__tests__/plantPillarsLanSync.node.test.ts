import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createGmaoApiApp } from '../../../server.ts';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto.ts';

function makePbkdf2Hash(plainPassword: string): string {
  const salt = randomBytesHex(16);
  const iterations = 10_000;
  const derived = pbkdf2Sha256Hex(plainPassword, salt, iterations, 32);
  return `pbkdf2:v1:${salt}:${iterations}:${derived}`;
}

async function loginSession(hostUrl: string, identifier: string, password: string): Promise<string> {
  const res = await fetch(`${hostUrl}/api/gmao/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const json = (await res.json()) as { ok?: boolean; token?: string; message?: string };
  assert.equal(res.status, 200, `Login failed for ${identifier}: ${json?.message || res.status}`);
  assert.ok(json.token, `Missing token for ${identifier}`);
  return json.token;
}

function authHeaders(token: string, actorId: string, actorRole: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    Authorization: `Bearer ${token}`,
    'X-GMAO-SESSION': token,
    'x-gmao-actor-id': actorId,
    'x-gmao-role': actorRole,
    'x-gmao-client-origin': 'gmao-web-client',
  };
}

test('LAN SQLite Multi-Client Sync for 5 Plant Pillar Entities (OEE, ILUO, TPM Fuguai, Metrology) + RBAC + Lifecycle Guards + Cold Restart Durability', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-pillars-lan-'));
  const adminPass = 'AdminPillar#2026';
  const supPass = 'SupervisorPillar#2026';
  const techPass = 'TechPillar#2026';
  const viewerPass = 'ViewerPillar#2026';

  const gmao = createGmaoApiApp({
    dataDir: tmpDir,
    storageEngine: 'sqlite',
    isProduction: false,
    initialState: {
      users: [
        {
          id: 'USR-ADMIN',
          username: 'admin-p',
          nom: 'Admin Usine',
          role: 'ADMIN',
          is_active: true,
          passwordHash: makePbkdf2Hash(adminPass),
        },
        {
          id: 'USR-SUP',
          username: 'sup-p',
          nom: 'Responsable Maintenance',
          role: 'RESPONSABLE_MAINTENANCE',
          is_active: true,
          passwordHash: makePbkdf2Hash(supPass),
        },
        {
          id: 'USR-TECH',
          username: 'tech-p',
          nom: 'Technicien Atelier',
          role: 'TECHNICIEN',
          is_active: true,
          passwordHash: makePbkdf2Hash(techPass),
        },
        {
          id: 'USR-VIEW',
          username: 'viewer-p',
          nom: 'Observateur',
          role: 'VIEWER',
          is_active: true,
          passwordHash: makePbkdf2Hash(viewerPass),
        },
      ],
    },
  });

  const server = await new Promise<import('node:http').Server>((resolve) => {
    const srv = gmao.app.listen(0, '127.0.0.1', () => resolve(srv));
  });

  let closed = false;
  const closeFirstServer = async () => {
    if (closed) return;
    closed = true;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    gmao.cleanup();
  };

  t.after(async () => {
    await closeFirstServer();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const port = (server.address() as AddressInfo).port;
  const hostUrl = `http://127.0.0.1:${port}`;

  const [adminToken, supToken, techToken, viewerToken] = await Promise.all([
    loginSession(hostUrl, 'admin-p', adminPass),
    loginSession(hostUrl, 'sup-p', supPass),
    loginSession(hostUrl, 'tech-p', techPass),
    loginSession(hostUrl, 'viewer-p', viewerPass),
  ]);

  // 1. Client A (ADMIN) pushes initial OEE log, ILUO matrix for TECH-01, and calibrated Metrology Instrument
  const pushA = await fetch(`${hostUrl}/api/gmao/state`, {
    method: 'POST',
    headers: authHeaders(adminToken, 'USR-ADMIN', 'ADMIN'),
    body: JSON.stringify({
      merge: true,
      oeeShiftLogs: [
        {
          id: 'OEE-001',
          month: '2026-12',
          machineScope: 'M-01',
          shiftLabel: 'Poste Matin',
          createdAt: '2026-12-29T08:00:00.000Z',
        },
      ],
      iluoPolyvalenceMatrix: {
        levelsByTech: { 'TECH-01': { ELEC: 4, MECA: 3 } },
        requiredSkillsByMachine: { 'M-01': ['ELEC', 'MECA'] },
        criticalityByMachine: { 'M-01': 'A' },
      },
      metrologyInstruments: [
        {
          instrumentId: 'INST-001',
          serialNumber: 'MIC-2026-01',
          designation: 'Micromètre 0-25mm',
          unit: 'mm',
          status: 'ACTIVE_CALIBRATED',
          calibrationExpiryEpochMs: Date.UTC(2027, 5, 1),
          expandedUncertainty: 0.002,
          updatedAtIso: '2026-12-29T08:05:00.000Z',
        },
      ],
    }),
  });
  assert.equal(pushA.status, 200);

  // 2. Client B (RESPONSABLE_MAINTENANCE) concurrently merges a second OEE log and ILUO levels for TECH-02
  const pushB = await fetch(`${hostUrl}/api/gmao/state`, {
    method: 'POST',
    headers: authHeaders(supToken, 'USR-SUP', 'RESPONSABLE_MAINTENANCE'),
    body: JSON.stringify({
      merge: true,
      oeeShiftLogs: [
        {
          id: 'OEE-002',
          month: '2026-12',
          machineScope: 'M-02',
          shiftLabel: 'Poste Soir',
          createdAt: '2026-12-29T16:00:00.000Z',
        },
      ],
      iluoPolyvalenceMatrix: {
        levelsByTech: { 'TECH-02': { HYDR: 4 }, 'TECH-01': { HYDR: 2 } },
        requiredSkillsByMachine: { 'M-02': ['HYDR'] },
        criticalityByMachine: { 'M-02': 'B' },
      },
    }),
  });
  assert.equal(pushB.status, 200);
  const pushBJson = (await pushB.json()) as { data: Record<string, any> };
  assert.equal(pushBJson.data.oeeShiftLogs.length, 2, 'Both concurrent OEE logs must be preserved');
  assert.deepEqual(
    pushBJson.data.iluoPolyvalenceMatrix.levelsByTech['TECH-01'],
    { ELEC: 4, MECA: 3, HYDR: 2 },
    'Nested ILUO skills for TECH-01 must merge without losing Client A skills'
  );
  assert.deepEqual(pushBJson.data.iluoPolyvalenceMatrix.levelsByTech['TECH-02'], { HYDR: 4 });
  assert.deepEqual(pushBJson.data.iluoPolyvalenceMatrix.requiredSkillsByMachine, {
    'M-01': ['ELEC', 'MECA'],
    'M-02': ['HYDR'],
  });

  // 3. Client C (TECHNICIEN) pushes shop-floor TPM Fuguai tag + Metrology Measurement,
  //    while attempting to tamper with metrologyInstruments and iluoPolyvalenceMatrix (must be stripped!)
  const pushC = await fetch(`${hostUrl}/api/gmao/state`, {
    method: 'POST',
    headers: authHeaders(techToken, 'USR-TECH', 'TECHNICIEN'),
    body: JSON.stringify({
      merge: true,
      tpmFuguaiTags: [
        {
          tagId: 'FUG-100',
          machineId: 'M-01',
          color: 'RED_MAINTENANCE_SPECIALIST',
          category: 'FLUID_LEAK',
          status: 'OPEN',
          description: 'Fuite vérin principal',
          reportedById: 'USR-TECH',
          openedAtEpochMs: 1_767_000_000_000,
        },
      ],
      metrologyMeasurements: [
        {
          measurementId: 'MES-100',
          instrumentId: 'INST-001',
          measuredValue: 20.005,
          lowerSpecLimit: 19.98,
          upperSpecLimit: 20.02,
          recordedAtEpochMs: 1_767_000_100_000,
          operatorName: 'Technicien Atelier',
        },
      ],
      // Adversarial unauthorized mutations by TECHNICIEN — server RBAC must strip these
      metrologyInstruments: [
        {
          instrumentId: 'INST-001',
          serialNumber: 'MIC-2026-01',
          status: 'LOST',
          updatedAtIso: '2026-12-30T00:00:00.000Z',
        },
      ],
      iluoPolyvalenceMatrix: {
        levelsByTech: { 'USR-TECH': { ELEC: 4 } },
      },
    }),
  });
  assert.equal(pushC.status, 200);
  const pushCJson = (await pushC.json()) as { data: Record<string, any> };
  assert.equal(pushCJson.data.tpmFuguaiTags.length, 1);
  assert.equal(pushCJson.data.metrologyMeasurements.length, 1);
  assert.equal(
    pushCJson.data.metrologyInstruments[0].status,
    'ACTIVE_CALIBRATED',
    'TECHNICIEN must NOT be able to alter metrologyInstruments in bulk state push'
  );
  assert.equal(
    pushCJson.data.iluoPolyvalenceMatrix.levelsByTech['USR-TECH'],
    undefined,
    'TECHNICIEN must NOT be able to self-grant ILUO levels'
  );

  // 4. Direct entity RBAC checks:
  //    - TECHNICIEN blocked (403) on POST /metrologyInstruments and /iluoPolyvalenceMatrix
  //    - TECHNICIEN blocked (403) on DELETE /metrologyMeasurements/MES-100 (ISO 10012 history guard)
  //    - VIEWER blocked (403) on POST /tpmFuguaiTags
  const forbiddenInst = await fetch(`${hostUrl}/api/gmao/metrologyInstruments`, {
    method: 'POST',
    headers: authHeaders(techToken, 'USR-TECH', 'TECHNICIEN'),
    body: JSON.stringify({ instrumentId: 'INST-ROGUE', serialNumber: 'ROGUE' }),
  });
  assert.equal(forbiddenInst.status, 403);

  const forbiddenIluo = await fetch(`${hostUrl}/api/gmao/iluoPolyvalenceMatrix`, {
    method: 'POST',
    headers: authHeaders(techToken, 'USR-TECH', 'TECHNICIEN'),
    body: JSON.stringify({ levelsByTech: { 'USR-TECH': { ELEC: 4 } } }),
  });
  assert.equal(forbiddenIluo.status, 403);

  const forbiddenDelMeas = await fetch(`${hostUrl}/api/gmao/metrologyMeasurements/MES-100`, {
    method: 'DELETE',
    headers: authHeaders(techToken, 'USR-TECH', 'TECHNICIEN'),
  });
  assert.equal(forbiddenDelMeas.status, 403);

  const forbiddenViewer = await fetch(`${hostUrl}/api/gmao/tpmFuguaiTags`, {
    method: 'POST',
    headers: authHeaders(viewerToken, 'USR-VIEW', 'VIEWER'),
    body: JSON.stringify({ tagId: 'FUG-VIEW', status: 'OPEN' }),
  });
  assert.equal(forbiddenViewer.status, 403);

  // 5. Lifecycle Guard: Resolve FUG-100, then push a stale OPEN copy with a skewed future clock -> RESOLVED must win!
  const resolvePush = await fetch(`${hostUrl}/api/gmao/state`, {
    method: 'POST',
    headers: authHeaders(supToken, 'USR-SUP', 'RESPONSABLE_MAINTENANCE'),
    body: JSON.stringify({
      merge: true,
      tpmFuguaiTags: [
        {
          tagId: 'FUG-100',
          machineId: 'M-01',
          color: 'RED_MAINTENANCE_SPECIALIST',
          category: 'FLUID_LEAK',
          status: 'RESOLVED',
          description: 'Fuite vérin principal',
          reportedById: 'USR-TECH',
          openedAtEpochMs: 1_767_000_000_000,
          resolvedById: 'USR-SUP',
          resolvedAtEpochMs: 1_767_000_500_000,
          rootCountermeasure: 'Remplacement joint torique et purge',
        },
      ],
    }),
  });
  assert.equal(resolvePush.status, 200);

  const staleOpenPush = await fetch(`${hostUrl}/api/gmao/state`, {
    method: 'POST',
    headers: authHeaders(techToken, 'USR-TECH', 'TECHNICIEN'),
    body: JSON.stringify({
      merge: true,
      tpmFuguaiTags: [
        {
          tagId: 'FUG-100',
          machineId: 'M-01',
          color: 'RED_MAINTENANCE_SPECIALIST',
          category: 'FLUID_LEAK',
          status: 'OPEN',
          description: 'Fuite vérin principal',
          reportedById: 'USR-TECH',
          openedAtEpochMs: 1_767_999_999_999,
        },
      ],
    }),
  });
  assert.equal(staleOpenPush.status, 200);
  const staleJson = (await staleOpenPush.json()) as { data: Record<string, any> };
  const mergedTag = staleJson.data.tpmFuguaiTags.find((x: any) => x.tagId === 'FUG-100');
  assert.equal(mergedTag?.status, 'RESOLVED', 'Stale OPEN Fuguai tag must never regress a RESOLVED tag');

  // 6. Cold Restart Durability: Shut down SQLite host and open a brand-new server instance on the same SQLite file
  await closeFirstServer();

  const restarted = createGmaoApiApp({
    dataDir: tmpDir,
    storageEngine: 'sqlite',
    isProduction: false,
  });
  const server2 = await new Promise<import('node:http').Server>((resolve) => {
    const srv = restarted.app.listen(0, '127.0.0.1', () => resolve(srv));
  });
  t.after(async () => {
    await new Promise<void>((resolve) => server2.close(() => resolve()));
    restarted.cleanup();
  });

  const hostUrl2 = `http://127.0.0.1:${(server2.address() as AddressInfo).port}`;
  const adminToken2 = await loginSession(hostUrl2, 'admin-p', adminPass);
  const stateRes = await fetch(`${hostUrl2}/api/gmao/state`, {
    method: 'GET',
    headers: authHeaders(adminToken2, 'USR-ADMIN', 'ADMIN'),
  });
  assert.equal(stateRes.status, 200);
  const stateJson = (await stateRes.json()) as { data: Record<string, any> };

  assert.equal(stateJson.data.oeeShiftLogs.length, 2);
  assert.deepEqual(stateJson.data.iluoPolyvalenceMatrix.levelsByTech['TECH-01'], {
    ELEC: 4,
    MECA: 3,
    HYDR: 2,
  });
  assert.equal(stateJson.data.tpmFuguaiTags.length, 1);
  assert.equal(stateJson.data.tpmFuguaiTags[0].status, 'RESOLVED');
  assert.equal(stateJson.data.metrologyInstruments.length, 1);
  assert.equal(stateJson.data.metrologyInstruments[0].instrumentId, 'INST-001');
  assert.equal(stateJson.data.metrologyMeasurements.length, 1);
  assert.equal(stateJson.data.metrologyMeasurements[0].measurementId, 'MES-100');
});
