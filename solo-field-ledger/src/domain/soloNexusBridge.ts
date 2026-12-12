import {
  CriticalityClass,
  EngineeringRecord,
  Machine,
  PlantZone,
  RecordStatus,
  RecordType,
  RECORD_STATUS_OPTIONS,
  SparePartCatalogueItem,
  SparePartDomainPrefix,
  StockMovementEntry,
  TechnicianProfile,
  ZoneRiskLevel,
} from './types';
import {
  buildEngineeringRecord,
  buildMachineRecord,
  createUniqueId,
  normalizeMachineCode,
} from './ledgerLogic';
import {
  buildCanonicalShortDescription,
  generateNextSparePartSku,
} from './isoCatalog';
import { buildPlantZone } from './profileAndZonesLogic';

export const SOLO_BRIDGE_STORAGE_KEY = 'gmao_solo_expert_bridge_v1';
export const SOLO_BRIDGE_RETURN_STORAGE_KEY = 'gmao_field_ledger_return_v1';
export const SOLO_BRIDGE_CHANNEL_NAME = 'gmao_solo_expert_bridge_v1';

export interface SoloNexusBridgeZone {
  id: string;
  code?: string;
  name: string;
  building?: string;
  riskLevel?: string;
  description?: string;
}

export interface SoloNexusBridgeMachine {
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

export interface SoloNexusBridgeSparePart {
  sku?: string;
  code?: string;
  name: string;
  category?: string;
  specs?: string;
  oemStandard?: string;
  warehouseBin?: string;
  stockQty: number;
  reorderPoint?: number;
  criticality?: CriticalityClass;
}

export interface SoloNexusBridgeRecord {
  id: string;
  refNumber?: string;
  machineId: string;
  machineCode?: string;
  type: RecordType;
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

export interface SoloNexusBridgePayload {
  schema: 'GMAO_NEXUS_SOLO_BRIDGE_V1';
  exportedAt: string;
  source: 'NEXUS_DESKTOP' | 'NEXUS_MOBILE' | 'FIELD_LEDGER';
  operator?: {
    fullName: string;
    employeeId?: string;
    role?: string;
    companyName?: string;
  };
  zones?: SoloNexusBridgeZone[];
  machines?: SoloNexusBridgeMachine[];
  spareParts?: SoloNexusBridgeSparePart[];
  records?: SoloNexusBridgeRecord[];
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
  zones: SoloNexusBridgeZone[];
  machines: SoloNexusBridgeMachine[];
  records: SoloNexusBridgeRecord[];
  stockMovements: FieldLedgerReturnStockMovement[];
}

export function isSoloNexusBridgePayload(raw: unknown): raw is SoloNexusBridgePayload {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.schema === 'GMAO_NEXUS_SOLO_BRIDGE_V1' &&
    typeof obj.exportedAt === 'string' &&
    Boolean(obj.exportedAt)
  );
}

function mapDomainPrefix(category?: string): SparePartDomainPrefix {
  const norm = (category || '').toUpperCase();
  if (norm.includes('ELEC') || norm.includes('AUTO') || norm.includes('CAPTEUR')) return '20';
  if (norm.includes('HYD') || norm.includes('PNEU')) return '30';
  return '10';
}

function mapRiskLevel(risk?: string): ZoneRiskLevel {
  const norm = (risk || '').toUpperCase();
  if (norm === 'ATEX' || norm === 'ATEX_CRITIQUE') return 'ATEX_CRITIQUE';
  if (norm === 'HIGH' || norm === 'ELEVATED') return 'ELEVATED';
  return 'STANDARD';
}

function mapRecordStatus(rawStatus?: string, recType: RecordType = 'corrective'): RecordStatus {
  if (rawStatus && RECORD_STATUS_OPTIONS.includes(rawStatus as RecordStatus)) {
    return rawStatus as RecordStatus;
  }
  const upper = (rawStatus || '').toUpperCase();
  if (upper.includes('PDR') || upper.includes('PIECE')) return 'En attente pièce';
  if (upper.includes('SURVEIL') || upper.includes('EN_COURS') || upper.includes('PLANIF')) {
    return 'Sous surveillance';
  }
  if (recType === 'note') return 'Référence Technique';
  return 'Opérationnel';
}

export function mapNexusBridgeToLedgerData(
  payload: SoloNexusBridgePayload,
  existing: {
    machines: ReadonlyArray<Machine>;
    records: ReadonlyArray<EngineeringRecord>;
    spareParts: ReadonlyArray<SparePartCatalogueItem>;
    zones: ReadonlyArray<PlantZone>;
    profile: TechnicianProfile;
  }
): {
  zones: PlantZone[];
  machines: Machine[];
  spareParts: SparePartCatalogueItem[];
  records: EngineeringRecord[];
  profilePatch?: Partial<TechnicianProfile>;
  summary: {
    zonesCount: number;
    machinesCount: number;
    sparePartsCount: number;
    recordsCount: number;
  };
} {
  const existingZoneByCode = new Map(existing.zones.map((z) => [z.code.toUpperCase(), z]));
  const mappedZones: PlantZone[] = [];

  for (const rawZ of payload.zones || []) {
    if (!rawZ?.name) continue;
    const code = normalizeMachineCode(rawZ.code || rawZ.id || rawZ.name) || 'Z-SOLO';
    const prev = existingZoneByCode.get(code);
    mappedZones.push(
      buildPlantZone({
        id: prev?.id || rawZ.id,
        code,
        name: rawZ.name.trim(),
        building: rawZ.building?.trim() || prev?.building || 'Atelier Principal',
        floorOrBay: prev?.floorOrBay || '',
        riskLevel: mapRiskLevel(rawZ.riskLevel),
        responsible: payload.operator?.fullName || prev?.responsible || '',
        description: rawZ.description?.trim() || prev?.description || '',
      })
    );
  }

  const existingMachineByCode = new Map(
    existing.machines.map((m) => [normalizeMachineCode(m.code), m])
  );
  const machineIdRemap = new Map<string, string>();
  const mappedMachines: Machine[] = [];

  for (const rawM of payload.machines || []) {
    if (!rawM?.name) continue;
    const code = normalizeMachineCode(rawM.code || rawM.id || rawM.name);
    if (!code) continue;
    const existingMatch = existingMachineByCode.get(code);
    const machine = buildMachineRecord({
      id: existingMatch?.id || rawM.id,
      normalizedCode: code,
      name: rawM.name.trim(),
      family: rawM.family?.trim() || existingMatch?.family || 'Équipement Industriel',
      zone: rawM.zoneName?.trim() || existingMatch?.zone,
      manufacturer: rawM.manufacturer?.trim() || existingMatch?.manufacturer,
      serialNumber: rawM.serialNumber?.trim() || existingMatch?.serialNumber,
      powerRating: rawM.powerRating?.trim() || existingMatch?.powerRating,
      bomNodes: existingMatch?.bomNodes,
      pmPlans: existingMatch?.pmPlans,
      createdAt: existingMatch?.createdAt,
    });
    if (typeof rawM.operatingHours === 'number' && Number.isFinite(rawM.operatingHours)) {
      machine.operatingHours = Math.max(0, Math.round(rawM.operatingHours));
    } else if (existingMatch?.operatingHours !== undefined) {
      machine.operatingHours = existingMatch.operatingHours;
    }
    if (typeof rawM.dailyOperatingHours === 'number' && Number.isFinite(rawM.dailyOperatingHours)) {
      machine.dailyOperatingHours = Math.min(24, Math.max(1, Math.round(rawM.dailyOperatingHours)));
    } else if (existingMatch?.dailyOperatingHours !== undefined) {
      machine.dailyOperatingHours = existingMatch.dailyOperatingHours;
    }
    machine.rev = Math.max(existingMatch?.rev || 0, 1) + 1;
    machineIdRemap.set(rawM.id, machine.id);
    machineIdRemap.set(code, machine.id);
    mappedMachines.push(machine);
  }

  const workingSpares = [...existing.spareParts];
  const existingBySku = new Map(workingSpares.map((s) => [s.sku.toUpperCase(), s]));
  const mappedSpares: SparePartCatalogueItem[] = [];

  for (const rawSp of payload.spareParts || []) {
    if (!rawSp?.name) continue;
    const domainPrefix = mapDomainPrefix(rawSp.category);
    const groupNoun = rawSp.name.trim().toUpperCase().slice(0, 28);
    const rawSku = (rawSp.sku || rawSp.code || '').trim().toUpperCase();
    const sku = rawSku || generateNextSparePartSku(domainPrefix, groupNoun, workingSpares);
    const prev = existingBySku.get(sku);
    const typeModifier = (rawSp.category || prev?.typeModifier || 'STANDARD').trim().toUpperCase();
    const designationSpecs = (rawSp.specs || rawSp.name || prev?.designationSpecs || 'SPEC')
      .trim()
      .toUpperCase();
    const oemStandard = (rawSp.oemStandard || prev?.oemStandard || 'ISO / OEM')
      .trim()
      .toUpperCase();

    const item: SparePartCatalogueItem = {
      sku,
      domainPrefix: prev?.domainPrefix || domainPrefix,
      groupNoun: prev?.groupNoun || groupNoun,
      typeModifier,
      designationSpecs,
      oemStandard,
      shortDescription: buildCanonicalShortDescription(
        groupNoun,
        typeModifier,
        designationSpecs,
        oemStandard
      ),
      warehouseBin: rawSp.warehouseBin?.trim() || prev?.warehouseBin || `Zone ${domainPrefix}`,
      stockQty: Math.max(0, Math.round(Number(rawSp.stockQty) || 0)),
      reorderPoint: Math.max(1, Math.round(Number(rawSp.reorderPoint) || prev?.reorderPoint || 2)),
      criticality: rawSp.criticality || prev?.criticality || 'B',
      linkedMachineTags: prev?.linkedMachineTags || [],
      rev: (prev?.rev || 0) + 1,
    };
    workingSpares.push(item);
    mappedSpares.push(item);
  }

  const mappedRecords: EngineeringRecord[] = [];
  for (const rawR of payload.records || []) {
    if (!rawR?.title) continue;
    const resolvedMachineId =
      machineIdRemap.get(rawR.machineId) ||
      (rawR.machineCode ? machineIdRemap.get(normalizeMachineCode(rawR.machineCode)) : undefined) ||
      existingMachineByCode.get(normalizeMachineCode(rawR.machineCode || ''))?.id ||
      mappedMachines[0]?.id ||
      existing.machines[0]?.id;

    if (!resolvedMachineId) continue;

    const existingRec = existing.records.find(
      (r) => r.id === rawR.id || (rawR.refNumber && r.refNumber === rawR.refNumber)
    );
    const rec = buildEngineeringRecord(
      {
        id: existingRec?.id || rawR.id,
        refNumber: rawR.refNumber || existingRec?.refNumber || '',
        machineId: resolvedMachineId,
        type: rawR.type,
        date: /^\d{4}-\d{2}-\d{2}$/.test(rawR.date)
          ? rawR.date
          : new Date().toISOString().slice(0, 10),
        title: rawR.title.trim(),
        status: mapRecordStatus(rawR.status, rawR.type),
        downtime: rawR.downtime,
        interventionDuration: rawR.interventionDuration,
        technician: rawR.technician || payload.operator?.fullName || existing.profile.fullName,
        summary: rawR.summary || rawR.title,
        rca: existingRec?.rca || [],
        actions: rawR.actions || '',
        recommendations: rawR.recommendations || '',
        safetyNote: rawR.safetyNote,
        customFields: existingRec?.customFields || [],
        subOrders: existingRec?.subOrders,
        revision: existingRec?.revision || 1,
        isApproved: existingRec?.isApproved || false,
        approvedAt: existingRec?.approvedAt,
        approvedBy: existingRec?.approvedBy,
        createdAt: existingRec?.createdAt,
      },
      existing.records
    );
    rec.rev = (existingRec?.rev || 0) + 1;
    mappedRecords.push(rec);
  }

  const profilePatch = payload.operator?.fullName
    ? {
        fullName: payload.operator.fullName.trim(),
        employeeId: payload.operator.employeeId?.trim() || existing.profile.employeeId,
        role: payload.operator.role?.trim() || existing.profile.role,
        companyName: payload.operator.companyName?.trim() || existing.profile.companyName,
      }
    : undefined;

  return {
    zones: mappedZones,
    machines: mappedMachines,
    spareParts: mappedSpares,
    records: mappedRecords,
    profilePatch,
    summary: {
      zonesCount: mappedZones.length,
      machinesCount: mappedMachines.length,
      sparePartsCount: mappedSpares.length,
      recordsCount: mappedRecords.length,
    },
  };
}

export function readSoloBridgePayloadFromStorage(): SoloNexusBridgePayload | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SOLO_BRIDGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isSoloNexusBridgePayload(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function translateNexusBridgeToFieldLedger(
  payload: SoloNexusBridgePayload,
  machines: ReadonlyArray<Machine>,
  records: ReadonlyArray<EngineeringRecord>,
  spareParts: ReadonlyArray<SparePartCatalogueItem>,
  zones: ReadonlyArray<PlantZone>,
  profile: TechnicianProfile
): {
  zones: PlantZone[];
  machines: Machine[];
  spareParts: SparePartCatalogueItem[];
  records: EngineeringRecord[];
  profilePatch: TechnicianProfile;
} {
  const mapped = mapNexusBridgeToLedgerData(payload, {
    machines,
    records,
    spareParts,
    zones,
    profile,
  });
  return {
    zones: mapped.zones,
    machines: mapped.machines,
    spareParts: mapped.spareParts,
    records: mapped.records,
    profilePatch: mapped.profilePatch
      ? {
          ...profile,
          ...mapped.profilePatch,
          updatedAt: new Date().toISOString(),
        }
      : profile,
  };
}

/**
 * Builds an outbound GMAO_FIELD_LEDGER_RETURN_V1 delta envelope so field work
 * performed in Field Ledger (interventions, 1-tap PM executions, meter updates,
 * new zones, and stock movements) flows safely back into Nexus SSOT.
 */
export function buildFieldLedgerReturnPayload(input: {
  zones: ReadonlyArray<PlantZone>;
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  stockMovements: ReadonlyArray<StockMovementEntry>;
  profile: TechnicianProfile;
  exportedAt?: string;
  envelopeId?: string;
}): FieldLedgerReturnPayloadV1 {
  const exportedAt = input.exportedAt || new Date().toISOString();
  const envelopeId = input.envelopeId || createUniqueId('fl_ret');
  const machineCodeById = new Map(input.machines.map((m) => [m.id, m.code]));

  const zones: SoloNexusBridgeZone[] = input.zones.slice(0, 200).map((z) => ({
    id: z.id,
    code: z.code,
    name: z.name,
    building: z.building,
    riskLevel: z.riskLevel,
    description: z.description,
  }));

  const machines: SoloNexusBridgeMachine[] = input.machines.slice(0, 500).map((m) => ({
    id: m.id,
    code: m.code,
    name: m.name,
    family: m.family,
    zoneName: m.zone,
    manufacturer: m.manufacturer,
    serialNumber: m.serialNumber,
    powerRating: m.powerRating,
    operatingHours: m.operatingHours,
    dailyOperatingHours: m.dailyOperatingHours,
  }));

  const records: SoloNexusBridgeRecord[] = input.records
    .filter((r) => r.type === 'corrective' || r.type === 'preventive')
    .slice(0, 300)
    .map((r) => {
      const primaryRca = Array.isArray(r.rca) && r.rca.length > 0 ? r.rca[0] : undefined;
      return {
        id: r.id,
        refNumber: r.refNumber,
        machineId: r.machineId,
        machineCode: machineCodeById.get(r.machineId),
        type: r.type,
        date: r.date,
        title: r.title,
        status: r.status,
        technician: r.technician,
        summary: r.summary,
        actions: r.actions,
        recommendations: r.recommendations,
        safetyNote: r.safetyNote,
        downtime: r.downtime,
        interventionDuration: r.interventionDuration,
        failureModeCode: primaryRca?.failureModeCode,
        failureCauseCode: primaryRca?.failureCauseCode,
        maintenanceActionCode: primaryRca?.maintenanceActionCode,
        subsystemCode: primaryRca?.subSystem,
      };
    });

  const stockMovements: FieldLedgerReturnStockMovement[] = input.stockMovements
    .map((m) => {
      const effectiveDelta =
        typeof m?.delta === 'number' && Number.isFinite(m.delta)
          ? m.delta
          : typeof m?.deltaQty === 'number' && Number.isFinite(m.deltaQty)
            ? m.deltaQty
            : 0;
      const normalizedKind: 'ENTREE' | 'SORTIE' | 'AJUSTEMENT' =
        m.kind === 'ENTREE' || m.kind === 'ENTREE_MAGASIN'
          ? 'ENTREE'
          : m.kind === 'AJUSTEMENT' || m.kind === 'MANUAL_ADJUST'
            ? 'AJUSTEMENT'
            : 'SORTIE';
      return {
        id: m.id,
        sku: m.sku,
        kind: normalizedKind,
        delta: effectiveDelta,
        actor: m.actor,
        reason: m.reason || m.targetCode || 'Mouvement Field Ledger',
        recordRef: m.recordRef || m.targetCode,
        machineCode: m.machineCode,
        timestamp: m.timestamp,
      };
    })
    .filter((m) => Boolean(m.id && m.sku && Number.isFinite(m.delta) && m.delta !== 0))
    .slice(0, 300);

  return {
    schema: 'GMAO_FIELD_LEDGER_RETURN_V1',
    envelopeId,
    exportedAt,
    source: 'FIELD_LEDGER',
    operator: {
      fullName: input.profile.fullName,
      employeeId: input.profile.employeeId,
      role: input.profile.role,
    },
    zones,
    machines,
    records,
    stockMovements,
  };
}

export function publishFieldLedgerReturnSnapshot(input: {
  zones: ReadonlyArray<PlantZone>;
  machines: ReadonlyArray<Machine>;
  records: ReadonlyArray<EngineeringRecord>;
  stockMovements: ReadonlyArray<StockMovementEntry>;
  profile: TechnicianProfile;
}): FieldLedgerReturnPayloadV1 {
  const payload = buildFieldLedgerReturnPayload(input);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOLO_BRIDGE_RETURN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const channel = new BroadcastChannel(SOLO_BRIDGE_CHANNEL_NAME);
        channel.postMessage(payload);
        channel.close();
      } catch {
        // Ignore BroadcastChannel errors
      }
    }
  }
  return payload;
}
