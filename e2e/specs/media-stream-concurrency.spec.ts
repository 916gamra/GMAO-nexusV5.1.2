import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../src/core/security/nativeCrypto';
import type { FieldLedgerReturnPayloadV1 } from '../../src/core/workspace/soloFieldLedgerBridge';

/**
 * Valid binary image fixtures (magic-byte verified by mediaRoutes.ts):
 * - 1x1 lossless WebP (RIFF....WEBP)
 * - 1x1 transparent PNG (89 50 4E 47 0D 0A 1A 0A)
 * - Minimal JPEG SOI/APP0/EOI header (FF D8 FF E0 ... FF D9)
 */
const VALID_WEBP_BASE64 = 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';
const VALID_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const VALID_JPEG_BASE64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

function makePbkdf2Hash(plainPassword: string): string {
  const saltHex = randomBytesHex(16);
  const hashHex = pbkdf2Sha256Hex(plainPassword, saltHex, 1000, 32);
  return `pbkdf2:v1:${saltHex}:1000:${hashHex}`;
}

async function advancePastBootScreens(page: Page): Promise<void> {
  const skipIntroBtn = page.getByRole('button', { name: /Passer l'intro/i });
  const introAppeared = await skipIntroBtn
    .waitFor({ state: 'visible', timeout: 6_000 })
    .then(() => true)
    .catch(() => false);
  if (introAppeared) {
    await skipIntroBtn.click({ timeout: 4_000 }).catch(() => {});
  }

  const skipSplashBtn = page.getByRole('button', { name: /Accéder directement/i });
  const splashAppeared = await skipSplashBtn
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (splashAppeared) {
    await skipSplashBtn.click({ timeout: 4_000 }).catch(() => {});
  }
}

async function activateAndLoginAdminOnPage(page: Page, orgName: string): Promise<void> {
  const TEST_LICENSE_KEY = 'CIOB-LIC-2026-ATELIER-01';
  const TEST_ADMIN_PASS = 'AdminStrongPass2026!';

  await page.goto('/');
  await advancePastBootScreens(page);

  await page.locator('#input-setup-organization').fill(orgName);
  await page.locator('#input-setup-license-key').fill(TEST_LICENSE_KEY);
  await page.locator('#input-setup-license-confirm').fill(TEST_LICENSE_KEY);
  await page.locator('#input-setup-admin-password').fill(TEST_ADMIN_PASS);
  await page.locator('#input-setup-admin-password-confirm').fill(TEST_ADMIN_PASS);
  const setupBtn = page.locator('#btn-setup-pin');
  await expect(setupBtn).toBeEnabled();
  await setupBtn.click();

  await expect(page.locator('#login-success-box')).toBeVisible({ timeout: 15_000 });
  await page.locator('#input-login-license-key').fill(TEST_LICENSE_KEY);
  await page.locator('#input-login-password').fill(TEST_ADMIN_PASS);
  await page.locator('#btn-submit-credentials').click();

  await expect(page.locator('#main-content')).toBeVisible({ timeout: 15_000 });
}

test.describe('E2E Hardening Suite (#12): Media Security, Streaming Bulk Import & OCC Concurrency', () => {
  let tempDir = '';
  let apiServer: http.Server | null = null;
  let cleanupApiApp: (() => void) | null = null;
  let apiBaseUrl = '';

  const ADMIN_PASS = 'Admin_E2E_Hardening_2026!';
  const COORD_PASS = 'Coord_E2E_Hardening_2026!';
  const TECH_PASS = 'Tech_E2E_Hardening_2026!';
  const VIEWER_PASS = 'Viewer_E2E_Hardening_2026!';
  const TEST_SESSION_SECRET = 'nexus-e2e-hardening-ephemeral-session-secret-0123456789abcdef';

  const clientHeaders = { 'x-gmao-client-origin': 'gmao-web-client' };

  async function loginAs(
    request: import('@playwright/test').APIRequestContext,
    identifier: string,
    password: string
  ): Promise<Record<string, string>> {
    const res = await request.post(`${apiBaseUrl}/api/gmao/auth/login`, {
      headers: clientHeaders,
      data: { identifier, password },
    });
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(typeof json.token).toBe('string');
    return {
      ...clientHeaders,
      Authorization: `Bearer ${json.token}`,
    };
  }

  test.beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-hardening-'));
    const initialState = {
      users: [
        {
          id: 'USR-ADMIN-12',
          username: 'admin12',
          nom: 'Admin Hardening',
          role: 'ADMIN',
          passwordHash: makePbkdf2Hash(ADMIN_PASS),
          is_active: true,
        },
        {
          id: 'USR-COORD-12',
          username: 'coord12',
          nom: 'Coordinateur Hardening',
          role: 'RESPONSABLE_MAINTENANCE',
          passwordHash: makePbkdf2Hash(COORD_PASS),
          is_active: true,
        },
        {
          id: 'USR-TECH-12',
          username: 'tech12',
          nom: 'Technicien Hardening',
          role: 'TECHNICIEN',
          passwordHash: makePbkdf2Hash(TECH_PASS),
          is_active: true,
        },
        {
          id: 'USR-VIEWER-12',
          username: 'viewer12',
          nom: 'Lecteur Hardening',
          role: 'VIEWER',
          passwordHash: makePbkdf2Hash(VIEWER_PASS),
          is_active: true,
        },
      ],
      technicians: [
        {
          id: 'TECH-E2E-12',
          id_technician: 'TECH-E2E-12',
          nom: 'Amine Terrain',
          specialite: 'Electromécanique',
          id_zone: 'Z-E2E-12',
          is_active: true,
        },
      ],
      zones: [
        {
          id: 'Z-E2E-12',
          id_zone: 'Z-E2E-12',
          code: 'Z-E2E-12',
          libelle: 'Atelier E2E #12',
        },
      ],
      machines: [
        {
          id: 'MCH-E2E-12',
          id_machine_registered: 'MCH-E2E-12',
          code_machine: 'MCH-E2E-12',
          designation: 'Compresseur Vis E2E #12',
          id_zone_default: 'Z-E2E-12',
          compteur_actuel: 2400,
          status: 'ACTIVE',
        },
      ],
      rawStock: [
        {
          ref: 'PDR-RACE-01',
          designation: 'Joint Spi Haute Pression',
          stockInitial: 5,
          prixUnitaire: 85,
          seuil: 1,
        },
      ],
      stock: [
        {
          ref: 'PDR-RACE-01',
          designation: 'Joint Spi Haute Pression',
          stockInitial: 5,
          prixUnitaire: 85,
          seuil: 1,
        },
      ],
      mouvements: [],
      correctiveInterventions: [],
      preventiveTasks: [],
      preventiveExecutions: [],
      sortieDemands: [],
      auditEvents: [],
    };

    const created = createGmaoApiApp({
      dataDir: tempDir,
      storageEngine: 'sqlite',
      isProduction: false,
      sessionSecret: TEST_SESSION_SECRET,
      enableMdns: false,
      initialState,
    });
    cleanupApiApp = created.cleanup;
    apiServer = http.createServer(created.app);
    await new Promise<void>((resolve) => {
      apiServer!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = apiServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral E2E hardening API server.');
    }
    apiBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  test.afterAll(async () => {
    if (cleanupApiApp) {
      cleanupApiApp();
      cleanupApiApp = null;
    }
    if (apiServer) {
      await new Promise<void>((resolve) => apiServer!.close(() => resolve()));
      apiServer = null;
    }
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test('1) Media lifecycle & security: WebP/PNG/JPEG round-trip, magic-byte spoofing rejection, size cap, path confinement & RBAC', async ({
    request,
  }) => {
    const coordHeaders = await loginAs(request, 'coord12', COORD_PASS);
    const techHeaders = await loginAs(request, 'tech12', TECH_PASS);
    const viewerHeaders = await loginAs(request, 'viewer12', VIEWER_PASS);

    // 1.1 Valid WebP, PNG, and JPEG upload + byte-exact download + security headers
    const fixtures: Array<{ id: string; b64: string; mime: string }> = [
      { id: `WOM_WEBP_${Date.now()}`, b64: VALID_WEBP_BASE64, mime: 'image/webp' },
      { id: `WOM_PNG_${Date.now()}`, b64: VALID_PNG_BASE64, mime: 'image/png' },
      { id: `WOM_JPG_${Date.now()}`, b64: VALID_JPEG_BASE64, mime: 'image/jpeg' },
    ];

    for (const fx of fixtures) {
      const expectedBuf = Buffer.from(fx.b64, 'base64');
      const uploadRes = await request.post(`${apiBaseUrl}/api/gmao/media`, {
        headers: techHeaders,
        data: { mediaId: fx.id, base64Data: `data:${fx.mime};base64,${fx.b64}` },
      });
      expect(uploadRes.status()).toBe(201);
      const upJson = await uploadRes.json();
      expect(upJson.mimeType).toBe(fx.mime);
      expect(upJson.sizeBytes).toBe(expectedBuf.length);

      const getRes = await request.get(`${apiBaseUrl}/api/gmao/media/${fx.id}`, {
        headers: viewerHeaders,
      });
      expect(getRes.status()).toBe(200);
      expect(getRes.headers()['content-type']).toBe(fx.mime);
      expect(getRes.headers()['x-content-type-options']).toBe('nosniff');
      expect(Buffer.from(await getRes.body())).toEqual(expectedBuf);
    }

    // 1.2 Spoofed SVG/XSS payload disguised as image/webp must be rejected by magic-byte inspection
    const spoofedSvgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64');
    const spoofRes = await request.post(`${apiBaseUrl}/api/gmao/media`, {
      headers: coordHeaders,
      data: {
        mediaId: `WOM_SPOOF_${Date.now()}`,
        base64Data: `data:image/webp;base64,${spoofedSvgB64}`,
      },
    });
    expect(spoofRes.status()).toBe(400);
    expect((await spoofRes.json()).code).toBe('INVALID_MEDIA_SIGNATURE');

    // 1.3 Path traversal mediaId rejected
    const traversalRes = await request.post(`${apiBaseUrl}/api/gmao/media`, {
      headers: coordHeaders,
      data: {
        mediaId: '../../etc/passwd',
        base64Data: VALID_WEBP_BASE64,
      },
    });
    expect(traversalRes.status()).toBe(400);
    expect((await traversalRes.json()).code).toBe('INVALID_MEDIA_ID');

    // 1.4 Oversized (> 600 KB) upload rejected with 413
    const oversizedBuf = Buffer.alloc(620 * 1024, 0x41);
    const oversizedRes = await request.post(`${apiBaseUrl}/api/gmao/media`, {
      headers: coordHeaders,
      data: {
        mediaId: `WOM_BIG_${Date.now()}`,
        base64Data: oversizedBuf.toString('base64'),
      },
    });
    expect(oversizedRes.status()).toBe(413);
    expect((await oversizedRes.json()).code).toBe('MEDIA_TOO_LARGE');

    // 1.5 RBAC: unauthenticated rejected (403), VIEWER cannot upload (403), TECHNICIEN cannot delete (403)
    const unauthGet = await request.get(`${apiBaseUrl}/api/gmao/media/${fixtures[0].id}`, {
      headers: clientHeaders,
    });
    expect(unauthGet.status()).toBe(403);

    const viewerUpload = await request.post(`${apiBaseUrl}/api/gmao/media`, {
      headers: viewerHeaders,
      data: { mediaId: `WOM_VIEW_${Date.now()}`, base64Data: VALID_WEBP_BASE64 },
    });
    expect(viewerUpload.status()).toBe(403);

    const techDelete = await request.delete(`${apiBaseUrl}/api/gmao/media/${fixtures[0].id}`, {
      headers: techHeaders,
    });
    expect(techDelete.status()).toBe(403);

    // 1.6 Coordinator deletes media cleanly -> subsequent GET returns 404
    for (const fx of fixtures) {
      const delRes = await request.delete(`${apiBaseUrl}/api/gmao/media/${fx.id}`, {
        headers: coordHeaders,
      });
      expect(delRes.status()).toBe(200);
      expect((await delRes.json()).deleted).toBe(true);

      const afterDelGet = await request.get(`${apiBaseUrl}/api/gmao/media/${fx.id}`, {
        headers: coordHeaders,
      });
      expect(afterDelGet.status()).toBe(404);
    }
  });

  test('2) Streaming bulk import API: NDJSON MERGE + duplicate chunk idempotency, malformed NDJSON rejection, ABORT cleanup, and ADMIN-only REPLACE', async ({
    request,
  }) => {
    const adminHeaders = await loginAs(request, 'admin12', ADMIN_PASS);
    const coordHeaders = await loginAs(request, 'coord12', COORD_PASS);
    const techHeaders = await loginAs(request, 'tech12', TECH_PASS);

    // 2.1 TECHNICIAN cannot start a streaming import
    const techStart = await request.post(`${apiBaseUrl}/api/gmao/import/stream/start`, {
      headers: techHeaders,
      data: { entity: 'stock', mode: 'MERGE' },
    });
    expect(techStart.status()).toBe(403);

    // 2.2 Coordinator cannot start REPLACE mode
    const coordReplace = await request.post(`${apiBaseUrl}/api/gmao/import/stream/start`, {
      headers: coordHeaders,
      data: { entity: 'zones', mode: 'REPLACE' },
    });
    expect(coordReplace.status()).toBe(403);
    expect((await coordReplace.json()).code).toBe('IMPORT_REPLACE_REQUIRES_ADMIN');

    // 2.3 Coordinator runs NDJSON MERGE stream on stock with duplicate chunk replay
    const startRes = await request.post(`${apiBaseUrl}/api/gmao/import/stream/start`, {
      headers: coordHeaders,
      data: { entity: 'stock', mode: 'MERGE' },
    });
    expect(startRes.status()).toBe(201);
    const batchId = (await startRes.json()).data.batchId as string;

    const ndjsonChunk0 = [
      JSON.stringify({ ref: 'PDR-STRM-01', designation: 'Courroie Trapézoïdale A42', stockInitial: 12, seuil: 3 }),
      JSON.stringify({ ref: 'PDR-STRM-02', designation: 'Filtre Hydraulique 10µm', stockInitial: 8, seuil: 2 }),
    ].join('\n');

    const chunk0First = await request.post(`${apiBaseUrl}/api/gmao/import/stream/${batchId}/chunk`, {
      headers: {
        ...coordHeaders,
        'Content-Type': 'application/x-ndjson',
        'x-chunk-index': '0',
      },
      data: ndjsonChunk0,
    });
    expect(chunk0First.status()).toBe(200);
    const chunk0FirstJson = await chunk0First.json();
    expect(chunk0FirstJson.data.duplicateChunk).toBe(false);
    expect(chunk0FirstJson.data.totalRows).toBe(2);

    // Replay chunkIndex 0 -> idempotent, zero extra staged rows
    const chunk0Replay = await request.post(`${apiBaseUrl}/api/gmao/import/stream/${batchId}/chunk`, {
      headers: {
        ...coordHeaders,
        'Content-Type': 'application/x-ndjson',
        'x-chunk-index': '0',
      },
      data: ndjsonChunk0,
    });
    expect(chunk0Replay.status()).toBe(200);
    const chunk0ReplayJson = await chunk0Replay.json();
    expect(chunk0ReplayJson.data.duplicateChunk).toBe(true);
    expect(chunk0ReplayJson.data.totalRows).toBe(2);

    // Malformed NDJSON line in chunk 1 rejected with 400
    const badChunk = await request.post(`${apiBaseUrl}/api/gmao/import/stream/${batchId}/chunk`, {
      headers: {
        ...coordHeaders,
        'Content-Type': 'application/x-ndjson',
        'x-chunk-index': '1',
      },
      data: '{"ref":"OK"}\n{broken-json',
    });
    expect(badChunk.status()).toBe(400);
    expect((await badChunk.json()).code).toBe('INVALID_NDJSON_LINE');

    // Commit valid staged batch
    const commitRes = await request.post(`${apiBaseUrl}/api/gmao/import/stream/${batchId}/commit`, {
      headers: coordHeaders,
    });
    expect(commitRes.status()).toBe(200);
    const commitJson = await commitRes.json();
    expect(commitJson.data.stagedRows).toBe(2);
    expect(commitJson.data.insertedCount).toBe(2);

    const stockAfterMerge = await request.get(`${apiBaseUrl}/api/gmao/stock`, {
      headers: coordHeaders,
    });
    expect(stockAfterMerge.status()).toBe(200);
    const stockList = (await stockAfterMerge.json()).data as Array<{ ref: string }>;
    expect(stockList.some((s) => s.ref === 'PDR-STRM-01')).toBe(true);
    expect(stockList.some((s) => s.ref === 'PDR-STRM-02')).toBe(true);
    expect(stockList.some((s) => s.ref === 'PDR-RACE-01')).toBe(true);

    // 2.4 Staging + ABORT leaves target collection untouched
    const abortStart = await request.post(`${apiBaseUrl}/api/gmao/import/stream/start`, {
      headers: adminHeaders,
      data: { entity: 'zones', mode: 'MERGE' },
    });
    expect(abortStart.status()).toBe(201);
    const abortBatchId = (await abortStart.json()).data.batchId as string;

    const abortChunk = await request.post(
      `${apiBaseUrl}/api/gmao/import/stream/${abortBatchId}/chunk`,
      {
        headers: adminHeaders,
        data: {
          chunkIndex: 0,
          rows: [{ id: 'Z-ABORTED', code: 'Z-ABORTED', libelle: 'Zone Jamais Committée' }],
        },
      }
    );
    expect(abortChunk.status()).toBe(200);

    const abortDel = await request.delete(`${apiBaseUrl}/api/gmao/import/stream/${abortBatchId}`, {
      headers: adminHeaders,
    });
    expect(abortDel.status()).toBe(200);

    const zonesRes = await request.get(`${apiBaseUrl}/api/gmao/zones`, { headers: adminHeaders });
    const zonesList = (await zonesRes.json()).data as Array<{ id: string }>;
    expect(zonesList.some((z) => z.id === 'Z-ABORTED')).toBe(false);
  });

  test('3) Concurrency & OCC: stale If-Match returns 409, parallel stock withdrawals prevent negative balance, and concurrent field-ledger replay is idempotent', async ({
    request,
  }) => {
    const adminHeaders = await loginAs(request, 'admin12', ADMIN_PASS);
    const coordHeaders = await loginAs(request, 'coord12', COORD_PASS);

    // 3.1 Optimistic Concurrency Control (If-Match / ETag -> 409 Conflict on stale write)
    const stateRes = await request.get(`${apiBaseUrl}/api/gmao/state`, { headers: adminHeaders });
    expect(stateRes.status()).toBe(200);
    const initialVersion = (await stateRes.json()).version as number;
    const staleEtag = `W/"v${initialVersion}"`;

    // Advance server version by adding a zone
    const firstWrite = await request.post(`${apiBaseUrl}/api/gmao/zones`, {
      headers: adminHeaders,
      data: { id: 'Z-OCC-NEW', code: 'Z-OCC-NEW', libelle: 'Zone OCC' },
    });
    expect(firstWrite.status()).toBe(201);
    const newerVersion = (await firstWrite.json()).version as number;
    expect(newerVersion).toBeGreaterThan(initialVersion);

    // Stale full collection PUT with outdated If-Match must be rejected with 409 Conflict
    const stalePut = await request.put(`${apiBaseUrl}/api/gmao/zones`, {
      headers: {
        ...adminHeaders,
        'If-Match': staleEtag,
      },
      data: [{ id: 'Z-E2E-12', code: 'Z-E2E-12', libelle: 'Overwrite attempt' }],
    });
    expect(stalePut.status()).toBe(409);
    const staleJson = await stalePut.json();
    expect(staleJson.version).toBe(newerVersion);

    // 3.2 Parallel stock withdrawal race on PDR-RACE-01 (stockInitial = 5):
    // Fire 3 concurrent Sortie requests of qty=3 simultaneously -> ONLY 1 can succeed (5 - 3 = 2),
    // the other 2 MUST fail with 409 STOCK_NEGATIVE_PREVENTED!
    const withdrawalPromises = [1, 2, 3].map((idx) =>
      request.post(`${apiBaseUrl}/api/gmao/mouvements`, {
        headers: adminHeaders,
        data: {
          id: `MVT-RACE-${idx}-${Date.now()}`,
          code_bon: `BS-RACE-${idx}`,
          type: 'Sortie',
          ref: 'PDR-RACE-01',
          quantite: 3,
          date: '2026-12-26',
          technicien: 'Amine Terrain',
          id_machine_registered: 'MCH-E2E-12',
        },
      })
    );
    const raceResults = await Promise.all(withdrawalPromises);
    const raceStatuses = raceResults.map((r) => r.status()).sort((a, b) => a - b);
    expect(raceStatuses).toEqual([201, 409, 409]);

    for (const res of raceResults) {
      if (res.status() === 409) {
        const body = await res.json();
        expect(body.code).toBe('STOCK_NEGATIVE_PREVENTED');
      }
    }

    // 3.3 Concurrent Field-Ledger Return replay race with the exact same envelopeId:
    // Exactly 1 must ingest (201, alreadyIngested: false) and 1 must be idempotent (200, alreadyIngested: true)
    const raceEnvelopeId = `ENV-RACE-${Date.now()}`;
    const racePayload: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId: raceEnvelopeId,
      exportedAt: new Date().toISOString(),
      source: 'FIELD_LEDGER',
      operator: {
        fullName: 'Amine Terrain',
        employeeId: 'TECH-E2E-12',
        role: 'TECHNICIEN',
      },
      zones: [],
      machines: [],
      records: [
        {
          id: `BT-RACE-${Date.now()}`,
          refNumber: 'BT-RACE-001',
          machineId: 'MCH-E2E-12',
          machineCode: 'MCH-E2E-12',
          type: 'corrective',
          date: '2026-12-26',
          title: 'Contrôle soupape compresseur',
          status: 'closed',
          technician: 'TECH-E2E-12',
          actions: 'Nettoyage clapet',
          interventionDuration: '20',
        },
      ],
      stockMovements: [
        {
          id: `MVT-FL-RACE-${Date.now()}`,
          sku: 'PDR-RACE-01',
          kind: 'SORTIE',
          delta: 1,
          actor: 'TECH-E2E-12',
          reason: 'Sortie BT-RACE-001',
          recordRef: 'BT-RACE-001',
          machineCode: 'MCH-E2E-12',
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const [flA, flB] = await Promise.all([
      request.post(`${apiBaseUrl}/api/gmao/field-ledger/return`, {
        headers: coordHeaders,
        data: racePayload,
      }),
      request.post(`${apiBaseUrl}/api/gmao/field-ledger/return`, {
        headers: coordHeaders,
        data: racePayload,
      }),
    ]);

    const flStatuses = [flA.status(), flB.status()].sort((a, b) => a - b);
    expect(flStatuses).toEqual([200, 201]);

    const flBodies = await Promise.all([flA.json(), flB.json()]);
    expect(flBodies.filter((b) => b.alreadyIngested === false)).toHaveLength(1);
    expect(flBodies.filter((b) => b.alreadyIngested === true)).toHaveLength(1);
  });

  test('4) Browser UI flow: StreamingBulkImportCard uploads real .ndjson file through live SQLite staging & ACID commit', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000);
    const uncaughtErrors: string[] = [];
    page.on('pageerror', (err) => uncaughtErrors.push(err.message));

    const adminHeaders = await loginAs(request, 'admin12', ADMIN_PASS);

    // Bridge browser /api/gmao/import/stream/* directly to our real ephemeral SQLite Express server
    // with the verified ADMIN session token (zero mocked server logic)
    await page.route('**/api/gmao/import/stream/**', async (route) => {
      const req = route.request();
      const urlObj = new URL(req.url());
      const targetUrl = `${apiBaseUrl}${urlObj.pathname}${urlObj.search}`;
      const forwardedHeaders: Record<string, string> = { ...adminHeaders };
      const origHeaders = req.headers();
      if (origHeaders['content-type']) forwardedHeaders['Content-Type'] = origHeaders['content-type'];
      if (origHeaders['x-chunk-index']) forwardedHeaders['x-chunk-index'] = origHeaders['x-chunk-index'];

      const upstream = await request.fetch(targetUrl, {
        method: req.method(),
        headers: forwardedHeaders,
        data: req.postDataBuffer() ?? undefined,
      });

      await route.fulfill({
        status: upstream.status(),
        contentType: upstream.headers()['content-type'] || 'application/json',
        body: await upstream.body(),
      });
    });

    // Keep client boot isolated to empty factory state while allowing stream pull afterwards
    await page.route('**/api/gmao/state', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            version: 1,
            updatedAt: new Date().toISOString(),
            data: {},
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          version: 2,
          updatedAt: new Date().toISOString(),
        }),
      });
    });

    await activateAndLoginAdminOnPage(page, 'Usine Streaming E2E');

    // Dismiss onboarding wizard if visible
    const dismissBtn = page.getByTestId('c4-onboarding-dismiss-btn');
    if (await dismissBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await dismissBtn.click();
    }

    // Open Settings -> Données Démo & Reset (injection tab containing StreamingBulkImportCard)
    await page.getByTestId('floating-dock-trigger').click();
    const settingsBtn = page
      .getByRole('toolbar', { name: 'Actions du système' })
      .locator('button[title="Paramètres Système"]');
    await expect(settingsBtn).toBeVisible({ timeout: 5_000 });
    await settingsBtn.click();

    const injectionTab = page
      .getByTestId('settings-nav-tabs')
      .getByRole('tab', { name: /Données Démo & Reset/i });
    await expect(injectionTab).toBeVisible({ timeout: 10_000 });
    await injectionTab.click();

    const streamCard = page.getByTestId('streaming-bulk-import-card');
    await expect(streamCard).toBeVisible({ timeout: 10_000 });

    const ndjsonBuffer = Buffer.from(
      [
        JSON.stringify({ ref: 'PDR-UI-STREAM-01', designation: 'Capteur Inductif M12', stockInitial: 15, seuil: 3 }),
        JSON.stringify({ ref: 'PDR-UI-STREAM-02', designation: 'Relais Thermique 18A', stockInitial: 6, seuil: 2 }),
      ].join('\n') + '\n',
      'utf8'
    );

    await page.getByTestId('stream-import-file-input').setInputFiles({
      name: 'pdr-e2e-batch.ndjson',
      mimeType: 'application/x-ndjson',
      buffer: ndjsonBuffer,
    });

    await expect(page.getByTestId('stream-selected-file-banner')).toContainText('pdr-e2e-batch.ndjson');
    await page.getByTestId('btn-stream-start-import').click();

    const resultBox = page.getByTestId('stream-import-result');
    await expect(resultBox).toBeVisible({ timeout: 15_000 });
    await expect(resultBox).toContainText('+2 créés');
    await expect(resultBox).toContainText(/Rev v\d+/);

    // Verify both items were genuinely committed into the SQLite backend
    const verifyStock = await request.get(`${apiBaseUrl}/api/gmao/stock`, {
      headers: adminHeaders,
    });
    expect(verifyStock.status()).toBe(200);
    const persistedRefs = ((await verifyStock.json()).data as Array<{ ref: string }>).map((r) => r.ref);
    expect(persistedRefs).toContain('PDR-UI-STREAM-01');
    expect(persistedRefs).toContain('PDR-UI-STREAM-02');

    expect(uncaughtErrors).toEqual([]);
  });
});
