/**
 * Pure Machine Technical Document Security Validator (Batch 1 — Operational Excellence)
 *
 * Enforces strict upload hygiene before storing any PDF or technical diagram in SSOT IndexedDB:
 * - Strict MIME allowlist (PDF, PNG, JPEG, WEBP) — explicitly rejects HTML, SVG (XSS vector), scripts, executables.
 * - Strict size ceiling (`3 MB`) to protect browser IndexedDB & LAN sync payloads.
 * - Strict Data-URL header verification matching the declared MIME type.
 * - Filename sanitization stripping path separators and control chars.
 */

export const MAX_MACHINE_DOCUMENT_BYTES = 3 * 1024 * 1024; // 3 MB

export const ALLOWED_MACHINE_DOCUMENT_MIME_TYPES = new Set<string>([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

export interface DocumentValidationInput {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
  title?: string;
}

export interface DocumentValidationResult {
  valid: boolean;
  error?: string;
  sanitizedFileName: string;
  sanitizedTitle: string;
}

export function sanitizeDocumentFileName(rawName: unknown): string {
  const withoutControl = Array.from(String(rawName ?? ''))
    .map((ch) => (ch.charCodeAt(0) < 32 ? '_' : ch))
    .join('');
  const cleaned = withoutControl
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'document_technique';
}

export function validateMachineDocumentUpload(
  input: DocumentValidationInput
): DocumentValidationResult {
  const sanitizedFileName = sanitizeDocumentFileName(input.fileName);
  const rawTitle = String(input.title ?? '').trim();
  const sanitizedTitle = (rawTitle || sanitizedFileName.replace(/\.[^.]+$/, '')).slice(0, 120);

  const mime = String(input.mimeType ?? '').trim().toLowerCase();
  if (!ALLOWED_MACHINE_DOCUMENT_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: `Format non autorisé (${mime || 'inconnu'}). Formats acceptés : PDF, PNG, JPEG, WEBP.`,
      sanitizedFileName,
      sanitizedTitle,
    };
  }

  const size = Number(input.sizeBytes);
  if (!Number.isFinite(size) || size <= 0) {
    return {
      valid: false,
      error: 'Le fichier sélectionné est vide ou invalide.',
      sanitizedFileName,
      sanitizedTitle,
    };
  }

  if (size > MAX_MACHINE_DOCUMENT_BYTES) {
    return {
      valid: false,
      error: `Fichier trop volumineux (${(size / (1024 * 1024)).toFixed(2)} Mo). Limite maximale : 3 Mo.`,
      sanitizedFileName,
      sanitizedTitle,
    };
  }

  const dataUrl = String(input.dataUrl ?? '').trim();
  const expectedPrefix = `data:${mime};base64,`;
  if (!dataUrl.toLowerCase().startsWith(expectedPrefix)) {
    return {
      valid: false,
      error: 'Contenu binaire invalide ou incohérent avec le type MIME déclaré.',
      sanitizedFileName,
      sanitizedTitle,
    };
  }

  return {
    valid: true,
    sanitizedFileName,
    sanitizedTitle,
  };
}

export function formatDocumentSize(sizeBytes: number): string {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 1024) {
    return `${Math.max(0, Math.round(sizeBytes || 0))} o`;
  }
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} Ko`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(2)} Mo`;
}
