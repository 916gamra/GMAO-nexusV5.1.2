/**
 * @module workOrderMediaVault
 * @description
 * Offline-First Local Media Vault & Client-Side WebP Image Compressor for Work Order Photos.
 *
 * Architectural Guarantees:
 * - Zero raw base64 bloat in `localStorage` or Zustand SSOT: binary Blobs live strictly in
 *   IndexedDB (`gmao_wo_media_vault_v1`, store `media_blobs`) with bounded LRU eviction
 *   (max 120 blobs / 45 MB cap) and graceful `QuotaExceededError` recovery.
 * - Strict MIME allowlist (`image/webp`, `image/jpeg`, `image/png`) + dimension & byte caps
 *   (`<= 1280px` max edge, `<= 450 KB` compressed output).
 * - Graceful in-memory Map fallback when IndexedDB is unavailable (Node/jsdom tests or restricted private mode).
 */

import type { WorkOrderAllowedMediaMime } from '../../types/workOrderStream';

const DB_NAME = 'gmao_wo_media_vault_v1';
const DB_VERSION = 1;
const STORE_NAME = 'media_blobs';

export const WORK_ORDER_MEDIA_MAX_EDGE_PX = 1280;
export const WORK_ORDER_MEDIA_MAX_BYTES = 450 * 1024; // 450 KB
export const WORK_ORDER_MEDIA_MAX_RECORDS = 120;
export const WORK_ORDER_MEDIA_MAX_TOTAL_BYTES = 45 * 1024 * 1024; // 45 MB

export const ALLOWED_WORK_ORDER_MEDIA_MIMES: ReadonlySet<string> = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
]);

export interface StoredWorkOrderMediaRecord {
  mediaId: string;
  blob: Blob;
  mimeType: WorkOrderAllowedMediaMime;
  sizeBytes: number;
  width?: number;
  height?: number;
  createdAt: number;
  lastAccessedAt: number;
}

export interface CompressedWorkOrderImage {
  blob: Blob;
  mimeType: WorkOrderAllowedMediaMime;
  sizeBytes: number;
  width: number;
  height: number;
}

export interface WorkOrderMediaVaultLimits {
  maxRecords?: number;
  maxTotalBytes?: number;
}

const memoryVault = new Map<string, StoredWorkOrderMediaRecord>();

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

export function isValidWorkOrderMediaId(mediaId: string): boolean {
  return /^[A-Za-z0-9_-]{6,64}$/.test(String(mediaId || '').trim());
}

let fallbackMediaSeq = 0;

export function generateWorkOrderMediaId(prefix = 'WOM'): string {
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 8) || 'WOM';
  const ts = Date.now().toString(36);
  let rand = '';
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    rand = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } else {
    fallbackMediaSeq = (fallbackMediaSeq + 1) >>> 0;
    rand = fallbackMediaSeq.toString(36).padStart(6, '0');
  }
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, 64);
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'mediaId' });
        store.createIndex('lastAccessedAt', 'lastAccessedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB media vault open failed'));
  });
}

function evictMemoryLru(maxRecords: number, maxTotalBytes: number): void {
  const entries = Array.from(memoryVault.values()).sort(
    (a, b) => a.lastAccessedAt - b.lastAccessedAt
  );
  let totalBytes = entries.reduce((sum, r) => sum + (r.sizeBytes || 0), 0);
  let count = entries.length;
  for (const entry of entries) {
    if (count <= maxRecords && totalBytes <= maxTotalBytes) break;
    memoryVault.delete(entry.mediaId);
    totalBytes -= entry.sizeBytes || 0;
    count -= 1;
  }
}

async function evictIdbLru(
  db: IDBDatabase,
  maxRecords: number,
  maxTotalBytes: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getAllReq = store.getAll();
    getAllReq.onsuccess = () => {
      const records = (Array.isArray(getAllReq.result) ? getAllReq.result : []) as StoredWorkOrderMediaRecord[];
      records.sort((a, b) => (a.lastAccessedAt || 0) - (b.lastAccessedAt || 0));
      let totalBytes = records.reduce((sum, r) => sum + (Number(r.sizeBytes) || 0), 0);
      let count = records.length;
      for (const rec of records) {
        if (count <= maxRecords && totalBytes <= maxTotalBytes) break;
        store.delete(rec.mediaId);
        totalBytes -= Number(rec.sizeBytes) || 0;
        count -= 1;
      }
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('IndexedDB media LRU eviction failed'));
  });
}

