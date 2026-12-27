import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  createBackupScheduler,
  MAX_AUTO_BACKUP_INTERVAL_MINUTES,
  MIN_AUTO_BACKUP_INTERVAL_MINUTES,
  parseAutoBackupEnabled,
  parseAutoBackupIntervalMinutes,
  shouldSkipUnchangedBackup,
} from '../persistence/backupScheduler.ts';
import { createGmaoApiApp } from '../../../server.ts';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto.ts';

function makePbkdf2Hash(password: string): string {
  const salt = randomBytesHex(16);
  const iterations = 10_000;
  const hash = pbkdf2Sha256Hex(password, salt, iterations, 32);
  return `pbkdf2:v1:${salt}:${iterations}:${hash}`;
}

async function startHttpServer(app: ReturnType<typeof createGmaoApiApp>['app']): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  return new Promise((resolve, reject) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind ephemeral port'));
        return;
      }
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
    server.on('error', reject);
  });
}

async function closeHttpServer(server: http.Server | null): Promise<void> {
  if (!server) return;
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
}

test('pure helpers validate auto-backup interval bounds and boolean parsing', () => {
  assert.equal(parseAutoBackupIntervalMinutes(MIN_AUTO_BACKUP_INTERVAL_MINUTES), 15);
  assert.equal(parseAutoBackupIntervalMinutes(360), 360);
  assert.equal(parseAutoBackupIntervalMinutes('1440'), 1440);
  assert.equal(parseAutoBackupIntervalMinutes(MAX_AUTO_BACKUP_INTERVAL_MINUTES), 10080);

  assert.equal(parseAutoBackupIntervalMinutes(14), null);
  assert.equal(parseAutoBackupIntervalMinutes(10081), null);
  assert.equal(parseAutoBackupIntervalMinutes(30.5), null);
  assert.equal(parseAutoBackupIntervalMinutes(''), null);
  assert.equal(parseAutoBackupIntervalMinutes(null), null);

  assert.equal(parseAutoBackupEnabled(true), true);
  assert.equal(parseAutoBackupEnabled(false), false);
  assert.equal(parseAutoBackupEnabled('true'), true);
  assert.equal(parseAutoBackupEnabled('1'), true);
  assert.equal(parseAutoBackupEnabled('false'), false);
  assert.equal(parseAutoBackupEnabled('0'), false);
  assert.equal(parseAutoBackupEnabled('maybe'), null);
  assert.equal(parseAutoBackupEnabled(undefined), null);
});

test('shouldSkipUnchangedBackup skips only non-forced runs when version matches and backups exist', () => {
  assert.equal(
    shouldSkipUnchangedBackup({
      force: false,
      currentVersion: 5,
      lastBackedUpVersion: 5,
      existingBackupsCount: 1,
    }),
    true
  );

  // Never skip forced manual backups
  assert.equal(
    shouldSkipUnchangedBackup({
      force: true,
      currentVersion: 5,
      lastBackedUpVersion: 5,
      existingBackupsCount: 3,
    }),
    false
  );

  // Never skip if all backups were deleted from disk
  assert.equal(
    shouldSkipUnchangedBackup({
      force: false,
      currentVersion: 5,
      lastBackedUpVersion: 5,
      existingBackupsCount: 0,
    }),
    false
  );

  // Never skip when version changed
  assert.equal(
    shouldSkipUnchangedBackup({
      force: false,
      currentVersion: 6,
      lastBackedUpVersion: 5,
      existingBackupsCount: 2,
    }),
    false
  );
});

