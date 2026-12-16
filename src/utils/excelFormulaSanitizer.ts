/**
 * OWASP CWE-1236 Excel / CSV Formula Injection Sanitizer
 *
 * Lightweight, zero-dependency utility used by all client-side Type B Excel/CSV
 * exports (XLSX.utils.json_to_sheet / ExcelJS) so user-supplied strings cannot
 * execute formulas or DDE commands when opened in Microsoft Excel or LibreOffice Calc.
 *
 * Neutralizes strings starting with:
 * - Formula / command triggers: '=', '+', '-', '@' (even after leading spaces/control chars)
 * - Leading control characters: '\t', '\r', '\n'
 */

const FORMULA_TRIGGERS = new Set(['=', '+', '-', '@']);
const WHITESPACE_CHAR_PATTERN = /\s/;

/**
 * Returns true if the given string would be interpreted as a formula or
 * control-prefixed payload by spreadsheet applications.
 */
export function isFormulaInjectionPayload(value: string): boolean {
  if (value.length === 0) return false;
  const firstCode = value.charCodeAt(0);
  if (firstCode === 0x09 || firstCode === 0x0a || firstCode === 0x0d) {
    return true;
  }

  let idx = 0;
  while (idx < value.length) {
    const code = value.charCodeAt(idx);
    if (code <= 0x1f || WHITESPACE_CHAR_PATTERN.test(value[idx])) {
      idx += 1;
      continue;
    }
    return FORMULA_TRIGGERS.has(value[idx]);
  }
  return false;
}

/**
 * Neutralizes a single cell value for safe export into Excel / CSV.
 * Numbers, booleans, null, and undefined are returned unchanged so numeric
 * columns retain native spreadsheet formatting.
 */
export function sanitizeExcelCellValue<T>(value: T): T | string {
  if (typeof value !== 'string') {
    return value;
  }
  if (isFormulaInjectionPayload(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Sanitizes all cell values in a flat export row object while preserving keys
 * and native numeric/boolean types.
 */
export function sanitizeExcelRow<T extends Record<string, unknown>>(row: T): T {
  const safeRow: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(row)) {
    safeRow[key] =
      val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)
        ? sanitizeExcelRow(val as Record<string, unknown>)
        : Array.isArray(val)
          ? val.map((item) => sanitizeExcelCellValue(item))
          : sanitizeExcelCellValue(val);
  }
  return safeRow as T;
}

/**
 * Sanitizes an array of row objects prior to `XLSX.utils.json_to_sheet(rows)`.
 */
export function sanitizeExcelRows<T extends Record<string, unknown>>(rows: readonly T[]): T[] {
  return rows.map((row) => sanitizeExcelRow(row));
}
