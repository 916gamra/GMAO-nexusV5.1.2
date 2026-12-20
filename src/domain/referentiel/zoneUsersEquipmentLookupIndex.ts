/**
 * O(1) Lookup Indexes for Referentiel Groups:
 * - Zones (`ZonesView`)
 * - Utilisateurs / Personnel (`UtilisateursView`)
 * - Équipements Généraux (`EquipmentView`)
 *
 * Pure, decoupled domain indexing module — eliminates O(N × M) `.filter()` / `.find()`
 * scans inside table cell renderers, filter predicates, KPI summaries, and duplicate checks.
 */

export interface ZoneIndexZoneInput {
  id_zone?: string;
  code_zone?: string;
  libelle?: string;
  [key: string]: unknown;
}

export interface ZoneIndexTechnicianInput {
  id_technician?: string;
  id?: string;
  nom?: string;
  id_zone?: string;
  zones?: string[];
  is_active?: boolean;
  statut?: string;
  [key: string]: unknown;
}

export interface ZoneIndexOperationInput {
  id_operation?: string;
  id?: string;
  nom?: string;
  id_zone?: string;
  zones?: string[];
  role?: string;
  type_profil?: string;
  is_active?: boolean;
  statut?: string;
  [key: string]: unknown;
}

export interface ZoneStaffSnapshot<
  TTech extends ZoneIndexTechnicianInput = ZoneIndexTechnicianInput,
  TOp extends ZoneIndexOperationInput = ZoneIndexOperationInput
> {
  activeResponsables: TOp[];
  activeOperators: TOp[];
  activeTechnicians: TTech[];
  archivedMembersCount: number;
  linkedTechsTotal: number;
  linkedOpsTotal: number;
}

export interface ZoneDirectoryIndex<
  TZone extends ZoneIndexZoneInput = ZoneIndexZoneInput,
  TTech extends ZoneIndexTechnicianInput = ZoneIndexTechnicianInput,
  TOp extends ZoneIndexOperationInput = ZoneIndexOperationInput
> {
  zoneByKey: Map<string, TZone>;
  zoneIdSet: Set<string>;
  zoneCodeSet: Set<string>;
  getZoneStaff: (zoneId: string) => ZoneStaffSnapshot<TTech, TOp>;
  isDuplicateZoneId: (idZone: string, excludeId?: string) => boolean;
  isDuplicateZoneCode: (codeZone: string, excludeId?: string) => boolean;
}

function normalizeKey(value: unknown): string {
  return String(value ?? '').trim().toUpperCase();
}

function isMemberArchived(member: { is_active?: boolean; statut?: string }): boolean {
  if (member.is_active === false) return true;
  const st = normalizeKey(member.statut);
  return st === 'ARCHIVE' || st === 'ARCHIVEE' || st === 'INACTIF';
}

function isResponsableOperation(op: ZoneIndexOperationInput): boolean {
  const role = normalizeKey(op.role);
  const profil = normalizeKey(op.type_profil);
  const idOp = normalizeKey(op.id_operation || op.id);
  return (
    role === 'RESPONSABLE' ||
    profil === 'CHEF' ||
    profil === 'SUPERVISEUR' ||
    profil === 'RESPONSABLE' ||
    idOp.startsWith('RESP') ||
    idOp.startsWith('CHEF')
  );
}

function normalizeZoneList(rawZones: unknown, fallbackZone: unknown): string[] {
  if (Array.isArray(rawZones) && rawZones.length > 0) {
    return rawZones.map((z) => normalizeKey(z)).filter(Boolean);
  }
  const single = normalizeKey(fallbackZone);
  return single ? [single] : [];
}

export interface BuildZoneDirectoryOptions {
  /** Include members assigned to `'ALL'` in every zone's staff snapshot (default: `true`). */
  includeAll?: boolean;
}

/**
 * Single-pass O(Z + T + O) directory index for ZonesView.
 * Avoids repeating `operations.filter(...)` and `technicians.filter(...)` inside every table row.
 */
