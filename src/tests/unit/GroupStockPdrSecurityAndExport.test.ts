import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import { escapeCsvCell, buildSanitizedCsvContent } from '../../utils/safeCsvExport';
import { buildPdrCatalogWorkbook } from '../../services/pdr/pdrExcelBuilder';
import { PDR_EXCEL_SHEETS } from '../../services/pdr/types/pdrExcelTypes';
import type { IStockItem, PdrGroup, StockType } from '../../types/domain';

describe('Group Stock PDR — Safe CSV Export (RFC-4180 + Formula Neutralization)', () => {
  it('neutralizes formula/DDE trigger prefixes including leading whitespace and control characters', () => {
    expect(escapeCsvCell('=CMD|\'/C calc\'!A0')).toBe('\'=CMD|\'/C calc\'!A0');
    expect(escapeCsvCell('+1+1')).toBe('\'+1+1');
    expect(escapeCsvCell('-2+3')).toBe('\'-2+3');
    expect(escapeCsvCell('@SUM(A1:A5)')).toBe('\'@SUM(A1:A5)');
    expect(escapeCsvCell('   =HYPERLINK("http://evil.test","click")')).toBe(
      '"\'   =HYPERLINK(""http://evil.test"",""click"")"'
    );
    expect(escapeCsvCell('\t=1+1')).toBe('\'\t=1+1');
    expect(escapeCsvCell('\r\n=1+1')).toBe('"\'\r\n=1+1"');
  });

  it('preserves finite numeric values (including negative numbers), booleans, and nullish values cleanly', () => {
    expect(escapeCsvCell(42)).toBe('42');
    expect(escapeCsvCell(-12.5)).toBe('-12.5');
    expect(escapeCsvCell(0)).toBe('0');
    expect(escapeCsvCell(Number.NaN)).toBe('0');
    expect(escapeCsvCell(Number.POSITIVE_INFINITY)).toBe('0');
    expect(escapeCsvCell(true)).toBe('true');
    expect(escapeCsvCell(false)).toBe('false');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('preserves # and % characters and escapes semicolons, quotes, and newlines per RFC-4180', () => {
    expect(escapeCsvCell('Vis M8 #2 — 100% Inox')).toBe('Vis M8 #2 — 100% Inox');
    expect(escapeCsvCell('Joint;Torique "Ø45"')).toBe('"Joint;Torique ""Ø45"""');
    expect(escapeCsvCell('Ligne 1\nLigne 2')).toBe('"Ligne 1\nLigne 2"');
  });

  it('builds UTF-8 BOM CRLF CSV content with sanitized headers and rows', () => {
    const csv = buildSanitizedCsvContent(
      ['Code', 'Désignation', 'Quantité', '=FormulaHeader'],
      [
        ['ROUL-001', 'Roulement 6205 #1 (100%); SKF', 14, '=SUM(A1:A2)'],
        ['VIS-002', 'Vis "M10"', 25, 'Normal'],
      ]
    );

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Code;Désignation;Quantité;\'=FormulaHeader');
    expect(lines[1]).toBe('ROUL-001;"Roulement 6205 #1 (100%); SKF";14;\'=SUM(A1:A2)');
    expect(lines[2]).toBe('VIS-002;"Vis ""M10""";25;Normal');
  });
});

describe('Group Stock PDR — Catalog Excel Workbook Formula Sanitization', () => {
  it('neutralizes formula payloads across PDR_GROUPS, PDR_TYPES, and PDR_ITEMS while preserving clean values', () => {
    const groups: PdrGroup[] = [
      {
        id: 'GRP-ROUL',
        code: 'ROUL',
        libelle: '=HYPERLINK("http://malicious.example","Roulements")',
        description: '+2+2',
        domaine_technique: 'MECANIQUE',
        default_policy_tags: ['REPLACING'],
        sort_order: 10,
        is_active: true,
      },
    ];

    const types: StockType[] = [
      {
        id_type: 'TYP-01',
        libelle: '@SUM(A1:B2)',
        id_group: 'GRP-ROUL',
        domaine_technique: 'MECANIQUE',
        is_active: true,
      },
    ];

    const rawStock: IStockItem[] = [
      {
        ref: 'ROUL-6205',
        designation: '  =CMD|\'/C calc\'!A0',
        type: 'TYP-01',
        id_type: 'TYP-01',
        id_group: 'GRP-ROUL',
        unite_mesure: 'PCS',
        criticite: 'A',
        ref_constructeur: '-SKF-6205',
        emplacement: 'A1-R02',
        seuil: 5,
        stockInitial: 20,
        prix_unitaire: 145.5,
        entrees: 4,
        sorties: 2,
        stockActuel: 22,
      },
    ];

    const wb = buildPdrCatalogWorkbook({ pdrGroups: groups, types, rawStock });

    const groupSheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[PDR_EXCEL_SHEETS.GROUPS]
    );
    const typeSheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[PDR_EXCEL_SHEETS.TYPES]
    );
    const itemSheetRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
      wb.Sheets[PDR_EXCEL_SHEETS.ITEMS]
    );

    expect(groupSheetRows[0].libelle).toBe('\'=HYPERLINK("http://malicious.example","Roulements")');
    expect(groupSheetRows[0].description).toBe('\'+2+2');
    expect(groupSheetRows[0].code).toBe('ROUL');
    expect(groupSheetRows[0].sort_order).toBe(10);

    expect(typeSheetRows[0].libelle).toBe('\'@SUM(A1:B2)');
    expect(typeSheetRows[0].code_type).toBe('TYP-01');

    expect(itemSheetRows[0].designation).toBe('\'  =CMD|\'/C calc\'!A0');
    expect(itemSheetRows[0].ref_constructeur).toBe('\'-SKF-6205');
    expect(itemSheetRows[0].ref).toBe('ROUL-6205');
    expect(itemSheetRows[0].emplacement).toBe('A1-R02');
    expect(itemSheetRows[0].seuil).toBe(5);
    expect(itemSheetRows[0].stockInitial).toBe(20);
    expect(itemSheetRows[0].prix_unitaire).toBe(145.5);
    expect(itemSheetRows[0].stockActuel_info).toBe(22);
  });
});
