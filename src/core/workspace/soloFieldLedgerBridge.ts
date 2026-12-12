import type { IMachine, IMouvement, IStockItem, IZone } from '../../types/domain';
import type { CorrectiveInterventionItem, PreventiveTaskItem } from '../../types/store';
import type { PreventiveExecutionRecord } from '../../types/preventive';
import type { Iso14224SubsystemCode } from '../../domain/corrective/iso14224FailureCatalog';

export const SOLO_BRIDGE_STORAGE_KEY = 'gmao_solo_expert_bridge_v1';
export const SOLO_BRIDGE_RETURN_STORAGE_KEY = 'gmao_field_ledger_return_v1';
export const SOLO_BRIDGE_INGESTED_ENVELOPES_KEY = 'gmao_field_ledger_ingested_envelopes_v1';
export const SOLO_BRIDGE_CHANNEL_NAME = 'gmao_solo_expert_bridge_v1';
export const SOLO_FIELD_LEDGER_LAUNCH_URL = '/solo-mobile/?autostart=1&from=nexus-solo';

export interface SoloBridgeZonePayload {
  id: string;
  code?: string;
  name: string;
  building?: string;
  riskLevel?: string;
  description?: string;
}

export interface SoloBridgeMachinePayload {
  id: string;
  code?: string;
  name: string;
  family?: string;
  zoneName?: string;
  manufacturer?: string;
  serialNumber?: string;
  powerRating?: string;
  operatingHours?: number;
  dailyOperatingHours?: number;
}

export interface SoloBridgeSparePartPayload {
  sku?: string;
  code?: string;
  name: string;
  category?: string;
  specs?: string;
  oemStandard?: string;
  warehouseBin?: string;
  stockQty: number;
  reorderPoint?: number;
  criticality?: 'A' | 'B' | 'C';
}

export interface SoloBridgeRecordPayload {
  id: string;
  refNumber?: string;
  machineId: string;
  machineCode?: string;
  type: 'corrective' | 'preventive' | 'note';
  date: string;
  title: string;
  status?: string;
  technician?: string;
  summary?: string;
  actions?: string;
  recommendations?: string;
  safetyNote?: string;
  downtime?: string;
  interventionDuration?: string;
  failureModeCode?: string;
  failureCauseCode?: string;
  maintenanceActionCode?: string;
  subsystemCode?: string;
}

export interface FieldLedgerReturnStockMovement {
  id: string;
  sku: string;
  kind: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT';
  delta: number;
  actor: string;
  reason: string;
  recordRef?: string;
  machineCode?: string;
  timestamp: string;
}

export interface SoloNexusBridgePayloadV1 {
  schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1';
  exportedAt: string;
  source: 'NEXUS_DESKTOP' | 'NEXUS_MOBILE' | 'FIELD_LEDGER';
  operator?: {
    fullName: string;
    employeeId?: string;
    role?: string;
    companyName?: string;
  };
  zones?: SoloBridgeZonePayload[];
  machines?: SoloBridgeMachinePayload[];
  spareParts?: SoloBridgeSparePartPayload[];
  records?: SoloBridgeRecordPayload[];
}

export interface FieldLedgerReturnPayloadV1 {
  schema: 'GMAO_FIELD_LEDGER_RETURN_V1';
  envelopeId: string;
  exportedAt: string;
  source: 'FIELD_LEDGER';
  operator: {
    fullName: string;
    employeeId?: string;
    role?: string;
  };
  zones: SoloBridgeZonePayload[];
  machines: SoloBridgeMachinePayload[];
  records: SoloBridgeRecordPayload[];
  stockMovements: FieldLedgerReturnStockMovement[];
}

export interface BuildSoloBridgeInput {
  zones?: ReadonlyArray<IZone>;
  machines?: ReadonlyArray<IMachine>;
  stockItems?: ReadonlyArray<IStockItem>;
  correctiveInterventions?: ReadonlyArray<CorrectiveInterventionItem>;
  preventiveTasks?: ReadonlyArray<PreventiveTaskItem>;
  currentUser?: {
    id?: string | number;
    name?: string;
    nom?: string;
    username?: string;
    role?: string;
    titleFr?: string;
    personnelId?: string | number;
    id_technician?: string | number;
  } | null;
  source?: 'NEXUS_DESKTOP' | 'NEXUS_MOBILE';
  exportedAt?: string;
}

