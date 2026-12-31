// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { createSqliteStateStore } from '../../server/persistence/sqliteStateStore.ts';
import { mountImportStreamRoutes } from '../../server/routes/importStreamRoutes.ts';
import type { GmaoApiRequest } from '../../server/types.ts';

async function startStreamTestApp(initialRole: string) {
  let currentRole = initialRole;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-g5-stream-'));
  const dbPath = path.join(tmpDir, 'g5.sqlite');
  const sqliteStore = createSqliteStateStore({ dbFile: dbPath });
  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use((req, _res, next) => {
    (req as GmaoApiRequest).resolvedServerActor = {
      claimedRole: currentRole,
      effectiveRole: currentRole,
      actorId: `ACTOR-${currentRole}`,
      actorName: `User ${currentRole}`,
      identityStatus: 'VERIFIED',
      roleSpoofDetected: false,
      isArchivedActor: false,
      sessionVerified: true,
    };
    next();
  });
  mountImportStreamRoutes(app, {
    sqliteStore,
    withStateMutationLock: async (fn) => fn(),
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    sqliteStore,
    setRole: (nextRole: string) => {
      currentRole = nextRole;
    },
    close: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      sqliteStore.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

describe('G5-03 & G5-11 — Streaming Import Entity RBAC Parity, Forbidden Entities & LOTO Commit Invariant (Node/SQLite)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('blocks RESPONSABLE_MAINTENANCE from strict admin-only entities and REPLACE mode, and blocks TECHNICIEN entirely', async () => {
    const srv = await startStreamTestApp('RESPONSABLE_MAINTENANCE');
    cleanups.push(srv.close);

    for (const entity of ['users', 'authAccounts', 'currencyConfig']) {
      const res = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity, mode: 'MERGE' }),
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.code).toBe('IMPORT_ENTITY_RBAC_DENIED');
    }

    const replaceRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'zones', mode: 'REPLACE' }),
    });
    expect(replaceRes.status).toBe(403);
    const replaceBody = await replaceRes.json();
    expect(replaceBody.code).toBe('IMPORT_REPLACE_REQUIRES_ADMIN');

    srv.setRole('TECHNICIEN');
    const techRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'machines', mode: 'MERGE' }),
    });
    expect(techRes.status).toBe(403);
    const techBody = await techRes.json();
    expect(techBody.code).toBe('IMPORT_FORBIDDEN');
  });

  it('re-validates RBAC on commit (TOCTOU guard if role is downgraded between start and commit)', async () => {
    const srv = await startStreamTestApp('ADMIN');
    cleanups.push(srv.close);

    const startRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'zones', mode: 'REPLACE' }),
    });
    expect(startRes.status).toBe(201);
    const startBody = await startRes.json();
    const batchId = startBody.data.batchId as string;
    expect(batchId).toBeTruthy();

    const chunkRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batchId}/chunk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Chunk-Index': '0' },
      body: JSON.stringify({
        chunkIndex: 0,
        rows: [{ id_zone: 'Z-TOCTOU', nom_zone: 'Zone TOCTOU' }],
      }),
    });
    expect(chunkRes.status).toBe(200);

    // Downgrade session role before commit -> REPLACE commit denied even though start succeeded as ADMIN
    srv.setRole('RESPONSABLE_MAINTENANCE');
    const commitRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batchId}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(commitRes.status).toBe(403);
    const commitBody = await commitRes.json();
    expect(commitBody.code).toBe('IMPORT_REPLACE_REQUIRES_ADMIN');
  });

  it('blocks currencyConfig streaming import even for ADMIN and enforces LOTO invariant on correctiveInterventions commit', async () => {
    const srv = await startStreamTestApp('ADMIN');
    cleanups.push(srv.close);

    // 1. currencyConfig forbidden even for ADMIN
    const currRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'currencyConfig', mode: 'MERGE' }),
    });
    expect(currRes.status).toBe(403);
    const currBody = await currRes.json();
    expect(currBody.code).toBe('ENTITY_STREAM_PROTECTED');

    // 2. correctiveInterventions with violated LOTO (CLOTURE while LOCKED with active padlocks) -> 409 LOTO_CONSISTENCY_VIOLATION
    const startRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entity: 'correctiveInterventions', mode: 'MERGE' }),
    });
    expect(startRes.status).toBe(201);
    const startBody = await startRes.json();
    const batchId = startBody.data.batchId as string;

    const chunkRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batchId}/chunk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Chunk-Index': '0' },
      body: JSON.stringify({
        chunkIndex: 0,
        rows: [
          {
            id: 'BT-LOTO-BAD',
            code_machine: 'M-ACT',
            statut: 'CLOTURE',
            loto: {
              required: true,
              status: 'LOCKED',
              activeLocks: [{ technicianId: 'TECH-1', padlockCode: 'CAD-01' }],
            },
          },
        ],
      }),
    });
    expect(chunkRes.status).toBe(200);

    const commitRes = await fetch(`${srv.baseUrl}/api/gmao/import/stream/${batchId}/commit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(commitRes.status).toBe(409);
    const commitBody = await commitRes.json();
    expect(commitBody.code).toBe('LOTO_CONSISTENCY_VIOLATION');
  });
});
