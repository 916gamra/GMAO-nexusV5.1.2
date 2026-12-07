import {
  AuditActionType,
  AuditLogEntry,
  CriticalityClass,
  CustomField,
  DashboardStatsSummary,
  EngineeringRecord,
  HoldReasonCode,
  InterventionSubOrder,
  IsoPmActivityCode,
  LedgerBackupPayload,
  LotoVerification,
  Machine,
  MachineBomNode,
  MachineConditionType,
  MachinePmPlanItem,
  MachineSubSystemCode,
  MonthlyRecordGroup,
  PlantZone,
  PmStrategyType,
  RcaRow,
  RECORD_STATUS_OPTIONS,
  RecordFilterCriteria,
  RecordStatus,
  RecordType,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
  StockMovementEntry,
  StockMovementKind,
  SubOrderStatus,
  TechKnowledgeNote,
  TechnicianProfile,
  WorkShiftLog,
  WorkshopOperationType,
} from './types';
import { DEFAULT_TECHNICIAN, RECORD_TYPE_META } from './recordMeta';

let monotonicCounter = 0;

/**
 * Generates collision-resistant IDs using crypto.randomUUID() + monotonic sequence.
 */
export function createUniqueId(prefix: string): string {
  monotonicCounter = (monotonicCounter + 1) % 1_000_000;
  let randomPart: string;
  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    randomPart = globalThis.crypto.randomUUID();
  } else if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.getRandomValues === 'function'
  ) {
    const bytes = new Uint8Array(8);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    randomPart = `${Date.now().toString(36)}-${hex}`;
  } else {
    randomPart = `${Date.now().toString(36)}-${monotonicCounter.toString(36)}`;
  }
  return `${prefix}_${monotonicCounter}_${randomPart}`;
}

/**
 * Creates a timestamped, immutable audit trail entry for critical engineering/LOTO/record events.
 */
export function createAuditLogEntry(params: {
  actor?: string;
  action: AuditActionType;
  targetCode: string;
  summary: string;
  nowIso?: string;
}): AuditLogEntry {
  return {
    id: createUniqueId('aud'),
    timestamp: params.nowIso || new Date().toISOString(),
    actor: (params.actor || DEFAULT_TECHNICIAN).trim() || DEFAULT_TECHNICIAN,
    action: params.action,
    targetCode: params.targetCode.trim() || 'GMAO',
    summary: params.summary.trim(),
  };
}

/**
 * Validates YYYY-MM-DD syntax AND calendar accuracy (rejects e.g. 2026-02-31 or 2026-13-01).
 */
export function isValidIsoDate(isoDate: string): boolean {
  if (!isoDate || typeof isoDate !== 'string') return false;
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/**
 * Formats an ISO YYYY-MM-DD date string into standard French engineering format DD/MM/YYYY.
 */
export function formatDateFR(isoDate: string): string {
  if (!isoDate || typeof isoDate !== 'string') return '—';
  const trimmed = isoDate.trim();
  const parts = trimmed.split('T')[0].split('-');
  if (parts.length !== 3) return trimmed;
  const [year, month, day] = parts;
  if (!year || !month || !day) return trimmed;
  return `${day.padStart(2, '0')}/${month.padStart(2, '0')}/${year}`;
}

/**
 * Formats an ISO-8601 timestamp into DD/MM/YYYY HH:mm for signatures and audit logs.
 */
export function formatDateTimeFR(isoTimestamp?: string): string {
  if (!isoTimestamp) return '—';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return formatDateFR(isoTimestamp);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

const FRENCH_MONTH_NAMES: readonly string[] = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
] as const;

/**
 * Extracts the YYYY-MM month key from an ISO YYYY-MM-DD date string.
 */
export function extractMonthKey(isoDate: string): string {
  if (!isoDate || typeof isoDate !== 'string') return 'Inconnu';
  const trimmed = isoDate.trim();
  const match = /^(\d{4})-(\d{2})/.exec(trimmed);
  if (!match) return 'Inconnu';
  return `${match[1]}-${match[2]}`;
}

/**
 * Formats a YYYY-MM month key into French label (e.g. "2026-11" -> "Novembre 2026").
 */
export function formatMonthYearFR(monthKey: string): string {
  if (!monthKey || typeof monthKey !== 'string') return 'Période inconnue';
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey.trim());
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = FRENCH_MONTH_NAMES[monthIdx];
  if (!monthName) return monthKey;
  return `${monthName} ${year}`;
}

/**
 * Parses human industrial duration strings (e.g., "2h 15min", "3h 00min", "45min", "1.5h") into total minutes.
 */
export function parseDurationToMinutes(raw?: string): number {
  if (!raw || typeof raw !== 'string') return 0;
  const normalized = raw.toLowerCase().trim();
  if (!normalized) return 0;

  let totalMinutes = 0;
  let matched = false;

  const hoursMatch = /(\d+(?:[.,]\d+)?)\s*h/.exec(normalized);
  if (hoursMatch) {
    const hours = parseFloat(hoursMatch[1].replace(',', '.'));
    if (!Number.isNaN(hours) && hours >= 0) {
      totalMinutes += Math.round(hours * 60);
      matched = true;
    }
  }

  const minsMatch = /(\d+)\s*m(?:in)?/.exec(normalized);
  if (minsMatch) {
    const mins = parseInt(minsMatch[1], 10);
    if (!Number.isNaN(mins) && mins >= 0) {
      totalMinutes += mins;
      matched = true;
    }
  }

  return matched ? totalMinutes : 0;
}

/**
 * Formats a total minute count into standard industrial French notation (e.g., "7h 45m" or "45m").
 */
