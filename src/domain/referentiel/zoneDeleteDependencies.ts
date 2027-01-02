/**
 * Single Source of Truth for Zone Referential Integrity before deletion (`G1-04` / `G1-L1`).
 *
 * Consumed by BOTH `handleDeleteZone` (`useAppComplexHandlers.ts`) and `ZonesView.tsx`
 * so the UI confirmation modal and the handler guard scan the exact same 10 canonical
 * collections with identical multi-token normalization and message formatting.
 */

export const ZONE_DEPENDENCY_KEYS = [
  'machines',
  'technicians',
  'operations',
  'warehouseItems',
  'correctiveInterventions',
  'preventiveTasks',
  'preventiveExecutions',
  'mouvements',
  'sortieDemands',
  'machineElementsLedger',
] as const;

export type ZoneDependencyKey = (typeof ZONE_DEPENDENCY_KEYS)[number];

export interface ZoneDependencyItem {
  key: ZoneDependencyKey;
  count: number;
  label: string;
}

export interface ZoneLike {
  id_zone?: unknown;
  code_zone?: unknown;
  code?: unknown;
  [key: string]: unknown;
}

export interface ZoneDeleteDependencySnapshots {
  zones?: readonly ZoneLike[] | null;
  machines?: readonly Record<string, unknown>[] | null;
  technicians?: readonly Record<string, unknown>[] | null;
  operations?: readonly Record<string, unknown>[] | null;
  warehouseItems?: readonly Record<string, unknown>[] | null;
  correctiveInterventions?: readonly Record<string, unknown>[] | null;
  preventiveTasks?: readonly Record<string, unknown>[] | null;
  preventiveExecutions?: readonly Record<string, unknown>[] | null;
  mouvements?: readonly Record<string, unknown>[] | null;
  sortieDemands?: readonly Record<string, unknown>[] | null;
  machineElementsLedger?: readonly Record<string, unknown>[] | null;
}

export interface ZoneDeleteDependencyReport {
  zoneId: string;
  zIdNorm: string;
  zCodeNorm: string;
  counts: Record<ZoneDependencyKey, number>;
  items: ZoneDependencyItem[];
  totalCount: number;
  isBlocked: boolean;
  summaryMessage: string;
}

const DEPENDENCY_LABELS: Record<ZoneDependencyKey, (count: number) => string> = {
  machines: (n) => `${n} machine(s)`,
  technicians: (n) => `${n} technicien(s)`,
  operations: (n) => `${n} opérateur(s)/responsable(s)`,
  warehouseItems: (n) => `${n} article(s) entrepôt`,
  correctiveInterventions: (n) => `${n} BT correctif(s)`,
  preventiveTasks: (n) => `${n} tâche(s) PM`,
  preventiveExecutions: (n) => `${n} exécution(s) PM`,
  mouvements: (n) => `${n} mouvement(s)`,
  sortieDemands: (n) => `${n} demande(s) de sortie`,
  machineElementsLedger: (n) => `${n} élément(s) BOM`,
};

function toSafeArray<T>(input: readonly T[] | null | undefined): readonly T[] {
  return Array.isArray(input) ? input : [];
}

/**
 * Pure, deterministic scan of all 10 canonical collections referencing a zone.
 * Multi-token comma-separated zone values (e.g. "Z-01, Z-02") are matched safely;
 * wildcard `"ALL"` is never treated as a concrete zone reference.
 */
