import { describe, it, expect, vi } from 'vitest';
import {
  normalizeLookupKey,
  isTechnicianArchived,
  buildTechnicianLookupIndex,
  buildStockLookupIndex,
  resolveStockItemByRef,
  buildMachineLookupIndex,
  resolveActiveIntervenantsWithCounts,
  computeCorrectiveTabBadges,
} from '../../domain/corrective/correctiveLookupIndex';
import { sanitizeExcelCell, exportTypeBWorkbook } from '../../utils/safeExcelExport';

vi.mock('xlsx', async () => {
  const actual = await vi.importActual<typeof import('xlsx')>('xlsx');
  return {
    ...actual,
    writeFile: vi.fn(),
  };
});

describe('CorrectiveLookupIndex — O(1) maps & single-pass aggregators', () => {
  it('normalizes lookup keys safely', () => {
    expect(normalizeLookupKey('  bt-001 ')).toBe('BT-001');
    expect(normalizeLookupKey(null)).toBe('');
    expect(normalizeLookupKey(undefined)).toBe('');
    expect(normalizeLookupKey(42)).toBe('42');
  });

  it('detects archived technicians across all legacy/canonical flags', () => {
    expect(isTechnicianArchived({ is_active: false })).toBe(true);
    expect(isTechnicianArchived({ actif: false })).toBe(true);
    expect(isTechnicianArchived({ statut: 'ARCHIVÉ' })).toBe(true);
    expect(isTechnicianArchived({ status: 'archivee' })).toBe(true);
    expect(isTechnicianArchived({ is_active: true, statut: 'ACTIF' })).toBe(false);
    expect(isTechnicianArchived(null)).toBe(false);
  });

  it('resolves technician display names in O(1) by matricule with clean fallbacks', () => {
    const idx = buildTechnicianLookupIndex([
      { id_technician: 'TECH-01', nom: 'Youssef Benali', matricule: 'M-101' },
      { id: 'TECH-02', name: 'Nadia Amrani' },
    ]);

    expect(idx.resolveDisplayName({ technicien_matricule: ' tech-01 ', intervenant: 'Ancien' })).toBe(
      'Youssef Benali'
    );
    expect(idx.resolveDisplayName({ technicien_matricule: 'M-101' })).toBe('Youssef Benali');
    expect(idx.resolveDisplayName({ technicien_matricule: 'TECH-02' })).toBe('Nadia Amrani');
    expect(idx.resolveDisplayName({ technicien_matricule: 'UNKNOWN', intervenant: 'Karim' })).toBe(
      'Karim'
    );
    expect(idx.resolveDisplayName({ intervenant: '' })).toBe('Non assigné');
    expect(idx.resolve('unknown', 'nadia amrani')?.id).toBe('TECH-02');
  });

  it('indexes stock items by both ref and code_article in O(1)', () => {
    const stockMap = buildStockLookupIndex([
      { ref: 'PDR-6205', code_article: 'ART-99', designation: 'Roulement 6205-2RS' },
      { ref: '  pdr-courroie ', nom: 'Courroie trapézoïdale' },
    ]);

    expect(resolveStockItemByRef(stockMap, 'pdr-6205')?.designation).toBe('Roulement 6205-2RS');
    expect(resolveStockItemByRef(stockMap, 'art-99')?.designation).toBe('Roulement 6205-2RS');
    expect(resolveStockItemByRef(stockMap, 'PDR-COURROIE')?.nom).toBe('Courroie trapézoïdale');
    expect(resolveStockItemByRef(stockMap, 'MISSING')).toBeUndefined();
  });

  it('indexes machines by id_machine_registered, code, and id in O(1)', () => {
    const machineMap = buildMachineLookupIndex([
      { id: 'm1', id_machine_registered: 'M-01', code: 'EXT-01' },
    ]);

    expect(machineMap.get('M-01')?.id).toBe('m1');
    expect(machineMap.get('EXT-01')?.id).toBe('m1');
    expect(machineMap.get('M1')?.id).toBe('m1');
  });

  it('counts active intervenant interventions accurately without O(T×I) full scans', () => {
    const technicians = [
      { id_technician: 'T1', nom: 'Ahmed', id_zone: 'Z1', is_active: true },
      { id_technician: 'T2', nom: 'Salma', id_zone: 'Z2', statut: 'ARCHIVEE' },
      { id_technician: 'T3', nom: 'Karim', is_active: true, total: 99 },
    ];
    const interventions = [
      { intervenant: 'Ahmed' },
      { intervenant: 'Ahmed / Equipe Nuit' },
      { intervenant: 'Salma' },
      { intervenant: 'Karim' },
    ];

    const computed = resolveActiveIntervenantsWithCounts(technicians, [], interventions);
    expect(computed).toHaveLength(2);
    expect(computed.find((t) => t.id_technician === 'T1')?.total).toBe(2);
    expect(computed.find((t) => t.id_technician === 'T3')?.total).toBe(1);

    const preserved = resolveActiveIntervenantsWithCounts(technicians, [], interventions, {
      preserveExistingTotal: true,
    });
    expect(preserved.find((t) => t.id_technician === 'T3')?.total).toBe(99);
  });

  it('falls back to intervenants list when registered technicians array is empty', () => {
    const fallback = resolveActiveIntervenantsWithCounts(
      [],
      [{ id: 'I-1', nom: 'Omar', is_active: true }],
      [{ intervenant: 'Omar' }]
    );
    expect(fallback).toHaveLength(1);
    expect(fallback[0].total).toBe(1);
    expect(fallback[0].id_zone).toBe('Toutes zones');
  });

  it('computes all 5 CorrectiveView tab badges in a single pass', () => {
    const badges = computeCorrectiveTabBadges([
      { statut: 'DEMANDE' },
      { statut: 'DEMANDE_CREEE' },
      { statut: 'EN_COURS', num_bt: 'BT-001' },
      { statut: 'BT_PLANIFIE', num_bt: 'BT-002', validation_status: 'PENDING_VALIDATION' },
      { statut: 'EN_ATTENTE_PDR', num_bt: 'BT-003', validation_status: 'NEEDS_CLARIFICATION' },
      { statut: 'EN_COURS' }, // no num_bt -> not counted in inProgressBtCount
      { statut: 'BT_PLANIFIE', num_bt: 'BT-004', validation_status: 'REJECTED' },
      { statut: 'CLOTURE', num_bt: 'BT-005', validation_status: 'PENDING_VALIDATION' }, // closed ignores pending validation
    ]);

    expect(badges).toEqual({
      pendingDiCount: 2,
      inProgressBtCount: 4,
      pendingValidationCount: 1,
      needsClarificationCount: 2,
      closedCount: 1,
    });
    expect(computeCorrectiveTabBadges(null)).toEqual({
      pendingDiCount: 0,
      inProgressBtCount: 0,
      pendingValidationCount: 0,
      needsClarificationCount: 0,
      closedCount: 0,
    });
  });

  it('dynamically loads xlsx in exportTypeBWorkbook with formula neutralization & README_TYPE_B marker', async () => {
    expect(sanitizeExcelCell('=CMD()')).toBe("'=CMD()");
    expect(sanitizeExcelCell(123)).toBe(123);

    const xlsxMod = await import('xlsx');
    const writeFileMock = vi.mocked(xlsxMod.writeFile);
    writeFileMock.mockClear();

    await exportTypeBWorkbook({
      filename: 'test_corrective.xlsx',
      screenName: 'Test Corrective',
      sheets: [
        {
          name: 'Rapport',
          headers: ['BT', 'Anomalie'],
          rows: [['BT-001', '=HYPERLINK("http://evil")']],
        },
      ],
    });

    expect(writeFileMock).toHaveBeenCalledTimes(1);
    const [wb, filename] = writeFileMock.mock.calls[0];
    expect(filename).toBe('test_corrective.xlsx');
    expect(wb.SheetNames).toContain('Rapport');
    expect(wb.SheetNames).toContain('README_TYPE_B');
    const sheetRows = xlsxMod.utils.sheet_to_json<string[]>(wb.Sheets['Rapport'], { header: 1 });
    expect(sheetRows[1][1]).toBe(`'=HYPERLINK("http://evil")`);
  });
});