test('createBackupScheduler enforces single-flight concurrency, dirty-version skip, failure recovery, and clean disposal', async () => {
  let version = 1;
  let existingCount = 0;
  let execCalls = 0;
  let shouldFail = false;

  const scheduler = createBackupScheduler({
    enabled: true,
    intervalMinutes: 60,
    getDbVersion: () => version,
    getExistingBackupsCount: () => existingCount,
    executeHotBackup: async () => {
      execCalls += 1;
      await new Promise((r) => setTimeout(r, 20));
      if (shouldFail) {
        throw new Error('Disk temporarily busy');
      }
      existingCount += 1;
      return {
        backupFile: `/tmp/ciob_gmao_v${version}_${execCalls}.db`,
        fileName: `ciob_gmao_v${version}_${execCalls}.db`,
        sizeBytes: 4096,
        version,
        createdAt: new Date().toISOString(),
        retainedBackups: existingCount,
      };
    },
  });

  try {
    scheduler.start();
    assert.equal(scheduler.getStatus().running, true);
    assert.ok(scheduler.getStatus().nextRunAt);

    // Two concurrent triggers must collapse into a single physical execution
    const [r1, r2] = await Promise.all([
      scheduler.runNow({ force: false, reason: 'SCHEDULED' }),
      scheduler.runNow({ force: false, reason: 'SCHEDULED' }),
    ]);
    assert.equal(execCalls, 1);
    assert.equal(r1.skipped, false);
    assert.equal(r2.skipped, false);
    assert.equal(scheduler.getStatus().totalRuns, 1);

    // Unchanged version on scheduled tick must skip
    const r3 = await scheduler.runNow({ force: false, reason: 'SCHEDULED' });
    assert.equal(r3.skipped, true);
    assert.equal(r3.skipReason, 'UNCHANGED_VERSION');
    assert.equal(execCalls, 1);

    // Forced manual trigger must NOT skip even when version is unchanged
    const r4 = await scheduler.runNow({ force: true, reason: 'MANUAL' });
    assert.equal(r4.skipped, false);
    assert.equal(execCalls, 2);

    // Transient failure must record lastError and increment totalFailures, then recover cleanly
    version = 2;
    shouldFail = true;
    await assert.rejects(
      () => scheduler.runNow({ force: false, reason: 'SCHEDULED' }),
      /Disk temporarily busy/
    );
    assert.equal(scheduler.getStatus().totalFailures, 1);
    assert.equal(scheduler.getStatus().lastError, 'Disk temporarily busy');

    shouldFail = false;
    const r5 = await scheduler.runNow({ force: false, reason: 'SCHEDULED' });
    assert.equal(r5.skipped, false);
    assert.equal(scheduler.getStatus().lastError, null);
    assert.equal(scheduler.getStatus().lastBackupVersion, 2);

    // Reconfiguring disabled stops the timer; re-enabling restarts it
    scheduler.reconfigure({ enabled: false });
    assert.equal(scheduler.getStatus().running, false);
    assert.equal(scheduler.getStatus().nextRunAt, null);

    scheduler.reconfigure({ enabled: true, intervalMinutes: 120 });
    assert.equal(scheduler.getStatus().running, true);
    assert.equal(scheduler.getStatus().intervalMinutes, 120);
  } finally {
    scheduler.stop();
    assert.equal(scheduler.getStatus().running, false);
  }
});

