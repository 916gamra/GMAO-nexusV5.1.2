/**
 * Pure O(1) lookup indices and single-pass aggregators for Maintenance Corrective.
 * Zero React/DOM dependencies — deterministic and unit-testable.
 */

export interface CorrectiveTechnicianLike {
  id?: string | number;
  id_technician?: string | number;
  matricule?: string;
  nom?: string;
  name?: string;
  id_zone?: string;
  specialite?: string;
  role?: string;
  statut?: string;
  status?: string;
  is_active?: boolean;
  actif?: boolean;
  total?: number;
  [key: string]: unknown;
}

export interface CorrectiveStockLike {
  id?: string | number;
  ref?: string;
  code_article?: string;
  designation?: string;
  nom?: string;
  stockActuel?: number;
  stock_actuel?: number;
  quantite?: number;
  [key: string]: unknown;
}

export interface CorrectiveMachineLike {
  id?: string | number;
  id_machine_registered?: string;
  code?: string;
  id_zone_default?: string;
  id_zone?: string;
  zone?: string;
  [key: string]: unknown;
}

export interface CorrectiveInterventionLike {
  id?: string | number;
  num_bt?: string;
  statut?: string;
  validation_status?: string;
  intervenant?: string;
  technicien_matricule?: string;
  code_machine?: string;
  pdr?: string;
  pdr_ref?: string;
  pdr_designation?: string;
  [key: string]: unknown;
}

export interface TechnicianLookupIndex<T extends CorrectiveTechnicianLike = CorrectiveTechnicianLike> {
  readonly byId: Map<string, T>;
  readonly byName: Map<string, T>;
  resolve(matriculeOrId?: unknown, fallbackName?: unknown): T | undefined;
  resolveDisplayName(
    item: Pick<CorrectiveInterventionLike, 'technicien_matricule' | 'intervenant'>,
    fallbackLabel?: string
  ): string;
}

export interface ResolvedIntervenantRecord {
  id: string | number;
  id_technician: string | number;
  nom: string;
  name: string;
  id_zone: string;
  specialite: string;
  role: string;
  total: number;
  [key: string]: unknown;
}

export interface CorrectiveTabBadges {
  pendingDiCount: number;
  inProgressBtCount: number;
  pendingValidationCount: number;
  needsClarificationCount: number;
  closedCount: number;
}

export function normalizeLookupKey(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim().toUpperCase();
}

export function isTechnicianArchived(tech: CorrectiveTechnicianLike | null | undefined): boolean {
  if (!tech || typeof tech !== 'object') return false;
  if (tech.is_active === false || tech.actif === false) return true;
  const statut = normalizeLookupKey(tech.statut ?? tech.status);
  return statut.startsWith('ARCHIV');
}

export function buildTechnicianLookupIndex<T extends CorrectiveTechnicianLike>(
  technicians: readonly T[] | null | undefined
): TechnicianLookupIndex<T> {
  const byId = new Map<string, T>();
  const byName = new Map<string, T>();

  if (Array.isArray(technicians)) {
    for (const tech of technicians) {
      if (!tech || typeof tech !== 'object') continue;
      const idKeys = [tech.id_technician, tech.id, tech.matricule];
      for (const rawKey of idKeys) {
        const key = normalizeLookupKey(rawKey);
        if (key && !byId.has(key)) {
          byId.set(key, tech);
        }
      }
      const nameKeys = [tech.nom, tech.name];
      for (const rawName of nameKeys) {
        const key = normalizeLookupKey(rawName);
        if (key && !byName.has(key)) {
          byName.set(key, tech);
        }
      }
    }
  }

  const resolve = (matriculeOrId?: unknown, fallbackName?: unknown): T | undefined => {
    const idKey = normalizeLookupKey(matriculeOrId);
    if (idKey) {
      const matched = byId.get(idKey);
      if (matched) return matched;
    }
    const nameKey = normalizeLookupKey(fallbackName);
    if (nameKey) {
      return byName.get(nameKey);
    }
    return undefined;
  };

  const resolveDisplayName = (
    item: Pick<CorrectiveInterventionLike, 'technicien_matricule' | 'intervenant'>,
    fallbackLabel = 'Non assigné'
  ): string => {
    if (item?.technicien_matricule) {
      const matched = byId.get(normalizeLookupKey(item.technicien_matricule));
      const matchedName = String(matched?.nom || matched?.name || '').trim();
      if (matchedName) return matchedName;
    }
    const rawIntervenant = String(item?.intervenant || '').trim();
    return rawIntervenant || fallbackLabel;
  };

  return { byId, byName, resolve, resolveDisplayName };
}

export function buildStockLookupIndex<T extends CorrectiveStockLike>(
  stockItems: readonly T[] | null | undefined
): Map<string, T> {
  const map = new Map<string, T>();
  if (!Array.isArray(stockItems)) return map;

  for (const item of stockItems) {
    if (!item || typeof item !== 'object') continue;
    const refKey = normalizeLookupKey(item.ref);
    if (refKey && !map.has(refKey)) {
      map.set(refKey, item);
    }
    const codeKey = normalizeLookupKey(item.code_article);
    if (codeKey && !map.has(codeKey)) {
      map.set(codeKey, item);
    }
  }
  return map;
}

