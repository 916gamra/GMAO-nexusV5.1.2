/**
 * Pure O(1) lookup index builders & selectors for Group Stock PDR views.
 * Eliminates O(n^2) repeated `.filter()` / `.find()` / `.some()` scans
 * across TypeView, DesignationView, PdrGroupView, and SortieRapideView.
 */

export interface TypeLinkedRecord {
  id_type?: string | null;
  type?: string | null;
}

export interface StockIndexableRecord {
  ref?: string | null;
  designation?: string | null;
}

export interface MovementOrderLike {
  id?: string | number | null;
  type?: string | null;
  action_id?: string | null;
  statut?: string | null;
  ref?: string | null;
  num_commande?: string | null;
  code_bon?: string | null;
  fulfilled_order_id?: string | number | null;
  returned_repair_id?: string | number | null;
}

/**
 * Builds an O(1) count map keyed by normalized lowercase type identifier.
 * Each record increments both its `id_type` and `type` keys (deduplicated per record).
 */
export function buildTypeRelationCountMap<T extends TypeLinkedRecord>(
  records: ReadonlyArray<T>
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const record of records) {
    if (!record) continue;
    const idTypeKey = String(record.id_type || '').trim().toLowerCase();
    const typeKey = String(record.type || '').trim().toLowerCase();
    if (idTypeKey) {
      counts.set(idTypeKey, (counts.get(idTypeKey) || 0) + 1);
    }
    if (typeKey && typeKey !== idTypeKey) {
      counts.set(typeKey, (counts.get(typeKey) || 0) + 1);
    }
  }
  return counts;
}

/**
 * O(1) lookup of count for a type key (`id_type` or `type` / `libelle`).
 */
export function getTypeRelationCount(
  countMap: ReadonlyMap<string, number>,
  typeValue: string | null | undefined
): number {
  const key = String(typeValue || '').trim().toLowerCase();
  if (!key) return 0;
  return countMap.get(key) || 0;
}

export interface StockLookupIndex<T extends StockIndexableRecord> {
  byRef: Map<string, T>;
  byDesignation: Map<string, T>;
}

/**
 * Builds dual O(1) lookup maps (`byRef` + `byDesignation`) in a single O(n) pass.
 * Preserves first-match semantics of `Array.prototype.find`.
 */
export function buildStockLookupIndex<T extends StockIndexableRecord>(
  stockItems: ReadonlyArray<T>
): StockLookupIndex<T> {
  const byRef = new Map<string, T>();
  const byDesignation = new Map<string, T>();
  for (const item of stockItems) {
    if (!item) continue;
    const refKey = String(item.ref || '').trim().toLowerCase();
    if (refKey && !byRef.has(refKey)) {
      byRef.set(refKey, item);
    }
    const desigKey = String(item.designation || '').trim().toLowerCase();
    if (desigKey && !byDesignation.has(desigKey)) {
      byDesignation.set(desigKey, item);
    }
  }
  return { byRef, byDesignation };
}

/**
 * O(1) stock match by ref (preferred) with fallback to designation.
 */
export function findStockInIndex<T extends StockIndexableRecord>(
  index: StockLookupIndex<T>,
  refKey: string | null | undefined,
  desigKey?: string | null | undefined
): T | undefined {
  const normRef = String(refKey || '').trim().toLowerCase();
  if (normRef) {
    const refHit = index.byRef.get(normRef);
    if (refHit) return refHit;
  }
  const normDesig = String(desigKey || '').trim().toLowerCase();
  if (normDesig) {
    return index.byDesignation.get(normDesig);
  }
  return undefined;
}

/**
 * Builds an O(1) map keyed by trimmed uppercase `ref` (preserves first-match semantics).
 */
export function buildUppercaseRefMap<T extends { ref?: string | null }>(
  items: ReadonlyArray<T>
): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!item) continue;
    const key = String(item.ref || '').trim().toUpperCase();
    if (key && !map.has(key)) {
      map.set(key, item);
    }
  }
  return map;
}

const CLOSED_ORDER_STATUSES = new Set([
  'LIVRE',
  'LIVRÉ',
  'RECU',
  'REÇU',
  'CLOTURE',
  'CLÔTURÉ',
  'ANNULE',
  'ANNULÉ',
]);

const CLOSED_REPAIR_STATUSES = new Set([
  'RETOURNE OK',
  'RETOURNÉ OK',
  'RETOURNE',
  'RETOURNÉ',
  'CLOTURE',
  'CLÔTURÉ',
  'LIVRE',
  'LIVRÉ',
  'ANNULE',
  'ANNULÉ',
]);

function addIdToCompositeMap(
  map: Map<string, Set<string>>,
  compositeKey: string,
  recordId: string
): void {
  let set = map.get(compositeKey);
  if (!set) {
    set = new Set<string>();
    map.set(compositeKey, set);
  }
  set.add(recordId);
}

function hasOtherRecordInSet(
  set: Set<string> | undefined,
  selfId: string
): boolean {
  if (!set || set.size === 0) return false;
  if (set.size > 1) return true;
  return !set.has(selfId);
}