export interface FieldLedgerReconcileState {
  zones: ReadonlyArray<IZone>;
  machines: ReadonlyArray<IMachine>;
  rawStock: ReadonlyArray<IStockItem>;
  mouvements: ReadonlyArray<IMouvement>;
  correctiveInterventions: ReadonlyArray<CorrectiveInterventionItem>;
  preventiveExecutions: ReadonlyArray<PreventiveExecutionRecord>;
}

export interface FieldLedgerReconcileSummary {
  zonesAdded: number;
  metersUpdated: number;
  correctiveAdded: number;
  correctiveUpdated: number;
  preventiveAdded: number;
  movementsAdded: number;
  totalApplied: number;
}

export interface FieldLedgerReconcileResult {
  nextZones: IZone[];
  nextMachines: IMachine[];
  nextCorrectiveInterventions: CorrectiveInterventionItem[];
  nextPreventiveExecutions: PreventiveExecutionRecord[];
  nextMouvements: IMouvement[];
  summary: FieldLedgerReconcileSummary;
}

function resolveDailyHoursFromRegime(regime?: unknown): number | undefined {
  const clean = String(regime || '').trim().toLowerCase();
  if (clean === '3x8') return 24;
  if (clean === '2x8') return 16;
  if (clean === '1x8') return 8;
  return undefined;
}

function resolveCriticality(raw?: unknown): 'A' | 'B' | 'C' {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean === 'A' || clean === 'B' || clean === 'C') return clean;
  return 'B';
}

function isArchivedMachineRecord(m: IMachine): boolean {
  return (
    m.archived === true ||
    m.is_active === false ||
    m.actif === false ||
    String(m.status || m.statut || '').toUpperCase() === 'ARCHIVEE'
  );
}

function normalizeCodeKey(raw?: unknown): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

function mapFieldLedgerStatusToNexusBt(rawStatus?: string): {
  statut: 'CLOTURE' | 'EN_ATTENTE_PDR' | 'EN_COURS';
  action_fermee: 'OUI' | 'NON';
} {
  const norm = String(rawStatus || '').trim().toLowerCase();
  if (norm === 'opérationnel' || norm === 'operationnel' || norm === 'cloture' || norm === 'clôturé') {
    return { statut: 'CLOTURE', action_fermee: 'OUI' };
  }
  if (norm.includes('attente') || norm.includes('pdr') || norm.includes('pièce') || norm.includes('piece')) {
    return { statut: 'EN_ATTENTE_PDR', action_fermee: 'NON' };
  }
  return { statut: 'EN_COURS', action_fermee: 'NON' };
}