export function buildZoneDirectoryIndex<
  TZone extends ZoneIndexZoneInput,
  TTech extends ZoneIndexTechnicianInput,
  TOp extends ZoneIndexOperationInput
>(
  zones: readonly TZone[],
  technicians: readonly TTech[],
  operations: readonly TOp[],
  options: BuildZoneDirectoryOptions = {}
): ZoneDirectoryIndex<TZone, TTech, TOp> {
  const includeAll = options.includeAll !== false;
  const zoneByKey = new Map<string, TZone>();
  const canonicalIdByAlias = new Map<string, string>();
  const zoneIdSet = new Set<string>();
  const zoneCodeSet = new Set<string>();
  const zoneCodeToId = new Map<string, string>();

  for (const z of zones || []) {
    if (!z) continue;
    const normId = normalizeKey(z.id_zone);
    const normCode = normalizeKey(z.code_zone);
    if (normId) {
      zoneByKey.set(normId, z);
      canonicalIdByAlias.set(normId, normId);
      zoneIdSet.add(normId);
    }
    if (normCode) {
      if (!zoneByKey.has(normCode)) {
        zoneByKey.set(normCode, z);
      }
      if (normId) {
        canonicalIdByAlias.set(normCode, normId);
        zoneCodeToId.set(normCode, normId);
      }
      zoneCodeSet.add(normCode);
    }
  }

  interface MutableBucket {
    activeResponsables: TOp[];
    activeOperators: TOp[];
    activeTechnicians: TTech[];
    archivedMembersCount: number;
    linkedTechsTotal: number;
    linkedOpsTotal: number;
  }

  const createBucket = (): MutableBucket => ({
    activeResponsables: [],
    activeOperators: [],
    activeTechnicians: [],
    archivedMembersCount: 0,
    linkedTechsTotal: 0,
    linkedOpsTotal: 0,
  });

  const bucketsByZoneId = new Map<string, MutableBucket>();
  const allZonesBucket = createBucket();

  const getOrCreateBucket = (zoneKey: string): MutableBucket => {
    const canonical = canonicalIdByAlias.get(zoneKey) || zoneKey;
    let bucket = bucketsByZoneId.get(canonical);
    if (!bucket) {
      bucket = createBucket();
      bucketsByZoneId.set(canonical, bucket);
    }
    return bucket;
  };

  for (const tech of technicians || []) {
    if (!tech) continue;
    const isActive = !isMemberArchived(tech);
    const assigned = normalizeZoneList(tech.zones, tech.id_zone);
    if (assigned.length === 0) continue;

    if (assigned.includes('ALL')) {
      if (includeAll) {
        allZonesBucket.linkedTechsTotal += 1;
        if (isActive) {
          allZonesBucket.activeTechnicians.push(tech);
        } else {
          allZonesBucket.archivedMembersCount += 1;
        }
      }
      continue;
    }

    const seenZones = new Set<string>();
    for (const rawKey of assigned) {
      const canonical = canonicalIdByAlias.get(rawKey) || rawKey;
      if (seenZones.has(canonical)) continue;
      seenZones.add(canonical);
      const bucket = getOrCreateBucket(canonical);
      bucket.linkedTechsTotal += 1;
      if (isActive) {
        bucket.activeTechnicians.push(tech);
      } else {
        bucket.archivedMembersCount += 1;
      }
    }
  }

  for (const op of operations || []) {
    if (!op) continue;
    const isActive = !isMemberArchived(op);
    const isResp = isResponsableOperation(op);
    const assigned = normalizeZoneList(op.zones, op.id_zone);
    if (assigned.length === 0) continue;

    if (assigned.includes('ALL')) {
      if (includeAll) {
        allZonesBucket.linkedOpsTotal += 1;
        if (isActive) {
          if (isResp) {
            allZonesBucket.activeResponsables.push(op);
          } else {
            allZonesBucket.activeOperators.push(op);
          }
        } else {
          allZonesBucket.archivedMembersCount += 1;
        }
      }
      continue;
    }

    const seenZones = new Set<string>();
    for (const rawKey of assigned) {
      const canonical = canonicalIdByAlias.get(rawKey) || rawKey;
      if (seenZones.has(canonical)) continue;
      seenZones.add(canonical);
      const bucket = getOrCreateBucket(canonical);
      bucket.linkedOpsTotal += 1;
      if (isActive) {
        if (isResp) {
          bucket.activeResponsables.push(op);
        } else {
          bucket.activeOperators.push(op);
        }
      } else {
        bucket.archivedMembersCount += 1;
      }
    }
  }

  const snapshotCache = new Map<string, ZoneStaffSnapshot<TTech, TOp>>();

  const getZoneStaff = (zoneId: string): ZoneStaffSnapshot<TTech, TOp> => {
    const normKey = normalizeKey(zoneId);
    const canonical = canonicalIdByAlias.get(normKey) || normKey;
    const cached = snapshotCache.get(canonical);
    if (cached) return cached;

    const local = bucketsByZoneId.get(canonical);
    const snapshot: ZoneStaffSnapshot<TTech, TOp> = {
      activeResponsables: local
        ? [...local.activeResponsables, ...allZonesBucket.activeResponsables]
        : [...allZonesBucket.activeResponsables],
      activeOperators: local
        ? [...local.activeOperators, ...allZonesBucket.activeOperators]
        : [...allZonesBucket.activeOperators],
      activeTechnicians: local
        ? [...local.activeTechnicians, ...allZonesBucket.activeTechnicians]
        : [...allZonesBucket.activeTechnicians],
      archivedMembersCount:
        (local?.archivedMembersCount || 0) + allZonesBucket.archivedMembersCount,
      linkedTechsTotal: (local?.linkedTechsTotal || 0) + allZonesBucket.linkedTechsTotal,
      linkedOpsTotal: (local?.linkedOpsTotal || 0) + allZonesBucket.linkedOpsTotal,
    };
    snapshotCache.set(canonical, snapshot);
    return snapshot;
  };

  return {
    zoneByKey,
    zoneIdSet,
    zoneCodeSet,
    getZoneStaff,
    isDuplicateZoneId: (idZone: string, excludeId?: string) => {
      const norm = normalizeKey(idZone);
      if (!norm) return false;
      if (excludeId && normalizeKey(excludeId) === norm) return false;
      return zoneIdSet.has(norm);
    },
    isDuplicateZoneCode: (codeZone: string, excludeId?: string) => {
      const norm = normalizeKey(codeZone);
      if (!norm) return false;
      if (!zoneCodeSet.has(norm)) return false;
      if (excludeId && zoneCodeToId.get(norm) === normalizeKey(excludeId)) return false;
      return true;
    },
  };
}