export async function putWorkOrderMediaBlob(
  record: {
    mediaId: string;
    blob: Blob;
    mimeType: WorkOrderAllowedMediaMime;
    width?: number;
    height?: number;
  },
  limits: WorkOrderMediaVaultLimits = {}
): Promise<StoredWorkOrderMediaRecord> {
  const mediaId = String(record.mediaId || '').trim();
  if (!isValidWorkOrderMediaId(mediaId)) {
    throw new Error('Identifiant média invalide.');
  }
  if (!ALLOWED_WORK_ORDER_MEDIA_MIMES.has(record.mimeType)) {
    throw new Error(`Type MIME non autorisé : ${record.mimeType}`);
  }
  const sizeBytes = record.blob.size;
  if (sizeBytes <= 0 || sizeBytes > WORK_ORDER_MEDIA_MAX_BYTES * 1.4) {
    throw new Error(
      `Taille de photo invalide (${Math.round(sizeBytes / 1024)} Ko — max ${Math.round(
        WORK_ORDER_MEDIA_MAX_BYTES / 1024
      )} Ko).`
    );
  }

  const maxRecords = Math.max(1, limits.maxRecords ?? WORK_ORDER_MEDIA_MAX_RECORDS);
  const maxTotalBytes = Math.max(1024, limits.maxTotalBytes ?? WORK_ORDER_MEDIA_MAX_TOTAL_BYTES);
  const now = Date.now();

  const stored: StoredWorkOrderMediaRecord = {
    mediaId,
    blob: record.blob,
    mimeType: record.mimeType,
    sizeBytes,
    width: record.width,
    height: record.height,
    createdAt: now,
    lastAccessedAt: now,
  };

  if (!hasIndexedDb()) {
    memoryVault.set(mediaId, stored);
    evictMemoryLru(maxRecords, maxTotalBytes);
    return stored;
  }

  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(stored);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error || new Error('Failed to write work order media blob'));
      });
      await evictIdbLru(db, maxRecords, maxTotalBytes);
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'QuotaExceededError') {
        await evictIdbLru(db, Math.max(1, Math.floor(maxRecords / 2)), Math.floor(maxTotalBytes / 2));
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(stored);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('QuotaExceededError on media vault'));
        });
      } else {
        throw err;
      }
    } finally {
      db.close();
    }
    return stored;
  } catch {
    // Graceful memory fallback when IDB is blocked (e.g., private browsing sandbox)
    memoryVault.set(mediaId, stored);
    evictMemoryLru(maxRecords, maxTotalBytes);
    return stored;
  }
}

export async function getWorkOrderMediaBlob(
  mediaId: string
): Promise<StoredWorkOrderMediaRecord | null> {
  const cleanId = String(mediaId || '').trim();
  if (!isValidWorkOrderMediaId(cleanId)) return null;

  if (!hasIndexedDb()) {
    const found = memoryVault.get(cleanId) || null;
    if (found) {
      found.lastAccessedAt = Date.now();
    }
    return found;
  }

  try {
    const db = await openVaultDb();
    try {
      const found = await new Promise<StoredWorkOrderMediaRecord | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(cleanId);
        req.onsuccess = () => {
          const rec = (req.result || null) as StoredWorkOrderMediaRecord | null;
          if (rec) {
            rec.lastAccessedAt = Date.now();
            try {
              store.put(rec);
            } catch {
              // ignore touch error
            }
          }
          resolve(rec);
        };
        req.onerror = () => reject(req.error || new Error('Failed to read media blob'));
      });
      return found || memoryVault.get(cleanId) || null;
    } finally {
      db.close();
    }
  } catch {
    return memoryVault.get(cleanId) || null;
  }
}

