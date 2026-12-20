/**
 * Pure O(1) lookup index builders & header counter selectors for Maintenance Préventive.
 * Eliminates repeated O(T * M), O(Z * M), O(U * N), and O(P * S) scans in PreventiveView & TabMainView.
 */

export interface PreventiveMachineLike {
  id_machine_registered?: string | null;
  id?: string | number | null;
  code?: string | null;
  id_machine?: string | null;
  id_zone_default?: string | null;
  id_zone?: string | null;
  zone?: string | null;
  compteur_heures?: number | string | null;
  dernier_releve_compteur?: number | string | null;
  compteur_actuel?: number | string | null;
}

export interface PreventiveTaskCounterLike {
  id_machine?: string | null;
  composant?: string | null;
  etat?: string | null;
  validation_status?: string | null;
  type_declencheur?: string | null;
  compteur_seuil_intervalle?: number | string | null;
  compteur_prochain_declenchement?: number | string | null;
  compteur_dernier_declenchement?: number | string | null;
  compteur_actuel?: number | string | null;
  dernier_releve?: number | string | null;
}

export interface PreventiveExecutionCounterLike {
  validation_status?: string | null;
}

export interface PreventiveTechnicianLike {
  nom?: string | null;
  prenom?: string | null;
  nom_technicien?: string | null;
  name?: string | null;
  id_technician?: string | null;
  specialite?: string | null;
}

export interface PreventiveStockRefLike {
  ref?: string | null;
  reference?: string | null;
}

export interface PreventiveHeaderCounters {
  pendingValidationCount: number;
  needsClarificationCount: number;
  overdueCounterTasksCount: number;
}

/**
 * Normalizes a machine identifier to trimmed uppercase for case-insensitive O(1) lookups.
 */
export function normalizePreventiveMachineKey(value: string | number | null | undefined): string {
  return String(value ?? '').trim().toUpperCase();
}

/**
 * Builds an O(1) machine lookup map keyed by raw and normalized uppercase identifiers
 * (`id_machine_registered`, `id`, `code`, `id_machine`). Preserves first-match semantics.
 */
export function buildPreventiveMachineMap<T extends PreventiveMachineLike>(
  machines: ReadonlyArray<T> | null | undefined
): Map<string, T> {
  const map = new Map<string, T>();
  if (!Array.isArray(machines)) return map;

  for (const machine of machines) {
    if (!machine) continue;
    const candidates = [
      machine.id_machine_registered,
      machine.id,
      machine.code,
      machine.id_machine,
    ];
    for (const candidate of candidates) {
      if (candidate == null) continue;
      const raw = String(candidate).trim();
      if (!raw) continue;
      const upper = raw.toUpperCase();
      if (!map.has(upper)) {
        map.set(upper, machine);
        if (raw !== upper && !map.has(raw)) {
          map.set(raw, machine);
        }
      }
    }
  }
  return map;
}

/**
 * O(1) lookup for a registered machine by raw or normalized machine identifier.
 */
export function resolvePreventiveMachine<T extends PreventiveMachineLike>(
  machineMap: ReadonlyMap<string, T>,
  machineId: string | number | null | undefined
): T | undefined {
  const upper = normalizePreventiveMachineKey(machineId);
  if (!upper) return undefined;
  return machineMap.get(upper);
}

/**
 * Single-pass O(M) count of machines per zone key (`id_zone_default || id_zone || zone`).
 * Replaces repeated `machines.filter(...)` inside `zoneOptions` mapping.
 */
export function buildZoneMachineCountMap<T extends PreventiveMachineLike>(
  machines: ReadonlyArray<T> | null | undefined
): Map<string, number> {
  const counts = new Map<string, number>();
  if (!Array.isArray(machines)) return counts;

  for (const machine of machines) {
    if (!machine) continue;
    const zone = machine.id_zone_default || machine.id_zone || machine.zone;
    if (typeof zone === 'string' && zone.trim()) {
      const trimmed = zone.trim();
      counts.set(trimmed, (counts.get(trimmed) || 0) + 1);
    }
  }
  return counts;
}

/**
 * Resolves the canonical technician display name matching TabMainView's dropdown labels.
 */
export function formatPreventiveTechnicianDisplayName(
  tech: PreventiveTechnicianLike | string | null | undefined
): string {
  if (!tech) return '';
  if (typeof tech === 'string') return tech.trim();
  if (tech.nom) {
    return `${tech.nom} ${tech.prenom || ''}`.trim();
  }
  return String(tech.nom_technicien || tech.name || tech.id_technician || '').trim();
}

/**
 * Single-pass O(N) technician lookup map keyed by canonical display name.
 * Replaces repeated `technicians.find(...)` inside `techOptions` mapping.
 */