// ============================================================================
// Utilisateurs / Personnel Directory Index
// ============================================================================

export interface PersonnelIndexUserInput {
  id: string;
  nom?: string;
  type: 'TECHNICIEN' | 'OPERATEUR' | 'RESPONSABLE' | string;
  is_active?: boolean;
  isArchived?: boolean;
  authAccount?: { is_active?: boolean } | null;
  [key: string]: unknown;
}

export interface PersonnelWorkloadFlag {
  isOverloaded?: boolean;
  workloadLevel?: string;
  hasAccount?: boolean;
}

export interface PersonnelKpiSummary {
  activeTotal: number;
  archivedTotal: number;
  techCount: number;
  opCount: number;
  respCount: number;
  overloadedCount: number;
  noAccountCount: number;
}

export interface PersonnelDirectoryIndex<TZone extends ZoneIndexZoneInput = ZoneIndexZoneInput> {
  zoneByKey: Map<string, TZone>;
  resolveZoneLabel: (zoneId: string) => string;
  kpi: PersonnelKpiSummary;
  existingIdsSet: Set<string>;
}

/**
 * Single-pass O(Z + U) index for UtilisateursView.
 * Replaces repeated `zones.find(...)` in table cells/filters and 6 separate `.filter()` KPI scans.
 */