function parseIsoDateOrFallback(raw?: string, fallbackIso?: string): string {
  const candidate = String(raw || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return candidate;
  const fb = String(fallbackIso || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(fb)) return fb;
  return new Date().toISOString().slice(0, 10);
}

function parseTimeHHMM(raw?: string): string {
  if (!raw) return '08:00';
  const match = String(raw).match(/T(\d{2}:\d{2})/);
  if (match?.[1]) return match[1];
  const hhmm = String(raw).match(/\b(\d{2}:\d{2})\b/);
  return hhmm?.[1] || '08:00';
}

function isCompletedPreventiveStatus(rawStatus?: string): boolean {
  const norm = String(rawStatus || '').trim().toLowerCase();
  if (!norm) return true;
  return (
    norm === 'opérationnel' ||
    norm === 'operationnel' ||
    norm === 'done' ||
    norm === 'realise' ||
    norm === 'réalisé' ||
    norm === 'cloture'
  );
}

function normalizeIso14224SubsystemCode(raw?: string): Iso14224SubsystemCode | undefined {
  const clean = String(raw || '').trim().toUpperCase();
  if (!clean) return undefined;
  if (clean === 'SYS-CTRL' || clean === 'SYS-PWR' || clean === 'SYS-MECH' || clean === 'SYS-UTIL') {
    return clean;
  }
  if (clean.includes('CTRL') || clean.includes('AUTO') || clean.includes('PLC') || clean.includes('INST')) {
    return 'SYS-CTRL';
  }
  if (clean.includes('PWR') || clean.includes('ELEC') || clean.includes('MOT')) {
    return 'SYS-PWR';
  }
  if (clean.includes('MEC') || clean.includes('ROT') || clean.includes('TRANS')) {
    return 'SYS-MECH';
  }
  if (clean.includes('UTIL') || clean.includes('HYD') || clean.includes('PNEU') || clean.includes('LUB')) {
    return 'SYS-UTIL';
  }
  return undefined;
}

export function buildSoloBridgePayloadFromNexus(
  input: BuildSoloBridgeInput
): SoloNexusBridgePayloadV1 {
  const exportedAt = input.exportedAt || new Date().toISOString();
  const source = input.source || 'NEXUS_DESKTOP';

  const zones: SoloBridgeZonePayload[] = [];
  const zoneNameByIdOrCode = new Map<string, string>();
  for (const z of input.zones || []) {
    const code = String(z.code || z.code_zone || z.id_zone || z.id || '').trim();
    const name = String(z.libelle || z.nom || code || '').trim();
    if (!name) continue;
    const id = String(z.id || z.id_zone || code || name).trim();
    zones.push({
      id,
      code: code || id,
      name,
      description: typeof z.description === 'string' ? z.description.trim() : undefined,
    });
    if (id) zoneNameByIdOrCode.set(id.toUpperCase(), name);
    if (code) zoneNameByIdOrCode.set(code.toUpperCase(), name);
  }

  const machines: SoloBridgeMachinePayload[] = [];
  for (const m of input.machines || []) {
    if (isArchivedMachineRecord(m)) {
      continue;
    }
    const code = String(m.id_machine_registered || m.code || m.id_machine || m.id || '').trim();
    const name = String(m.designation || m.nom || m.libelle || code || '').trim();
    if (!code || !name) continue;

    const rawZoneKey = String(m.zone || m.id_zone_default || m.id_zone || '').trim();
    const resolvedZoneName =
      zoneNameByIdOrCode.get(rawZoneKey.toUpperCase()) || (rawZoneKey ? rawZoneKey : undefined);
    const hoursRaw = Number(m.compteur_actuel ?? m.compteur_heures ?? m.dernier_releve_compteur);
    const operatingHours = Number.isFinite(hoursRaw) && hoursRaw >= 0 ? Math.round(hoursRaw) : undefined;

    machines.push({
      id: String(m.id || code),
      code,
      name,
      family: String(m.famille || m.id_family || 'Équipement Industriel').trim(),
      zoneName: resolvedZoneName,
      serialNumber:
        typeof (m.serial_number || m.numero_serie) === 'string'
          ? String(m.serial_number || m.numero_serie).trim()
          : undefined,
      operatingHours,
      dailyOperatingHours: resolveDailyHoursFromRegime(m.regime_travail),
    });
  }

  const spareParts: SoloBridgeSparePartPayload[] = [];
  for (const item of input.stockItems || []) {
    const sku = String(item.ref || '').trim();
    const name = String(item.designation || '').trim();
    if (!sku || !name) continue;
    const stockQtyRaw = Number(
      item.stockActuel ??
        (item as Record<string, unknown>).stock_actuel ??
        (item as Record<string, unknown>).quantite ??
        item.stockInitial ??
        0
    );
    const reorderRaw = Number(
      item.seuil ??
        (item as Record<string, unknown>).seuil_alerte ??
        (item as Record<string, unknown>).stock_min ??
        1
    );

    spareParts.push({
      sku,
      code: sku,
      name,
      category: String(item.domaine_technique || item.type || item.id_type || 'STANDARD').trim(),
      specs: name,
      oemStandard:
        typeof item.ref_constructeur === 'string' && item.ref_constructeur.trim()
          ? item.ref_constructeur.trim()
          : 'ISO / OEM',
      warehouseBin:
        typeof item.emplacement === 'string' && item.emplacement.trim()
          ? item.emplacement.trim()
          : undefined,
      stockQty: Number.isFinite(stockQtyRaw) ? Math.max(0, Math.round(stockQtyRaw)) : 0,
      reorderPoint: Number.isFinite(reorderRaw) ? Math.max(1, Math.round(reorderRaw)) : 1,
      criticality: resolveCriticality(item.criticite),
    });
  }

  const records: SoloBridgeRecordPayload[] = [];
  for (const bt of (input.correctiveInterventions || []).slice(0, 80)) {
    const machineCode = String(
      bt.code_machine || bt.id_machine_registered || bt.id_machine || bt.machine || ''
    ).trim();
    if (!machineCode) continue;
    const id = String(bt.id || bt.num_bt || `BT-${machineCode}`).trim();
    const rawDate = String(bt.date || bt.demande_date || bt.date_demande || '').slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : exportedAt.slice(0, 10);
    const title = String(bt.anomalie || bt.panne || bt.travail_a_faire || `Intervention ${id}`).trim();

    records.push({
      id,
      refNumber: typeof bt.num_bt === 'string' ? bt.num_bt.trim() : id,
      machineId: machineCode,
      machineCode,
      type: 'corrective',
      date,
      title,
      status: typeof (bt.statut || bt.status) === 'string' ? String(bt.statut || bt.status) : undefined,
      technician: typeof bt.intervenant === 'string' ? bt.intervenant.trim() : undefined,
      summary: title,
      actions:
        typeof (bt.action_realisee || bt.travail_a_faire) === 'string'
          ? String(bt.action_realisee || bt.travail_a_faire).trim()
          : undefined,
      downtime:
        bt.temps_arret !== undefined && bt.temps_arret !== null
          ? String(bt.temps_arret)
          : undefined,
      interventionDuration:
        typeof (bt.temps_intervention || bt.temps_intervention_calc) === 'string'
          ? String(bt.temps_intervention || bt.temps_intervention_calc)
          : undefined,
      subsystemCode: typeof bt.subsystem_code === 'string' ? bt.subsystem_code : undefined,
      failureModeCode: typeof bt.failure_mode_code === 'string' ? bt.failure_mode_code : undefined,
      failureCauseCode: typeof bt.failure_cause_code === 'string' ? bt.failure_cause_code : undefined,
      maintenanceActionCode:
        typeof bt.maintenance_action_code === 'string' ? bt.maintenance_action_code : undefined,
    });
  }

  for (const pm of (input.preventiveTasks || []).slice(0, 60)) {
    const machineCode = String(
      pm.id_machine_registered || pm.id_machine || pm.machine_id || ''
    ).trim();
    if (!machineCode) continue;
    const id = String(pm.id || pm.code || pm.code_tache || `PM-${machineCode}`).trim();
    const rawDate = String(
      pm.prochaine_echeance || pm.date_echeance || pm.derniere_execution || ''
    ).slice(0, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : exportedAt.slice(0, 10);
    const title = String(pm.titre || pm.description || pm.composant || `Préventif ${id}`).trim();

    records.push({
      id: `PM-${id}`,
      refNumber: String(pm.code || pm.code_tache || id),
      machineId: machineCode,
      machineCode,
      type: 'preventive',
      date,
      title,
      status: typeof pm.statut === 'string' ? pm.statut : 'Opérationnel',
      technician: typeof pm.responsable === 'string' ? pm.responsable.trim() : undefined,
      summary: String(pm.description || title).trim(),
      actions: typeof pm.acceptance_criteria === 'string' ? pm.acceptance_criteria : undefined,
    });
  }

  const operatorName = String(
    input.currentUser?.name ||
      input.currentUser?.nom ||
      input.currentUser?.username ||
      'Ingénieur Solo Expert'
  ).trim();

  return {
    schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1',
    exportedAt,
    source,
    operator: {
      fullName: operatorName,
      employeeId: String(
        input.currentUser?.personnelId ||
          input.currentUser?.id_technician ||
          input.currentUser?.id ||
          'SOLO-01'
      ),
      role: input.currentUser?.titleFr || input.currentUser?.role || 'Solo Expert Maintenance',
      companyName: 'GMAO/EAM Nexus v5.1.3',
    },
    zones,
    machines,
    spareParts,
    records,
  };
}

export function publishSoloBridgeSnapshotFromNexus(
  input: BuildSoloBridgeInput
): SoloNexusBridgePayloadV1 {
  const payload = buildSoloBridgePayloadFromNexus(input);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOLO_BRIDGE_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
        channel.postMessage(payload);
        channel.close();
      } catch {
        // ignore BroadcastChannel errors
      }
    }
  }
  return payload;
}

