import { sanitizeExcelCellValue } from './excelFormulaSanitizer';

/**
 * Formats and neutralizes a single cell for RFC-4180 semicolon-delimited CSV.
 * - Preserves finite numbers and booleans cleanly
 * - Neutralizes formula/DDE injection payloads (`=`, `+`, `-`, `@`, leading whitespace/control chars)
 * - Escapes quotes, semicolons, and line breaks per RFC-4180
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'boolean') return value ? 'true' : 'false';

  const sanitized = String(sanitizeExcelCellValue(String(value)));
  if (/[;"\r\n]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

/**
 * Pure RFC-4180 UTF-8 BOM CSV builder with OWASP formula-injection neutralization.
 * Uses CRLF line endings and semicolon delimiter for French/European Excel compatibility.
 */
export function buildSanitizedCsvContent(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(';');
  const bodyLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(';'));
  return '\uFEFF' + [headerLine, ...bodyLines].join('\r\n');
}

export interface SanitizedCsvExportOptions {
  filename: string;
  headers: readonly string[];
  rows: ReadonlyArray<ReadonlyArray<unknown>>;
}

/**
 * Triggers a safe browser CSV download via Blob URL (prevents `encodeURI` `#`/`%` truncation
 * and data-URI size limits) while neutralizing formula injection on every cell.
 * Operational Type B export (non-reimportable).
 */
export function exportSanitizedCsv({ filename, headers, rows }: SanitizedCsvExportOptions): void {
  const csvBody = buildSanitizedCsvContent(headers, rows);
  const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
