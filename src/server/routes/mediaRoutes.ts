import type express from 'express';
import fs from 'fs';
import path from 'path';
import { randomBytesHex } from '../../core/security/nativeCrypto.ts';
import { normalizeServerRole } from '../../core/security/serverRbacPolicy.ts';
import { serverLogger } from '../serverLogger.ts';
import type { GmaoApiRequest } from '../types.ts';

const MEDIA_ID_REGEX = /^[A-Za-z0-9_-]{6,64}$/;
const MAX_MEDIA_BYTES = 600 * 1024; // 600 KB decoded hard limit
const MAX_BASE64_LENGTH = Math.ceil((MAX_MEDIA_BYTES * 4) / 3) + 128;

type VerifiedMediaKind = {
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png';
  ext: 'webp' | 'jpg' | 'png';
};

const EXT_TO_MIME: Record<string, VerifiedMediaKind['mimeType']> = {
  webp: 'image/webp',
  jpg: 'image/jpeg',
  png: 'image/png',
};

const ALLOWED_EXTENSIONS: ReadonlyArray<VerifiedMediaKind['ext']> = ['webp', 'jpg', 'png'];

/**
 * Verifies real binary magic bytes — NEVER trusts client-supplied Content-Type or filename extension.
 * Rejects HTML, SVG, scripts, PDFs, or polyglot headers immediately.
 */
function detectVerifiedImageKind(buffer: Buffer): VerifiedMediaKind | null {
  if (!buffer || buffer.length < 12) return null;

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  return null;
}