export async function deleteWorkOrderMediaBlob(mediaId: string): Promise<void> {
  const cleanId = String(mediaId || '').trim();
  if (!cleanId) return;
  memoryVault.delete(cleanId);
  if (!hasIndexedDb()) return;
  try {
    const db = await openVaultDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(cleanId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {
    // non-fatal
  }
}

export async function getWorkOrderMediaStats(): Promise<{ count: number; totalBytes: number }> {
  if (!hasIndexedDb()) {
    const items = Array.from(memoryVault.values());
    return {
      count: items.length,
      totalBytes: items.reduce((s, r) => s + (r.sizeBytes || 0), 0),
    };
  }
  try {
    const db = await openVaultDb();
    try {
      const items = await new Promise<StoredWorkOrderMediaRecord[]>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve((req.result || []) as StoredWorkOrderMediaRecord[]);
        req.onerror = () => reject(req.error);
      });
      return {
        count: items.length,
        totalBytes: items.reduce((s, r) => s + (Number(r.sizeBytes) || 0), 0),
      };
    } finally {
      db.close();
    }
  } catch {
    const items = Array.from(memoryVault.values());
    return {
      count: items.length,
      totalBytes: items.reduce((s, r) => s + (r.sizeBytes || 0), 0),
    };
  }
}

export function clearWorkOrderMediaVaultForTests(): void {
  memoryVault.clear();
}

function loadImageElement(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossible de décoder l'image sélectionnée."));
    };
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: WorkOrderAllowedMediaMime,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Compresses an input image File/Blob to WebP (<= 1280px max edge, <= 450 KB),
 * falling back to JPEG if WebP encoding is unsupported by the browser canvas.
 */
export async function compressImageToWebP(
  file: Blob,
  options: { maxEdgePx?: number; maxBytes?: number; initialQuality?: number } = {}
): Promise<CompressedWorkOrderImage> {
  const rawMime = String(file.type || '').toLowerCase();
  if (rawMime && !ALLOWED_WORK_ORDER_MEDIA_MIMES.has(rawMime)) {
    throw new Error(
      `Format non supporté (${rawMime}). Formats acceptés : WebP, JPEG ou PNG.`
    );
  }

  const maxEdgePx = options.maxEdgePx ?? WORK_ORDER_MEDIA_MAX_EDGE_PX;
  const maxBytes = options.maxBytes ?? WORK_ORDER_MEDIA_MAX_BYTES;
  const initialQuality = options.initialQuality ?? 0.78;

  // Fallback for headless/test environments without DOM Canvas
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    const fallbackMime: WorkOrderAllowedMediaMime = ALLOWED_WORK_ORDER_MEDIA_MIMES.has(rawMime)
      ? (rawMime as WorkOrderAllowedMediaMime)
      : 'image/webp';
    if (file.size > maxBytes) {
      throw new Error(
        `L'image dépasse la limite de ${Math.round(maxBytes / 1024)} Ko sans compresseur navigateur.`
      );
    }
    return {
      blob: file,
      mimeType: fallbackMime,
      sizeBytes: file.size,
      width: 0,
      height: 0,
    };
  }

  const img = await loadImageElement(file);
  const srcW = Math.max(1, img.naturalWidth || img.width || 1);
  const srcH = Math.max(1, img.naturalHeight || img.height || 1);
  const scale = Math.min(1, maxEdgePx / Math.max(srcW, srcH));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexte graphique indisponible pour la compression WebP.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const qualities = [initialQuality, 0.65, 0.52, 0.4];
  let bestBlob: Blob | null = null;
  let resolvedMime: WorkOrderAllowedMediaMime = 'image/webp';

  for (const q of qualities) {
    const candidate = await canvasToBlob(canvas, 'image/webp', q);
    if (candidate && candidate.type === 'image/webp') {
      bestBlob = candidate;
      resolvedMime = 'image/webp';
      if (candidate.size <= maxBytes) break;
    } else {
      const jpegCandidate = await canvasToBlob(canvas, 'image/jpeg', q);
      if (jpegCandidate) {
        bestBlob = jpegCandidate;
        resolvedMime = 'image/jpeg';
        if (jpegCandidate.size <= maxBytes) break;
      }
    }
  }

  if (!bestBlob) {
    throw new Error("Échec de la compression de l'image.");
  }
  if (bestBlob.size > maxBytes) {
    throw new Error(
      `Photo trop volumineuse après compression (${Math.round(bestBlob.size / 1024)} Ko > ${Math.round(
        maxBytes / 1024
      )} Ko).`
    );
  }

  return {
    blob: bestBlob,
    mimeType: resolvedMime,
    sizeBytes: bestBlob.size,
    width: targetW,
    height: targetH,
  };
}

export async function blobToBase64Data(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}