export function resolveStockItemByRef<T extends CorrectiveStockLike>(
  stockIndex: ReadonlyMap<string, T>,
  ref: unknown
): T | undefined {
  const key = normalizeLookupKey(ref);
  if (!key) return undefined;
  return stockIndex.get(key);
}

export function buildMachineLookupIndex<T extends CorrectiveMachineLike>(
  machines: readonly T[] | null | undefined
): Map<string, T> {
  const map = new Map<string, T>();
  if (!Array.isArray(machines)) return map;

  for (const machine of machines) {
    if (!machine || typeof machine !== 'object') continue;
    const keys = [machine.id_machine_registered, machine.code, machine.id];
    for (const rawKey of keys) {
      const key = normalizeLookupKey(rawKey);
      if (key && !map.has(key)) {
        map.set(key, machine);
      }
    }
  }
  return map;
}

/**
 * Resolves active intervenants and computes their intervention counts without
 * O(T × I) repeated full scans. Pre-aggregates interventions by normalized
 * intervenant string (O(I)), then sums matching buckets per technician (O(T × U)
 * where U = unique intervenant strings in history, typically << I).
 */
export function resolveActiveIntervenantsWithCounts<T extends CorrectiveTechnicianLike>(
  technicians: readonly T[] | null | undefined,
  intervenants: readonly CorrectiveTechnicianLike[] | null | undefined,
  interventions: readonly CorrectiveInterventionLike[] | null | undefined,
  options?: { preserveExistingTotal?: boolean }
): ResolvedIntervenantRecord[] {
  const rawList: readonly CorrectiveTechnicianLike[] =
    Array.isArray(technicians) && technicians.length > 0
      ? technicians
      : Array.isArray(intervenants) && intervenants.length > 0
      ? intervenants
      : [];

  const activeList = rawList.filter((tech) => !isTechnicianArchived(tech));
  if (activeList.length === 0) return [];

  // Pre-aggregate intervention counts by normalized lowercase intervenant string (O(I))
  const btCountsByName = new Map<string, number>();
  if (Array.isArray(interventions)) {
    for (const bt of interventions) {
      const btTech = String(bt?.intervenant || '').trim().toLowerCase();
      if (!btTech) continue;
      btCountsByName.set(btTech, (btCountsByName.get(btTech) || 0) + 1);
    }
  }
  const uniqueBtEntries = Array.from(btCountsByName.entries());
  const preserveExistingTotal = Boolean(options?.preserveExistingTotal);

  return activeList.map((tech) => {
    const displayName = String(tech.nom || tech.name || '').trim();
    const techName = displayName.toLowerCase();

    let count = 0;
    if (preserveExistingTotal && typeof tech.total === 'number') {
      count = tech.total;
    } else if (techName) {
      for (let i = 0; i < uniqueBtEntries.length; i++) {
        const [btTech, bucketCount] = uniqueBtEntries[i];
        if (btTech === techName || btTech.includes(techName) || techName.includes(btTech)) {
          count += bucketCount;
        }
      }
    }

    const resolvedId = tech.id_technician || tech.id || `TECH-${displayName || 'UNKNOWN'}`;
    const safeName = displayName || 'Technicien';

    return {
      ...tech,
      id: resolvedId,
      id_technician: resolvedId,
      nom: safeName,
      name: safeName,
      id_zone: String(tech.id_zone || 'Toutes zones'),
      specialite: String(tech.specialite || 'Maintenance & Dépannage'),
      role: String(tech.role || 'Technicien Correctif'),
      total: count,
    };
  });
}

/**
 * Single-pass O(N) computation of all 5 CorrectiveView sub-tab & header badges.
 */
export function computeCorrectiveTabBadges(
  interventions: readonly CorrectiveInterventionLike[] | null | undefined
): CorrectiveTabBadges {
  let pendingDiCount = 0;
  let inProgressBtCount = 0;
  let pendingValidationCount = 0;
  let needsClarificationCount = 0;
  let closedCount = 0;

  if (!Array.isArray(interventions)) {
    return {
      pendingDiCount,
      inProgressBtCount,
      pendingValidationCount,
      needsClarificationCount,
      closedCount,
    };
  }

  for (let i = 0; i < interventions.length; i++) {
    const item = interventions[i];
    if (!item) continue;
    const statut = item.statut;
    const valStatus = item.validation_status;

    if (statut === 'DEMANDE' || statut === 'DEMANDE_CREEE') {
      pendingDiCount += 1;
    }
    if (
      item.num_bt &&
      (statut === 'EN_COURS' || statut === 'BT_PLANIFIE' || statut === 'EN_ATTENTE_PDR')
    ) {
      inProgressBtCount += 1;
    }
    if (statut === 'CLOTURE') {
      closedCount += 1;
    } else {
      if (valStatus === 'PENDING_VALIDATION') {
        pendingValidationCount += 1;
      } else if (valStatus === 'NEEDS_CLARIFICATION' || valStatus === 'REJECTED') {
        needsClarificationCount += 1;
      }
    }
  }

  return {
    pendingDiCount,
    inProgressBtCount,
    pendingValidationCount,
    needsClarificationCount,
    closedCount,
  };
}