export function collectZoneDeleteDependencies(
  zoneOrId: string | ZoneLike | null | undefined,
  snapshots: ZoneDeleteDependencySnapshots
): ZoneDeleteDependencyReport {
  const zonesList = toSafeArray(snapshots.zones);

  let targetZone: ZoneLike | undefined;
  let rawId = '';

  if (zoneOrId && typeof zoneOrId === 'object') {
    targetZone = zoneOrId;
    rawId = String(zoneOrId.id_zone ?? zoneOrId.code_zone ?? zoneOrId.code ?? '').trim();
  } else {
    rawId = String(zoneOrId ?? '').trim();
    const rawIdUpper = rawId.toUpperCase();
    targetZone = zonesList.find((z) => {
      const idNorm = String(z?.id_zone ?? '').trim().toUpperCase();
      const codeNorm = String(z?.code_zone ?? z?.code ?? '').trim().toUpperCase();
      return Boolean(rawIdUpper && (idNorm === rawIdUpper || codeNorm === rawIdUpper));
    });
  }

  const resolvedId = String(
    targetZone?.id_zone ?? targetZone?.code_zone ?? targetZone?.code ?? rawId ?? ''
  ).trim();
  const zIdNorm = String(targetZone?.id_zone ?? rawId ?? '').trim().toUpperCase();
  const zCodeNorm = String(targetZone?.code_zone ?? targetZone?.code ?? rawId ?? '')
    .trim()
    .toUpperCase();

  const matchesZoneToken = (val: unknown): boolean => {
    const v = String(val ?? '').trim().toUpperCase();
    if (!v || v === 'ALL') return false;
    return Boolean((zIdNorm && v === zIdNorm) || (zCodeNorm && v === zCodeNorm));
  };

  const matchesZone = (val: unknown): boolean => {
    const raw = String(val ?? '').trim();
    if (!raw) return false;
    return raw.split(',').some((token) => matchesZoneToken(token));
  };

  const counts: Record<ZoneDependencyKey, number> = {
    machines: toSafeArray(snapshots.machines).filter(
      (m) => matchesZone(m?.id_zone_default) || matchesZone(m?.id_zone) || matchesZone(m?.zone)
    ).length,
    technicians: toSafeArray(snapshots.technicians).filter(
      (t) => matchesZone(t?.id_zone) || matchesZone(t?.zone)
    ).length,
    operations: toSafeArray(snapshots.operations).filter(
      (o) =>
        matchesZone(o?.id_zone) ||
        matchesZone(o?.zone) ||
        (Array.isArray(o?.zones) && o.zones.some((zId: unknown) => matchesZone(zId)))
    ).length,
    warehouseItems: toSafeArray(snapshots.warehouseItems).filter(
      (w) => matchesZone(w?.id_zone_default) || matchesZone(w?.id_zone) || matchesZone(w?.zone)
    ).length,
    correctiveInterventions: toSafeArray(snapshots.correctiveInterventions).filter(
      (ci) => matchesZone(ci?.id_zone) || matchesZone(ci?.zone)
    ).length,
    preventiveTasks: toSafeArray(snapshots.preventiveTasks).filter(
      (pt) => matchesZone(pt?.id_zone) || matchesZone(pt?.zone)
    ).length,
    preventiveExecutions: toSafeArray(snapshots.preventiveExecutions).filter(
      (ex) => matchesZone(ex?.id_zone) || matchesZone(ex?.zone)
    ).length,
    mouvements: toSafeArray(snapshots.mouvements).filter(
      (m) => matchesZone(m?.id_zone) || matchesZone(m?.zone)
    ).length,
    sortieDemands: toSafeArray(snapshots.sortieDemands).filter(
      (sd) => matchesZone(sd?.id_zone) || matchesZone(sd?.zone)
    ).length,
    machineElementsLedger: toSafeArray(snapshots.machineElementsLedger).filter(
      (el) => matchesZone(el?.id_zone) || matchesZone(el?.zone)
    ).length,
  };

  const items: ZoneDependencyItem[] = [];
  let totalCount = 0;

  for (const key of ZONE_DEPENDENCY_KEYS) {
    const count = counts[key];
    if (count > 0) {
      totalCount += count;
      items.push({
        key,
        count,
        label: DEPENDENCY_LABELS[key](count),
      });
    }
  }

  const isBlocked = items.length > 0;
  const summaryMessage = isBlocked
    ? `Suppression refusée : la zone ${resolvedId} est référencée par ${items
        .map((item) => item.label)
        .join(', ')}. Réaffectez ou détachez ces enregistrements d'abord.`
    : '';

  return {
    zoneId: resolvedId,
    zIdNorm,
    zCodeNorm,
    counts,
    items,
    totalCount,
    isBlocked,
    summaryMessage,
  };
}
