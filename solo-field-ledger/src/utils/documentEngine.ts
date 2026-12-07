import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  CriticalityClass,
  EngineeringRecord,
  Machine,
  PlantZone,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
  TechnicianProfile,
  WorkShiftLog,
  ZoneRiskLevel,
} from '../domain/types';
import {
  buildMachineRecord,
  formatDateFR,
  normalizeMachineCode,
} from '../domain/ledgerLogic';
import {
  buildCanonicalShortDescription,
  generateNextSparePartSku,
} from '../domain/isoCatalog';
import {
  buildPlantZone,
  formatTechnicianSignature,
} from '../domain/profileAndZonesLogic';
import { computeRecordEn13306Breakdown } from '../domain/en13306HoldLogic';

// Configure pdf.js worker URL strictly offline via Vite bundled worker asset
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

/**
 * Neutralizes spreadsheet formula injection (CSV/XLSX injection) on text cells.
 */
function sanitizeFormulaString(val: unknown): string {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (/^[=+\-@]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function appendJsonSheetToWorkbook(
  workbook: ExcelJS.Workbook,
  sheetName: string,
  rows: ReadonlyArray<Record<string, string | number>>,
  colWidths: ReadonlyArray<number>
): void {
  const worksheet = workbook.addWorksheet(sheetName);
  const keys = Object.keys(rows[0] || {});
  worksheet.columns = keys.map((key, idx) => ({
    header: key,
    key,
    width: colWidths[idx] || 18,
  }));

  for (const row of rows) {
    const safeRow: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(row)) {
      safeRow[k] = typeof v === 'number' ? v : sanitizeFormulaString(v);
    }
    worksheet.addRow(safeRow);
  }
}

// ============================================================================
// 1. REAL MULTI-SHEET EXCEL (.xlsx) EXPORT ENGINE (ExcelJS — Zero Vulnerabilities)
// ============================================================================

export async function exportLedgerToExcelFile(params: {
  machines: ReadonlyArray<Machine>;
  zones: ReadonlyArray<PlantZone>;
  records: ReadonlyArray<EngineeringRecord>;
  spareParts: ReadonlyArray<SparePartCatalogueItem>;
  workLogs: ReadonlyArray<WorkShiftLog>;
  profile?: TechnicianProfile;
}): Promise<File> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.profile?.fullName || 'GMAO Field Ledger';
  wb.created = new Date();
  const machineMap = new Map(params.machines.map((m) => [m.id, m]));

  // Sheet 1: Machines
  const machinesRows = params.machines.map((m) => ({
    Code: m.code,
    Nom: m.name,
    Famille: m.family,
    Zone: m.zone || '',
    Constructeur: m.manufacturer || '',
    Numero_Serie: m.serialNumber || '',
    Puissance: m.powerRating || '',
    Compteur_Heures: m.operatingHours ?? 0,
    Heures_Par_Jour: m.dailyOperatingHours ?? 8,
    Nb_Organes_BOM: (m.bomNodes || []).length,
    Nb_Gammes_PM: (m.pmPlans || []).length,
  }));
  appendJsonSheetToWorkbook(
    wb,
    'Machines',
    machinesRows.length > 0 ? machinesRows : [{ Code: '', Nom: '', Famille: '', Zone: '' }],
    [12, 32, 22, 24, 18, 18, 16, 14, 14, 14, 14]
  );

  // Sheet 2: Zones Usine
  const zonesRows = params.zones.map((z) => ({
    Code_Zone: z.code,
    Nom_Zone: z.name,
    Batiment: z.building,
    Travee_Etage: z.floorOrBay || '',
    Niveau_Risque: z.riskLevel,
    Responsable: z.responsible || '',
    Description: z.description || '',
  }));
  appendJsonSheetToWorkbook(
    wb,
    'Zones_Usine',
    zonesRows.length > 0 ? zonesRows : [{ Code_Zone: '', Nom_Zone: '', Batiment: '' }],
    [14, 28, 22, 22, 14, 22, 36]
  );

  // Sheet 3: Interventions (ISO 14224 & EN 13306)
  const recordRows = params.records.map((r) => {
    const m = machineMap.get(r.machineId);
    const en = computeRecordEn13306Breakdown(r);
    return {
      Reference: r.refNumber,
      Date: r.date,
      Type: r.type,
      Machine_Code: m?.code || 'N/A',
      Machine_Nom: m?.name || '',
      Statut: r.status,
      Titre: r.title,
      Technicien: r.technician || '',
      Arret_Machine: r.downtime || '0h 00min',
      MTTR_Actif: r.interventionDuration || '0h 00min',
      Delai_MLD_Min:
        en.logisticDelayMinutes +
        en.internalWorkshopDelayMinutes +
        en.externalSubcontractDelayMinutes,
      Approuve_LOTO: r.isApproved ? 'OUI' : 'NON',
      Revision: r.revision || 1,
      Resume: r.summary,
    };
  });
  appendJsonSheetToWorkbook(
    wb,
    'Interventions',
    recordRows.length > 0 ? recordRows : [{ Reference: '', Date: '', Type: '', Titre: '' }],
    [20, 12, 12, 12, 26, 20, 36, 26, 14, 14, 14, 12, 10, 42]
  );

  // Sheet 4: Stock PDR eCl@ss
  const spareRows = params.spareParts.map((sp) => ({
    SKU: sp.sku,
    Domaine: sp.domainPrefix,
    Nom_Base: sp.groupNoun,
    Type_Modificateur: sp.typeModifier,
    Specifications: sp.designationSpecs,
    Standard_OEM: sp.oemStandard,
    Description_Canonique: sp.shortDescription,
    Emplacement: sp.warehouseBin,
    Stock_Actuel: sp.stockQty,
    Seuil_Reappro: sp.reorderPoint,
    Criticite: sp.criticality,
  }));
  appendJsonSheetToWorkbook(
    wb,
    'Stock_PDR_eClass',
    spareRows.length > 0 ? spareRows : [{ SKU: '', Nom_Base: '', Stock_Actuel: 0 }],
    [14, 10, 16, 18, 28, 20, 42, 24, 12, 12, 10]
  );

  // Sheet 5: Gammes PM (EN 13306)
  const pmRows: Array<Record<string, string | number>> = [];
  for (const m of params.machines) {
    for (const pm of m.pmPlans || []) {
      pmRows.push({
        Machine: m.code,
        Tag_BOM: pm.bomNodeTag,
        Code_Gamme: pm.taskCode,
        Activite_ISO: pm.isoActivity,
        Strategie: pm.strategy,
        Intitule: pm.title,
        Frequence: `${pm.frequencyValue} ${pm.frequencyUnit}`,
        Condition: pm.machineCondition,
        Prochaine_Echeance: pm.nextDueDate || '',
        SKU_Lie: pm.linkedSparePartSku || '',
      });
    }
  }
  appendJsonSheetToWorkbook(
    wb,
    'Gammes_PM',
    pmRows.length > 0 ? pmRows : [{ Machine: '', Code_Gamme: '', Intitule: '' }],
    [14, 18, 18, 12, 14, 34, 14, 14, 16, 16]
  );

  // Sheet 6: Pointage Technicien
  const techName = params.profile?.fullName || 'Youssef — Ingénieur Maintenance';
  const techId = params.profile?.employeeId || 'TECH-204';
  const techCompany = params.profile?.companyName || 'Complexe Industriel Atlas';
  const techZone = params.profile?.assignedZoneCode || 'Z-HYD-02';
  const workRows = params.workLogs.map((w) => ({
    Technicien: techName,
    Matricule: techId,
    Entreprise: techCompany,
    Date: w.date,
    Poste: w.shiftType,
    Heures_Normales: w.regularHours,
    Heures_Supp: w.overtimeHours,
    Zone: w.zoneCode || techZone,
    Note: w.note || '',
  }));
  appendJsonSheetToWorkbook(
    wb,
    'Pointage_Tech',
    workRows.length > 0
      ? workRows
      : [
          {
            Technicien: techName,
            Matricule: techId,
            Date: '',
            Heures_Normales: 0,
            Heures_Supp: 0,
          },
        ],
    [26, 14, 26, 14, 14, 16, 14, 14, 32]
  );

  const arrayBuffer = await wb.xlsx.writeBuffer();
  const dateStamp = new Date().toISOString().slice(0, 10);
  const fileName = `GMAO-Field-Ledger-${dateStamp}.xlsx`;
  return new File([arrayBuffer], fileName, {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// ============================================================================
// 2. INTELLIGENT EXCEL / CSV IMPORT ENGINE (ExcelJS + CSV Parser)
// ============================================================================

export interface ExcelImportPreview {
  ok: true;
  valid: true;
  fileName: string;
  sheetNames: string[];
  machines: Machine[];
  spareParts: SparePartCatalogueItem[];
  zones: PlantZone[];
  warnings: string[];
  summary: string;
}

export type ExcelImportResult =
  | ExcelImportPreview
  | { ok: false; valid: false; error: string };

function normalizeHeaderKey(key: string): string {
  return key
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cleanFormulaPrefixOnImport(value: string): string {
  const trimmed = value.trim();
  if (/^'[=+\-@]/.test(trimmed)) {
    return trimmed.slice(1).replace(/^[=+\-@]+/, '').trim();
  }
  if (/^[=+\-@]/.test(trimmed)) {
    return trimmed.replace(/^[=+\-@]+/, '').trim();
  }
  return trimmed;
}

function pickRowField(row: Record<string, unknown>, candidates: string[]): string {
  const entries = Object.entries(row);
  for (const cand of candidates) {
    const found = entries.find(([k]) => normalizeHeaderKey(k) === cand);
    if (found && found[1] !== undefined && found[1] !== null) {
      const s = cleanFormulaPrefixOnImport(String(found[1]));
      if (s) return s;
    }
  }
  return '';
}

function pickRowNumber(row: Record<string, unknown>, candidates: string[], fallback = 0): number {
  const raw = pickRowField(row, candidates);
  if (!raw) return fallback;
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
}

function parseCsvTextToRows(csvText: string): Array<Record<string, unknown>> {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.replace(/^"|"$/g, '').trim());
  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c++) {
      if (headers[c]) {
        obj[headers[c]] = (cols[c] || '').replace(/^"|"$/g, '').trim();
      }
    }
    rows.push(obj);
  }
  return rows;
}

function extractExcelCellText(cellValue: ExcelJS.CellValue): string {
  if (cellValue === null || cellValue === undefined) return '';
  if (typeof cellValue === 'string' || typeof cellValue === 'number' || typeof cellValue === 'boolean') {
    return String(cellValue).trim();
  }
  if (cellValue instanceof Date) {
    return cellValue.toISOString().slice(0, 10);
  }
  if (typeof cellValue === 'object') {
    if ('text' in cellValue && typeof cellValue.text === 'string') {
      return cellValue.text.trim();
    }
    if ('result' in cellValue && cellValue.result !== undefined && cellValue.result !== null) {
      return String(cellValue.result).trim();
    }
    if ('richText' in cellValue && Array.isArray(cellValue.richText)) {
      return cellValue.richText.map((rt) => rt.text || '').join('').trim();
    }
  }
  return String(cellValue).trim();
}

export async function parseExcelOrCsvImportFile(
  file: File,
  existingMachines: ReadonlyArray<Machine>,
  existingSpares: ReadonlyArray<SparePartCatalogueItem>,
  existingZones: ReadonlyArray<PlantZone>
): Promise<ExcelImportResult> {
  try {
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.xls')) {
      return {
        ok: false,
        valid: false,
        error: 'Le format binaire hérité (.xls) n’est pas supporté pour des raisons de sécurité. Utilisez .xlsx ou .csv.',
      };
    }

    const sheetsData: Array<{ name: string; rows: Array<Record<string, unknown>> }> = [];

    if (lowerName.endsWith('.csv') || file.type === 'text/csv') {
      const text = await file.text();
      const rows = parseCsvTextToRows(text);
      if (rows.length > 0) {
        sheetsData.push({ name: file.name.replace(/\.csv$/i, '') || 'CSV', rows });
      }
    } else {
      const buffer = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      for (const worksheet of workbook.worksheets) {
        const headers: string[] = [];
        const rows: Array<Record<string, unknown>> = [];
        worksheet.eachRow((row, rowNumber) => {
          if (rowNumber === 1) {
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
              headers[colNumber] = extractExcelCellText(cell.value);
            });
          } else {
            const obj: Record<string, unknown> = {};
            let hasValue = false;
            row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
              const header = headers[colNumber];
              if (!header) return;
              const val = extractExcelCellText(cell.value);
              if (val) hasValue = true;
              obj[header] = val;
            });
            if (hasValue) {
              rows.push(obj);
            }
          }
        });
        if (rows.length > 0) {
          sheetsData.push({ name: worksheet.name, rows });
        }
      }
    }

    if (sheetsData.length === 0) {
      return {
        ok: false,
        valid: false,
        error: 'Le classeur Excel/CSV ne contient aucune feuille exploitable.',
      };
    }

    const importedMachines: Machine[] = [];
    const importedSpares: SparePartCatalogueItem[] = [];
    const importedZones: PlantZone[] = [];
    const warnings: string[] = [];

    const existingMachineCodes = new Set(existingMachines.map((m) => m.code.toUpperCase()));
    const workingSpares = [...existingSpares];
    const existingZoneCodes = new Set(existingZones.map((z) => z.code.toUpperCase()));

    for (const sheetEntry of sheetsData) {
      const sheetName = sheetEntry.name;
      const rows = sheetEntry.rows;
      if (rows.length === 0) continue;

      const sheetNorm = normalizeHeaderKey(sheetName);
      const sampleKeys = Object.keys(rows[0]).map(normalizeHeaderKey);

      const looksLikeZones =
        sheetNorm.includes('zone') ||
        sampleKeys.includes('codezone') ||
        sampleKeys.includes('nomzone');
      const looksLikeSpares =
        sheetNorm.includes('stock') ||
        sheetNorm.includes('pdr') ||
        sheetNorm.includes('piece') ||
        sampleKeys.includes('sku') ||
        sampleKeys.includes('nombas') ||
        sampleKeys.includes('nombase');
      const looksLikeMachines =
        sheetNorm.includes('machine') ||
        sheetNorm.includes('parc') ||
        sampleKeys.includes('famille') ||
        (sampleKeys.includes('code') && sampleKeys.includes('nom'));

      if (looksLikeZones) {
        for (const row of rows) {
          const code = pickRowField(row, ['codezone', 'code']);
          const name = pickRowField(row, ['nomzone', 'nom', 'libelle', 'name']);
          const building = pickRowField(row, ['batiment', 'building', 'hall']) || 'Hall Principal';
          if (!code || !name) continue;
          const riskRaw = pickRowField(row, ['niveaurisque', 'risque', 'risklevel']).toUpperCase();
          const riskLevel: ZoneRiskLevel =
            riskRaw === 'ATEX' ||
            riskRaw === 'ATEX_CRITIQUE' ||
            riskRaw === 'ELEVATED' ||
            riskRaw === 'STANDARD' ||
            riskRaw === 'HIGH' ||
            riskRaw === 'MEDIUM' ||
            riskRaw === 'LOW'
              ? riskRaw
              : 'STANDARD';
          const zone = buildPlantZone({
            code,
            name,
            building,
            floorOrBay: pickRowField(row, ['traveeetage', 'etage', 'bay']),
            riskLevel,
            responsible: pickRowField(row, ['responsable', 'owner']),
            description: pickRowField(row, ['description', 'notes']),
          });
          if (!existingZoneCodes.has(zone.code)) {
            existingZoneCodes.add(zone.code);
            importedZones.push(zone);
          }
        }
      } else if (looksLikeSpares) {
        for (const row of rows) {
          const groupNoun = pickRowField(row, ['nombase', 'groupnoun', 'nom', 'categorie', 'piece']);
          if (!groupNoun) continue;
          const domainRaw = pickRowField(row, ['domaine', 'domainprefix', 'prefix']);
          const domainPrefix: SparePartDomainPrefix =
            domainRaw === '10' || domainRaw === '20' || domainRaw === '30' ? domainRaw : '10';
          const typeModifier =
            pickRowField(row, ['typemodificateur', 'typemodifier', 'type']) || 'STANDARD';
          const designationSpecs =
            pickRowField(row, ['specifications', 'designationspecs', 'specs', 'dimensions']) ||
            'Spécification terrain';
          const oemStandard =
            pickRowField(row, ['standardoem', 'oemstandard', 'oem', 'reference']) || 'Standard ISO';
          const rawSku = pickRowField(row, ['sku', 'code']);
          const sku =
            rawSku || generateNextSparePartSku(domainPrefix, groupNoun, workingSpares);
          const critRaw = pickRowField(row, ['criticite', 'criticality']).toUpperCase();
          const criticality: CriticalityClass =
            critRaw === 'A' || critRaw === 'B' || critRaw === 'C' ? critRaw : 'B';

          const item: SparePartCatalogueItem = {
            sku,
            domainPrefix,
            groupNoun: groupNoun.toUpperCase(),
            typeModifier: typeModifier.toUpperCase(),
            designationSpecs,
            oemStandard,
            shortDescription: buildCanonicalShortDescription(
              groupNoun,
              typeModifier,
              designationSpecs,
              oemStandard
            ),
            warehouseBin:
              pickRowField(row, ['emplacement', 'warehousebin', 'bin']) ||
              `Zone ${domainPrefix} - Magasin`,
            stockQty: Math.max(0, Math.round(pickRowNumber(row, ['stockactuel', 'stockqty', 'stock', 'qte'], 0))),
            reorderPoint: Math.max(0, Math.round(pickRowNumber(row, ['seuilreappro', 'reorderpoint', 'min'], 2))),
            criticality,
            linkedMachineTags: [],
          };
          workingSpares.push(item);
          importedSpares.push(item);
        }
      } else if (looksLikeMachines) {
        for (const row of rows) {
          const rawCode = pickRowField(row, ['code', 'codemachine', 'tag']);
          const name = pickRowField(row, ['nom', 'name', 'designation', 'machine']);
          if (!rawCode || !name) continue;
          const normalizedCode = normalizeMachineCode(rawCode);
          if (!normalizedCode) continue;
          const family = pickRowField(row, ['famille', 'family', 'categorie']) || 'Équipement Industriel';
          const machine = buildMachineRecord({
            normalizedCode,
            name,
            family,
            zone: pickRowField(row, ['zone', 'zonecode', 'atelier']),
            manufacturer: pickRowField(row, ['constructeur', 'manufacturer', 'marque']),
            serialNumber: pickRowField(row, ['numeroserie', 'serialnumber', 'serie']),
            powerRating: pickRowField(row, ['puissance', 'powerrating']),
          });
          machine.operatingHours = Math.max(
            0,
            Math.round(pickRowNumber(row, ['compteurheures', 'operatinghours', 'heures'], 0))
          );
          machine.dailyOperatingHours = Math.max(
            1,
            Math.min(24, Math.round(pickRowNumber(row, ['heuresparjour', 'dailyoperatinghours'], 8)))
          );
          if (!existingMachineCodes.has(normalizedCode)) {
            existingMachineCodes.add(normalizedCode);
            importedMachines.push(machine);
          } else {
            warnings.push(`Machine ${normalizedCode} déjà présente — conservée sans doublon.`);
          }
        }
      }
    }

    if (
      importedMachines.length === 0 &&
      importedSpares.length === 0 &&
      importedZones.length === 0
    ) {
      return {
        ok: false,
        valid: false,
        error:
          'Aucune nouvelle machine, zone ou pièce détectée. Vérifiez les colonnes (Code, Nom, Famille ou SKU, Nom_Base).',
      };
    }

    const sheetNames = sheetsData.map((s) => s.name);
    const summary = `Feuilles détectées (${sheetNames.join(', ')}) : ${importedMachines.length} machine(s), ${importedSpares.length} pièce(s) SKU eCl@ss et ${importedZones.length} zone(s) usine prêtes à être fusionnées.`;

    return {
      ok: true,
      valid: true,
      fileName: file.name,
      sheetNames,
      machines: importedMachines,
      spareParts: importedSpares,
      zones: importedZones,
      warnings,
      summary,
    };
  } catch {
    return {
      ok: false,
      valid: false,
      error: 'Impossible de lire ce fichier Excel/CSV. Vérifiez que le format (.xlsx ou .csv) est valide.',
    };
  }
}