test('SQLite scheduled auto-backup E2E: RBAC config persistence across restart, real VACUUM INTO snapshots, and retention pruning', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-auto-backup-e2e-'));
  const adminPass = 'AdminBackup#2026!';
  const techPass = 'TechBackup#2026!';
  const sessionSecret = crypto.randomBytes(32).toString('hex');

  let instance1: ReturnType<typeof createGmaoApiApp> | null = null;
  let server1: http.Server | null = null;
  let instance2: ReturnType<typeof createGmaoApiApp> | null = null;
  let server2: http.Server | null = null;

  try {
    instance1 = createGmaoApiApp({
      dataDir: tmpDir,
      storageEngine: 'sqlite',
      sessionSecret,
      initialState: {
        users: [
          {
            id: 'USR-ADM-BKP',
            username: 'admin_bkp',
            nom: 'Admin Backup',
            role: 'ADMIN',
            passwordHash: makePbkdf2Hash(adminPass),
            is_active: true,
          },
        ],
        technicians: [
          {
            id: 'TECH-BKP',
            username: 'tech_bkp',
            nom: 'Tech Backup',
            role: 'TECHNICIEN',
            passwordHash: makePbkdf2Hash(techPass),
            is_active: true,
          },
        ],
        machines: [
          {
            id: 'M-AUTO-01',
            code: 'COMP-AUTO-01',
            nom: 'Compresseur Principal',
            status: 'ACTIVE',
          },
        ],
      },
    });
    instance1.startBackupScheduler();

    const started1 = await startHttpServer(instance1.app);
    server1 = started1.server;

    // Login as ADMIN & TECHNICIEN
    const adminLoginRes = await fetch(`${started1.baseUrl}/api/gmao/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'USR-ADM-BKP', password: adminPass }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLoginJson = (await adminLoginRes.json()) as { token: string };
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminLoginJson.token}`,
    };

    const techLoginRes = await fetch(`${started1.baseUrl}/api/gmao/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'TECH-BKP', password: techPass }),
    });
    assert.equal(techLoginRes.status, 200);
    const techLoginJson = (await techLoginRes.json()) as { token: string };

    // 1. TECHNICIEN cannot modify host auto-backup config (403)
    const techForbiddenRes = await fetch(`${started1.baseUrl}/api/network/host-config`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${techLoginJson.token}`,
      },
      body: JSON.stringify({ autoBackupEnabled: false, autoBackupIntervalMinutes: 60 }),
    });
    assert.equal(techForbiddenRes.status, 403);

    // 2. Invalid interval / type payloads rejected with 400
    for (const invalidBody of [
      { autoBackupIntervalMinutes: 5 },
      { autoBackupIntervalMinutes: 20000 },
      { autoBackupIntervalMinutes: 45.5 },
      { autoBackupEnabled: 'true' },
    ]) {
      const badRes = await fetch(`${started1.baseUrl}/api/network/host-config`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify(invalidBody),
      });
      assert.equal(badRes.status, 400);
    }

    // 3. ADMIN updates autoBackupEnabled, autoBackupIntervalMinutes, and backupRetention=2
    const updateRes = await fetch(`${started1.baseUrl}/api/network/host-config`, {
      method: 'PUT',
      headers: adminHeaders,
      body: JSON.stringify({
        backupRetention: 2,
        autoBackupEnabled: true,
        autoBackupIntervalMinutes: 120,
      }),
    });
    assert.equal(updateRes.status, 200);
    const updateJson = (await updateRes.json()) as {
      data: {
        backupRetention: number;
        autoBackupEnabled: boolean;
        autoBackupIntervalMinutes: number;
        autoBackupStatus?: { running: boolean; nextRunAt: string | null };
      };
    };
    assert.equal(updateJson.data.backupRetention, 2);
    assert.equal(updateJson.data.autoBackupEnabled, true);
    assert.equal(updateJson.data.autoBackupIntervalMinutes, 120);
    assert.equal(updateJson.data.autoBackupStatus?.running, true);
    assert.ok(updateJson.data.autoBackupStatus?.nextRunAt);

    // 4. Trigger scheduled VACUUM INTO backup and verify readable standalone SQLite snapshot
    const scheduled1 = await instance1.triggerScheduledBackup();
    assert.equal(scheduled1.skipped, false);
    assert.ok(scheduled1.backup);
    assert.equal(fs.existsSync(scheduled1.backup!.backupFile), true);

    const snapshotDb = new DatabaseSync(scheduled1.backup!.backupFile, { readOnly: true });
    try {
      const row = snapshotDb
        .prepare("SELECT payload_json FROM gmao_entities WHERE entity_key = 'machines'")
        .get() as { payload_json: string } | undefined;
      assert.ok(row);
      const machines = JSON.parse(row!.payload_json) as Array<{ id: string; code: string }>;
      assert.equal(machines[0]?.id, 'M-AUTO-01');
      assert.equal(machines[0]?.code, 'COMP-AUTO-01');
    } finally {
      snapshotDb.close();
    }

    // 5. Second scheduled tick with unchanged version skips creating duplicate
    const scheduled2 = await instance1.triggerScheduledBackup();
    assert.equal(scheduled2.skipped, true);
    assert.equal(scheduled2.skipReason, 'UNCHANGED_VERSION');

    // 6. Trigger 2 manual backups via HTTP POST /api/gmao/db/backup -> retention=2 prunes oldest
    const manual1 = await fetch(`${started1.baseUrl}/api/gmao/db/backup`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(manual1.status, 201);

    const manual2 = await fetch(`${started1.baseUrl}/api/gmao/db/backup`, {
      method: 'POST',
      headers: adminHeaders,
    });
    assert.equal(manual2.status, 201);
    const manual2Json = (await manual2.json()) as {
      data: { fileName: string; retainedBackups: number };
    };
    assert.equal(manual2Json.data.retainedBackups, 2);

    // Verify /api/gmao/db/info returns exact retention count and sanitized recentBackups
    const dbInfoRes = await fetch(`${started1.baseUrl}/api/gmao/db/info`, {
      headers: { Authorization: `Bearer ${adminLoginJson.token}` },
    });
    assert.equal(dbInfoRes.status, 200);
    const dbInfoJson = (await dbInfoRes.json()) as {
      data: {
        backupsCount: number;
        recentBackups?: Array<{ fileName: string; sizeBytes: number; createdAt: string }>;
      };
    };
    assert.equal(dbInfoJson.data.backupsCount, 2);
    assert.equal(dbInfoJson.data.recentBackups?.length, 2);
    assert.equal(dbInfoJson.data.recentBackups?.[0]?.fileName, manual2Json.data.fileName);

    // Verify /api/network/info exposes autoBackupStatus without leaking raw filesystem paths
    const netInfoRes = await fetch(`${started1.baseUrl}/api/network/info`, {
      headers: { Authorization: `Bearer ${adminLoginJson.token}` },
    });
    assert.equal(netInfoRes.status, 200);
    const netInfoJson = (await netInfoRes.json()) as {
      hostConfig?: {
        autoBackupEnabled: boolean;
        autoBackupIntervalMinutes: number;
        autoBackupStatus?: { lastBackupFile: string | null; lastSuccessAt: string | null };
      };
    };
    assert.equal(netInfoJson.hostConfig?.autoBackupEnabled, true);
    assert.equal(netInfoJson.hostConfig?.autoBackupIntervalMinutes, 120);
    assert.equal(
      netInfoJson.hostConfig?.autoBackupStatus?.lastBackupFile,
      manual2Json.data.fileName
    );
    assert.equal(
      netInfoJson.hostConfig?.autoBackupStatus?.lastBackupFile?.includes(path.sep),
      false
    );

    // 7. Shut down instance 1 and restart instance 2 against the same SQLite DB -> settings survive
    await closeHttpServer(server1);
    server1 = null;
    instance1.cleanup();
    instance1 = null;

    instance2 = createGmaoApiApp({
      dataDir: tmpDir,
      storageEngine: 'sqlite',
      sessionSecret,
    });
    const started2 = await startHttpServer(instance2.app);
    server2 = started2.server;

    const restoredConfig = instance2.getHostConfig();
    assert.equal(restoredConfig.backupRetention, 2);
    assert.equal(restoredConfig.autoBackupEnabled, true);
    assert.equal(restoredConfig.autoBackupIntervalMinutes, 120);
    assert.equal(restoredConfig.autoBackupStatus?.lastBackupFile, manual2Json.data.fileName);
  } finally {
    await closeHttpServer(server1);
    await closeHttpServer(server2);
    instance1?.cleanup();
    instance2?.cleanup();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
