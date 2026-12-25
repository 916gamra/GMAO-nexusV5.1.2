// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { createGmaoApiApp } from '../../../server';
import { pbkdf2Sha256Hex, randomBytesHex } from '../../core/security/nativeCrypto';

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
}): Promise<{
  status: number;
  headers: http.IncomingHttpHeaders;
  json: any;
  buffer: Buffer;
}> {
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
          const buffer = Buffer.concat(chunks);
          let json: any = null;
          try {
            json = buffer.length ? JSON.parse(buffer.toString('utf-8')) : null;
          } catch {
            json = null;
          }
          resolve({
            status: res.statusCode || 0,
            headers: res.headers,
            json,
            buffer,
          });
        });
      }
    );
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

// Minimal valid WebP RIFF container header (RIFF + size + WEBP + VP8 chunk)
function buildSampleWebpBuffer(): Buffer {
  const buf = Buffer.alloc(32);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(24, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8 ', 12, 'ascii');
  buf.writeUInt32LE(12, 16);
  return buf;
}

describe('Wave 1 (Pillar 1C) — Authenticated LAN Media API (/api/gmao/media)', () => {
  let tempDir = '';
  let server: http.Server | null = null;
  let cleanupApp: (() => void) | null = null;
  let port = 0;

  const ADMIN_PASS = 'Admin_Media_2026!';
  const TECH_PASS = 'Tech_Media_2026!';
  const VIEWER_PASS = 'Viewer_Media_2026!';
  const TEST_SECRET = 'nexus-gmao-wave1-media-api-secret-0123456789abcdef';

  async function bootServer() {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gmao-wave1-media-'));
    const api = createGmaoApiApp({
      dataDir: tempDir,
      storageEngine: 'json',
      sessionSecret: TEST_SECRET,
      initialState: {
        users: [
          {
            id: 'USR-ADMIN',
            username: 'admin_media',
            nom: 'Admin GMAO',
            role: 'ADMIN',
            passwordHash: makePbkdf2Hash(ADMIN_PASS),
            is_active: true,
          },
          {
            id: 'USR-VIEWER',
            username: 'viewer_media',
            nom: 'Observateur',
            role: 'VIEWER',
            passwordHash: makePbkdf2Hash(VIEWER_PASS),
            is_active: true,
          },
        ],
        technicians: [
          {
            id: 'TECH-M1',
            id_technician: 'TECH-M1',
            username: 'tech_media',
            nom: 'Karim Terrain',
            role: 'TECHNICIEN',
            passwordHash: makePbkdf2Hash(TECH_PASS),
            is_active: true,
          },
        ],
        authAccounts: [],
      },
    });
    cleanupApp = api.cleanup;
    await new Promise<void>((resolve) => {
      server = api.app.listen(0, '127.0.0.1', () => {
        const addr = server!.address();
        port = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });
  }

  async function loginAs(username: string, password: string): Promise<string> {
    const res = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/auth/login',
      body: { username, password },
    });
    expect(res.status).toBe(200);
    expect(typeof res.json?.token).toBe('string');
    return String(res.json.token);
  }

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
  });

  it('rejects unauthenticated uploads/reads, VIEWER uploads, spoofed HTML/SVG magic bytes, path traversal, and oversized files; permits verified WebP lifecycle', async () => {
    await bootServer();

    const adminToken = await loginAs('admin_media', ADMIN_PASS);
    const techToken = await loginAs('tech_media', TECH_PASS);
    const viewerToken = await loginAs('viewer_media', VIEWER_PASS);
    const sampleWebp = buildSampleWebpBuffer();

    // 1. Unauthenticated POST & GET -> 403 SERVER_SESSION_REQUIRED
    const unauthPost = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      body: { mediaId: 'WOM_UNAUTH_01', base64Data: sampleWebp.toString('base64') },
    });
    expect(unauthPost.status).toBe(403);
    expect(unauthPost.json?.code).toBe('SERVER_SESSION_REQUIRED');

    const unauthGet = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/media/WOM_UNAUTH_01',
    });
    expect(unauthGet.status).toBe(403);
    expect(unauthGet.json?.code).toBe('SERVER_SESSION_REQUIRED');

    // 2. VIEWER cannot upload -> 403
    const viewerPost = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      headers: { Authorization: `Bearer ${viewerToken}` },
      body: { mediaId: 'WOM_VIEWER_01', base64Data: sampleWebp.toString('base64') },
    });
    expect(viewerPost.status).toBe(403);

    // 3. Spoofed SVG/HTML pretending to be an image -> 400 INVALID_MEDIA_SIGNATURE
    const svgPayload = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    const spoofedRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        mediaId: 'WOM_SPOOF_01',
        mimeType: 'image/webp',
        base64Data: svgPayload.toString('base64'),
      },
    });
    expect(spoofedRes.status).toBe(400);
    expect(spoofedRes.json?.code).toBe('INVALID_MEDIA_SIGNATURE');

    // 4. Path traversal mediaId -> 400 INVALID_MEDIA_ID
    const traversalRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        mediaId: '../escape_test',
        base64Data: sampleWebp.toString('base64'),
      },
    });
    expect(traversalRes.status).toBe(400);
    expect(traversalRes.json?.code).toBe('INVALID_MEDIA_ID');

    // 5. Oversized payload (> 600 KB) -> 413 MEDIA_TOO_LARGE
    const hugeBuf = Buffer.concat([sampleWebp, Buffer.alloc(620 * 1024)]);
    const hugeRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        mediaId: 'WOM_TOO_BIG_01',
        base64Data: hugeBuf.toString('base64'),
      },
    });
    expect(hugeRes.status).toBe(413);
    expect(hugeRes.json?.code).toBe('MEDIA_TOO_LARGE');

    // 6. Valid WebP upload by TECHNICIEN -> 201
    const uploadRes = await sendHttpRequest({
      port,
      method: 'POST',
      path: '/api/gmao/media',
      headers: { Authorization: `Bearer ${techToken}` },
      body: {
        mediaId: 'WOM_VALID_WEBP_01',
        base64Data: sampleWebp.toString('base64'),
      },
    });
    expect(uploadRes.status).toBe(201);
    expect(uploadRes.json?.mimeType).toBe('image/webp');
    expect(uploadRes.json?.sizeBytes).toBe(sampleWebp.length);

    // 7. Authenticated GET returns exact bytes + nosniff header
    const getRes = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/media/WOM_VALID_WEBP_01',
      headers: { Authorization: `Bearer ${viewerToken}` },
    });
    expect(getRes.status).toBe(200);
    expect(getRes.headers['content-type']).toContain('image/webp');
    expect(getRes.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(getRes.buffer, sampleWebp)).toBe(0);

    // 8. TECHNICIEN cannot DELETE -> 403
    const techDel = await sendHttpRequest({
      port,
      method: 'DELETE',
      path: '/api/gmao/media/WOM_VALID_WEBP_01',
      headers: { Authorization: `Bearer ${techToken}` },
    });
    expect(techDel.status).toBe(403);

    // 9. ADMIN can DELETE -> 200, subsequent GET -> 404
    const adminDel = await sendHttpRequest({
      port,
      method: 'DELETE',
      path: '/api/gmao/media/WOM_VALID_WEBP_01',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminDel.status).toBe(200);
    expect(adminDel.json?.deleted).toBe(true);

    const afterDelGet = await sendHttpRequest({
      port,
      method: 'GET',
      path: '/api/gmao/media/WOM_VALID_WEBP_01',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(afterDelGet.status).toBe(404);
  });
});