// ============================================================================
// 3. REAL ON-DEVICE PDF GENERATOR (jsPDF — Works Offline on Android!)
// ============================================================================

function sanitizePdfText(text: string): string {
  return text
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, '-')
    .replace(/•/g, '-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/×/g, 'x')
    .replace(/Ω/g, 'Ohm')
    .replace(/µ/g, 'u')
    .replace(/→/g, '->')
    .replace(/↔/g, '<->');
}

export function generateInterventionReportPdfFile(
  recordOrParams:
    | EngineeringRecord
    | {
        record: EngineeringRecord;
        machine: Machine | undefined;
        spareParts: ReadonlyArray<SparePartCatalogueItem>;
        profile?: TechnicianProfile;
      },
  machineArg?: Machine | undefined,
  sparePartsArg?: ReadonlyArray<SparePartCatalogueItem>,
  companyNameArg?: string
): File {
  const isObj = 'record' in recordOrParams;
  const record = isObj ? recordOrParams.record : recordOrParams;
  const machine = isObj ? recordOrParams.machine : machineArg;
  const spareParts = isObj ? recordOrParams.spareParts : sparePartsArg || [];
  const profile = isObj ? recordOrParams.profile : undefined;
  const companyHeader =
    companyNameArg || profile?.companyName || 'GMAO FIELD LEDGER';

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > 282) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Engineering Header Banner
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(margin, y, contentWidth, 24, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(sanitizePdfText(companyHeader), margin + 5, y + 8);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    sanitizePdfText(`Rapport d'Intervention Technique · ISO 14224 / EN 13306`),
    margin + 5,
    y + 14
  );
  doc.text(
    sanitizePdfText(`Zone : ${machine?.zone || profile?.assignedZoneCode || 'Atelier'}`),
    margin + 5,
    y + 20
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(sanitizePdfText(record.refNumber), pageWidth - margin - 5, y + 9, {
    align: 'right',
  });
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    sanitizePdfText(`Date : ${formatDateFR(record.date)} · Rev.${record.revision || 1}`),
    pageWidth - margin - 5,
    y + 15,
    { align: 'right' }
  );
  doc.text(
    sanitizePdfText(`Type : ${record.type.toUpperCase()} · ${record.status}`),
    pageWidth - margin - 5,
    y + 20.5,
    { align: 'right' }
  );

  y += 30;

  // Title Block
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  const titleLines = doc.splitTextToSize(sanitizePdfText(record.title), contentWidth);
  doc.text(titleLines, margin, y);
  y += titleLines.length * 5.5 + 3;

  // Machine & Technician Grid
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, 'FD');
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.text('EQUIPEMENT', margin + 4, y + 5.5);
  doc.text('INTERVENANT & TEMPS (EN 13306)', margin + contentWidth / 2 + 2, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.text(
    sanitizePdfText(`${machine?.code || 'N/A'} - ${machine?.name || 'Non spécifié'}`),
    margin + 4,
    y + 11
  );
  doc.text(
    sanitizePdfText(`Famille : ${machine?.family || 'N/A'} · Série : ${machine?.serialNumber || '-'}`),
    margin + 4,
    y + 16
  );
  doc.text(
    sanitizePdfText(`Zone : ${machine?.zone || '-'} · Compteur : ${machine?.operatingHours ?? 0} h`),
    margin + 4,
    y + 21
  );

  const techLabel = record.technician || formatTechnicianSignature(profile);
  const en = computeRecordEn13306Breakdown(record);
  doc.text(sanitizePdfText(`Tech. : ${techLabel}`), margin + contentWidth / 2 + 2, y + 11);
  doc.text(
    sanitizePdfText(`Arrêt : ${record.downtime || '0h'} · MTTR Actif : ${record.interventionDuration || '0h'}`),
    margin + contentWidth / 2 + 2,
    y + 16
  );
  doc.text(
    sanitizePdfText(
      `Délais MLD/Attente : ${en.logisticDelayMinutes + en.internalWorkshopDelayMinutes + en.externalSubcontractDelayMinutes} min · LOTO : ${record.isApproved ? 'Validé' : 'Brouillon'}`
    ),
    margin + contentWidth / 2 + 2,
    y + 21
  );

  y += 30;

  const drawSection = (heading: string, body: string) => {
    if (!body.trim()) return;
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(3, 105, 161);
    doc.text(sanitizePdfText(heading), margin, y);
    y += 1.5;
    doc.setDrawColor(3, 105, 161);
    doc.line(margin, y, margin + contentWidth, y);
    y += 4.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    const lines = doc.splitTextToSize(sanitizePdfText(body), contentWidth);
    for (const line of lines) {
      ensureSpace(5.5);
      doc.text(line, margin, y);
      y += 4.6;
    }
    y += 3;
  };

  drawSection('1. SYNTHESE TECHNIQUE', record.summary);

  if (record.rca && record.rca.length > 0) {
    const spareMap = new Map(spareParts.map((sp) => [sp.sku, sp]));
    const rcaText = record.rca
      .map((row, idx) => {
        const codes = [row.failureModeCode, row.failureCauseCode, row.maintenanceActionCode]
          .filter(Boolean)
          .join(' / ');
        const skuTxt = row.sparePartSku
          ? ` | Pièce : ${row.sparePartSku} (x${row.sparePartQty || 1}) ${spareMap.get(row.sparePartSku)?.groupNoun || ''}`
          : '';
        return `${idx + 1}. [${row.bomNodeTag || row.comp}] ${codes ? `(${codes}) ` : ''}${row.constat} -> Impact : ${row.impact}${skuTxt}`;
      })
      .join('\n');
    drawSection('2. DIAGNOSTIC & ANALYSE CAUSES RACINES (ISO 14224)', rcaText);
  }

  drawSection('3. TRAVAUX & ACTIONS EXECUTEES', record.actions);

  if (record.safetyNote) {
    drawSection('4. SECURITE & CONSIGNATION LOTO', record.safetyNote);
  }

  if (record.recommendations) {
    drawSection('5. RECOMMANDATIONS & SUIVI FIABILITE', record.recommendations);
  }

  // Signature Footer
  ensureSpace(26);
  y += 4;
  doc.setDrawColor(148, 163, 184);
  doc.roundedRect(margin, y, contentWidth, 20, 2, 2, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text('SIGNATURE INTERVENANT', margin + 4, y + 6);
  doc.text('VALIDATION & VISA LOTO', margin + contentWidth / 2 + 4, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.text(sanitizePdfText(techLabel), margin + 4, y + 13);
  doc.text(
    sanitizePdfText(
      record.isApproved
        ? `Approuvé par ${record.approvedBy || profile?.fullName || techLabel}`
        : 'En attente de visa final'
    ),
    margin + contentWidth / 2 + 4,
    y + 13
  );

  const pdfBytes = doc.output('arraybuffer');
  const safeRef = record.refNumber.replace(/[^A-Z0-9_-]/gi, '-');
  return new File([pdfBytes], `${safeRef}.pdf`, { type: 'application/pdf' });
}

export function generateFleetSummaryPdfFile(
  machinesOrParams:
    | ReadonlyArray<Machine>
    | {
        machines: ReadonlyArray<Machine>;
        zones: ReadonlyArray<PlantZone>;
        records: ReadonlyArray<EngineeringRecord>;
        spareParts: ReadonlyArray<SparePartCatalogueItem>;
        profile?: TechnicianProfile;
      },
  recordsArg?: ReadonlyArray<EngineeringRecord>,
  sparePartsArg?: ReadonlyArray<SparePartCatalogueItem>,
  zonesArg?: ReadonlyArray<PlantZone>,
  profileArg?: TechnicianProfile
): File {
  const isArr = Array.isArray(machinesOrParams);
  const machines = isArr
    ? (machinesOrParams as ReadonlyArray<Machine>)
    : (
        machinesOrParams as {
          machines: ReadonlyArray<Machine>;
          zones: ReadonlyArray<PlantZone>;
          records: ReadonlyArray<EngineeringRecord>;
          spareParts: ReadonlyArray<SparePartCatalogueItem>;
          profile?: TechnicianProfile;
        }
      ).machines;
  const records = isArr
    ? recordsArg || []
    : (
        machinesOrParams as {
          records: ReadonlyArray<EngineeringRecord>;
        }
      ).records;
  const spareParts = isArr
    ? sparePartsArg || []
    : (
        machinesOrParams as {
          spareParts: ReadonlyArray<SparePartCatalogueItem>;
        }
      ).spareParts;
  const zones = isArr
    ? zonesArg || []
    : (
        machinesOrParams as {
          zones: ReadonlyArray<PlantZone>;
        }
      ).zones;
  const profile = isArr
    ? profileArg
    : (
        machinesOrParams as {
          profile?: TechnicianProfile;
        }
      ).profile;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  doc.setFillColor(3, 105, 161);
  doc.roundedRect(margin, y, contentWidth, 22, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(
    sanitizePdfText(`${profile?.companyName || 'GMAO Field Ledger'} — Synthèse Parc GMAO`),
    margin + 5,
    y + 9
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    sanitizePdfText(
      `Édité par ${formatTechnicianSignature(profile)} · ${formatDateFR(new Date().toISOString().slice(0, 10))}`
    ),
    margin + 5,
    y + 16
  );

  y += 29;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    sanitizePdfText(
      `Parc : ${machines.length} machines | ${zones.length} zones | ${records.length} rapports | ${spareParts.length} SKUs`
    ),
    margin,
    y
  );
  y += 8;

  doc.setFontSize(9.5);
  doc.setTextColor(3, 105, 161);
  doc.text('LISTE DES EQUIPEMENTS & COMPTEURS', margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);

  for (const m of machines) {
    if (y > 276) {
      doc.addPage();
      y = 16;
    }
    const line = `${m.code} | ${m.name} | Zone: ${m.zone || '-'} | ${m.operatingHours ?? 0} h | ${(m.pmPlans || []).length} PM`;
    doc.text(sanitizePdfText(line).slice(0, 110), margin, y);
    y += 5.2;
  }

  y += 5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(3, 105, 161);
  doc.text('DERNIERES INTERVENTIONS', margin, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 41, 59);

  for (const r of records.slice(0, 15)) {
    if (y > 276) {
      doc.addPage();
      y = 16;
    }
    const line = `${formatDateFR(r.date)} | ${r.refNumber} | ${r.type.toUpperCase()} | ${r.title}`;
    doc.text(sanitizePdfText(line).slice(0, 108), margin, y);
    y += 5.2;
  }

  const bytes = doc.output('arraybuffer');
  const stamp = new Date().toISOString().slice(0, 10);
  return new File([bytes], `GMAO-Synthese-Parc-${stamp}.pdf`, {
    type: 'application/pdf',
  });
}

// ============================================================================
// 4. REAL ON-DEVICE PDF READER & TEXT EXTRACTOR (pdfjs-dist)
// ============================================================================

export interface PdfInspectionResult {
  pageCount: number;
  title: string;
  extractedSnippet: string;
  extractedTextSnippet: string;
  fullFirstPagesText: string;
}

export async function inspectPdfArrayBuffer(
  buffer: ArrayBuffer,
  fallbackTitle = 'Document PDF'
): Promise<PdfInspectionResult> {
  try {
    const dataCopy = new Uint8Array(buffer.slice(0));
    const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages;

    let title = fallbackTitle;
    try {
      const meta = await pdf.getMetadata();
      const infoTitle = (meta?.info as Record<string, unknown> | undefined)?.Title;
      if (typeof infoTitle === 'string' && infoTitle.trim()) {
        title = infoTitle.trim();
      }
    } catch {
      // Keep fallback title
    }

    const pagesToExtract = Math.min(pageCount, 3);
    const extractedChunks: string[] = [];
    for (let p = 1; p <= pagesToExtract; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (pageText) {
        extractedChunks.push(`[Page ${p}] ${pageText}`);
      }
    }

    const fullFirstPagesText = extractedChunks.join('\n\n');
    const extractedTextSnippet = fullFirstPagesText.slice(0, 260);
    await pdf.cleanup();

    return {
      pageCount,
      title,
      extractedSnippet: extractedTextSnippet,
      extractedTextSnippet,
      fullFirstPagesText,
    };
  } catch {
    const fallbackMsg =
      'Document PDF enregistré (aperçu texte indisponible ou PDF scanné).';
    return {
      pageCount: 1,
      title: fallbackTitle,
      extractedSnippet: fallbackMsg,
      extractedTextSnippet: fallbackMsg,
      fullFirstPagesText: '',
    };
  }
}

export async function renderPdfPageToCanvas(
  buffer: ArrayBuffer,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  scale = 1.35
): Promise<{ pageCount: number; totalPages: number; renderedPage: number }> {
  const dataCopy = new Uint8Array(buffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data: dataCopy });
  const pdf = await loadingTask.promise;
  const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
  const page = await pdf.getPage(safePage);
  const viewport = page.getViewport({ scale });

  const ctx = canvas.getContext('2d');
  if (ctx) {
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  }

  const pageCount = pdf.numPages;
  await pdf.cleanup();
  return { pageCount, totalPages: pageCount, renderedPage: safePage };
}