export function launchSoloFieldLedgerFromNexus(input: BuildSoloBridgeInput): SoloNexusBridgePayloadV1 {
  const payload = publishSoloBridgeSnapshotFromNexus(input);
  if (typeof window !== 'undefined') {
    window.location.assign(SOLO_FIELD_LEDGER_LAUNCH_URL);
  }
  return payload;
}

// ============================================================================
// Return Bridge (Field Ledger -> Nexus SSOT)
// ============================================================================

export function isFieldLedgerReturnPayload(raw: unknown): raw is FieldLedgerReturnPayloadV1 {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.schema === 'GMAO_FIELD_LEDGER_RETURN_V1' &&
    obj.source === 'FIELD_LEDGER' &&
    typeof obj.envelopeId === 'string' &&
    obj.envelopeId.trim().length > 0 &&
    typeof obj.exportedAt === 'string' &&
    obj.exportedAt.trim().length > 0 &&
    Array.isArray(obj.zones) &&
    Array.isArray(obj.machines) &&
    Array.isArray(obj.records) &&
    Array.isArray(obj.stockMovements)
  );
}

export function readFieldLedgerReturnPayloadFromStorage(): FieldLedgerReturnPayloadV1 | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SOLO_BRIDGE_RETURN_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isFieldLedgerReturnPayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hasIngestedFieldLedgerEnvelope(envelopeId: string): boolean {
  if (typeof window === 'undefined' || !envelopeId) return false;
  try {
    const raw = window.localStorage.getItem(SOLO_BRIDGE_INGESTED_ENVELOPES_KEY);
    if (!raw) return false;
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) && list.includes(envelopeId);
  } catch {
    return false;
  }
}