export function buildPersonnelDirectoryIndex<
  TZone extends ZoneIndexZoneInput,
  TUser extends PersonnelIndexUserInput
>(
  zones: readonly TZone[],
  combinedUsers: readonly TUser[],
  workloadByPersonId: Readonly<Record<string, PersonnelWorkloadFlag | undefined>> = {}
): PersonnelDirectoryIndex<TZone> {
  const zoneByKey = new Map<string, TZone>();

  for (const z of zones || []) {
    if (!z) continue;
    const normId = normalizeKey(z.id_zone);
    const normCode = normalizeKey(z.code_zone);
    if (normId) zoneByKey.set(normId, z);
    if (normCode && !zoneByKey.has(normCode)) zoneByKey.set(normCode, z);
  }

  const existingIdsSet = new Set<string>();
  const kpi: PersonnelKpiSummary = {
    activeTotal: 0,
    archivedTotal: 0,
    techCount: 0,
    opCount: 0,
    respCount: 0,
    overloadedCount: 0,
    noAccountCount: 0,
  };

  for (const u of combinedUsers || []) {
    if (!u) continue;
    const normId = normalizeKey(u.id);
    if (normId) existingIdsSet.add(normId);

    const isArchived = u.isArchived === true || u.is_active === false;
    if (isArchived) {
      kpi.archivedTotal += 1;
      continue;
    }

    kpi.activeTotal += 1;
    if (u.type === 'TECHNICIEN') kpi.techCount += 1;
    else if (u.type === 'OPERATEUR') kpi.opCount += 1;
    else if (u.type === 'RESPONSABLE') kpi.respCount += 1;

    const w = workloadByPersonId[u.id];
    if (w?.isOverloaded === true || w?.workloadLevel === 'SURCHARGE') {
      kpi.overloadedCount += 1;
    }
    const hasAccount = w?.hasAccount !== undefined ? w.hasAccount : Boolean(u.authAccount);
    if (!hasAccount) {
      kpi.noAccountCount += 1;
    }
  }

  const resolveZoneLabel = (zoneId: string): string => {
    const raw = String(zoneId ?? '').trim();
    if (!raw) return '—';
    const norm = raw.toUpperCase();
    if (norm === 'ALL') return 'ALL';
    const match = zoneByKey.get(norm);
    return match?.libelle || raw;
  };

  return {
    zoneByKey,
    resolveZoneLabel,
    kpi,
    existingIdsSet,
  };
}

// ============================================================================
// Équipements Généraux Directory Index
// ============================================================================

export interface EquipmentIndexMachineInput {
  id?: string;
  id_machine?: string;
  id_machine_registered?: string;
  code_machine?: string;
  asset_scope?: string;
  asset_class?: string;
  id_system_type?: string;
  id_general_system_type?: string;
  id_zone_default?: string;
  statut?: string;
  status?: string;
  archived?: boolean;
  is_active?: boolean;
  [key: string]: unknown;
}

export interface EquipmentIndexSystemTypeInput {
  id?: string;
  id_system_type?: string;
  code?: string;
  nom?: string;
  name?: string;
  [key: string]: unknown;
}

export interface EquipmentDirectoryIndex<
  TSystemType extends EquipmentIndexSystemTypeInput = EquipmentIndexSystemTypeInput,
  TZone extends ZoneIndexZoneInput = ZoneIndexZoneInput,
  TTech extends ZoneIndexTechnicianInput = ZoneIndexTechnicianInput
> {
  systemTypeById: Map<string, TSystemType>;
  zoneByKey: Map<string, TZone>;
  techById: Map<string, TTech>;
  equipmentCountBySystemType: Map<string, number>;
  equipmentCountByZone: Map<string, number>;
  machineCodeSet: Set<string>;
  machineIdSet: Set<string>;
  isDuplicateMachineCode: (code: string, excludeMachineId?: string) => boolean;
}

