import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import StreamingBulkImportCard from '../../presentation/pages/settings/components/StreamingBulkImportCard';
import * as chunkedImportClient from '../../services/import/chunkedImportClient';
import { serverSyncService } from '../../services/serverSyncService';
import {
  attachSoloSyncRoutes,
  resetSyncServerStateForTests,
} from '../../../solo-field-ledger/syncServerCore';
import { sanitizeObject } from '../../utils/sanitize';
import {
  isValidStoredPasswordHash,
  sanitizeIncomingAccountFields,
  sanitizeIncomingStateCredentials,
} from '../../core/security/serverSession';
import { resolveActiveActorContext } from '../../store/slices/storeBootstrapSlice';
import { SecurityService } from '../../core/security/SecurityService';
import { storageService } from '../../utils/storageService';
import { MovementEntity } from '../../domain/movements/entities/MovementEntity';
import { CorrectiveIntervention } from '../../domain/corrective/entities/CorrectiveIntervention';
import { generateCycleCountSession } from '../../domain/stock/cycleCountService';
import { SortieExterneService } from '../../application/services/SortieExterneService';
import { MeterService } from '../../application/services/meter/MeterService';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function mountElement(element: React.ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container);
    root.render(element);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      container.remove();
    },
  };
}

function setInputFiles(input: HTMLInputElement, files: File[]): void {
  Object.defineProperty(input, 'files', {
    value: files,
    configurable: true,
  });
  act(() => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

describe('Audit Hardening Upgrades (Streaming UI, Unified PWA SW, Sync PIN Security)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetSyncServerStateForTests();
  });

  afterEach(() => {
    delete process.env.GMAO_REQUIRE_SYNC_PIN;
    delete process.env.GMAO_ALLOW_OPEN_SYNC_ROOMS;
    resetSyncServerStateForTests();
  });

  describe('Upgrade 1: StreamingBulkImportCard wired to chunkedImportClient', () => {
    it('streams an .ndjson file via streamNdjsonImport, displays commit result, and pulls server state', async () => {
      const streamSpy = vi
        .spyOn(chunkedImportClient, 'streamNdjsonImport')
        .mockImplementation(async (_source, options) => {
          options.onProgress?.({
            phase: 'UPLOADING',
            batchId: 'imp_test_1',
            chunkIndex: 1,
            rowsSent: 2,
            duplicateChunks: 0,
          });
          options.onProgress?.({
            phase: 'DONE',
            batchId: 'imp_test_1',
            chunkIndex: 1,
            rowsSent: 2,
            duplicateChunks: 0,
          });
          return {
            batchId: 'imp_test_1',
            entity: options.entity,
            mode: options.mode || 'MERGE',
            stagedRows: 2,
            insertedCount: 2,
            updatedCount: 0,
            totalCount: 2,
            version: 14,
            updatedAt: '2026-12-26T12:00:00.000Z',
          };
        });
      const pullSpy = vi
        .spyOn(serverSyncService, 'pullFromServer')
        .mockResolvedValue({ success: true, version: 14 });
      const showToast = vi.fn();

      const view = mountElement(
        <StreamingBulkImportCard
          currentUser={{ id: 'ADM-1', name: 'Admin', role: 'ADMIN' }}
          showToast={showToast}
        />
      );

      try {
        const fileInput = view.container.querySelector(
          '[data-testid="stream-import-file-input"]'
        ) as HTMLInputElement;
        const ndjsonFile = new File(
          ['{"ref":"PDR-1","designation":"Roulement"}\n{"ref":"PDR-2","designation":"Joint"}\n'],
          'catalog.ndjson',
          { type: 'application/x-ndjson' }
        );
        setInputFiles(fileInput, [ndjsonFile]);

        const banner = view.container.querySelector('[data-testid="stream-selected-file-banner"]');
        expect(banner?.textContent).toContain('catalog.ndjson');

        const startBtn = view.container.querySelector(
          '[data-testid="btn-stream-start-import"]'
        ) as HTMLButtonElement;
        await act(async () => {
          startBtn.click();
          await Promise.resolve();
        });

        expect(streamSpy).toHaveBeenCalledTimes(1);
        const resultEl = view.container.querySelector('[data-testid="stream-import-result"]');
        expect(resultEl?.textContent).toContain('+2 créés');
        expect(resultEl?.textContent).toContain('Rev v14');
        expect(pullSpy).toHaveBeenCalledWith({ force: true });
        expect(showToast).toHaveBeenCalledWith(
          expect.stringContaining('Import massif SQLite'),
          'success'
        );
      } finally {
        view.unmount();
      }
    });

    it('uploads a .json array via uploadChunkedRows and restricts REPLACE mode for non-ADMIN roles', async () => {
      const uploadSpy = vi
        .spyOn(chunkedImportClient, 'uploadChunkedRows')
        .mockResolvedValue({
          batchId: 'imp_test_2',
          entity: 'machines',
          mode: 'MERGE',
          stagedRows: 1,
          insertedCount: 1,
          updatedCount: 0,
          totalCount: 1,
          version: 15,
          updatedAt: '2026-12-26T12:05:00.000Z',
        });
      vi.spyOn(serverSyncService, 'pullFromServer').mockResolvedValue({ success: true, version: 15 });

      const view = mountElement(
        <StreamingBulkImportCard
          currentUser={{ id: 'MGR-1', name: 'Manager', role: 'MANAGER' }}
        />
      );

      try {
        const modeSelect = view.container.querySelector(
          '[data-testid="stream-import-mode-select"]'
        ) as HTMLSelectElement;
        const replaceOpt = Array.from(modeSelect.options).find((o) => o.value === 'REPLACE');
        expect(replaceOpt?.disabled).toBe(true);

        const entitySelect = view.container.querySelector(
          '[data-testid="stream-import-entity-select"]'
        ) as HTMLSelectElement;
        act(() => {
          const setter = Object.getOwnPropertyDescriptor(
            HTMLSelectElement.prototype,
            'value'
          )?.set;
          setter?.call(entitySelect, 'machines');
          entitySelect.dispatchEvent(new Event('change', { bubbles: true }));
        });

        const fileInput = view.container.querySelector(
          '[data-testid="stream-import-file-input"]'
        ) as HTMLInputElement;
        const jsonFile = new File(
          [JSON.stringify([{ code_machine: 'M-101', designation: 'Presse' }])],
          'machines.json',
          { type: 'application/json' }
        );
        setInputFiles(fileInput, [jsonFile]);

        const startBtn = view.container.querySelector(
          '[data-testid="btn-stream-start-import"]'
        ) as HTMLButtonElement;
        await act(async () => {
          startBtn.click();
          await new Promise((r) => setTimeout(r, 30));
        });

        expect(uploadSpy).toHaveBeenCalledWith(
          [{ code_machine: 'M-101', designation: 'Presse' }],
          expect.objectContaining({ entity: 'machines', mode: 'MERGE' })
        );
      } finally {
        view.unmount();
      }
    });

    it('disables file selection and import trigger for read-only TECHNICIAN role', () => {
      const view = mountElement(
        <StreamingBulkImportCard
          currentUser={{ id: 'TECH-1', name: 'Tech', role: 'TECHNICIAN' }}
        />
      );
      try {
        const selectBtn = view.container.querySelector(
          '[data-testid="btn-stream-select-file"]'
        ) as HTMLButtonElement;
        const startBtn = view.container.querySelector(
          '[data-testid="btn-stream-start-import"]'
        ) as HTMLButtonElement;
        expect(selectBtn.disabled).toBe(true);
        expect(startBtn.disabled).toBe(true);
      } finally {
        view.unmount();
      }
    });
  });

  describe('Upgrade 2: Unified Workbox Service Worker & Canonical Manifest', () => {
    const rootDir = process.cwd();

    it('registers unified /sw.js in src/main.tsx and configures single manifest.json + sw-custom-events.js', () => {
      const mainTsx = fs.readFileSync(path.join(rootDir, 'src/main.tsx'), 'utf8');
      const viteConfig = fs.readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
      const customEventsSw = fs.readFileSync(
        path.join(rootDir, 'public/sw-custom-events.js'),
        'utf8'
      );
      const publicManifest = JSON.parse(
        fs.readFileSync(path.join(rootDir, 'public/manifest.json'), 'utf8')
      );

      expect(mainTsx).toContain(".register('/sw.js')");
      expect(mainTsx).toContain("scriptUrl.endsWith('/service-worker.js')");
      expect(viteConfig).toContain("manifestFilename: 'manifest.json'");
      expect(viteConfig).toContain("importScripts: ['/sw-custom-events.js']");
      expect(viteConfig).toContain("short_name: 'NEXUS GMAO'");
      expect(publicManifest.short_name.length).toBeLessThanOrEqual(12);
      expect(customEventsSw).toContain("event.tag === 'sync-gmao-data'");
      expect(customEventsSw).toContain("addEventListener('push'");
      expect(customEventsSw).toContain('event.origin !== self.location.origin');
    });
  });

  describe('Upgrade 3: solo-field-ledger/syncServerCore.ts PIN enforcement & brute-force lockout', () => {
    let server: ReturnType<express.Application['listen']>;
    let baseUrl = '';

    beforeEach(async () => {
      const app = express();
      app.use(express.json());
      attachSoloSyncRoutes(app, 0);
      await new Promise<void>((resolve) => {
        server = app.listen(0, '127.0.0.1', () => {
          const addr = server.address() as AddressInfo;
          baseUrl = `http://127.0.0.1:${addr.port}`;
          resolve();
        });
      });
    });

    afterEach(async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const samplePacket = (id: string) => ({
      schema: 'GMAO_LAN_PEER_V1',
      kind: 'TECH_ALERT',
      packetId: id,
      title: 'Test alert',
      message: 'Check motor bearing',
    });

    it('rejects empty or short (<4 chars) room PIN when GMAO_REQUIRE_SYNC_PIN=true and accepts >=4 chars', async () => {
      process.env.GMAO_REQUIRE_SYNC_PIN = 'true';

      const noPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER01/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packet: samplePacket('pkt-no-pin') }),
      });
      expect(noPinRes.status).toBe(403);
      const noPinBody = await noPinRes.json();
      expect(noPinBody.code).toBe('PIN_REQUIRED');

      const shortPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER01/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-pin': '123' },
        body: JSON.stringify({ packet: samplePacket('pkt-short-pin') }),
      });
      expect(shortPinRes.status).toBe(403);

      const validPinRes = await fetch(`${baseUrl}/api/sync/room/ATELIER01/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-pin': '4829' },
        body: JSON.stringify({ packet: samplePacket('pkt-valid-pin') }),
      });
      expect(validPinRes.status).toBe(200);
      const validBody = await validPinRes.json();
      expect(validBody.ok).toBe(true);
    });

    it('locks out an IP for a room with HTTP 429 + Retry-After after 5 failed PIN attempts', async () => {
      const seedRes = await fetch(`${baseUrl}/api/sync/room/ATELIER02/packet`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-sync-pin': '9182' },
        body: JSON.stringify({ packet: samplePacket('pkt-seed') }),
      });
      expect(seedRes.status).toBe(200);

      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${baseUrl}/api/sync/room/ATELIER02/state`, {
          headers: { 'x-sync-pin': `000${i}` },
        });
        expect(res.status).toBe(403);
      }

      const fifth = await fetch(`${baseUrl}/api/sync/room/ATELIER02/state`, {
        headers: { 'x-sync-pin': '0004' },
      });
      expect(fifth.status).toBe(429);
      expect(Number(fifth.headers.get('retry-after'))).toBeGreaterThan(0);
      const fifthBody = await fifth.json();
      expect(fifthBody.code).toBe('RATE_LIMITED');

      const blockedValid = await fetch(`${baseUrl}/api/sync/room/ATELIER02/state`, {
        headers: { 'x-sync-pin': '9182' },
      });
      expect(blockedValid.status).toBe(429);
    });
  });

  describe('Batch 2 Hardening (#1, #3, #5, #6, #13)', () => {
    it('#5: sanitizeObject preserves business identifiers/timestamps, strips prototype pollution, and still escapes XSS', () => {
      const hostilePayload = JSON.parse(
        '{"__proto__":{"polluted":true},"constructor":"bad","ref":"A&B/2RS","code_pdr":"SKF 6205/2RS","id":"MCH-01\'A","timestamp":"2026-12-26T12:00:00.000Z","url":"https://lan.local/api?a=1&b=2","designation":"Moteur A&B <script>alert(1)</script>","code_machine":"M-<img src=x>"}'
      );

      const clean = sanitizeObject(hostilePayload);

      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.prototype.hasOwnProperty.call(clean, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(clean, 'constructor')).toBe(false);
      expect(clean.ref).toBe('A&B/2RS');
      expect(clean.code_pdr).toBe('SKF 6205/2RS');
      expect(clean.id).toBe("MCH-01'A");
      expect(clean.timestamp).toBe('2026-12-26T12:00:00.000Z');
      expect(clean.url).toBe('https://lan.local/api?a=1&b=2');
      expect(clean.designation).not.toContain('<script>');
      expect(clean.designation).toContain('&amp;');
      expect(clean.code_machine).not.toContain('<img');
      expect(clean.code_machine).toContain('&lt;img');
    });

    it('#1 & #13: sanitizeIncomingAccountFields strips secret fields, scrubs technicians roster, and validates PBKDF2 hashes', () => {
      const validHash = `pbkdf2:v1:${'ab'.repeat(16)}:600000:${'cd'.repeat(32)}`;
      expect(isValidStoredPasswordHash(validHash)).toBe(true);
      expect(isValidStoredPasswordHash('plaintext-pass')).toBe(false);
      expect(isValidStoredPasswordHash(`pbkdf2:v1:${'ab'.repeat(16)}:100:${'cd'.repeat(32)}`)).toBe(false);
      expect(isValidStoredPasswordHash('_init_seed:abc')).toBe(false);

      const sanitizedAuth = sanitizeIncomingAccountFields('authAccounts', [
        {
          id: 'ACC-1',
          username: 'coord',
          passwordHash: validHash,
          defaultPass: '1234',
          pin: '9999',
          pinHash: 'deadbeef',
          resetToken: 'tok-1',
          securityAnswer: 'secret',
          apiKey: 'key-1',
          password: 'plain',
        },
        {
          id: 'ACC-2',
          username: 'bad',
          passwordHash: 'not-a-pbkdf2-hash',
        },
      ]);

      expect(sanitizedAuth[0].passwordHash).toBe(validHash);
      expect(sanitizedAuth[0].defaultPass).toBeUndefined();
      expect(sanitizedAuth[0].pin).toBeUndefined();
      expect(sanitizedAuth[0].pinHash).toBeUndefined();
      expect(sanitizedAuth[0].resetToken).toBeUndefined();
      expect(sanitizedAuth[0].securityAnswer).toBeUndefined();
      expect(sanitizedAuth[0].apiKey).toBeUndefined();
      expect(sanitizedAuth[0].password).toBeUndefined();
      expect(sanitizedAuth[1].passwordHash).toBeNull();

      const sanitizedTechs = sanitizeIncomingAccountFields('technicians', [
        {
          id_technician: 'TECH-01',
          nom: 'Karim',
          passwordHash: validHash,
          pin: '1234',
        },
      ]);
      expect(sanitizedTechs[0].passwordHash).toBeUndefined();
      expect(sanitizedTechs[0].pin).toBeUndefined();
      expect(sanitizedTechs[0].nom).toBe('Karim');

      const bulk = sanitizeIncomingStateCredentials({
        users: [{ id: 'U1', passwordHash: '_init_seed', secret: 's' }],
        technicians: [{ id_technician: 'T1', passwordHash: validHash }],
        machines: [{ id: 'M1' }],
      });
      expect(bulk.users[0].passwordHash).toBeNull();
      expect(bulk.users[0].secret).toBeUndefined();
      expect(bulk.technicians[0].passwordHash).toBeUndefined();
      expect(bulk.machines[0].id).toBe('M1');
    });

    it('#3: resolveActiveActorContext stamps SYSTEM_OFFLINE when unauthenticated and preserves real session actors', () => {
      vi.spyOn(SecurityService, 'getSessionSecure').mockReturnValue(null);
      vi.spyOn(storageService, 'getItem').mockReturnValue(null);

      const offlineActor = resolveActiveActorContext();
      expect(offlineActor.actorId).toBe('SYSTEM_OFFLINE');
      expect(offlineActor.actorName).toBe('Poste Local (Hors Session)');
      expect(offlineActor.actorRole).toBe('SYSTEM_OFFLINE');
      expect(offlineActor.actorId).not.toBe('ADMIN');
      expect(offlineActor.actorRole).not.toBe('ADMIN');

      vi.spyOn(SecurityService, 'getSessionSecure').mockReturnValue({
        payload: { userId: 'COORD-7', nom: 'Youssef Coordinator', role: 'COORDINATOR' },
      });
      const sessionActor = resolveActiveActorContext();
      expect(sessionActor).toEqual({
        actorId: 'COORD-7',
        actorName: 'Youssef Coordinator',
        actorRole: 'COORDINATOR',
      });
    });

    it('#6: business record ID generators use CSPRNG without calling Math.random()', () => {
      const mathRandomSpy = vi.spyOn(Math, 'random');

      const mvt1 = new MovementEntity({ ref: 'PDR-1', quantite: 2 });
      const mvt2 = new MovementEntity({ ref: 'PDR-1', quantite: 2 });
      expect(String(mvt1.id)).toMatch(/^MVT-\d+-[0-9a-f]{8}$/);
      expect(mvt1.id).not.toBe(mvt2.id);

      const bt1 = new CorrectiveIntervention({ machine: 'M-1' });
      const bt2 = new CorrectiveIntervention({ machine: 'M-1' });
      expect(bt1.id).toMatch(/^BT-\d+-[0-9A-F]{6}$/);
      expect(bt1.id).not.toBe(bt2.id);

      const cyc = generateCycleCountSession({
        stockItems: [],
        mouvements: [],
        scope: 'ALL_ACTIVE',
        nowIso: '2026-12-26T10:00:00.000Z',
      });
      expect(cyc.id).toMatch(/^CYC-20261226-[0-9A-F]{6}$/);

      const sortie = SortieExterneService.addSortie({ id_machine: 'M-1' }, []);
      expect(sortie.ref).toMatch(/^BS-\d{4}-\d{3}$/);

      const reading = MeterService.recordReading(
        { machineId: 'M-1', valeur: 120 },
        [],
        [{ id_machine_registered: 'M-1', designation: 'Compresseur' }],
        []
      );
      expect(reading.newReading.id).toMatch(/^REL-\d{6}-[0-9A-F]{6}$/);

      expect(mathRandomSpy).not.toHaveBeenCalled();
    });
  });
});
