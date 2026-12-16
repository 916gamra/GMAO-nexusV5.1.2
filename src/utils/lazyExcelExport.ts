import { sanitizeExcelRows } from './excelFormulaSanitizer';

export interface LazyExcelExportOptions<T extends Record<string, unknown>> {
  rows: readonly T[];
  sheetName: string;
  fileName: string;
  colWidths?: Array<{ wch: number }>;
}

/**
 * Dynamically loads SheetJS (`xlsx`) only when the user actually clicks an Export
 * button, keeping ~300KB+ out of initial route chunks, while unconditionally
 * enforcing OWASP CWE-1236 formula-injection sanitization on every exported cell.
 */
export async function exportSanitizedExcelWorkbook<T extends Record<string, unknown>>({
  rows,
  sheetName,
  fileName,
  colWidths,
}: LazyExcelExportOptions<T>): Promise<void> {
  const XLSX = await import('xlsx');
  const safeRows = sanitizeExcelRows(rows);
  const ws = XLSX.utils.json_to_sheet(safeRows);
  if (colWidths && colWidths.length > 0) {
    ws['!cols'] = colWidths;
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, fileName);
}