export function markFieldLedgerEnvelopeIngested(envelopeId: string): void {
  if (typeof window === 'undefined' || !envelopeId) return;
  try {
    const raw = window.localStorage.getItem(SOLO_BRIDGE_INGESTED_ENVELOPES_KEY);
    const prev: string[] = raw ? (JSON.parse(raw) as unknown[]).filter((x): x is string => typeof x === 'string') : [];
    if (prev.includes(envelopeId)) return;
    const next = [...prev, envelopeId].slice(-50);
    window.localStorage.setItem(SOLO_BRIDGE_INGESTED_ENVELOPES_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

/**
 * Pure, strictly idempotent reconciliation of a GMAO_FIELD_LEDGER_RETURN_V1 envelope
 * into Nexus SSOT collections:
 * - Never mutates rawStock directly (emits canonical IMouvement records only)
 * - Never unarchives or modifies archived machines
 * - Advances machine operating hour meters monotonically only
 * - Preserves ISO 14224 codes on corrective interventions
 * - Prevents echoed Nexus PM task templates (`PM-*`) from becoming phantom PM executions
 */
export function reconcileFieldLedgerReturnIntoNexus(
  payload: FieldLedgerReturnPayloadV1,
  currentState: FieldLedgerReconcileState
): FieldLedgerReconcileResult {
  const nextZones: IZone[] = [...currentState.zones];
  const nextMachines: IMachine[] = [...currentState.machines];
  const nextCorrectiveInterventions: CorrectiveInterventionItem[] = [
    ...currentState.correctiveInterventions,
  ];
  const nextPreventiveExecutions: PreventiveExecutionRecord[] = [
    ...currentState.preventiveExecutions,
  ];
  const nextMouvements: IMouvement[] = [...currentState.mouvements];

  const summary: FieldLedgerReconcileSummary = {
    zonesAdded: 0,
    metersUpdated: 0,
    correctiveAdded: 0,
    correctiveUpdated: 0,
    preventiveAdded: 0,
    movementsAdded: 0,
    totalApplied: 0,
  };

  if (!isFieldLedgerReturnPayload(payload)) {
    return {
      nextZones,
      nextMachines,
      nextCorrectiveInterventions,
      nextPreventiveExecutions,
      nextMouvements,
      summary,
    };
  }

  const operatorName = String(payload.operator?.fullName || 'Ingénieur Solo Expert').trim();

  // 1. Zones (insert genuinely new zones only)
  const existingZoneKeys = new Set<string>();
  for (const z of nextZones) {
    const keys = [z.id, z.id_zone, z.code, z.code_zone, z.libelle, z.nom];
    for (const k of keys) {
      const norm = normalizeCodeKey(k);
      if (norm) existingZoneKeys.add(norm);
    }
  }
  for (const incomingZ of payload.zones) {
    const name = String(incomingZ?.name || '').trim();
    if (!name) continue;
    const code = String(incomingZ.code || incomingZ.id || name)
      .trim()
      .toUpperCase();
    const normCode = normalizeCodeKey(code);
    const normName = normalizeCodeKey(name);
    if (existingZoneKeys.has(normCode) || existingZoneKeys.has(normName)) continue;

    nextZones.push({
      id: String(incomingZ.id || code),
      code,
      code_zone: code,
      id_zone: String(incomingZ.id || code),
      libelle: name,
      nom: name,
      description:
        typeof incomingZ.description === 'string' && incomingZ.description.trim()
          ? incomingZ.description.trim()
          : undefined,
    });
    existingZoneKeys.add(normCode);
    existingZoneKeys.add(normName);
    summary.zonesAdded += 1;
  }

  // 2. Machine lookup indexes (active vs archived) & monotonic meter updates
  const activeMachineIndexByKey = new Map<string, number>();
  const archivedMachineKeys = new Set<string>();

  for (let i = 0; i < nextMachines.length; i += 1) {
    const m = nextMachines[i];
    const keys = [m.id_machine_registered, m.code, m.id_machine, m.id]
      .map(normalizeCodeKey)
      .filter(Boolean);
    if (isArchivedMachineRecord(m)) {
      for (const k of keys) archivedMachineKeys.add(k);
    } else {
      for (const k of keys) activeMachineIndexByKey.set(k, i);
    }
  }

  const meterDate = parseIsoDateOrFallback(payload.exportedAt, payload.exportedAt);
  for (const incomingM of payload.machines) {
    if (typeof incomingM?.operatingHours !== 'number' || !Number.isFinite(incomingM.operatingHours)) {
      continue;
    }
    const candidateHours = Math.round(incomingM.operatingHours);
    if (candidateHours <= 0) continue;

    const lookupKeys = [incomingM.code, incomingM.id].map(normalizeCodeKey).filter(Boolean);
    if (lookupKeys.some((k) => archivedMachineKeys.has(k))) continue;

    let matchedIndex: number | undefined;
    for (const k of lookupKeys) {
      const idx = activeMachineIndexByKey.get(k);
      if (idx !== undefined) {
        matchedIndex = idx;
        break;
      }
    }
    if (matchedIndex === undefined) continue;

    const target = nextMachines[matchedIndex];
    const currentHours = Number(
      target.compteur_actuel ?? target.compteur_heures ?? target.dernier_releve_compteur ?? 0
    );
    const safeCurrent = Number.isFinite(currentHours) && currentHours >= 0 ? currentHours : 0;

    if (candidateHours > safeCurrent) {
      nextMachines[matchedIndex] = {
        ...target,
        compteur_actuel: candidateHours,
        compteur_heures: candidateHours,
        dernier_releve_compteur: candidateHours,
        date_releve_compteur: meterDate,
        date_dernier_releve: meterDate,
      };
      summary.metersUpdated += 1;
    }
  }

  // Build helper to resolve canonical machine code from incoming record/movement
  const resolveMachineTarget = (
    rawCode?: string,
    rawId?: string
  ): { skippedArchived: boolean; canonicalCode: string; machineName?: string } => {
    const keys = [rawCode, rawId].map(normalizeCodeKey).filter(Boolean);
    if (keys.some((k) => archivedMachineKeys.has(k))) {
      return { skippedArchived: true, canonicalCode: '' };
    }
    for (const k of keys) {
      const idx = activeMachineIndexByKey.get(k);
      if (idx !== undefined) {
        const m = nextMachines[idx];
        return {
          skippedArchived: false,
          canonicalCode: String(m.id_machine_registered || m.code || m.id || k),
          machineName: String(m.designation || m.nom || m.id_machine_registered || ''),
        };
      }
    }
    const fallbackCode = String(rawCode || rawId || '').trim();
    return { skippedArchived: false, canonicalCode: fallbackCode };
  };

  // 3. Records: Corrective interventions & Preventive executions
  const existingPmIds = new Set<string>();
  for (const exec of nextPreventiveExecutions) {
    if (exec.id) existingPmIds.add(String(exec.id));
    if (typeof exec.external_ref === 'string' && exec.external_ref) {
      existingPmIds.add(exec.external_ref);
    }
  }

  for (const rec of payload.records) {
    if (!rec || !rec.id || !rec.title) continue;
    const targetMachine = resolveMachineTarget(rec.machineCode, rec.machineId);
    if (targetMachine.skippedArchived || !targetMachine.canonicalCode) continue;

    if (rec.type === 'corrective') {
      const externalRef = `FL:${rec.id}`;
      const flBtId = `FL-BT-${rec.id}`;
      const mappedStatus = mapFieldLedgerStatusToNexusBt(rec.status);
      const recDate = parseIsoDateOrFallback(rec.date, payload.exportedAt);

      const existingIdx = nextCorrectiveInterventions.findIndex((bt) => {
        if (String(bt.id) === rec.id || String(bt.id) === flBtId) return true;
        if (bt.external_ref === externalRef) return true;
        if (rec.refNumber && typeof bt.num_bt === 'string' && bt.num_bt.trim() === rec.refNumber.trim()) {
          return true;
        }
        return false;
      });

      if (existingIdx >= 0) {
        const existing = nextCorrectiveInterventions[existingIdx];
        const existingClosed =
          String(existing.statut || existing.status || '').toUpperCase() === 'CLOTURE';
        const nextStatut = existingClosed ? 'CLOTURE' : mappedStatus.statut;
        const nextActionFermee = existingClosed ? 'OUI' : mappedStatus.action_fermee;
        const nextAction =
          typeof rec.actions === 'string' && rec.actions.trim()
            ? rec.actions.trim()
            : existing.action_realisee;
        const mappedSubsystem = normalizeIso14224SubsystemCode(rec.subsystemCode);
        const nextSubsystem = mappedSubsystem || existing.subsystem_code;
        const nextFailureMode = rec.failureModeCode || existing.failure_mode_code;
        const nextFailureCause = rec.failureCauseCode || existing.failure_cause_code;
        const nextMaintAction = rec.maintenanceActionCode || existing.maintenance_action_code;
        const nextDowntime =
          rec.downtime !== undefined && rec.downtime !== '' ? rec.downtime : existing.temps_arret;
        const nextDuration =
          rec.interventionDuration !== undefined && rec.interventionDuration !== ''
            ? rec.interventionDuration
            : existing.temps_intervention;

        const changed =
          String(existing.statut || existing.status || '') !== nextStatut ||
          String(existing.action_fermee || '') !== nextActionFermee ||
          String(existing.action_realisee || '') !== String(nextAction || '') ||
          String(existing.subsystem_code || '') !== String(nextSubsystem || '') ||
          String(existing.failure_mode_code || '') !== String(nextFailureMode || '') ||
          String(existing.failure_cause_code || '') !== String(nextFailureCause || '') ||
          String(existing.maintenance_action_code || '') !== String(nextMaintAction || '') ||
          String(existing.temps_arret ?? '') !== String(nextDowntime ?? '') ||
          String(existing.temps_intervention ?? '') !== String(nextDuration ?? '');

        if (changed) {
          nextCorrectiveInterventions[existingIdx] = {
            ...existing,
            statut: nextStatut,
            status: nextStatut,
            action_fermee: nextActionFermee,
            action_realisee: nextAction,
            subsystem_code: nextSubsystem,
            failure_mode_code: nextFailureMode,
            failure_cause_code: nextFailureCause,
            maintenance_action_code: nextMaintAction,
            temps_arret: nextDowntime,
            temps_intervention: nextDuration,
            source: existing.source || 'FIELD_LEDGER',
          };
          summary.correctiveUpdated += 1;
        }
      } else {
        const newBt: CorrectiveInterventionItem = {
          id: flBtId,
          num_bt: (rec.refNumber || `FL-${rec.id}`).trim(),
          code_machine: targetMachine.canonicalCode,
          id_machine_registered: targetMachine.canonicalCode,
          date: recDate,
          anomalie: rec.title.trim(),
          action_realisee: (rec.actions || rec.summary || '').trim(),
          statut: mappedStatus.statut,
          status: mappedStatus.statut,
          action_fermee: mappedStatus.action_fermee,
          intervenant: (rec.technician || operatorName).trim(),
          temps_arret: rec.downtime,
          temps_intervention: rec.interventionDuration,
          subsystem_code: normalizeIso14224SubsystemCode(rec.subsystemCode),
          failure_mode_code: rec.failureModeCode,
          failure_cause_code: rec.failureCauseCode,
          maintenance_action_code: rec.maintenanceActionCode,
          external_ref: externalRef,
          source: 'FIELD_LEDGER',
        };
        nextCorrectiveInterventions.unshift(newBt);
        summary.correctiveAdded += 1;
      }
    } else if (rec.type === 'preventive') {
      // Never convert echoed Nexus PM task templates (`PM-*`) into phantom executions
      if (rec.id.startsWith('PM-')) continue;
      if (!isCompletedPreventiveStatus(rec.status)) continue;

      const execId = `FL-PM-${rec.id}`;
      const externalRef = `FL:${rec.id}`;
      if (existingPmIds.has(execId) || existingPmIds.has(rec.id) || existingPmIds.has(externalRef)) {
        continue;
      }

      const executedDate = parseIsoDateOrFallback(rec.date, payload.exportedAt);
      const newExec: PreventiveExecutionRecord = {
        id: execId,
        taskCode: (rec.refNumber || rec.id).trim(),
        machineCode: targetMachine.canonicalCode,
        machineName: targetMachine.machineName || targetMachine.canonicalCode,
        taskDescription: rec.title.trim(),
        executedAt: executedDate,
        periodMonth: executedDate.slice(0, 7),
        executorName: (rec.technician || operatorName).trim(),
        status: 'DONE',
        validation_status: 'APPROVED',
        notes: [rec.actions, rec.recommendations].filter(Boolean).join(' · ') || rec.summary || '',
        createdAt: payload.exportedAt,
        external_ref: externalRef,
        source: 'FIELD_LEDGER',
      };
      nextPreventiveExecutions.unshift(newExec);
      existingPmIds.add(execId);
      existingPmIds.add(externalRef);
      summary.preventiveAdded += 1;
    }
  }

  // 4. Stock Movements (Stock Math Invariant: emit canonical IMouvement only, NEVER mutate rawStock)
  const stockByUpperRef = new Map<string, IStockItem>();
  for (const item of currentState.rawStock) {
    const key = normalizeCodeKey(item.ref);
    if (key) stockByUpperRef.set(key, item);
  }

  const existingMovementKeys = new Set<string>();
  for (const mov of nextMouvements) {
    if (mov.id !== undefined && mov.id !== null) existingMovementKeys.add(String(mov.id));
    if (mov.code_bon) existingMovementKeys.add(String(mov.code_bon));
  }

  for (const incomingMov of payload.stockMovements) {
    if (!incomingMov || !incomingMov.id || !incomingMov.sku) continue;
    if (typeof incomingMov.delta !== 'number' || !Number.isFinite(incomingMov.delta) || incomingMov.delta === 0) {
      continue;
    }

    const movId = `FL-MOV-${incomingMov.id}`;
    const codeBon = `FL-${incomingMov.id}`;
    if (
      existingMovementKeys.has(movId) ||
      existingMovementKeys.has(codeBon) ||
      existingMovementKeys.has(incomingMov.id)
    ) {
      continue;
    }

    const matchedStock = stockByUpperRef.get(normalizeCodeKey(incomingMov.sku));
    if (!matchedStock) continue;

    const targetMachine = incomingMov.machineCode
      ? resolveMachineTarget(incomingMov.machineCode, undefined)
      : { skippedArchived: false, canonicalCode: '' };
    if (targetMachine.skippedArchived) continue;

    const isEntry = incomingMov.delta > 0;
    const qty = Math.abs(incomingMov.delta);
    const unitPrice = Number(
      matchedStock.prixUnitaire ?? matchedStock.prix_unitaire ?? matchedStock.prix ?? 0
    );
    const safeUnitPrice = Number.isFinite(unitPrice) && unitPrice >= 0 ? unitPrice : 0;

    const newMovement: IMouvement = {
      id: movId,
      code_bon: codeBon,
      date: parseIsoDateOrFallback(incomingMov.timestamp, payload.exportedAt),
      heure: parseTimeHHMM(incomingMov.timestamp || payload.exportedAt),
      ref: matchedStock.ref,
      designation: matchedStock.designation,
      quantite: qty,
      type: isEntry ? 'Entrée' : 'Sortie',
      action_id: isEntry ? 'RETOUR' : 'CORRECTIVE',
      id_machine_registered: targetMachine.canonicalCode || undefined,
      technicien: (incomingMov.actor || operatorName).trim(),
      commentaire: [
        incomingMov.reason || 'Synchronisé depuis Solo Field Ledger',
        incomingMov.recordRef ? `Ref: ${incomingMov.recordRef}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      prix_unitaire: safeUnitPrice,
      cout_total: Math.round(qty * safeUnitPrice * 100) / 100,
      source: 'FIELD_LEDGER',
    };

    nextMouvements.unshift(newMovement);
    existingMovementKeys.add(movId);
    existingMovementKeys.add(codeBon);
    summary.movementsAdded += 1;
  }

  summary.totalApplied =
    summary.zonesAdded +
    summary.metersUpdated +
    summary.correctiveAdded +
    summary.correctiveUpdated +
    summary.preventiveAdded +
    summary.movementsAdded;

  return {
    nextZones,
    nextMachines,
    nextCorrectiveInterventions,
    nextPreventiveExecutions,
    nextMouvements,
    summary,
  };
}

