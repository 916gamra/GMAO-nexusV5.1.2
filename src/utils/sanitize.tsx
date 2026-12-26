import DOMPurify from 'dompurify';

export const sanitizeString = <T,>(str: T): T => {
  if (typeof str !== 'string') return str;
  // Basic XSS prevention by escaping HTML chars
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
    .replace(/\//g, '&#x2F;') as T;
};

/**
 * Sanitizes HTML markup using DOMPurify with a strict whitelist suitable for printable GMAO vouchers.
 * Strips all scripts, event handlers (onerror, onload, onclick), iframes, objects, and javascript: URIs.
 */
export const sanitizeHtml = (dirtyHtml: unknown): string => {
  if (typeof dirtyHtml !== 'string' || !dirtyHtml) return '';

  if (typeof DOMPurify?.sanitize === 'function') {
    return DOMPurify.sanitize(dirtyHtml, {
      USE_PROFILES: { html: true, svg: true, svgFilters: false },
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'onsubmit', 'formaction', 'xlink:href', 'srcdoc'],
      ALLOW_DATA_ATTR: false,
    });
  }

  // Fallback strict regex sanitizer if DOM window context is unavailable
  return dirtyHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
    .replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript\s*:/gi, '');
};

/**
 * Sanitizes dynamic strings intended for filenames or document titles.
 */
export const sanitizeFilename = (value: unknown, fallback = 'Document'): string => {
  if (value === null || value === undefined) return fallback;
  const cleaned = String(value)
    .replace(/[^a-zA-Z0-9_\-.]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 80);
  return cleaned || fallback;
};

const UNSAFE_OBJECT_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

/**
 * Structural identifier, code, reference, date, URI, and hash keys that MUST NOT have
 * `&`, `/`, or quotes HTML-escaped (e.g. `SKF 6205/2RS`, `A&B`, ISO timestamps, PBKDF2 hashes),
 * otherwise lookups, stock invariant matching, and imports silently break.
 */
const IDENTIFIER_EXACT_KEYS = new Set<string>([
  'id',
  'ref',
  'sku',
  'uuid',
  'code',
  'num_bt',
  'matricule',
  'barcode',
  'batchid',
  'envelopeid',
  'timestamp',
  'createdat',
  'updatedat',
  'created_at',
  'updated_at',
  'periodmonth',
  'url',
  'mimetype',
  'passwordhash',
  'hash',
  'previous_hash',
  'current_hash',
]);

function isIdentifierOrStructuralKey(key: string): boolean {
  const lower = key.trim().toLowerCase();
  if (!lower) return false;
  if (IDENTIFIER_EXACT_KEYS.has(lower)) return true;
  return (
    lower.startsWith('code_') ||
    lower.endsWith('_code') ||
    lower.startsWith('id_') ||
    lower.endsWith('_id') ||
    lower.endsWith('id') && lower.length > 2 && /[A-Z]/.test(key) ||
    lower.startsWith('date') ||
    lower.endsWith('_date') ||
    lower.endsWith('_ref') ||
    lower.startsWith('ref_')
  );
}

/**
 * Neutralizes control characters and HTML tag brackets (`<`, `>`) on identifier values
 * without corrupting legitimate industrial characters such as `&`, `/`, `'`, or `"`.
 */
export const sanitizeIdentifierString = (str: string): string => {
  let cleaned = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if ((code >= 0 && code <= 0x08) || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f) || code === 0x7f) {
      continue;
    }
    cleaned += str[i];
  }
  return cleaned.replace(/</g, '&lt;').replace(/>/g, '&gt;');
};

export const sanitizeObject = <T = unknown>(obj: T): T => {
  if (Array.isArray(obj)) {
    return obj.map((entry) => sanitizeObject(entry)) as T;
  } else if (obj !== null && typeof obj === 'object') {
    const sanitized: Record<string, unknown> = {};
    const record = obj as Record<string, unknown>;
    for (const key in record) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        if (UNSAFE_OBJECT_KEYS.has(key)) continue;
        const val = record[key];
        if (typeof val === 'string' && isIdentifierOrStructuralKey(key)) {
          sanitized[key] = sanitizeIdentifierString(val);
        } else {
          sanitized[key] = sanitizeObject(val);
        }
      }
    }
    return sanitized as T;
  }
  return (typeof obj === 'string' ? sanitizeString(obj) : obj) as T;
};

