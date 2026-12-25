/**
 * @module workOrderMediaClient
 * @description
 * Offline-First client coordinator for Work Order Before/After WebP Photos:
 * 1. Compresses the selected image locally (`<= 1280px`, WebP, `<= 450 KB`) and persists the Blob
 *    into the local IndexedDB vault (`gmao_wo_media_vault_v1`) immediately — works 100% offline.
 * 2. When online with a verified LAN session, uploads the verified WebP/JPEG/PNG to
 *    `POST /api/gmao/media` so other LAN clients can display the photo.
 * 3. When displaying a photo, resolves from IndexedDB first (instant, zero latency) and falls back
 *    to an authenticated `GET /api/gmao/media/:mediaId` fetch, caching the blob locally in IndexedDB.
 */

import { networkConfigService } from './networkConfigService';
import { getClientServerSessionToken } from '../core/security/serverSession';
import { ensureFreshServerSession } from '../core/security/serverSessionClient';
import {
  blobToBase64Data,
  compressImageToWebP,
  generateWorkOrderMediaId,
  getWorkOrderMediaBlob,
  isValidWorkOrderMediaId,
  putWorkOrderMediaBlob,
} from '../infrastructure/persistence/workOrderMediaVault';
import type {
  WorkOrderAllowedMediaMime,
  WorkOrderStreamAttachment,
} from '../types/workOrderStream';

export interface SaveWorkOrderPhotoResult {
  attachment: WorkOrderStreamAttachment;
  localObjectUrl: string | null;
}

function buildLanHeaders(includeJsonContentType = false): Record<string, string> {
  const headers: Record<string, string> = {
    'x-gmao-client-origin': 'gmao-web-client',
  };
  if (includeJsonContentType) {
    headers['Content-Type'] = 'application/json';
  }
  const sessionToken = getClientServerSessionToken();
  if (sessionToken) {
    headers['X-GMAO-SESSION'] = sessionToken;
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }
  return headers;
}

async function tryUploadMediaToLan(params: {
  mediaId: string;
  blob: Blob;
  mimeType: WorkOrderAllowedMediaMime;
}): Promise<boolean> {
  if (typeof fetch !== 'function') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  try {
    await ensureFreshServerSession().catch(() => null);
    const sessionToken = getClientServerSessionToken();
    if (!sessionToken) return false;

    const base64Data = await blobToBase64Data(params.blob);
    const url = networkConfigService.resolveApiUrl('/api/gmao/media');
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 6000) : null;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: buildLanHeaders(true),
        body: JSON.stringify({
          mediaId: params.mediaId,
          mimeType: params.mimeType,
          base64Data,
        }),
        signal: controller?.signal,
      });
      return response.ok;
    } finally {
      if (timeout) clearTimeout(timeout);
    }
  } catch {
    return false;
  }
}

/**
 * Compresses, stores locally in IndexedDB, and opportunistically uploads a Work Order photo to LAN.
 */
export async function saveAndSyncWorkOrderPhoto(
  file: Blob,
  caption?: string
): Promise<SaveWorkOrderPhotoResult> {
  const compressed = await compressImageToWebP(file);
  const mediaId = generateWorkOrderMediaId('WOM');

  await putWorkOrderMediaBlob({
    mediaId,
    blob: compressed.blob,
    mimeType: compressed.mimeType,
    width: compressed.width,
    height: compressed.height,
  });

  const uploadedToLan = await tryUploadMediaToLan({
    mediaId,
    blob: compressed.blob,
    mimeType: compressed.mimeType,
  });

  const localObjectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(compressed.blob)
      : null;

  return {
    attachment: {
      mediaId,
      mimeType: compressed.mimeType,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width || undefined,
      height: compressed.height || undefined,
      ...(caption && caption.trim() ? { caption: caption.trim().slice(0, 180) } : {}),
      uploadedToLan,
    },
    localObjectUrl,
  };
}

/**
 * Resolves a displayable Object URL for a Work Order photo:
 * 1. Instant hit from local IndexedDB vault
 * 2. Authenticated LAN download (`/api/gmao/media/:mediaId`) cached back into IndexedDB
 */
export async function resolveWorkOrderMediaObjectUrl(
  mediaId: string,
  expectedMime: WorkOrderAllowedMediaMime = 'image/webp'
): Promise<string | null> {
  const cleanId = String(mediaId || '').trim();
  if (!isValidWorkOrderMediaId(cleanId)) return null;
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return null;

  const localRec = await getWorkOrderMediaBlob(cleanId);
  if (localRec?.blob) {
    return URL.createObjectURL(localRec.blob);
  }

  if (typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    await ensureFreshServerSession().catch(() => null);
    const sessionToken = getClientServerSessionToken();
    if (!sessionToken) return null;

    const url = networkConfigService.resolveApiUrl(`/api/gmao/media/${encodeURIComponent(cleanId)}`);
    const response = await fetch(url, {
      method: 'GET',
      headers: buildLanHeaders(false),
    });
    if (!response.ok) return null;

    const blob = await response.blob();
    if (!blob || blob.size <= 0) return null;

    const contentType = String(response.headers.get('content-type') || expectedMime).toLowerCase();
    const safeMime: WorkOrderAllowedMediaMime =
      contentType.includes('jpeg')
        ? 'image/jpeg'
        : contentType.includes('png')
          ? 'image/png'
          : 'image/webp';

    await putWorkOrderMediaBlob({
      mediaId: cleanId,
      blob,
      mimeType: safeMime,
    }).catch(() => null);

    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}
