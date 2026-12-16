import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const mockJsonToSheet = vi.fn((rows: unknown[]) => ({ __rows: rows } as Record<string, unknown>));
const mockBookNew = vi.fn(() => ({ Sheets: {}, SheetNames: [] }));
const mockBookAppendSheet = vi.fn();
const mockWriteFile = vi.fn();

vi.mock('xlsx', () => ({
  utils: {
    json_to_sheet: mockJsonToSheet,
    book_new: mockBookNew,
    book_append_sheet: mockBookAppendSheet,
  },
  writeFile: mockWriteFile,
}));

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('Group 02 — Machines Phase 3 (Lazy xlsx, O(1) Maps & Strict Types)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('exportSanitizedExcelWorkbook lazily loads xlsx, sanitizes CWE-1236 payloads, applies colWidths, and writes file', async () => {
    const { exportSanitizedExcelWorkbook } = await import('../../utils/lazyExcelExport');

    await exportSanitizedExcelWorkbook({
      rows: [
        {
          Code: 'M-001',
          Name: '=CMD|" /C calc"!A0',
          FormulaPlus: '+1+1',
          FormulaMinus: '-2+3',
          FormulaAt: '@SUM(A1:A2)',
          FormulaTab: '\t=HYPERLINK("http://evil")',
          SafeNumber: 42,
        },
      ],
      sheetName: 'Machines',
      fileName: 'export_machines.xlsx',
      colWidths: [{ wch: 16 }, { wch: 30 }],
    });

    expect(mockJsonToSheet).toHaveBeenCalledTimes(1);
    const sanitizedArg = mockJsonToSheet.mock.calls[0][0] as Array<Record<string, unknown>>;
    expect(sanitizedArg).toHaveLength(1);
    expect(sanitizedArg[0].Code).toBe('M-001');
    expect(sanitizedArg[0].Name).toBe(`'=CMD|" /C calc"!A0`);
    expect(sanitizedArg[0].FormulaPlus).toBe(`'+1+1`);
    expect(sanitizedArg[0].FormulaMinus).toBe(`'-2+3`);
    expect(sanitizedArg[0].FormulaAt).toBe(`'@SUM(A1:A2)`);
    expect(sanitizedArg[0].FormulaTab).toBe(`'\t=HYPERLINK("http://evil")`);
    expect(sanitizedArg[0].SafeNumber).toBe(42);

    const createdWs = mockJsonToSheet.mock.results[0].value as Record<string, unknown>;
    expect(createdWs['!cols']).toEqual([{ wch: 16 }, { wch: 30 }]);

    expect(mockBookNew).toHaveBeenCalledTimes(1);
    expect(mockBookAppendSheet).toHaveBeenCalledWith(
      mockBookNew.mock.results[0].value,
      createdWs,
      'Machines'
    );
    expect(mockWriteFile).toHaveBeenCalledWith(
      mockBookNew.mock.results[0].value,
      'export_machines.xlsx'
    );
  });

  it('exportSanitizedExcelWorkbook omits !cols when colWidths is not supplied', async () => {
    const { exportSanitizedExcelWorkbook } = await import('../../utils/lazyExcelExport');

    await exportSanitizedExcelWorkbook({
      rows: [{ ID: 'FAM-01', Label: 'Extrusion' }],
      sheetName: 'Familles',
      fileName: 'familles.xlsx',
    });

    const createdWs = mockJsonToSheet.mock.results[0].value as Record<string, unknown>;
    expect(createdWs['!cols']).toBeUndefined();
    expect(mockWriteFile).toHaveBeenCalledWith(
      mockBookNew.mock.results[0].value,
      'familles.xlsx'
    );
  });

  it('has zero static xlsx imports across src/presentation/pages/machines/', () => {
    const machinesDir = path.resolve(process.cwd(), 'src/presentation/pages/machines');
    const files = collectTsFiles(machinesDir);
    expect(files.length).toBeGreaterThanOrEqual(4);

    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (/from\s+['"]xlsx['"]/.test(content)) {
        offenders.push(path.relative(process.cwd(), file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('has zero explicit any annotations across src/presentation/pages/machines/', () => {
    const machinesDir = path.resolve(process.cwd(), 'src/presentation/pages/machines');
    const files = collectTsFiles(machinesDir);
    expect(files.length).toBeGreaterThanOrEqual(4);

    const offenders: string[] = [];
    const anyPattern = /(?::\s*any\b|\bas\s+any\b|<any>|\bany\[\])/;
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const lines = content.split('\n');
      lines.forEach((line, idx) => {
        const trimmed = line.trim();
        if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
        if (anyPattern.test(line)) {
          offenders.push(`${path.relative(process.cwd(), file)}:${idx + 1}: ${trimmed}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });
});
