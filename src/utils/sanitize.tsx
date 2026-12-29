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

/**
 * Identifier-like object keys whose string values must be preserved verbatim
 * (never HTML-escaped) to avoid round-trip corruption of industrial IDs, codes,
 * and references such as `MOT-ELEC/01`, `ID-SORT-EXT-001`, `REF-001`.
 * These are machine identifiers, not display text, so escaping them changes their
 * identity and breaks lookups/persistence.
 */
const IDENTIFIER_KEY_PATTERNS: readonly RegExp[] = [
  /^id$/i,
  /^id_/i,
  /_id$/i,
  /^ref$/i,
  /^ref_/i,
  /_ref$/i,
  /^code$/i,
  /^code_/i,
  /_code$/i,
  /^uuid$/i,
  /^guid$/i,
  /^key$/i,
  /^index$/i,
];

function isIdentifierKey(key: string): boolean {
  return IDENTIFIER_KEY_PATTERNS.some((pattern) => pattern.test(key));
}

export const sanitizeObject = <T = unknown>(obj: T): T => {
  if (Array.isArray(obj)) {
    return obj.map((entry) => sanitizeObject(entry)) as T;
  } else if (obj !== null && typeof obj === 'object') {
    const sanitized: Record<string, unknown> = {};
    const record = obj as Record<string, unknown>;
    for (const key in record) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        // Keys are identifiers — never escape them.
        const value = record[key];
        // Preserve identifier-like values verbatim; escape display-oriented strings.
        sanitized[key] = isIdentifierKey(key)
          ? value
          : sanitizeObject(value);
      }
    }
    return sanitized as T;
  }
  return (typeof obj === 'string' ? sanitizeString(obj) : obj) as T;
};

