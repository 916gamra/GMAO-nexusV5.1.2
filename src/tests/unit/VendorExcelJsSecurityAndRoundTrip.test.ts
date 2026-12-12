import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import excelEngineService from '../../services/excelEngineService';
import { GmaoHybridTemplateService } from '../../utils/gmaoAdvancedEngine';
import { createZipArchive, readZipArchive } from '../../vendor/xlsx/index';

describe('🛡️ Zero-Vulnerability Pure-TS ExcelJS Engine (Round-Trip & Zip-Slip Hardening)', () => {
  it('round-trips multi-sheet GMAO workbook with formulas, cached results, styles, and merges', async () => {
    const wb = await excelEngineService.buildGmaoWorkbook({
      stockItems: [
        {
          ref: 'PDR-6204',
          designation: 'Roulement 6204-2RS',
          id_type: 'ROULEMENT',
          id_diag: 'MECANIQUE',
          stockInitial: 10,
          entrees: 5,
          sorties: 3,
          stockActuel: 12,
          seuil: 4,
          emplacement: 'A-01',
        },
        {
          ref: '=cmd|calc',
          designation: '+MALICIOUS',
          stockInitial: 2,
          entrees: 0,
          sorties: 1,
          stockActuel: 1,
          seuil: 5,
          emplacement: '@BIN',
        },
      ],
      mouvements: [
        {
          id: 'MVT-001',
          ref: 'PDR-6204',
          quantite: 5,
          type: 'Entrée',
          date: '2026-12-01',
          id_machine_registered: 'MCH-01',
          id_zone: 'Z-01',
          technicien: 'Ali',
          commentaire: 'Réception',
        },
      ],
      machines: [
        {
          id_machine_registered: 'MCH-01',
          designation: 'Compresseur Vis 30kW',
          id_family: 'COMP',
          id_templates: 'T-COMP',
          id_zone_default: 'Z-01',
          technician: 'Ali',
          status: 'En service',
        },
      ],
    });

    const buffer = await wb.xlsx.writeBuffer();
    expect(buffer.byteLength).toBeGreaterThan(500);

    // Inspect ZIP entries directly to ensure OOXML structure + formula tags exist
    const zipEntries = readZipArchive(new Uint8Array(buffer));
    expect(zipEntries.has('xl/workbook.xml')).toBe(true);
    expect(zipEntries.has('xl/styles.xml')).toBe(true);
    const stockSheetEntry = zipEntries.get('xl/worksheets/sheet2.xml');
    expect(stockSheetEntry).toBeDefined();
    const stockXml = new TextDecoder().decode(stockSheetEntry!);
    expect(stockXml).toContain('<f>SUMIFS(Mouvements!C:C, Mouvements!B:B, A2, Mouvements!D:D, &quot;Entrée&quot;)</f>');
    expect(stockXml).toContain('<v>12</v>');

    // Parse back through ExcelEngineService
    const parsed = await excelEngineService.parseWorkbookFile(buffer);
    expect(parsed.Stock_Actuel).toHaveLength(2);
    expect(parsed.Stock_Actuel[0].ref).toBe('PDR-6204');
    expect(parsed.Stock_Actuel[0].stockActuel).toBe(12);
    expect(parsed.Stock_Actuel[0].alerte).toBe('OK');

    // Verify Formula Injection sanitizer kept prefix quote
    expect(parsed.Stock_Actuel[1].ref).toBe("'=cmd|calc");
    expect(parsed.Stock_Actuel[1].designation).toBe("'+MALICIOUS");
    expect(parsed.Stock_Actuel[1].alerte).toBe('ALERTE');

    expect(parsed.Mouvements).toHaveLength(1);
    expect(parsed.Mouvements[0].ref).toBe('PDR-6204');
    expect(parsed.Machines_Registered).toHaveLength(1);
    expect(parsed.Machines_Registered[0]['Code Machine (Ref)']).toBe('MCH-01');
    expect(parsed.Machines_Registered[0]['Désignation']).toBe('Compresseur Vis 30kW');
  });

  it('supports spliceRows and insertRow in GmaoHybridTemplateService while preserving formulas on sibling sheets', async () => {
    const templateWb = new ExcelJS.Workbook();
    const summaryWs = templateWb.addWorksheet('Synthese');
    summaryWs.getCell('A1').value = 'Total';
    summaryWs.getCell('B1').value = { formula: 'COUNTA(RawData!A2:A100)', result: 1 };

    const rawWs = templateWb.addWorksheet('RawData');
    rawWs.addRow(['Code', 'Label']);
    rawWs.addRow(['OLD-1', 'Stale']);
    rawWs.addRow(['OLD-2', 'Stale 2']);

    const templateBuf = await templateWb.xlsx.writeBuffer();
    const outBuf = await GmaoHybridTemplateService.injectRawData(
      templateBuf,
      'RawData',
      [
        { code: 'MCH-01', label: 'Presse 1' },
        { code: '=HYPERLINK("http://evil")', label: 'Test Safe' },
      ],
      ['code', 'label']
    );

    const reloaded = new ExcelJS.Workbook();
    await reloaded.xlsx.load(outBuf);

    const outRaw = reloaded.getWorksheet('RawData')!;
    expect(outRaw.rowCount).toBe(3); // Header + 2 injected rows (stale rows cleared)
    expect(outRaw.getRow(1).getCell(1).value).toBe('Code');
    expect(outRaw.getRow(2).getCell(1).value).toBe('MCH-01');
    expect(outRaw.getRow(3).getCell(1).value).toBe('\'=HYPERLINK("http://evil")');

    const outSummary = reloaded.getWorksheet('Synthese')!;
    expect(outSummary.getCell('B1').value).toEqual({
      formula: 'COUNTA(RawData!A2:A100)',
      result: 1,
    });
  });

  it('blocks Zip Slip path traversal entries in ZIP archives', async () => {
    const maliciousZip = createZipArchive([
      { name: '../../etc/passwd', data: new TextEncoder().encode('root:x:0:0') },
    ]);

    expect(() => readZipArchive(maliciousZip)).toThrow(/path traversal blocked/i);

    const wb = new ExcelJS.Workbook();
    await expect(wb.xlsx.load(maliciousZip)).rejects.toThrow(/path traversal blocked/i);
  });
});