export function formatMinutesToDuration(totalMinutes: number): string {
  const safeMins = Math.max(0, Math.round(totalMinutes));
  if (safeMins === 0) return '0h 00m';
  const hours = Math.floor(safeMins / 60);
  const mins = safeMins % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

/**
 * Normalizes a machine code (uppercase, trimmed, spaces collapsed to single hyphen).
 */
export function normalizeMachineCode(rawCode: string): string {
  return rawCode.trim().toUpperCase().replace(/\s+/g, '-');
}

/**
 * Generates a collision-free standardized engineering report reference code.
 * Scans existing records/references matching the prefix+year and increments max sequence + 1.
 */
export function generateReportReference(
  type: RecordType,
  dateIso: string,
  existingRecordsOrCount: number | ReadonlyArray<string | Pick<EngineeringRecord, 'refNumber'>>
): string {
  const year =
    isValidIsoDate(dateIso) || /^\d{4}/.test(dateIso) ? dateIso.trim().slice(0, 4) : '2026';
  const prefix = `${RECORD_TYPE_META[type].refPrefix}-${year}-`;

  if (typeof existingRecordsOrCount === 'number') {
    const seq = String(Math.max(0, existingRecordsOrCount) + 1).padStart(3, '0');
    return `${prefix}${seq}`;
  }

  let maxSeq = 0;
  for (const item of existingRecordsOrCount) {
    const ref = typeof item === 'string' ? item : item.refNumber;
    if (!ref || !ref.startsWith(prefix)) continue;
    const suffix = ref.slice(prefix.length).split('-')[0];
    if (/^\d+$/.test(suffix)) {
      const n = Number.parseInt(suffix, 10);
      if (n > maxSeq) maxSeq = n;
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

/**
 * Validates a Machine submission before persisting.
 */
export function validateMachineInput(
  input: { id?: string; code: string; name: string; family: string; zone?: string },
  existingMachines: ReadonlyArray<Machine>
): { valid: true; normalizedCode: string } | { valid: false; error: string } {
  const normalizedCode = normalizeMachineCode(input.code || '');
  const name = (input.name || '').trim();
  const family = (input.family || '').trim();

  if (!normalizedCode) {
    return { valid: false, error: 'Le code machine est obligatoire (ex: ELV-06).' };
  }
  if (!name) {
    return { valid: false, error: 'La désignation complète de la machine est obligatoire.' };
  }
  if (!family) {
    return { valid: false, error: "La famille / type d'équipement est obligatoire." };
  }

  const duplicate = existingMachines.find(
    (m) => m.code.toUpperCase() === normalizedCode && m.id !== input.id
  );
  if (duplicate) {
    return {
      valid: false,
      error: `Le code machine « ${normalizedCode} » est déjà attribué à « ${duplicate.name} ».`,
    };
  }

  return { valid: true, normalizedCode };
}

/**
 * Validates an EngineeringRecord submission before persisting.
 * When `machines` is provided, also enforces referential integrity on `machineId`.
 */
export function validateRecordInput(
  input: {
    machineId: string;
    date: string;
    title: string;
    type: RecordType;
    status: RecordStatus;
  },
  machines?: ReadonlyArray<Machine>
): { valid: true } | { valid: false; error: string } {
  const machineId = (input.machineId || '').trim();
  if (!machineId) {
    return { valid: false, error: 'Veuillez sélectionner une machine du parc.' };
  }
  if (machines && !machines.some((m) => m.id === machineId)) {
    return {
      valid: false,
      error: 'La machine sélectionnée n’existe plus dans le parc enregistré.',
    };
  }
  if (!isValidIsoDate(input.date)) {
    return { valid: false, error: 'Veuillez saisir une date calendaire valide (AAAA-MM-JJ).' };
  }
  if (!input.title || !input.title.trim()) {
    return { valid: false, error: 'Le titre technique de l’entrée est obligatoire.' };
  }
  return { valid: true };
}

export interface RecordDraftInput {
  id?: string;
  refNumber: string;
  machineId: string;
  type: RecordType;
  date: string;
  title: string;
  status: RecordStatus;
  downtime?: string;
  interventionDuration?: string;
  technician?: string;
  summary: string;
  rca: ReadonlyArray<RcaRow>;
  actions: string;
  recommendations: string;
  safetyNote?: string;
  lotoVerification?: LotoVerification;
  customFields: ReadonlyArray<CustomField>;
  subOrders?: ReadonlyArray<InterventionSubOrder>;
  revision?: number;
  rev?: number;
  isApproved?: boolean;
  approvedAt?: string;
  approvedBy?: string;
  createdAt?: string;
}

/**
 * Pure builder & normalizer for EngineeringRecord payloads (decouples cleaning logic from UI forms).
 */
export function buildEngineeringRecord(
  draft: RecordDraftInput,
  existingRecords: ReadonlyArray<EngineeringRecord>,
  nowIso = new Date().toISOString()
): EngineeringRecord {
  const cleanedRca: RcaRow[] =
    draft.type === 'corrective'
      ? draft.rca
          .map((r) => ({
            id: r.id || createUniqueId('rca'),
            comp: r.comp.trim(),
            constat: r.constat.trim(),
            impact: r.impact.trim(),
            subSystem: r.subSystem,
            bomNodeTag: r.bomNodeTag?.trim() || undefined,
            failureModeCode: r.failureModeCode?.trim() || undefined,
            failureCauseCode: r.failureCauseCode?.trim() || undefined,
            maintenanceActionCode: r.maintenanceActionCode?.trim() || undefined,
            sparePartSku: r.sparePartSku?.trim() || undefined,
            sparePartQty:
              typeof r.sparePartQty === 'number' && r.sparePartQty > 0
                ? r.sparePartQty
                : undefined,
          }))
          .filter(
            (r) =>
              r.comp ||
              r.constat ||
              r.impact ||
              r.bomNodeTag ||
              r.failureModeCode ||
              r.sparePartSku
          )
      : [];

  const cleanedCustomFields: CustomField[] = draft.customFields
    .map((cf) => ({
      id: cf.id || createUniqueId('cf'),
      label: cf.label.trim(),
      value: cf.value.trim(),
    }))
    .filter((cf) => cf.label || cf.value);

  const cleanedSubOrders: InterventionSubOrder[] =
    draft.type === 'note' || !draft.subOrders
      ? []
      : draft.subOrders
          .map((so) => ({
            id: so.id || createUniqueId('so'),
            code: so.code.trim(),
            holdReasonCode: so.holdReasonCode,
            status: so.status,
            title: so.title.trim(),
            delayDuration: so.delayDuration?.trim() || undefined,
            sparePartSku: so.sparePartSku?.trim() || undefined,
            quantity:
              typeof so.quantity === 'number' && so.quantity > 0
                ? Math.round(so.quantity)
                : undefined,
            priorityClass: so.priorityClass,
            workshopOperation: so.workshopOperation,
            isFabrication:
              typeof so.isFabrication === 'boolean' ? so.isFabrication : undefined,
            dimensionsOrSpec: so.dimensionsOrSpec?.trim() || undefined,
            assetSerialNumber: so.assetSerialNumber?.trim() || undefined,
            vendorName: so.vendorName?.trim() || undefined,
            gatePassDate: so.gatePassDate?.trim() || undefined,
            returnDate: so.returnDate?.trim() || undefined,
            qcInspectionNotes: so.qcInspectionNotes?.trim() || undefined,
            qcPassed: typeof so.qcPassed === 'boolean' ? so.qcPassed : undefined,
            costAmount:
              typeof so.costAmount === 'number' &&
              Number.isFinite(so.costAmount) &&
              so.costAmount >= 0
                ? so.costAmount
                : undefined,
            replacementValue:
              typeof so.replacementValue === 'number' &&
              Number.isFinite(so.replacementValue) &&
              so.replacementValue > 0
                ? so.replacementValue
                : undefined,
            notes: so.notes?.trim() || undefined,
          }))
          .filter((so) => so.title || so.code || so.sparePartSku || so.vendorName);

  const trimmedRef = draft.refNumber.trim();
  const tech = draft.technician?.trim() || DEFAULT_TECHNICIAN;
  const previousRecord = draft.id ? existingRecords.find((r) => r.id === draft.id) : undefined;
  const nextRev = Math.max(1, draft.rev ?? (previousRecord?.rev || 0) + 1);

  return {
    id: draft.id || createUniqueId('r'),
    refNumber: trimmedRef || generateReportReference(draft.type, draft.date, existingRecords),
    machineId: draft.machineId.trim(),
    type: draft.type,
    date: draft.date.trim(),
    title: draft.title.trim(),
    status: draft.status,
    downtime: draft.downtime?.trim() || undefined,
    interventionDuration: draft.interventionDuration?.trim() || undefined,
    technician: tech,
    summary: draft.summary.trim(),
    rca: cleanedRca,
    actions: draft.actions.trim(),
    recommendations: draft.recommendations.trim(),
    safetyNote: draft.safetyNote?.trim() || undefined,
    lotoVerification: draft.lotoVerification,
    customFields: cleanedCustomFields,
    subOrders: cleanedSubOrders.length > 0 ? cleanedSubOrders : undefined,
    revision: Math.max(1, draft.revision || 1),
    rev: nextRev,
    isApproved: Boolean(draft.isApproved),
    approvedAt: draft.isApproved ? draft.approvedAt || nowIso : undefined,
    approvedBy: draft.isApproved ? draft.approvedBy?.trim() || tech : undefined,
    createdAt: draft.createdAt || nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Creates a new editable Revision (Rev. N+1) from an approved/locked EngineeringRecord.
 * Approved records are immutable; any modification generates a new revision draft.
 */
export function createRevisionDraftFromApprovedRecord(
  approvedRecord: EngineeringRecord
): EngineeringRecord {
  const nextRevision = (approvedRecord.revision || 1) + 1;
  return {
    ...approvedRecord,
    revision: nextRevision,
    isApproved: false,
    approvedAt: undefined,
    approvedBy: undefined,
  };
}

/**
 * Pure builder for Machine payloads.
 */
export function buildMachineRecord(
  draft: {
    id?: string;
    normalizedCode: string;
    name: string;
    family: string;
    zone?: string;
    serialNumber?: string;
    manufacturer?: string;
    powerRating?: string;
    bomNodes?: Machine['bomNodes'];
    pmPlans?: Machine['pmPlans'];
    createdAt?: string;
  },
  nowIso = new Date().toISOString()
): Machine {
  return {
    id: draft.id || createUniqueId('m'),
    code: draft.normalizedCode,
    name: draft.name.trim(),
    family: draft.family.trim(),
    zone: draft.zone?.trim() || undefined,
    serialNumber: draft.serialNumber?.trim() || undefined,
    manufacturer: draft.manufacturer?.trim() || undefined,
    powerRating: draft.powerRating?.trim() || undefined,
    bomNodes: draft.bomNodes,
    pmPlans: draft.pmPlans,
    createdAt: draft.createdAt || nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Computes machine dossier metrics and chronologically sorted records.
 */
export function computeMachineDossierSummary(
  machineId: string,
  records: ReadonlyArray<EngineeringRecord>
): {
  machineRecords: EngineeringRecord[];
  correctiveCount: number;
  preventiveCount: number;
  noteCount: number;
  lastDate: string | null;
} {
  const machineRecords = records
    .filter((r) => r.machineId === machineId)
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      return cmp !== 0 ? cmp : (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });

  let correctiveCount = 0;
  let preventiveCount = 0;
  let noteCount = 0;

  for (const r of machineRecords) {
    if (r.type === 'corrective') correctiveCount++;
    else if (r.type === 'preventive') preventiveCount++;
    else if (r.type === 'note') noteCount++;
  }

  return {
    machineRecords,
    correctiveCount,
    preventiveCount,
    noteCount,
    lastDate: machineRecords.length > 0 ? machineRecords[0].date : null,
  };
}

/**
 * Filters and sorts engineering records across machine code, machine name, family,
 * entry type, status, title, summary, actions, recommendations, RCA rows, and custom fields.
 */
export function filterAndSortRecords(
  records: ReadonlyArray<EngineeringRecord>,
  machines: ReadonlyArray<Machine>,
  criteria: RecordFilterCriteria
): EngineeringRecord[] {
  const machineMap = new Map<string, Machine>();
  for (const m of machines) {
    machineMap.set(m.id, m);
  }

  const query = (criteria.searchQuery || '').toLowerCase().trim();
  const tokens = query ? query.split(/\s+/).filter(Boolean) : [];

  return records
    .filter((rec) => {
      if (criteria.machineId !== 'ALL' && rec.machineId !== criteria.machineId) {
        return false;
      }
      const machine = machineMap.get(rec.machineId);
      if (criteria.family !== 'ALL') {
        if (!machine || machine.family.toLowerCase() !== criteria.family.toLowerCase()) {
          return false;
        }
      }
      if (criteria.type !== 'ALL' && rec.type !== criteria.type) {
        return false;
      }
      if (criteria.status !== 'ALL' && rec.status !== criteria.status) {
        return false;
      }
      const recMonthKey = extractMonthKey(rec.date);
      if (criteria.month && criteria.month !== 'ALL' && recMonthKey !== criteria.month) {
        return false;
      }

      if (tokens.length === 0) {
        return true;
      }

      const rcaText = (rec.rca || [])
        .map(
          (row) =>
            `${row.comp} ${row.constat} ${row.impact} ${row.subSystem || ''} ${
              row.bomNodeTag || ''
            } ${row.failureModeCode || ''} ${row.failureCauseCode || ''} ${
              row.maintenanceActionCode || ''
            } ${row.sparePartSku || ''}`
        )
        .join(' ');
      const customFieldsText = (rec.customFields || [])
        .map((cf) => `${cf.label} ${cf.value}`)
        .join(' ');
      const subOrdersText = (rec.subOrders || [])
        .map(
          (so) =>
            `${so.code} ${so.holdReasonCode} ${so.status} ${so.title} ${so.sparePartSku || ''} ${
              so.vendorName || ''
            } ${so.assetSerialNumber || ''} ${so.workshopOperation || ''} ${
              so.qcInspectionNotes || ''
            }`
        )
        .join(' ');

      const haystack = [
        rec.refNumber || '',
        machine ? machine.code : '',
        machine ? machine.name : '',
        machine ? machine.family : '',
        machine?.zone || '',
        rec.date,
        formatDateFR(rec.date),
        formatMonthYearFR(recMonthKey),
        rec.title,
        rec.status,
        rec.type,
        rec.technician || '',
        rec.downtime || '',
        rec.interventionDuration || '',
        rec.summary,
        rec.actions,
        rec.recommendations,
        rec.safetyNote || '',
        rcaText,
        customFieldsText,
        subOrdersText,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((token) => haystack.includes(token));
    })
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
}

/**
 * Returns distinct months present in the record ledger sorted chronologically descending (newest month first).
 */
export function getAvailableMonthsFromRecords(
  records: ReadonlyArray<EngineeringRecord>
): Array<{ value: string; label: string; count: number }> {
  const countsMap = new Map<string, number>();
  for (const r of records) {
    const key = extractMonthKey(r.date);
    if (key !== 'Inconnu') {
      countsMap.set(key, (countsMap.get(key) || 0) + 1);
    }
  }

  return Array.from(countsMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([monthKey, count]) => ({
      value: monthKey,
      label: formatMonthYearFR(monthKey),
      count,
    }));
}

/**
 * Groups sorted engineering records into monthly archive buckets (YYYY-MM) with per-month category counters.
 */
export function groupRecordsByMonth(
  records: ReadonlyArray<EngineeringRecord>
): MonthlyRecordGroup[] {
  const groupsMap = new Map<string, MonthlyRecordGroup>();

  for (const rec of records) {
    const monthKey = extractMonthKey(rec.date);
    let group = groupsMap.get(monthKey);
    if (!group) {
      group = {
        monthKey,
        label: formatMonthYearFR(monthKey),
        records: [],
        correctiveCount: 0,
        preventiveCount: 0,
        noteCount: 0,
        approvedCount: 0,
      };
      groupsMap.set(monthKey, group);
    }

    group.records.push(rec);
    if (rec.type === 'corrective') group.correctiveCount++;
    else if (rec.type === 'preventive') group.preventiveCount++;
    else if (rec.type === 'note') group.noteCount++;
    if (rec.isApproved) group.approvedCount++;
  }

  return Array.from(groupsMap.values()).sort((a, b) => b.monthKey.localeCompare(a.monthKey));
}

/**
 * Computes industrial GMAO KPIs, monthly breakdown, equipment health status, and recent interventions for the Dashboard.
 */
export function computeDashboardStats(
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>
): DashboardStatsSummary {
  const sortedRecords = [...records].sort((a, b) => {
    const cmp = b.date.localeCompare(a.date);
    return cmp !== 0 ? cmp : (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });

  let correctiveCount = 0;
  let preventiveCount = 0;
  let noteCount = 0;
  let approvedCount = 0;
  let totalDowntimeMinutes = 0;
  let totalWorkMinutes = 0;

  for (const r of sortedRecords) {
    if (r.type === 'corrective') correctiveCount++;
    else if (r.type === 'preventive') preventiveCount++;
    else if (r.type === 'note') noteCount++;

    if (r.isApproved) approvedCount++;
    totalDowntimeMinutes += parseDurationToMinutes(r.downtime);
    totalWorkMinutes += parseDurationToMinutes(r.interventionDuration);
  }

  const actionableInterventions = correctiveCount + preventiveCount;
  const preventiveRatioPercent =
    actionableInterventions > 0
      ? Math.round((preventiveCount / actionableInterventions) * 100)
      : 0;

  const monthlyGroups = groupRecordsByMonth(sortedRecords);
  const monthlyBreakdown = monthlyGroups.map((g) => ({
    monthKey: g.monthKey,
    label: g.label,
    total: g.records.length,
    corrective: g.correctiveCount,
    preventive: g.preventiveCount,
    note: g.noteCount,
  }));

  let operationalMachinesCount = 0;
  let surveillanceCount = 0;
  let waitingPartsCount = 0;

  const machineActivity = machines
    .map((machine) => {
      const dossier = computeMachineDossierSummary(machine.id, sortedRecords);
      const latestNonNote = dossier.machineRecords.find((r) => r.type !== 'note');
      const latestRecord = latestNonNote || dossier.machineRecords[0];
      const latestStatus: RecordStatus = latestRecord ? latestRecord.status : 'Opérationnel';

      if (latestStatus === 'Sous surveillance') {
        surveillanceCount++;
      } else if (
        latestStatus === 'En attente pièce' ||
        latestStatus === 'Attente atelier interne' ||
        latestStatus === 'Réparation externe'
      ) {
        waitingPartsCount++;
      } else {
        operationalMachinesCount++;
      }

      return {
        machine,
        totalRecords: dossier.machineRecords.length,
        correctiveCount: dossier.correctiveCount,
        preventiveCount: dossier.preventiveCount,
        noteCount: dossier.noteCount,
        lastDate: dossier.lastDate,
        latestStatus,
      };
    })
    .sort((a, b) => {
      if (b.totalRecords !== a.totalRecords) return b.totalRecords - a.totalRecords;
      return a.machine.code.localeCompare(b.machine.code);
    });

  return {
    totalRecords: sortedRecords.length,
    totalMachines: machines.length,
    correctiveCount,
    preventiveCount,
    noteCount,
    approvedCount,
    pendingApprovalCount: Math.max(0, sortedRecords.length - approvedCount),
    operationalMachinesCount,
    surveillanceCount,
    waitingPartsCount,
    totalDowntimeMinutes,
    totalWorkMinutes,
    totalDowntimeFormatted: formatMinutesToDuration(totalDowntimeMinutes),
    totalWorkDurationFormatted: formatMinutesToDuration(totalWorkMinutes),
    preventiveRatioPercent,
    monthlyBreakdown,
    machineActivity,
    recentRecords: sortedRecords.slice(0, 4),
  };
}

const MAX_FUTURE_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

function isTimestampPlausible(iso?: string): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return ts <= Date.now() + MAX_FUTURE_CLOCK_SKEW_MS;
}

function shouldAcceptIncomingEntity(
  existing: { updatedAt?: string; rev?: number },
  incoming: { updatedAt?: string; rev?: number }
): boolean {
  const existingRev = typeof existing.rev === 'number' ? existing.rev : 0;
  const incomingRev = typeof incoming.rev === 'number' ? incoming.rev : 0;

  if (existingRev > 0 && incomingRev > 0 && existingRev !== incomingRev) {
    return incomingRev > existingRev;
  }

  // Defend against far-future clock skew (e.g., year 2099) unless incoming rev is strictly higher
  if (!isTimestampPlausible(incoming.updatedAt) && isTimestampPlausible(existing.updatedAt)) {
    return incomingRev > existingRev;
  }

  return (incoming.updatedAt || '') >= (existing.updatedAt || '');
}

/**
 * Merges imported machines, records, and spare parts with existing data using
 * Revision-Aware + Clock-Skew-Resistant Last-Write-Wins, and protects LOTO-approved
 * records from being downgraded to unapproved by stale peer packets.
 */
export function mergeLedgerData(
  currentMachines: ReadonlyArray<Machine>,
  currentRecords: ReadonlyArray<EngineeringRecord>,
  importedMachines: ReadonlyArray<Machine>,
  importedRecords: ReadonlyArray<EngineeringRecord>,
  currentSpareParts: ReadonlyArray<SparePartCatalogueItem> = [],
  importedSpareParts: ReadonlyArray<SparePartCatalogueItem> = []
): {
  machines: Machine[];
  records: EngineeringRecord[];
  spareParts: SparePartCatalogueItem[];
} {
  const mergedMachineMap = new Map<string, Machine>();
  for (const m of currentMachines) mergedMachineMap.set(m.id, m);
  for (const impM of importedMachines) {
    const existing = mergedMachineMap.get(impM.id);
    if (!existing || shouldAcceptIncomingEntity(existing, impM)) {
      mergedMachineMap.set(impM.id, {
        ...existing,
        ...impM,
        operatingHours: Math.max(existing?.operatingHours ?? 0, impM.operatingHours ?? 0),
        rev: Math.max(existing?.rev ?? 1, impM.rev ?? 1),
      });
    }
  }

  const mergedRecordMap = new Map<string, EngineeringRecord>();
  for (const r of currentRecords) mergedRecordMap.set(r.id, r);
  for (const impR of importedRecords) {
    const existing = mergedRecordMap.get(impR.id);
    if (!existing) {
      mergedRecordMap.set(impR.id, impR);
      continue;
    }

    // Never allow an unapproved peer packet of the same or lower revision to overwrite an approved LOTO record
    if (existing.isApproved && !impR.isApproved && (impR.revision || 1) <= (existing.revision || 1)) {
      continue;
    }

    if (
      (impR.revision || 1) > (existing.revision || 1) ||
      shouldAcceptIncomingEntity(existing, impR)
    ) {
      mergedRecordMap.set(impR.id, {
        ...existing,
        ...impR,
        rev: Math.max(existing.rev ?? 1, impR.rev ?? 1),
      });
    }
  }

  const mergedSpareMap = new Map<string, SparePartCatalogueItem>();
  for (const sp of currentSpareParts) mergedSpareMap.set(sp.sku, sp);
  for (const impSp of importedSpareParts) {
    const existing = mergedSpareMap.get(impSp.sku);
    if (!existing) {
      mergedSpareMap.set(impSp.sku, impSp);
    } else {
      const existingRev = existing.rev ?? 0;
      const incomingRev = impSp.rev ?? 0;
      const useIncomingQty = incomingRev >= existingRev;
      mergedSpareMap.set(impSp.sku, {
        ...existing,
        ...impSp,
        stockQty: useIncomingQty ? impSp.stockQty : existing.stockQty,
        rev: Math.max(existingRev, incomingRev),
        linkedMachineTags: Array.from(
          new Set([...existing.linkedMachineTags, ...impSp.linkedMachineTags])
        ),
      });
    }
  }

  return {
    machines: Array.from(mergedMachineMap.values()),
    records: Array.from(mergedRecordMap.values()),
    spareParts: Array.from(mergedSpareMap.values()),
  };
}

const VALID_SUBSYSTEMS: readonly MachineSubSystemCode[] = ['SYS-CTRL', 'SYS-PWR', 'SYS-MECH'];
const VALID_CRIT: readonly CriticalityClass[] = ['A', 'B', 'C'];
const VALID_PM_ACTIVITIES: readonly IsoPmActivityCode[] = ['INS', 'MON', 'LUB', 'CLN', 'ADJ', 'RPL'];
const VALID_PM_STRATEGIES: readonly PmStrategyType[] = ['SYSTEMATIC', 'CBM'];
const VALID_CONDITIONS: readonly MachineConditionType[] = ['SHUTDOWN', 'RUNNING'];
const VALID_DOMAIN_PREFIXES: readonly SparePartDomainPrefix[] = ['10', '20', '30'];

function sanitizeBomNodes(rawNodes: unknown, machineId: string): MachineBomNode[] | undefined {
  if (!Array.isArray(rawNodes)) return undefined;
  const cleaned: MachineBomNode[] = [];
  for (let i = 0; i < rawNodes.length; i++) {
    const n = rawNodes[i];
    if (!n || typeof n !== 'object') continue;
    const obj = n as Record<string, unknown>;
    const tag = String(obj.tag || '').trim();
    const name = String(obj.name || '').trim();
    if (!tag || !name) continue;

    const specsRaw =
      obj.nameplateSpecs && typeof obj.nameplateSpecs === 'object'
        ? (obj.nameplateSpecs as Record<string, unknown>)
        : {};
    const nameplateSpecs: Record<string, string> = {};
    for (const [k, v] of Object.entries(specsRaw)) {
      if (k && v !== undefined && v !== null) {
        nameplateSpecs[String(k)] = String(v);
      }
    }

    cleaned.push({
      id: String(obj.id || `bom_${machineId}_${i}`),
      tag,
      machineId,
      subSystem: VALID_SUBSYSTEMS.includes(obj.subSystem as MachineSubSystemCode)
        ? (obj.subSystem as MachineSubSystemCode)
        : 'SYS-PWR',
      templateId: obj.templateId ? String(obj.templateId).trim() || undefined : undefined,
      name,
      category: String(obj.category || 'Assemblage Industriel').trim(),
      criticality: VALID_CRIT.includes(obj.criticality as CriticalityClass)
        ? (obj.criticality as CriticalityClass)
        : 'B',
      nameplateSpecs,
      subUnits: Array.isArray(obj.subUnits)
        ? obj.subUnits.map((u) => String(u).trim()).filter(Boolean)
        : [],
      linkedSparePartSkus: Array.isArray(obj.linkedSparePartSkus)
        ? obj.linkedSparePartSkus.map((s) => String(s).trim()).filter(Boolean)
        : [],
      failureCount: Math.max(0, Number(obj.failureCount) || 0),
      cumulativeDowntimeMinutes: Math.max(0, Number(obj.cumulativeDowntimeMinutes) || 0),
      lastFailureDate: obj.lastFailureDate ? String(obj.lastFailureDate).trim() || undefined : undefined,
      source: obj.source === 'REVERSE_CM' ? 'REVERSE_CM' : 'TEMPLATE',
    });
  }
  return cleaned;
}

function sanitizePmPlans(rawPlans: unknown, machineId: string): MachinePmPlanItem[] | undefined {
  if (!Array.isArray(rawPlans)) return undefined;
  const cleaned: MachinePmPlanItem[] = [];
  for (let i = 0; i < rawPlans.length; i++) {
    const p = rawPlans[i];
    if (!p || typeof p !== 'object') continue;
    const obj = p as Record<string, unknown>;
    const taskCode = String(obj.taskCode || '').trim();
    const title = String(obj.title || '').trim();
    if (!taskCode || !title) continue;

    const unit =
      obj.frequencyUnit === 'HOURS' || obj.frequencyUnit === 'CYCLES'
        ? obj.frequencyUnit
        : 'DAYS';

    const rawNextDue = obj.nextDueDate ? String(obj.nextDueDate).trim() : '';
    const rawLastExec = obj.lastExecutedDate ? String(obj.lastExecutedDate).trim() : '';
    const rawMeter = Number(obj.lastExecutedMeter);

    cleaned.push({
      id: String(obj.id || `pm_${machineId}_${i}`),
      taskCode,
      machineId,
      bomNodeTag: String(obj.bomNodeTag || '').trim(),
      isoActivity: VALID_PM_ACTIVITIES.includes(obj.isoActivity as IsoPmActivityCode)
        ? (obj.isoActivity as IsoPmActivityCode)
        : 'INS',
      strategy: VALID_PM_STRATEGIES.includes(obj.strategy as PmStrategyType)
        ? (obj.strategy as PmStrategyType)
        : 'SYSTEMATIC',
      title,
      frequencyValue: Math.max(1, Math.round(Number(obj.frequencyValue) || 30)),
      frequencyUnit: unit,
      machineCondition: VALID_CONDITIONS.includes(obj.machineCondition as MachineConditionType)
        ? (obj.machineCondition as MachineConditionType)
        : 'SHUTDOWN',
      acceptanceCriteria: String(obj.acceptanceCriteria || '').trim(),
      linkedSparePartSku: obj.linkedSparePartSku
        ? String(obj.linkedSparePartSku).trim() || undefined
        : undefined,
      nextDueDate: isValidIsoDate(rawNextDue) ? rawNextDue : undefined,
      lastExecutedDate: isValidIsoDate(rawLastExec) ? rawLastExec : undefined,
      lastExecutedMeter:
        Number.isFinite(rawMeter) && rawMeter >= 0 ? Math.round(rawMeter) : undefined,
      scheduledTime: obj.scheduledTime ? String(obj.scheduledTime).trim() || undefined : undefined,
      standardProcedureSteps: Array.isArray(obj.standardProcedureSteps)
        ? obj.standardProcedureSteps.map((s) => String(s).trim()).filter(Boolean)
        : undefined,
    });
  }
  return cleaned;
}

function sanitizeSpareParts(rawParts: unknown): SparePartCatalogueItem[] | undefined {
  if (!Array.isArray(rawParts)) return undefined;
  const map = new Map<string, SparePartCatalogueItem>();
  for (const item of rawParts) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const sku = String(obj.sku || '').trim();
    const groupNoun = String(obj.groupNoun || '').trim().toUpperCase();
    if (!sku || !groupNoun) continue;

    const domainPrefix: SparePartDomainPrefix = VALID_DOMAIN_PREFIXES.includes(
      obj.domainPrefix as SparePartDomainPrefix
    )
      ? (obj.domainPrefix as SparePartDomainPrefix)
      : '20';

    map.set(sku, {
      sku,
      domainPrefix,
      groupNoun,
      typeModifier: String(obj.typeModifier || 'STANDARD').trim().toUpperCase(),
      designationSpecs: String(obj.designationSpecs || '').trim().toUpperCase(),
      oemStandard: String(obj.oemStandard || 'ISO / DIN STD').trim().toUpperCase(),
      shortDescription: String(obj.shortDescription || `${groupNoun}`).trim().toUpperCase(),
      warehouseBin: String(obj.warehouseBin || `Zone ${domainPrefix}`).trim(),
      stockQty: Math.max(0, Math.round(Number(obj.stockQty) || 0)),
      reorderPoint: Math.max(1, Math.round(Number(obj.reorderPoint) || 1)),
      criticality: VALID_CRIT.includes(obj.criticality as CriticalityClass)
        ? (obj.criticality as CriticalityClass)
        : 'B',
      linkedMachineTags: Array.isArray(obj.linkedMachineTags)
        ? obj.linkedMachineTags.map((t) => String(t).trim()).filter(Boolean)
        : [],
      rev: typeof obj.rev === 'number' && obj.rev > 0 ? Math.round(obj.rev) : undefined,
    });
  }
  return Array.from(map.values());
}

/**
 * Validates and normalizes an imported JSON backup payload (supports v1.0 legacy, v2.0, v2.1, v2.2, and v2.3 with full BOM/PM/eCl@ss/LOTO/StockMovements/Zones/Notes/WorkLogs/Profile).
 */
export function parseAndValidateBackupJson(rawJsonString: string):
  | {
      valid: true;
      machines: Machine[];
      records: EngineeringRecord[];
      spareParts: SparePartCatalogueItem[];
      auditLogs: AuditLogEntry[];
      stockMovements: StockMovementEntry[];
      zones?: PlantZone[];
      techNotes?: TechKnowledgeNote[];
      workLogs?: WorkShiftLog[];
      profile?: TechnicianProfile;
    }
  | {
      valid: false;
      error: string;
    } {
  try {
    const parsed = JSON.parse(rawJsonString);
    if (!parsed || typeof parsed !== 'object') {
      return { valid: false, error: 'Le fichier JSON ne contient pas un objet valide.' };
    }

    if (!Array.isArray(parsed.machines) || !Array.isArray(parsed.records)) {
      return {
        valid: false,
        error: 'Structure JSON invalide : les tableaux "machines" et "records" sont requis.',
      };
    }

    const nowIso = new Date().toISOString();
    const machineMap = new Map<string, Machine>();

    for (const rawM of parsed.machines) {
      if (!rawM || typeof rawM !== 'object' || !rawM.id || !rawM.code || !rawM.name) {
        return {
          valid: false,
          error:
            'Une ou plusieurs machines du fichier JSON ne possèdent pas les champs requis (id, code, name).',
        };
      }
      const normalizedCode = normalizeMachineCode(String(rawM.code));
      const name = String(rawM.name).trim();
      if (!normalizedCode || !name) {
        return {
          valid: false,
          error: 'Une machine du fichier JSON possède un code ou nom vide.',
        };
      }
      const id = String(rawM.id).trim();
      const rawOpHours = Number(rawM.operatingHours);
      const rawDailyHours = Number(rawM.dailyOperatingHours);
      const rawRev = Number(rawM.rev);

      machineMap.set(id, {
        id,
        code: normalizedCode,
        name,
        family: String(rawM.family || 'Équipement Industriel').trim(),
        zone: rawM.zone ? String(rawM.zone).trim() || undefined : undefined,
        serialNumber: rawM.serialNumber ? String(rawM.serialNumber).trim() || undefined : undefined,
        manufacturer: rawM.manufacturer ? String(rawM.manufacturer).trim() || undefined : undefined,
        powerRating: rawM.powerRating ? String(rawM.powerRating).trim() || undefined : undefined,
        operatingHours:
          Number.isFinite(rawOpHours) && rawOpHours >= 0 ? Math.round(rawOpHours) : undefined,
        dailyOperatingHours:
          Number.isFinite(rawDailyHours) && rawDailyHours > 0
            ? Math.min(24, Math.max(1, Math.round(rawDailyHours)))
            : undefined,
        lastMeterUpdatedAt: rawM.lastMeterUpdatedAt
          ? String(rawM.lastMeterUpdatedAt).trim() || undefined
          : undefined,
        rev: Number.isFinite(rawRev) && rawRev > 0 ? Math.round(rawRev) : undefined,
        bomNodes: sanitizeBomNodes(rawM.bomNodes, id),
        pmPlans: sanitizePmPlans(rawM.pmPlans, id),
        createdAt: String(rawM.createdAt || nowIso),
        updatedAt: String(rawM.updatedAt || nowIso),
      });
    }

    const machines = Array.from(machineMap.values());
    const validTypes: readonly RecordType[] = ['corrective', 'preventive', 'note'];
    const recordMap = new Map<string, EngineeringRecord>();

    for (let idx = 0; idx < parsed.records.length; idx++) {
      const rawR = parsed.records[idx];
      if (!rawR || typeof rawR !== 'object' || !rawR.id || !rawR.machineId || !rawR.title) {
        return {
          valid: false,
          error: `L'entrée technique #${idx + 1} est incomplète (id, machineId et title requis).`,
        };
      }

      const title = String(rawR.title).trim();
      if (!title) {
        return {
          valid: false,
          error: `L'entrée technique #${idx + 1} possède un titre vide.`,
        };
      }

      const recType: RecordType = validTypes.includes(rawR.type) ? rawR.type : 'corrective';
      const recStatus: RecordStatus = RECORD_STATUS_OPTIONS.includes(rawR.status)
        ? rawR.status
        : 'Opérationnel';

      const candidateDate = String(rawR.date || '').trim();
      const dateStr = isValidIsoDate(candidateDate) ? candidateDate : nowIso.slice(0, 10);

      const rca: RcaRow[] = Array.isArray(rawR.rca)
        ? (rawR.rca as unknown[])
            .filter((row): row is Record<string, unknown> => Boolean(row && typeof row === 'object'))
            .map((row, rIdx) => {
              const rawQty = Number(row.sparePartQty);
              return {
                id: String(row.id || `rca_${idx}_${rIdx}`),
                comp: String(row.comp || '').trim(),
                constat: String(row.constat || '').trim(),
                impact: String(row.impact || '').trim(),
                subSystem: VALID_SUBSYSTEMS.includes(row.subSystem as MachineSubSystemCode)
                  ? (row.subSystem as MachineSubSystemCode)
                  : undefined,
                bomNodeTag: row.bomNodeTag ? String(row.bomNodeTag).trim() || undefined : undefined,
                failureModeCode: row.failureModeCode
                  ? String(row.failureModeCode).trim() || undefined
                  : undefined,
                failureCauseCode: row.failureCauseCode
                  ? String(row.failureCauseCode).trim() || undefined
                  : undefined,
                maintenanceActionCode: row.maintenanceActionCode
                  ? String(row.maintenanceActionCode).trim() || undefined
                  : undefined,
                sparePartSku: row.sparePartSku
                  ? String(row.sparePartSku).trim() || undefined
                  : undefined,
                sparePartQty: Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty) : undefined,
              };
            })
        : [];

      const customFields: CustomField[] = Array.isArray(rawR.customFields)
        ? (rawR.customFields as unknown[])
            .filter((cf): cf is Record<string, unknown> => Boolean(cf && typeof cf === 'object'))
            .map((cf, cIdx) => ({
              id: String(cf.id || `cf_${idx}_${cIdx}`),
              label: String(cf.label || '').trim(),
              value: String(cf.value || '').trim(),
            }))
        : [];

      const validHoldReasons: readonly HoldReasonCode[] = [
        'HOLD-PDR',
        'HOLD-INT-WS',
        'HOLD-EXT-SUB',
      ];
      const validSubStatuses: readonly SubOrderStatus[] = [
        'OPEN',
        'IN_PROGRESS',
        'QC_PENDING',
        'CLOSED_OK',
        'REJECTED',
      ];
      const validWorkshopOps: readonly WorkshopOperationType[] = [
        'TOURNAGE',
        'FRAISAGE',
        'SOUDURE',
        'MECANIQUE_GENERALE',
        'FABRICATION',
        'REPARATION',
      ];

      const subOrders: InterventionSubOrder[] = Array.isArray(rawR.subOrders)
        ? (rawR.subOrders as unknown[])
            .filter((so): so is Record<string, unknown> => Boolean(so && typeof so === 'object'))
            .map((so, sIdx) => {
              const reason: HoldReasonCode = validHoldReasons.includes(
                so.holdReasonCode as HoldReasonCode
              )
                ? (so.holdReasonCode as HoldReasonCode)
                : 'HOLD-PDR';
              const soStatus: SubOrderStatus = validSubStatuses.includes(
                so.status as SubOrderStatus
              )
                ? (so.status as SubOrderStatus)
                : 'OPEN';
              const rawQty = Number(so.quantity);
              const rawCost = Number(so.costAmount);
              const rawRepl = Number(so.replacementValue);
              return {
                id: String(so.id || `so_${idx}_${sIdx}`),
                code: String(so.code || `SO-${sIdx + 1}`).trim(),
                holdReasonCode: reason,
                status: soStatus,
                title: String(so.title || '').trim(),
                delayDuration: so.delayDuration
                  ? String(so.delayDuration).trim() || undefined
                  : undefined,
                sparePartSku: so.sparePartSku
                  ? String(so.sparePartSku).trim() || undefined
                  : undefined,
                quantity: Number.isFinite(rawQty) && rawQty > 0 ? Math.round(rawQty) : undefined,
                priorityClass: VALID_CRIT.includes(so.priorityClass as CriticalityClass)
                  ? (so.priorityClass as CriticalityClass)
                  : undefined,
                workshopOperation: validWorkshopOps.includes(
                  so.workshopOperation as WorkshopOperationType
                )
                  ? (so.workshopOperation as WorkshopOperationType)
                  : undefined,
                isFabrication:
                  typeof so.isFabrication === 'boolean' ? so.isFabrication : undefined,
                dimensionsOrSpec: so.dimensionsOrSpec
                  ? String(so.dimensionsOrSpec).trim() || undefined
                  : undefined,
                assetSerialNumber: so.assetSerialNumber
                  ? String(so.assetSerialNumber).trim() || undefined
                  : undefined,
                vendorName: so.vendorName ? String(so.vendorName).trim() || undefined : undefined,
                gatePassDate:
                  so.gatePassDate && isValidIsoDate(String(so.gatePassDate))
                    ? String(so.gatePassDate)
                    : undefined,
                returnDate:
                  so.returnDate && isValidIsoDate(String(so.returnDate))
                    ? String(so.returnDate)
                    : undefined,
                qcInspectionNotes: so.qcInspectionNotes
                  ? String(so.qcInspectionNotes).trim() || undefined
                  : undefined,
                qcPassed: typeof so.qcPassed === 'boolean' ? so.qcPassed : undefined,
                costAmount: Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : undefined,
                replacementValue:
                  Number.isFinite(rawRepl) && rawRepl > 0 ? rawRepl : undefined,
                notes: so.notes ? String(so.notes).trim() || undefined : undefined,
              };
            })
            .filter((so) => so.title || so.code)
        : [];

      const existingRefs = Array.from(recordMap.values());
      const id = String(rawR.id).trim();
      const rawRef = rawR.refNumber ? String(rawR.refNumber).trim() : '';
      const tech = rawR.technician ? String(rawR.technician).trim() : DEFAULT_TECHNICIAN;
      const isApproved = Boolean(rawR.isApproved);
      const rawRecRev = Number(rawR.rev);

      let lotoVerification: LotoVerification | undefined;
      if (rawR.lotoVerification && typeof rawR.lotoVerification === 'object') {
        const lv = rawR.lotoVerification as Record<string, unknown>;
        const pad = Boolean(lv.padlocked ?? lv.padlockApplied);
        const vat = Boolean(lv.vatZeroChecked ?? lv.vatZeroVerified);
        lotoVerification = {
          required: lv.required !== undefined ? Boolean(lv.required) : true,
          energyIsolated: Boolean(lv.energyIsolated),
          padlocked: pad,
          padlockApplied: pad,
          vatZeroChecked: vat,
          vatZeroVerified: vat,
          lockCode: lv.lockCode ? String(lv.lockCode).trim() || undefined : undefined,
          verifiedBy: lv.verifiedBy ? String(lv.verifiedBy).trim() || undefined : undefined,
          verifiedAt: lv.verifiedAt ? String(lv.verifiedAt).trim() || undefined : undefined,
        };
      }

      recordMap.set(id, {
        id,
        refNumber: rawRef || generateReportReference(recType, dateStr, existingRefs),
        machineId: String(rawR.machineId).trim(),
        type: recType,
        date: dateStr,
        title,
        status: recStatus,
        downtime: rawR.downtime ? String(rawR.downtime).trim() || undefined : undefined,
        interventionDuration: rawR.interventionDuration
          ? String(rawR.interventionDuration).trim() || undefined
          : undefined,
        technician: tech,
        summary: String(rawR.summary || '').trim(),
        rca,
        actions: String(rawR.actions || '').trim(),
        recommendations: String(rawR.recommendations ?? rawR.reco ?? '').trim(),
        safetyNote: rawR.safetyNote ? String(rawR.safetyNote).trim() || undefined : undefined,
        lotoVerification,
        customFields,
        subOrders: subOrders.length > 0 ? subOrders : undefined,
        revision: Math.max(1, Number(rawR.revision) || 1),
        rev: Number.isFinite(rawRecRev) && rawRecRev > 0 ? Math.round(rawRecRev) : undefined,
        isApproved,
        approvedAt: isApproved ? String(rawR.approvedAt || nowIso) : undefined,
        approvedBy: isApproved ? String(rawR.approvedBy || tech) : undefined,
        createdAt: String(rawR.createdAt || nowIso),
        updatedAt: String(rawR.updatedAt || nowIso),
      });
    }

    const spareParts = sanitizeSpareParts(parsed.spareParts);

    const auditLogs: AuditLogEntry[] = Array.isArray(parsed.auditLogs)
      ? (parsed.auditLogs as unknown[])
          .filter((a): a is Record<string, unknown> => {
            if (!a || typeof a !== 'object') return false;
            const obj = a as Record<string, unknown>;
            return Boolean(obj.id && obj.summary);
          })
          .map((a) => ({
            id: String(a.id),
            timestamp: String(a.timestamp || nowIso),
            actor: String(a.actor || DEFAULT_TECHNICIAN),
            action: (a.action as AuditActionType) || 'RECORD_UPDATED',
            targetCode: String(a.targetCode || 'GMAO'),
            summary: String(a.summary),
          }))
      : [];

    const stockMovements: StockMovementEntry[] = Array.isArray(parsed.stockMovements)
      ? (parsed.stockMovements as unknown[])
          .filter((sm): sm is Record<string, unknown> => Boolean(sm && typeof sm === 'object' && (sm as Record<string, unknown>).id))
          .map((sm) => {
            const deltaVal = Number(sm.delta ?? sm.deltaQty) || 0;
            const nextVal = Number(sm.nextQty ?? sm.qtyAfter) || 0;
            const prevVal = Number(sm.previousQty) || 0;
            return {
              id: String(sm.id),
              sku: String(sm.sku || ''),
              kind: (sm.kind as StockMovementKind) || 'AJUSTEMENT',
              delta: deltaVal,
              deltaQty: deltaVal,
              previousQty: prevVal,
              nextQty: nextVal,
              qtyAfter: nextVal,
              targetCode: sm.targetCode ? String(sm.targetCode) : undefined,
              reason: sm.reason ? String(sm.reason) : undefined,
              recordRef: sm.recordRef ? String(sm.recordRef) : undefined,
              machineCode: sm.machineCode ? String(sm.machineCode) : undefined,
              actor: String(sm.actor || DEFAULT_TECHNICIAN),
              timestamp: String(sm.timestamp || nowIso),
            };
          })
      : [];

    const zones: PlantZone[] | undefined = Array.isArray(parsed.zones)
      ? (parsed.zones as unknown[])
          .filter((z): z is PlantZone => Boolean(z && typeof z === 'object' && (z as PlantZone).id && (z as PlantZone).code))
      : undefined;

    const techNotes: TechKnowledgeNote[] | undefined = Array.isArray(parsed.techNotes)
      ? (parsed.techNotes as unknown[])
          .filter((n): n is TechKnowledgeNote => Boolean(n && typeof n === 'object' && (n as TechKnowledgeNote).id && (n as TechKnowledgeNote).title))
      : undefined;

    const workLogs: WorkShiftLog[] | undefined = Array.isArray(parsed.workLogs)
      ? (parsed.workLogs as unknown[])
          .filter((w): w is WorkShiftLog => Boolean(w && typeof w === 'object' && (w as WorkShiftLog).id && (w as WorkShiftLog).date))
      : undefined;

    const profile: TechnicianProfile | undefined =
      parsed.profile && typeof parsed.profile === 'object' && (parsed.profile as TechnicianProfile).fullName
        ? (parsed.profile as TechnicianProfile)
        : undefined;

    return {
      valid: true,
      machines,
      records: Array.from(recordMap.values()),
      spareParts: spareParts ?? [],
      auditLogs,
      stockMovements,
      zones,
      techNotes,
      workLogs,
      profile,
    };
  } catch {
    return {
      valid: false,
      error: 'Erreur de syntaxe JSON : le fichier sélectionné est corrompu ou mal formé.',
    };
  }
}

/**
 * Serializes current machines, records, spare parts, audit trail, and optional v2.3 entities into a timestamped backup payload.
 */
export function buildBackupPayload(
  machines: Machine[],
  records: EngineeringRecord[],
  auditLogs: AuditLogEntry[] = [],
  spareParts: SparePartCatalogueItem[] = [],
  extras?: {
    stockMovements?: StockMovementEntry[];
    zones?: PlantZone[];
    techNotes?: TechKnowledgeNote[];
    workLogs?: WorkShiftLog[];
    profile?: TechnicianProfile;
  }
): LedgerBackupPayload {
  return {
    schemaVersion: '2.3',
    app: 'GMAO Field Ledger',
    exportedAt: new Date().toISOString(),
    machines,
    records,
    spareParts,
    auditLogs,
    stockMovements: extras?.stockMovements,
    zones: extras?.zones,
    techNotes: extras?.techNotes,
    workLogs: extras?.workLogs,
    profile: extras?.profile,
  };
}
