import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../src/core/security/nativeCrypto';
import type { FieldLedgerReturnPayloadV1 } from '../../src/core/workspace/soloFieldLedgerBridge';

/**
 * Minimal valid 1x1 lossless WebP image (RIFF....WEBP VP8L) verified by binary magic-byte inspection.
 */
const MINIMAL_VALID_WEBP_BASE64 =
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA';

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

async function isolateEmptyFactoryServerState(page: Page): Promise<void> {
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
    if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          version: 2,
          updatedAt: new Date().toISOString(),
        }),
      });
      return;
    }
    await route.continue();
  });
}

async function activateAndLoginAdmin(page: Page, orgName: string): Promise<void> {
  const TEST_LICENSE_KEY = 'CIOB-LIC-2026-ATELIER-01';
  const TEST_ADMIN_PASS = 'AdminStrongPass2026!';

  await isolateEmptyFactoryServerState(page);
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

test.describe('Unified Coordinator, Field-Ledger, Media, RCM & mDNS Smoke Suite', () => {
  let tempDir = '';
  let apiServer: http.Server | null = null;
  let cleanupApiApp: (() => void) | null = null;
  let apiBaseUrl = '';

  const ADMIN_PASS = 'Admin_E2E_Smoke_2026!';
  const COORD_PASS = 'Coord_E2E_Smoke_2026!';
  const TEST_SESSION_SECRET = 'nexus-e2e-smoke-ephemeral-session-secret-0123456789abcdef';

  test.beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-e2e-smoke-'));
    const initialState = {
      users: [
        {
          id: 'USR-ADMIN-E2E',
          username: 'admin_e2e',
          nom: 'Admin Smoke',
          role: 'ADMIN',
          passwordHash: makePbkdf2Hash(ADMIN_PASS),
          is_active: true,
        },
        {
          id: 'USR-COORD-E2E',
          username: 'coord_e2e',
          nom: 'Rachid Coordinateur',
          role: 'RESPONSABLE_MAINTENANCE',
          passwordHash: makePbkdf2Hash(COORD_PASS),
          is_active: true,
        },
      ],
      technicians: [
        {
          id: 'TECH-E2E-1',
          id_technician: 'TECH-E2E-1',
          nom: 'Karim Terrain',
          specialite: 'Mécanique',
          id_zone: 'Z-SMK-01',
          is_active: true,
        },
      ],
      zones: [
        {
          id: 'Z-SMK-01',
          id_zone: 'Z-SMK-01',
          code: 'Z-SMK-01',
          libelle: 'Atelier Pressage Smoke',
        },
      ],
      machines: [
        {
          id: 'MCH-SMK-01',
          id_machine_registered: 'MCH-SMK-01',
          code_machine: 'MCH-SMK-01',
          designation: 'Presse Hydraulique Smoke 01',
          id_zone_default: 'Z-SMK-01',
          compteur_actuel: 1500,
          status: 'ACTIVE',
        },
      ],
      rawStock: [
        {
          ref: 'PDR-SKF-6205',
          designation: 'Roulement SKF 6205',
          stockInitial: 10,
          prixUnitaire: 120,
          seuil: 2,
        },
      ],
      stock: [
        {
          ref: 'PDR-SKF-6205',
          designation: 'Roulement SKF 6205',
          stockInitial: 10,
          prixUnitaire: 120,
          seuil: 2,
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
      mdnsHostname: 'nexus-e2e-initial',
      initialState,
    });
    cleanupApiApp = created.cleanup;
    apiServer = http.createServer(created.app);
    await new Promise<void>((resolve) => {
      apiServer!.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = apiServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind ephemeral E2E smoke API server.');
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

  test('1) UI flow: CENTRAL_COORDINATOR -> Shift Rapid Entry BT -> RCM Risk Matrix -> Settings mDNS panel', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const uncaughtErrors: string[] = [];
    page.on('pageerror', (err) => uncaughtErrors.push(err.message));

    await activateAndLoginAdmin(page, 'Usine Smoke Coordinateur');

    // Step 1: Onboard minimal Zone, Machine & Technician so Shift Rapid Entry uses real SSOT entities
    const onboardingCard = page.getByTestId('c4-factory-onboarding-wizard');
    await expect(onboardingCard).toBeVisible({ timeout: 10_000 });

    await onboardingCard.getByPlaceholder(/Code Zone/i).fill('Z-SMK-01');
    await onboardingCard.getByPlaceholder(/Nom de la zone/i).fill('Atelier Pressage');
    await onboardingCard.getByRole('button', { name: /Ajouter la Zone/i }).click();
    await onboardingCard.getByRole('button', { name: /Passer/i }).click();
    await onboardingCard.getByPlaceholder(/Code \(ex: PRESSE-01\)/i).fill('PRESSE-SMK-01');
    await onboardingCard.getByPlaceholder(/Désignation \(ex: Presse 250T\)/i).fill('Presse Smoke 250T');
    await onboardingCard.getByRole('button', { name: /^Ajouter$/i }).click();
    await onboardingCard.getByPlaceholder(/Matricule \(ex: TECH-01\)/i).fill('TECH-SMK-01');
    await onboardingCard.getByPlaceholder(/Nom & Prénom du technicien/i).fill('Karim Smoke');
    await onboardingCard.getByRole('button', { name: /Ajouter Tech/i }).click();
    await page.getByTestId('c4-onboarding-dismiss-btn').click();

    // Step 2: Expand floating sidebar and open Settings -> Sécurité & Comptes -> CENTRAL_COORDINATOR
    const openSettingsFromDock = async () => {
      const dockTrigger = page.getByTestId('floating-dock-trigger');
      await dockTrigger.click();
      const settingsBtn = page
        .getByRole('toolbar', { name: 'Actions du système' })
        .locator('button[title="Paramètres Système"]');
      await expect(settingsBtn).toBeVisible({ timeout: 5_000 });
      await settingsBtn.click();
    };

    await openSettingsFromDock();
    const adminTabBtn = page
      .getByTestId('settings-nav-tabs')
      .getByRole('tab', { name: /Sécurité & Comptes/i });
    await expect(adminTabBtn).toBeVisible({ timeout: 10_000 });
    await adminTabBtn.click();

    const coordSelectBtn = page.getByTestId('workspace-select-btn-CENTRAL_COORDINATOR');
    await expect(coordSelectBtn).toBeVisible({ timeout: 10_000 });
    await coordSelectBtn.click();
    await expect(page.getByTestId('workspace-preset-badge-CENTRAL_COORDINATOR')).toBeVisible({
      timeout: 5_000,
    });

    // Step 3: Open Shift Rapid Entry Modal and submit a real Corrective BT
    const rapidBtn = page.getByTestId('header-shift-rapid-entry-btn');
    await expect(rapidBtn).toBeVisible({ timeout: 10_000 });
    await rapidBtn.click();

    const modal = page.getByTestId('shift-rapid-entry-modal');
    await expect(modal).toBeVisible({ timeout: 5_000 });

    await page.getByTestId('shift-rapid-executor').selectOption('TECH-SMK-01');
    await page.getByTestId('shift-rapid-machine').selectOption('PRESSE-SMK-01');
    await page.getByTestId('shift-rapid-type-panne').selectOption('MECANIQUE');
    await page.getByTestId('shift-rapid-anomalie').fill('Vibration palier principal smoke');
    await page.getByTestId('shift-rapid-action').fill('Controle alignement et serrage palier');
    await page.getByTestId('shift-rapid-duration').fill('45');
    // Keep BT open via LOTO flag so it appears in the open RCM risk matrix queue
    await page.getByTestId('shift-rapid-loto').check();
    await page.getByTestId('shift-rapid-submit-next').click();

    await expect(page.getByTestId('shift-rapid-session-log')).toBeVisible({ timeout: 5_000 });
    await expect(page.getByTestId('shift-rapid-session-log')).toContainText('PRESSE-SMK-01');
    await modal.getByRole('button', { name: /^Fermer$/i }).click();
    await expect(modal).toBeHidden();

    // Step 4: Navigate to Corrective -> Bons de Travail and verify RCM Risk Matrix Bar
    await page.getByTestId('floating-dock-trigger').click();
    const correctiveNavBtn = page
      .getByTestId('floating-dock-expanded')
      .getByRole('tab', { name: /Maintenance Corrective/i });
    await expect(correctiveNavBtn).toBeVisible({ timeout: 5_000 });
    await correctiveNavBtn.click();

    const btSubTab = page.getByRole('button', { name: /Bons de Travail \(BT\)/i }).first();
    await expect(btSubTab).toBeVisible({ timeout: 10_000 });
    await btSubTab.click();
    const rcmBar = page.getByTestId('rcm-risk-matrix-bar');
    await expect(rcmBar).toBeVisible({ timeout: 10_000 });
    await expect(rcmBar).toContainText(/Matrice de Criticité Dynamique RCM/i);
    await expect(rcmBar).toContainText(/RPN/i);
    await rcmBar.getByRole('button', { name: /Trier par RPN RCM/i }).click();
    await expect(rcmBar).toContainText(/Tri RPN RCM Actif/i);

    // Step 5: Open Settings -> Réseau LAN & Excel and verify mDNS / QR panel renders cleanly
    await openSettingsFromDock();
    const dirTab = page
      .getByTestId('settings-nav-tabs')
      .getByRole('tab', { name: /Réseau LAN & Excel/i });
    await expect(dirTab).toBeVisible({ timeout: 10_000 });
    await dirTab.click();
    await expect(page.locator('#main-content')).toContainText(/mDNS/i, { timeout: 10_000 });
    await expect(page.locator('#main-content')).toContainText(/QR Code/i, { timeout: 10_000 });

    expect(uncaughtErrors).toEqual([]);
  });

  test('2) Backend LAN flow: Coordinator login -> field-ledger snapshot/return idempotency -> WebP BT media -> mDNS & env-status', async ({
    request,
  }) => {
    const clientHeaders = { 'x-gmao-client-origin': 'gmao-web-client' };

    // 1. Login as ADMIN and Coordinator (RESPONSABLE_MAINTENANCE)
    const adminLogin = await request.post(`${apiBaseUrl}/api/gmao/auth/login`, {
      headers: clientHeaders,
      data: { identifier: 'admin_e2e', password: ADMIN_PASS },
    });
    expect(adminLogin.status()).toBe(200);
    const adminJson = await adminLogin.json();
    expect(adminJson.actor.role).toBe('ADMIN');
    const adminHeaders = {
      ...clientHeaders,
      Authorization: `Bearer ${adminJson.token}`,
    };

    const coordLogin = await request.post(`${apiBaseUrl}/api/gmao/auth/login`, {
      headers: clientHeaders,
      data: { identifier: 'coord_e2e', password: COORD_PASS },
    });
    expect(coordLogin.status()).toBe(200);
    const coordJson = await coordLogin.json();
    expect(coordJson.actor.role).toBe('RESPONSABLE_MAINTENANCE');
    const coordHeaders = {
      ...clientHeaders,
      Authorization: `Bearer ${coordJson.token}`,
    };

    // 2. Field-Ledger Snapshot
    const snapshotRes = await request.get(`${apiBaseUrl}/api/gmao/field-ledger/snapshot`, {
      headers: coordHeaders,
    });
    expect(snapshotRes.status()).toBe(200);
    const snapshotJson = await snapshotRes.json();
    expect(snapshotJson.success).toBe(true);
    expect(snapshotJson.data.fieldRoster.some((t: { id: string }) => t.id === 'TECH-E2E-1')).toBe(
      true
    );

    // 3. Field-Ledger Return (first submit -> 201, duplicate replay -> 200 idempotent)
    const envelopeId = `ENV-E2E-SMOKE-${Date.now()}`;
    const returnPayload: FieldLedgerReturnPayloadV1 = {
      schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
      envelopeId,
      exportedAt: new Date().toISOString(),
      source: 'FIELD_LEDGER',
      operator: {
        fullName: 'Karim Terrain',
        employeeId: 'TECH-E2E-1',
        role: 'TECHNICIEN',
      },
      zones: [],
      machines: [
        {
          id: 'MCH-SMK-01',
          code: 'MCH-SMK-01',
          name: 'Presse Hydraulique Smoke 01',
          operatingHours: 1525,
        },
      ],
      records: [
        {
          id: 'BT-E2E-FL-01',
          refNumber: 'BT-FL-001',
          machineId: 'MCH-SMK-01',
          machineCode: 'MCH-SMK-01',
          type: 'corrective',
          date: '2026-12-25',
          title: 'Fuite raccord hydraulique smoke',
          status: 'closed',
          technician: 'TECH-E2E-1',
          actions: 'Remplacement joint torique',
          interventionDuration: '30',
        },
      ],
      stockMovements: [
        {
          id: 'MVT-E2E-FL-01',
          sku: 'PDR-SKF-6205',
          kind: 'SORTIE',
          delta: 1,
          actor: 'TECH-E2E-1',
          reason: 'Sortie BT-FL-001',
          recordRef: 'BT-FL-001',
          machineCode: 'MCH-SMK-01',
          timestamp: new Date().toISOString(),
        },
      ],
    };

    const firstReturn = await request.post(`${apiBaseUrl}/api/gmao/field-ledger/return`, {
      headers: coordHeaders,
      data: returnPayload,
    });
    expect(firstReturn.status()).toBe(201);
    const firstReturnJson = await firstReturn.json();
    expect(firstReturnJson.alreadyIngested).toBe(false);
    expect(firstReturnJson.governanceMode).toBe('COORDINATOR_DIRECT');
    expect(firstReturnJson.summary.correctiveAdded).toBe(1);
    expect(firstReturnJson.summary.movementsAdded).toBe(1);

    const replayReturn = await request.post(`${apiBaseUrl}/api/gmao/field-ledger/return`, {
      headers: coordHeaders,
      data: returnPayload,
    });
    expect(replayReturn.status()).toBe(200);
    const replayJson = await replayReturn.json();
    expect(replayJson.alreadyIngested).toBe(true);
    expect(replayJson.duplicate).toBe(true);
    expect(replayJson.summary.totalApplied).toBe(0);

    const envelopesRes = await request.get(`${apiBaseUrl}/api/gmao/field-ledger/envelopes`, {
      headers: coordHeaders,
    });
    expect(envelopesRes.status()).toBe(200);
    const envelopesJson = await envelopesRes.json();
    expect(
      envelopesJson.data.some((env: { envelopeId: string }) => env.envelopeId === envelopeId)
    ).toBe(true);

    // 4. Real WebP image upload / byte-exact read / delete on Work Order media endpoint
    const mediaId = `WOM_E2E_SMOKE_${Date.now()}`;
    const expectedBytes = Buffer.from(MINIMAL_VALID_WEBP_BASE64, 'base64');
    const uploadRes = await request.post(`${apiBaseUrl}/api/gmao/media`, {
      headers: coordHeaders,
      data: {
        mediaId,
        base64Data: `data:image/webp;base64,${MINIMAL_VALID_WEBP_BASE64}`,
      },
    });
    expect(uploadRes.status()).toBe(201);
    const uploadJson = await uploadRes.json();
    expect(uploadJson.mimeType).toBe('image/webp');
    expect(uploadJson.sizeBytes).toBe(expectedBytes.length);

    const readMediaRes = await request.get(`${apiBaseUrl}/api/gmao/media/${mediaId}`, {
      headers: coordHeaders,
    });
    expect(readMediaRes.status()).toBe(200);
    expect(readMediaRes.headers()['content-type']).toBe('image/webp');
    expect(readMediaRes.headers()['x-content-type-options']).toBe('nosniff');
    expect(Buffer.from(await readMediaRes.body())).toEqual(expectedBytes);

    const delMediaRes = await request.delete(`${apiBaseUrl}/api/gmao/media/${mediaId}`, {
      headers: coordHeaders,
    });
    expect(delMediaRes.status()).toBe(200);
    expect((await delMediaRes.json()).deleted).toBe(true);

    // 5. Security env-status RBAC + zero secret leakage
    const coordEnvRes = await request.get(`${apiBaseUrl}/api/security/env-status`, {
      headers: coordHeaders,
    });
    expect(coordEnvRes.status()).toBe(403);

    const adminEnvRes = await request.get(`${apiBaseUrl}/api/security/env-status`, {
      headers: adminHeaders,
    });
    expect(adminEnvRes.status()).toBe(200);
    const envBodyRaw = await adminEnvRes.text();
    expect(envBodyRaw).not.toContain(TEST_SESSION_SECRET);
    const envJson = JSON.parse(envBodyRaw);
    expect(envJson.success).toBe(true);
    expect(envJson.data.storageEngine).toBe('sqlite');
    expect(envJson.data.mdns).toBeDefined();

    // 6. Save mDNS configuration (ADMIN only) and confirm persistence in /api/network/info
    const coordMdnsRes = await request.put(`${apiBaseUrl}/api/network/mdns`, {
      headers: coordHeaders,
      data: { enabled: false, hostname: 'nexus-denied' },
    });
    expect(coordMdnsRes.status()).toBe(403);

    const adminMdnsRes = await request.put(`${apiBaseUrl}/api/network/mdns`, {
      headers: adminHeaders,
      data: { enabled: false, hostname: 'nexus-atelier-e2e' },
    });
    expect(adminMdnsRes.status()).toBe(200);
    const mdnsJson = await adminMdnsRes.json();
    expect(mdnsJson.success).toBe(true);
    expect(mdnsJson.data.hostname).toBe('nexus-atelier-e2e');

    const netInfoRes = await request.get(`${apiBaseUrl}/api/network/info`, {
      headers: adminHeaders,
    });
    expect(netInfoRes.status()).toBe(200);
    const netInfoJson = await netInfoRes.json();
    expect(netInfoJson.mdns.hostname).toBe('nexus-atelier-e2e');

    // 7. Save LAN Host runtime config (backupRetention & requireSyncPin — ADMIN only)
    const coordHostCfgRes = await request.put(`${apiBaseUrl}/api/network/host-config`, {
      headers: coordHeaders,
      data: { backupRetention: 15, requireSyncPin: true },
    });
    expect(coordHostCfgRes.status()).toBe(403);

    const adminHostCfgRes = await request.put(`${apiBaseUrl}/api/network/host-config`, {
      headers: adminHeaders,
      data: { backupRetention: 15, requireSyncPin: true },
    });
    expect(adminHostCfgRes.status()).toBe(200);
    const hostCfgJson = await adminHostCfgRes.json();
    expect(hostCfgJson.success).toBe(true);
    expect(hostCfgJson.data.backupRetention).toBe(15);
    expect(hostCfgJson.data.requireSyncPin).toBe(true);

    const netInfoAfterHostCfg = await request.get(`${apiBaseUrl}/api/network/info`, {
      headers: adminHeaders,
    });
    expect(netInfoAfterHostCfg.status()).toBe(200);
    const netInfoAfterJson = await netInfoAfterHostCfg.json();
    expect(netInfoAfterJson.hostConfig.backupRetention).toBe(15);
    expect(netInfoAfterJson.hostConfig.requireSyncPin).toBe(true);
  });
});