/**
 * Single-pass O(M + S + Z + T) index for EquipmentView & EquipmentModals.
 */
export function buildEquipmentDirectoryIndex<
  TMachine extends EquipmentIndexMachineInput,
  TSystemType extends EquipmentIndexSystemTypeInput,
  TZone extends ZoneIndexZoneInput,
  TTech extends ZoneIndexTechnicianInput
>(
  machines: readonly TMachine[],
  systemTypes: readonly TSystemType[],
  zones: readonly TZone[],
  technicians: readonly TTech[]
): EquipmentDirectoryIndex<TSystemType, TZone, TTech> {
  const systemTypeById = new Map<string, TSystemType>();
  for (const st of systemTypes || []) {
    const rawId = String(st?.id_system_type || st?.id || '').trim();
    if (!rawId) continue;
    systemTypeById.set(rawId, st);
    systemTypeById.set(rawId.toUpperCase(), st);
  }

  const zoneByKey = new Map<string, TZone>();
  for (const z of zones || []) {
    if (!z) continue;
    const normId = normalizeKey(z.id_zone || z.id);
    const normCode = normalizeKey(z.code_zone);
    if (normId) zoneByKey.set(normId, z);
    if (normCode && !zoneByKey.has(normCode)) zoneByKey.set(normCode, z);
  }

  const techById = new Map<string, TTech>();
  for (const tech of technicians || []) {
    if (!tech) continue;
    const primary = String(tech.id_technician || tech.id || '').trim();
    if (primary) {
      techById.set(primary, tech);
      techById.set(primary.toUpperCase(), tech);
    }
    const secondary = String(tech.id || '').trim();
    if (secondary && !techById.has(secondary)) {
      techById.set(secondary, tech);
    }
  }

  const equipmentCountBySystemType = new Map<string, number>();
  const equipmentCountByZone = new Map<string, number>();
  const machineCodeSet = new Set<string>();
  const machineIdSet = new Set<string>();
  const codeToMachineId = new Map<string, string>();

  for (const m of machines || []) {
    if (!m) continue;
    const normId = normalizeKey(m.id_machine || m.id_machine_registered || m.id);
    const normCode = normalizeKey(m.code_machine || m.id_machine_registered || m.id);
    if (normId) machineIdSet.add(normId);
    if (normCode) {
      machineCodeSet.add(normCode);
      if (normId) codeToMachineId.set(normCode, normId);
    }

    const isSystemGeneral =
      m.asset_scope === 'SYSTEM_GENERAL' ||
      m.asset_class === 'SYSTEM_GENERAL' ||
      Boolean(m.id_general_system_type);
    const isArchived =
      m.archived === true ||
      m.is_active === false ||
      normalizeKey(m.statut || m.status) === 'ARCHIVEE';

    if (isSystemGeneral && !isArchived) {
      const stKey = String(m.id_system_type || m.id_general_system_type || '').trim();
      if (stKey) {
        equipmentCountBySystemType.set(stKey, (equipmentCountBySystemType.get(stKey) || 0) + 1);
      }
      const zKey = normalizeKey(m.id_zone_default);
      if (zKey) {
        equipmentCountByZone.set(zKey, (equipmentCountByZone.get(zKey) || 0) + 1);
      }
    }
  }

  return {
    systemTypeById,
    zoneByKey,
    techById,
    equipmentCountBySystemType,
    equipmentCountByZone,
    machineCodeSet,
    machineIdSet,
    isDuplicateMachineCode: (code: string, excludeMachineId?: string) => {
      const norm = normalizeKey(code);
      if (!norm) return false;
      if (!machineCodeSet.has(norm)) return false;
      if (excludeMachineId && codeToMachineId.get(norm) === normalizeKey(excludeMachineId)) {
        return false;
      }
      return true;
    },
  };
}