export function buildTechnicianByDisplayNameMap<T extends PreventiveTechnicianLike | string>(
  technicians: ReadonlyArray<T> | null | undefined
): Map<string, T> {
  const map = new Map<string, T>();
  if (!Array.isArray(technicians)) return map;

  for (const tech of technicians) {
    const displayName = formatPreventiveTechnicianDisplayName(tech);
    if (displayName && !map.has(displayName)) {
      map.set(displayName, tech);
    }
  }
  return map;
}

/**
 * Single-pass O(S) stock lookup map keyed by trimmed lowercase reference (`ref` / `reference`).
 * Replaces repeated `availableInventory.find(...)` when prefilling recommended PDR items.
 */
export function buildStockByLowerRefMap<T extends PreventiveStockRefLike>(
  inventory: ReadonlyArray<T> | null | undefined
): Map<string, T> {
  const map = new Map<string, T>();
  if (!Array.isArray(inventory)) return map;

  for (const item of inventory) {
    if (!item) continue;
    const key = String(item.ref || item.reference || '').trim().toLowerCase();
    if (key && !map.has(key)) {
      map.set(key, item);
    }
  }
  return map;
}

/**
 * Single-pass O(T) index of normalized lowercase component names per normalized machine ID.
 * Enables O(1) machine bucket lookup for anti-recurrence duplicate detection.
 */
export function buildMachineTaskComponentIndex(
  tasks: ReadonlyArray<PreventiveTaskCounterLike> | null | undefined
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  if (!Array.isArray(tasks)) return index;

  for (const task of tasks) {
    if (!task) continue;
    const machKey = normalizePreventiveMachineKey(task.id_machine);
    if (!machKey) continue;
    const compNorm = String(task.composant || '').trim().toLowerCase();
    let bucket = index.get(machKey);
    if (!bucket) {
      bucket = [];
      index.set(machKey, bucket);
    }
    bucket.push(compNorm);
  }
  return index;
}

/**
 * Checks whether a preventive routine already covers a given machine & anomaly token
 * using the prebuilt machine-component bucket map.
 */
export function hasExistingRoutineForAnomaly(
  machineComponentIndex: ReadonlyMap<string, string[]>,
  machineLabel: string,
  composantName: string,
  anomalyClean: string
): boolean {
  const bucket = machineComponentIndex.get(normalizePreventiveMachineKey(machineLabel));
  if (!bucket || bucket.length === 0) return false;
  const targetComp = composantName.trim().toLowerCase();
  const targetAnom = anomalyClean.trim().toLowerCase();
  for (const compNorm of bucket) {
    if (compNorm === targetComp || (targetAnom && compNorm.includes(targetAnom))) {
      return true;
    }
  }
  return false;
}

/**
 * Single-pass O(T + E) computation of PreventiveView header badge counters:
 * - `pendingValidationCount`: executions awaiting Maker-Checker supervisor approval
 * - `needsClarificationCount`: tasks returned to technician for clarification
 * - `overdueCounterTasksCount`: meter/hybrid tasks whose current machine counter reached threshold
 */
export function computePreventiveHeaderCounters<TMachine extends PreventiveMachineLike>(params: {
  tasks: ReadonlyArray<PreventiveTaskCounterLike> | null | undefined;
  executions: ReadonlyArray<PreventiveExecutionCounterLike> | null | undefined;
  machineMap: ReadonlyMap<string, TMachine>;
}): PreventiveHeaderCounters {
  const { tasks, executions, machineMap } = params;

  let pendingValidationCount = 0;
  if (Array.isArray(executions)) {
    for (const ex of executions) {
      if (ex?.validation_status === 'PENDING_VALIDATION') {
        pendingValidationCount += 1;
      }
    }
  }

  let needsClarificationCount = 0;
  let overdueCounterTasksCount = 0;

  if (Array.isArray(tasks)) {
    for (const task of tasks) {
      if (!task) continue;

      if (task.validation_status === 'NEEDS_CLARIFICATION' || task.etat === 'À clarifier') {
        needsClarificationCount += 1;
      }

      const isCounter =
        task.type_declencheur === 'COMPTEUR' ||
        task.type_declencheur === 'HYBRIDE' ||
        Number(task.compteur_seuil_intervalle) > 0;

      if (!isCounter || task.etat === 'En attente validation' || task.etat === 'À clarifier') {
        continue;
      }

      const machObj = resolvePreventiveMachine(machineMap, task.id_machine);
      const curr = Number(
        machObj?.compteur_heures ??
          machObj?.dernier_releve_compteur ??
          task.compteur_actuel ??
          task.dernier_releve ??
          0
      );
      const target = Number(
        task.compteur_prochain_declenchement ||
          Number(task.compteur_dernier_declenchement || 0) +
            Number(task.compteur_seuil_intervalle || 0)
      );

      if (target > 0 && curr >= target) {
        overdueCounterTasksCount += 1;
      }
    }
  }

  return {
    pendingValidationCount,
    needsClarificationCount,
    overdueCounterTasksCount,
  };
}