/**
 * O(M) single-pass selector for active pending replenishment orders (`COMMANDE`),
 * excluding closed orders and those already fulfilled by a reception movement.
 */
export function selectPendingOrders<T extends MovementOrderLike>(
  mouvements: ReadonlyArray<T>
): T[] {
  const fulfilledByOrderId = new Map<string, Set<string>>();
  const receptionByCodeRef = new Map<string, Set<string>>();

  for (let i = 0; i < mouvements.length; i++) {
    const other = mouvements[i];
    if (!other) continue;
    const isReception =
      other.type === 'Entrée Externe' ||
      other.type === 'Bon de Réception' ||
      other.action_id === 'REAPPRO';
    if (!isReception) continue;

    const otherId = other.id != null ? String(other.id) : `__idx_${i}`;
    if (other.fulfilled_order_id != null && String(other.fulfilled_order_id).trim()) {
      addIdToCompositeMap(fulfilledByOrderId, String(other.fulfilled_order_id), otherId);
    }
    const otherCodeNorm = String(other.num_commande || '').trim().toUpperCase();
    const otherRefNorm = String(other.ref || '').trim().toUpperCase();
    if (otherCodeNorm) {
      addIdToCompositeMap(receptionByCodeRef, `${otherCodeNorm}\u0000${otherRefNorm}`, otherId);
    }
  }

  const pending: T[] = [];
  for (let i = 0; i < mouvements.length; i++) {
    const m = mouvements[i];
    if (!m) continue;
    if (m.type !== 'COMMANDE' && m.action_id !== 'COMMANDE_STOCK') continue;

    const statusNorm = String(m.statut || '').trim().toUpperCase();
    if (CLOSED_ORDER_STATUSES.has(statusNorm)) continue;

    const selfId = m.id != null ? String(m.id) : `__idx_${i}`;
    if (m.id != null && hasOtherRecordInSet(fulfilledByOrderId.get(String(m.id)), selfId)) {
      continue;
    }

    const orderCodeNorm = String(m.num_commande || m.code_bon || '').trim().toUpperCase();
    const orderRefNorm = String(m.ref || '').trim().toUpperCase();
    if (
      orderCodeNorm &&
      hasOtherRecordInSet(receptionByCodeRef.get(`${orderCodeNorm}\u0000${orderRefNorm}`), selfId)
    ) {
      continue;
    }

    pending.push(m);
  }
  return pending;
}

/**
 * O(M) single-pass selector for active external repair movements (`Sortie Externe` / `Bon de Sortie`),
 * excluding closed or already-returned repairs.
 */
export function selectActiveExternalRepairs<T extends MovementOrderLike>(
  mouvements: ReadonlyArray<T>
): T[] {
  const returnedByRepairId = new Map<string, Set<string>>();
  const returnByCodeRef = new Map<string, Set<string>>();

  for (let i = 0; i < mouvements.length; i++) {
    const other = mouvements[i];
    if (!other) continue;
    const isReturnIn =
      String(other.type || '').includes('Entrée') &&
      (other.action_id === 'RETOUR' ||
        other.action_id === 'RETOUR_REPARATION' ||
        Boolean(other.returned_repair_id));
    if (!isReturnIn) continue;

    const otherId = other.id != null ? String(other.id) : `__idx_${i}`;
    if (other.returned_repair_id != null && String(other.returned_repair_id).trim()) {
      addIdToCompositeMap(returnedByRepairId, String(other.returned_repair_id), otherId);
    }
    const otherCodeNorm = String(other.num_commande || '').trim().toUpperCase();
    const otherRefNorm = String(other.ref || '').trim().toUpperCase();
    if (otherCodeNorm) {
      addIdToCompositeMap(returnByCodeRef, `${otherCodeNorm}\u0000${otherRefNorm}`, otherId);
    }
  }

  const active: T[] = [];
  for (let i = 0; i < mouvements.length; i++) {
    const m = mouvements[i];
    if (!m) continue;
    const isExternalOut =
      m.type === 'Bon de Sortie' ||
      m.type === 'Sortie Externe' ||
      m.action_id === 'REPARATION_EXTERNE' ||
      m.action_id === 'ETALONNAGE_CONTROLE' ||
      m.action_id === 'GARANTIE_ECHANGE' ||
      m.action_id === 'SOUS_TRAITANCE';
    if (!isExternalOut) continue;

    const statusNorm = String(m.statut || '').trim().toUpperCase();
    if (CLOSED_REPAIR_STATUSES.has(statusNorm)) continue;

    const selfId = m.id != null ? String(m.id) : `__idx_${i}`;
    if (m.id != null && hasOtherRecordInSet(returnedByRepairId.get(String(m.id)), selfId)) {
      continue;
    }

    const repairBonNorm = String(m.code_bon || '').trim().toUpperCase();
    const repairRefNorm = String(m.ref || '').trim().toUpperCase();
    if (
      repairBonNorm &&
      hasOtherRecordInSet(returnByCodeRef.get(`${repairBonNorm}\u0000${repairRefNorm}`), selfId)
    ) {
      continue;
    }

    active.push(m);
  }
  return active;
}