function resolveConfinedMediaPath(mediaDir: string, fileName: string): string | null {
  const resolvedBase = path.resolve(mediaDir);
  const candidate = path.resolve(resolvedBase, fileName);
  if (!candidate.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return candidate;
}

function findExistingMediaFile(
  mediaDir: string,
  mediaId: string
): { filePath: string; mimeType: VerifiedMediaKind['mimeType'] } | null {
  if (!MEDIA_ID_REGEX.test(mediaId)) return null;
  for (const ext of ALLOWED_EXTENSIONS) {
    const candidate = resolveConfinedMediaPath(mediaDir, `${mediaId}.${ext}`);
    if (candidate && fs.existsSync(candidate)) {
      return { filePath: candidate, mimeType: EXT_TO_MIME[ext] };
    }
  }
  return null;
}

/**
 * Mounts authenticated LAN Work Order Media endpoints (`/api/gmao/media`):
 * - `POST /api/gmao/media`: upload WebP/JPEG/PNG (verified session, non-VIEWER, magic-byte checked, atomic write)
 * - `GET /api/gmao/media/:mediaId`: stream image (verified session required, `nosniff`, confined path)
 * - `DELETE /api/gmao/media/:mediaId`: delete image (`ADMIN` or `RESPONSABLE_MAINTENANCE` only)
 *
 * Must be mounted BEFORE `mountEntityAndStateRoutes` so `/api/gmao/media` is matched prior to `/api/gmao/:entity`.
 */
export function mountMediaRoutes(
  app: express.Express,
  deps: {
    dataDir: string;
  }
): void {
  const mediaDir = path.resolve(deps.dataDir, 'media');
  if (!fs.existsSync(mediaDir)) {
    fs.mkdirSync(mediaDir, { recursive: true });
  }

  app.post('/api/gmao/media', (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const actor = gmaoReq.resolvedServerActor;
    if (!actor?.sessionVerified) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'SERVER_SESSION_REQUIRED',
        message: 'Verified server session required to upload media.',
      });
    }

    const role = normalizeServerRole(actor.effectiveRole);
    if (role === 'VIEWER') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: 'Role VIEWER cannot upload work order media.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;

    const rawMediaId =
      typeof body.mediaId === 'string' && body.mediaId.trim()
        ? body.mediaId.trim()
        : `WOM_${Date.now().toString(36)}_${randomBytesHex(6)}`;

    if (!MEDIA_ID_REGEX.test(rawMediaId)) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_MEDIA_ID',
        message: 'Invalid mediaId format. Allowed pattern: [A-Za-z0-9_-]{6,64}.',
      });
    }

    const rawBase64 = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
    if (!rawBase64) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'MISSING_MEDIA_DATA',
        message: 'base64Data is required.',
      });
    }

    // Strip optional data URL prefix if client sent one, then strictly validate base64 characters
    const stripped = rawBase64.includes(',') ? rawBase64.slice(rawBase64.indexOf(',') + 1) : rawBase64;
    if (stripped.length > MAX_BASE64_LENGTH) {
      return res.status(413).json({
        success: false,
        error: 'Payload Too Large',
        code: 'MEDIA_TOO_LARGE',
        message: `Media payload exceeds maximum limit (${Math.round(MAX_MEDIA_BYTES / 1024)} KB).`,
      });
    }

    if (!/^[A-Za-z0-9+/=\s]+$/.test(stripped)) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_BASE64',
        message: 'Invalid base64 encoding.',
      });
    }

    const decoded = Buffer.from(stripped, 'base64');
    if (decoded.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'EMPTY_MEDIA',
        message: 'Decoded media buffer is empty.',
      });
    }

    if (decoded.length > MAX_MEDIA_BYTES) {
      return res.status(413).json({
        success: false,
        error: 'Payload Too Large',
        code: 'MEDIA_TOO_LARGE',
        message: `Media exceeds maximum size of ${Math.round(MAX_MEDIA_BYTES / 1024)} KB.`,
      });
    }

    const verifiedKind = detectVerifiedImageKind(decoded);
    if (!verifiedKind) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_MEDIA_SIGNATURE',
        message: 'Unsupported or invalid binary image signature. Only WebP, JPEG, and PNG are allowed.',
      });
    }

    const targetFilePath = resolveConfinedMediaPath(mediaDir, `${rawMediaId}.${verifiedKind.ext}`);
    const tmpFilePath = resolveConfinedMediaPath(
      mediaDir,
      `${rawMediaId}.${verifiedKind.ext}.${randomBytesHex(4)}.tmp`
    );
    if (!targetFilePath || !tmpFilePath) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_MEDIA_PATH',
        message: 'Media path confinement check failed.',
      });
    }

    try {
      // Remove any previous sibling extension for the same mediaId before atomic replace
      for (const ext of ALLOWED_EXTENSIONS) {
        if (ext === verifiedKind.ext) continue;
        const oldPath = resolveConfinedMediaPath(mediaDir, `${rawMediaId}.${ext}`);
        if (oldPath && fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      fs.writeFileSync(tmpFilePath, decoded);
      fs.renameSync(tmpFilePath, targetFilePath);

      return res.status(201).json({
        success: true,
        mediaId: rawMediaId,
        mimeType: verifiedKind.mimeType,
        sizeBytes: decoded.length,
        url: `/api/gmao/media/${rawMediaId}`,
      });
    } catch (err) {
      try {
        if (fs.existsSync(tmpFilePath)) fs.unlinkSync(tmpFilePath);
      } catch {
        // ignore cleanup error
      }
      serverLogger.error('[Server][Media] Failed to persist media upload:', err);
      return res.status(500).json({
        success: false,
        error: 'Internal Server Error',
        message: 'Failed to store work order media file.',
      });
    }
  });

  app.get('/api/gmao/media/:mediaId', (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const actor = gmaoReq.resolvedServerActor;
    if (!actor?.sessionVerified) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'SERVER_SESSION_REQUIRED',
        message: 'Verified server session required to read work order media.',
      });
    }

    const mediaId = String(req.params.mediaId || '').trim();
    if (!MEDIA_ID_REGEX.test(mediaId)) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_MEDIA_ID',
        message: 'Invalid mediaId format.',
      });
    }

    const found = findExistingMediaFile(mediaDir, mediaId);
    if (!found) {
      return res.status(404).json({
        success: false,
        error: 'Not Found',
        message: 'Media file not found.',
      });
    }

    try {
      const content = fs.readFileSync(found.filePath);
      res.setHeader('Content-Type', found.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', 'inline');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.status(200).send(content);
    } catch (err) {
      serverLogger.error('[Server][Media] Failed to read media file:', err);
      return res.status(500).json({
        success: false,
        error: 'Internal Server Error',
        message: 'Failed to read media file.',
      });
    }
  });

  app.delete('/api/gmao/media/:mediaId', (req, res) => {
    const gmaoReq = req as GmaoApiRequest;
    const actor = gmaoReq.resolvedServerActor;
    if (!actor?.sessionVerified) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        code: 'SERVER_SESSION_REQUIRED',
        message: 'Verified server session required to delete work order media.',
      });
    }

    const role = normalizeServerRole(actor.effectiveRole);
    if (role !== 'ADMIN' && role !== 'RESPONSABLE_MAINTENANCE') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden',
        message: `Role '${role}' is not authorized to delete work order media.`,
      });
    }

    const mediaId = String(req.params.mediaId || '').trim();
    if (!MEDIA_ID_REGEX.test(mediaId)) {
      return res.status(400).json({
        success: false,
        error: 'Bad Request',
        code: 'INVALID_MEDIA_ID',
        message: 'Invalid mediaId format.',
      });
    }

    const found = findExistingMediaFile(mediaDir, mediaId);
    if (!found) {
      return res.status(404).json({
        success: false,
        error: 'Not Found',
        message: 'Media file not found.',
      });
    }

    try {
      fs.unlinkSync(found.filePath);
      return res.status(200).json({
        success: true,
        deleted: true,
        mediaId,
      });
    } catch (err) {
      serverLogger.error('[Server][Media] Failed to delete media file:', err);
      return res.status(500).json({
        success: false,
        error: 'Internal Server Error',
        message: 'Failed to delete media file.',
      });
    }
  });
}
