/**
 * Preventive Maintenance Job Kitting & 7-Day Lookahead Service (GMAO / EAM)
 *
 * Pure application service (strict TypeScript, zero UI dependencies):
 * - STRICT STOCK MATH INVARIANT (AGENTS.md §1.3):
 *   NEVER mutates `rawStock` or `IncrementalStockIndex`!
 *   Reads physical `stockActuel` strictly via `StockCalculationService.calculateStockActuel`
 *   and subtracts active soft-reservations via `computeReservedStockMap`.
 * - Inspects upcoming scheduled PM tasks across a configurable lookahead window (default: 7 days,
 *   supporting both YYYY-MM-DD due dates and S1..S52 week slots).
 * - Creates virtual Soft-Allocations linked to each PM work order (OT) and evaluates per-task
 *   kit readiness (`KIT_READY` | `KIT_SHORTAGE` | `NO_PARTS_REQUIRED`).
 * - Generates a clean replenishment purchase-order draft (`statut: 'BROUILLON'`) containing
 *   strictly the missing deficit quantities, ready for `handleCreateReplenishmentOrder`.
 */

import { StockCalculationService } from '../../../domain/pdr/services/StockCalculationService';
import {
  computeReservedStockMap,
  type ReconciliationCorrectiveBt,
  type ReconciliationPreventiveExec,
  type ReconciliationSortieDemand,
} from '../../../core/security/validationReconciliation';
import type { IMouvement, IStockItem } from '../../../types/domain';
import type { IReplenishmentOrder, IReplenishmentOrderItem } from '../../../types/replenishment';
import type { IPreventiveGuideCatalogItem, PreventiveTaskItem } from '../../../types/store';

export type PmKitReadinessStatus = 'KIT_READY' | 'KIT_SHORTAGE' | 'NO_PARTS_REQUIRED';

export interface PmKitPartRequirement {
  ref: string;
  designation: string;
  requiredQty: number;
  unit: string;
  unitPrice: number;
}

export interface PmSoftAllocation {
  taskId: string;
  taskCode: string;
  machineCode: string;
  dueDateYmd: string;
  ref: string;
  designation: string;
  requiredQty: number;
  softAllocatedQty: number;
  shortageQty: number;
}

export interface PmTaskKittingSummary {
  taskId: string;
  taskCode: string;
  machineCode: string;
  composant: string;
  dueDateYmd: string;
  daysUntilDue: number;
  status: PmKitReadinessStatus;
  badgeLabel: 'KIT_READY' | 'KIT_SHORTAGE' | 'SANS_PDR';
  requiredPartsCount: number;
  totalRequiredUnits: number;
  missingRefs: string[];
  allocations: PmSoftAllocation[];
}

export interface PmKittingPartAggregate {
  ref: string;
  designation: string;
  unit: string;
  unitPrice: number;
  fournisseur: string;
  totalRequiredQty: number;
  stockActuel: number;
  seuilAlerte: number;
  alreadyReservedQty: number;
  availableBeforeKitting: number;
  softAllocatedQty: number;
  shortageQty: number;
  openPoQty: number;
  netDeficitToOrder: number;
  impactedTaskCodes: string[];
}

export interface PmKittingLookaheadReport {
  referenceDateYmd: string;
  horizonEndYmd: string;
  lookaheadDays: number;
  totalScheduledTasks: number;
  kitReadyCount: number;
  kitShortageCount: number;
  noPartsTasksCount: number;
  totalSoftAllocatedUnits: number;
  totalShortageUnits: number;
  estimatedShortageValue: number;
  tasks: PmTaskKittingSummary[];
  softAllocations: PmSoftAllocation[];
  partAggregates: PmKittingPartAggregate[];
  shortageParts: PmKittingPartAggregate[];
}

export interface EvaluatePmKittingParams {
  tasks: readonly PreventiveTaskItem[];
  guides?: readonly IPreventiveGuideCatalogItem[];
  rawStock: readonly IStockItem[];
  mouvements: readonly IMouvement[];
  correctiveInterventions?: readonly ReconciliationCorrectiveBt[];
  preventiveExecutions?: readonly ReconciliationPreventiveExec[];
  sortieDemands?: readonly ReconciliationSortieDemand[];
  replenishmentOrders?: readonly IReplenishmentOrder[];
  referenceDateYmd?: string;
  lookaheadDays?: number;
}

const MS_PER_DAY = 86_400_000;

function normalizeKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toUpperCase();
}

function parseYmdUtcMs(ymd: string): number | null {
  const clean = String(ymd || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return null;
  const ms = Date.parse(`${clean}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

function formatUtcYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Resolves the target ISO week number (1..52) for a UTC timestamp.
 */
function getWeekNumberFromMs(ms: number): number {
  const date = new Date(ms);
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((ms - yearStart) / MS_PER_DAY);
  return Math.min(52, Math.max(1, Math.floor(dayOfYear / 7) + 1));
}

function isTaskEligibleForLookahead(task: PreventiveTaskItem): boolean {
  if (!task || task.is_active === false) return false;
  const status = normalizeKey(task.etat ?? task.statut);
  if (
    status === 'ARCHIVE' ||
    status === 'ARCHIVEE' ||
    status === 'SUSPENDU' ||
    status === 'ANNULE' ||
    status === 'ANNULEE' ||
    status === 'FAIT' ||
    status === 'REALISE' ||
    status === 'DONE'
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves whether a PM task falls inside [refMs, refMs + lookaheadDays],
 * checking both explicit due dates (`prochaine_echeance` / `date_echeance`) and S1..S52 week schedules.
 */
function resolveTaskDueInWindow(
  task: PreventiveTaskItem,
  refMs: number,
  lookaheadDays: number
): { dueDateYmd: string; daysUntilDue: number } | null {
  const rawDate = String(
    task.prochaine_echeance ?? task.date_echeance ?? (task['nextDueDate'] as string | undefined) ?? ''
  ).trim();
  const parsedDueMs = parseYmdUtcMs(rawDate);

  if (parsedDueMs !== null) {
    const diffDays = Math.round((parsedDueMs - refMs) / MS_PER_DAY);
    // Include overdue active tasks (up to 30 days back) and upcoming tasks within lookaheadDays
    if (diffDays <= lookaheadDays && diffDays >= -30) {
      return {
        dueDateYmd: formatUtcYmd(parsedDueMs),
        daysUntilDue: diffDays,
      };
    }
    return null;
  }

  // Fallback: inspect S1..S52 planning slots when no calendar due date is set
  const refWeek = getWeekNumberFromMs(refMs);
  const horizonWeek = getWeekNumberFromMs(refMs + lookaheadDays * MS_PER_DAY);
  const candidateWeeks = new Set<number>([refWeek, horizonWeek]);
  for (let d = 1; d < lookaheadDays; d++) {
    candidateWeeks.add(getWeekNumberFromMs(refMs + d * MS_PER_DAY));
  }

  for (const w of candidateWeeks) {
    const slotKey = `S${w}`;
    const slotVal = task[slotKey];
    if (
      slotVal !== undefined &&
      slotVal !== null &&
      String(slotVal).trim() !== '' &&
      String(slotVal).trim() !== '0' &&
      slotVal !== false
    ) {
      return {
        dueDateYmd: formatUtcYmd(refMs),
        daysUntilDue: w === refWeek ? 0 : Math.min(lookaheadDays, 7),
      };
    }
  }

  return null;
}

function buildStockLookup(rawStock: readonly IStockItem[]): Map<string, IStockItem> {
  const map = new Map<string, IStockItem>();
  for (const item of rawStock || []) {
    if (!item) continue;
    const key = normalizeKey(item.ref ?? item.reference ?? item.code_article);
    if (key && !map.has(key)) {
      map.set(key, item);
    }
  }
  return map;
}

function buildOpenPoQuantityMap(orders: readonly IReplenishmentOrder[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const order of orders || []) {
    if (!order) continue;
    const st = normalizeKey(order.statut);
    if (st === 'RECU_CONFORME' || st === 'ANNULE' || st === 'CANCELLED') continue;
    for (const line of order.items || []) {
      const refKey = normalizeKey(line.ref);
      if (!refKey) continue;
      const ordered = Math.max(0, Number(line.quantite_demandee) || 0);
      const received = Math.max(0, Number(line.quantite_recue) || 0);
      const remaining = Math.max(0, ordered - received);
      if (remaining > 0) {
        map.set(refKey, (map.get(refKey) ?? 0) + remaining);
      }
    }
  }
  return map;
}

/**
 * Extracts required spare parts for a PM task from:
 * 1) Explicit `task.pdr_requises`
 * 2) Single `task.pdr_ref` fallback (qty = 1)
 * 3) Matched `IPreventiveGuideCatalogItem.pieces_rechange` when task has no explicit PDR list
 */
export function resolveTaskKitRequirements(
  task: PreventiveTaskItem,
  guides: readonly IPreventiveGuideCatalogItem[],
  stockMap: ReadonlyMap<string, IStockItem>
): PmKitPartRequirement[] {
  const byRef = new Map<string, PmKitPartRequirement>();

  const pushPart = (refRaw: unknown, qtyRaw: unknown, designationRaw?: unknown, priceRaw?: unknown) => {
    const cleanRef = String(refRaw ?? '').trim();
    const refKey = normalizeKey(cleanRef);
    const qty = Number(qtyRaw);
    if (!refKey || !Number.isFinite(qty) || qty <= 0) return;

    const stockItem = stockMap.get(refKey);
    const unitPrice =
      Number(priceRaw) > 0
        ? Number(priceRaw)
        : Number(stockItem?.prix_unitaire ?? stockItem?.prixUnitaire ?? 0) || 0;
    const designation = String(
      designationRaw || stockItem?.designation || stockItem?.nom || cleanRef
    ).trim();
    const unit = String(stockItem?.unite ?? stockItem?.unit ?? 'pcs').trim();

    const prev = byRef.get(refKey);
    if (prev) {
      prev.requiredQty += qty;
    } else {
      byRef.set(refKey, {
        ref: stockItem?.ref ? String(stockItem.ref).trim() : cleanRef,
        designation,
        requiredQty: qty,
        unit,
        unitPrice,
      });
    }
  };

  if (Array.isArray(task.pdr_requises) && task.pdr_requises.length > 0) {
    for (const pdr of task.pdr_requises) {
      pushPart(pdr.ref, pdr.quantite, pdr.designation || pdr.nom, pdr.prix_unitaire);
    }
  }

  if (byRef.size === 0 && task.pdr_ref) {
    pushPart(task.pdr_ref, 1);
  }

  if (byRef.size === 0 && Array.isArray(guides) && guides.length > 0) {
    const taskComp = normalizeKey(task.composant || task.nom_composant);
    const taskAction = normalizeKey(task.action_code);
    const matchedGuide = guides.find((g) => {
      const guideComp = normalizeKey(g.composant_nom);
      if (!guideComp || !taskComp) return false;
      const compMatch = guideComp === taskComp || taskComp.includes(guideComp) || guideComp.includes(taskComp);
      if (!compMatch) return false;
      if (taskAction && Array.isArray(g.actions_liees) && g.actions_liees.length > 0) {
        return g.actions_liees.some((a: string) => normalizeKey(a) === taskAction);
      }
      return true;
    });

    if (matchedGuide && Array.isArray(matchedGuide.pieces_rechange)) {
      for (const rawPiece of matchedGuide.pieces_rechange) {
        if (!rawPiece || typeof rawPiece !== 'object') continue;
        const rec = rawPiece as Record<string, unknown>;
        pushPart(
          rec.ref ?? rec.reference ?? rec.code_pdr,
          rec.quantite ?? rec.qty ?? rec.qte ?? 1,
          rec.designation ?? rec.nom,
          rec.prix_unitaire
        );
      }
    }
  }

  return Array.from(byRef.values());
}

/**
 * Evaluates 7-day PM Job Kitting availability across scheduled tasks without mutating `rawStock`.
 * Computes soft-allocations sequentially in due-date order so scarce stock is allocated fairly
 * to the earliest upcoming PM work orders first.
 */
export function evaluatePmKittingLookahead(
  params: EvaluatePmKittingParams
): PmKittingLookaheadReport {
  const lookaheadDays = Math.max(1, Math.min(90, Math.round(params.lookaheadDays ?? 7)));
  const refDateYmd =
    params.referenceDateYmd && parseYmdUtcMs(params.referenceDateYmd) !== null
      ? params.referenceDateYmd.slice(0, 10)
      : new Date().toISOString().slice(0, 10);
  const refMs = parseYmdUtcMs(refDateYmd) ?? Date.now();
  const horizonEndYmd = formatUtcYmd(refMs + lookaheadDays * MS_PER_DAY);

  const stockMap = buildStockLookup(params.rawStock || []);
  const openPoMap = buildOpenPoQuantityMap(params.replenishmentOrders || []);

  // Existing soft reservations from pending corrective BTs, pending PM executions, and sortie demands
  // (Deliberately exclude `preventiveTasks` here so we do not double-subtract the very PM tasks we are kitting!)
  const existingReservedMap = computeReservedStockMap({
    correctiveInterventions: params.correctiveInterventions
      ? [...params.correctiveInterventions]
      : [],
    preventiveExecutions: params.preventiveExecutions ? [...params.preventiveExecutions] : [],
    sortieDemands: params.sortieDemands ? [...params.sortieDemands] : [],
    preventiveTasks: [],
  });

  // 1. Identify eligible tasks in the lookahead window, sorted earliest-due first
  const upcomingEntries: Array<{
    task: PreventiveTaskItem;
    dueDateYmd: string;
    daysUntilDue: number;
    requirements: PmKitPartRequirement[];
  }> = [];

  for (const task of params.tasks || []) {
    if (!isTaskEligibleForLookahead(task)) continue;
    const dueInfo = resolveTaskDueInWindow(task, refMs, lookaheadDays);
    if (!dueInfo) continue;
    const requirements = resolveTaskKitRequirements(task, params.guides || [], stockMap);
    upcomingEntries.push({
      task,
      dueDateYmd: dueInfo.dueDateYmd,
      daysUntilDue: dueInfo.daysUntilDue,
      requirements,
    });
  }

  upcomingEntries.sort((a, b) => {
    if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
    return String(a.task.code || a.task.id).localeCompare(String(b.task.code || b.task.id));
  });

  // 2. Track remaining virtual available balance per PDR ref across the lookahead window
  const remainingAvailableByRef = new Map<string, number>();
  const physicalStockByRef = new Map<string, number>();
  const alreadyReservedByRef = new Map<string, number>();

  const getOrInitStockPool = (refKey: string): number => {
    const existing = remainingAvailableByRef.get(refKey);
    if (existing !== undefined) return existing;

    const stockItem = stockMap.get(refKey);
    const physical = stockItem
      ? StockCalculationService.calculateStockActuel(stockItem, [...(params.mouvements || [])])
      : 0;
    const reserved = existingReservedMap.get(refKey)?.reservedQty ?? 0;
    const netAvailable = Math.max(0, physical - reserved);

    physicalStockByRef.set(refKey, physical);
    alreadyReservedByRef.set(refKey, reserved);
    remainingAvailableByRef.set(refKey, netAvailable);
    return netAvailable;
  };

  // 3. Allocate soft-reservations sequentially to scheduled PM tasks
  const taskSummaries: PmTaskKittingSummary[] = [];
  const allSoftAllocations: PmSoftAllocation[] = [];
  const aggregateByRef = new Map<string, PmKittingPartAggregate>();

  let kitReadyCount = 0;
  let kitShortageCount = 0;
  let noPartsTasksCount = 0;
  let totalSoftAllocatedUnits = 0;
  let totalShortageUnits = 0;

  for (const entry of upcomingEntries) {
    const taskId = String(entry.task.id);
    const taskCode = String(entry.task.code || entry.task.code_tache || `PM-${taskId}`).trim();
    const machineCode = String(
      entry.task.id_machine || entry.task.id_machine_registered || entry.task.machine_id || ''
    ).trim();
    const composant = String(entry.task.composant || entry.task.nom_composant || entry.task.titre || 'Organe').trim();

    if (entry.requirements.length === 0) {
      noPartsTasksCount += 1;
      taskSummaries.push({
        taskId,
        taskCode,
        machineCode,
        composant,
        dueDateYmd: entry.dueDateYmd,
        daysUntilDue: entry.daysUntilDue,
        status: 'NO_PARTS_REQUIRED',
        badgeLabel: 'SANS_PDR',
        requiredPartsCount: 0,
        totalRequiredUnits: 0,
        missingRefs: [],
        allocations: [],
      });
      continue;
    }

    const taskAllocations: PmSoftAllocation[] = [];
    const missingRefs: string[] = [];
    let taskTotalRequired = 0;

    for (const req of entry.requirements) {
      const refKey = normalizeKey(req.ref);
      const poolBefore = getOrInitStockPool(refKey);
      const allocated = Math.min(poolBefore, req.requiredQty);
      const shortage = Math.max(0, req.requiredQty - allocated);
      remainingAvailableByRef.set(refKey, Math.max(0, poolBefore - allocated));

      taskTotalRequired += req.requiredQty;
      totalSoftAllocatedUnits += allocated;
      totalShortageUnits += shortage;
      if (shortage > 0) missingRefs.push(req.ref);

      const alloc: PmSoftAllocation = {
        taskId,
        taskCode,
        machineCode,
        dueDateYmd: entry.dueDateYmd,
        ref: req.ref,
        designation: req.designation,
        requiredQty: req.requiredQty,
        softAllocatedQty: allocated,
        shortageQty: shortage,
      };
      taskAllocations.push(alloc);
      allSoftAllocations.push(alloc);

      const existingAgg = aggregateByRef.get(refKey);
      if (existingAgg) {
        existingAgg.totalRequiredQty += req.requiredQty;
        existingAgg.softAllocatedQty += allocated;
        existingAgg.shortageQty += shortage;
        existingAgg.netDeficitToOrder = Math.max(0, existingAgg.shortageQty - existingAgg.openPoQty);
        if (!existingAgg.impactedTaskCodes.includes(taskCode)) {
          existingAgg.impactedTaskCodes.push(taskCode);
        }
      } else {
        const stockItem = stockMap.get(refKey);
        const stockActuel = physicalStockByRef.get(refKey) ?? 0;
        const seuilAlerte =
          Number(stockItem?.seuil ?? stockItem?.seuil_min ?? stockItem?.stock_min ?? 0) || 0;
        const alreadyReservedQty = alreadyReservedByRef.get(refKey) ?? 0;
        const openPoQty = openPoMap.get(refKey) ?? 0;
        aggregateByRef.set(refKey, {
          ref: req.ref,
          designation: req.designation,
          unit: req.unit,
          unitPrice: req.unitPrice,
          fournisseur: String(stockItem?.fournisseur || 'Fournisseur Standard').trim(),
          totalRequiredQty: req.requiredQty,
          stockActuel,
          seuilAlerte,
          alreadyReservedQty,
          availableBeforeKitting: Math.max(0, stockActuel - alreadyReservedQty),
          softAllocatedQty: allocated,
          shortageQty: shortage,
          openPoQty,
          netDeficitToOrder: Math.max(0, shortage - openPoQty),
          impactedTaskCodes: [taskCode],
        });
      }
    }

    const status: PmKitReadinessStatus = missingRefs.length === 0 ? 'KIT_READY' : 'KIT_SHORTAGE';
    if (status === 'KIT_READY') {
      kitReadyCount += 1;
    } else {
      kitShortageCount += 1;
    }

    taskSummaries.push({
      taskId,
      taskCode,
      machineCode,
      composant,
      dueDateYmd: entry.dueDateYmd,
      daysUntilDue: entry.daysUntilDue,
      status,
      badgeLabel: status,
      requiredPartsCount: entry.requirements.length,
      totalRequiredUnits: taskTotalRequired,
      missingRefs,
      allocations: taskAllocations,
    });
  }

  const partAggregates = Array.from(aggregateByRef.values()).sort((a, b) => {
    if (b.shortageQty !== a.shortageQty) return b.shortageQty - a.shortageQty;
    return a.ref.localeCompare(b.ref);
  });

  const shortageParts = partAggregates.filter((p) => p.shortageQty > 0);
  const estimatedShortageValue = Number(
    shortageParts.reduce((sum, p) => sum + p.shortageQty * p.unitPrice, 0).toFixed(2)
  );

  return {
    referenceDateYmd: refDateYmd,
    horizonEndYmd,
    lookaheadDays,
    totalScheduledTasks: taskSummaries.length,
    kitReadyCount,
    kitShortageCount,
    noPartsTasksCount,
    totalSoftAllocatedUnits,
    totalShortageUnits,
    estimatedShortageValue,
    tasks: taskSummaries,
    softAllocations: allSoftAllocations,
    partAggregates,
    shortageParts,
  };
}

/**
 * Generates a replenishment Purchase Order draft (`statut: 'BROUILLON'`) covering
 * strictly the missing deficit quantities from a PM Job Kitting lookahead report.
 * Returns `null` when all scheduled PM kits are already covered by stock/open POs.
 */
export function buildPmKittingShortagePoDraft(
  report: PmKittingLookaheadReport,
  options: {
    createdBy?: string;
    fournisseur?: string;
    /** When true (default), deducts quantities already covered by open POs */
    deductOpenPoQty?: boolean;
  } = {}
): Partial<IReplenishmentOrder> | null {
  const deductOpenPo = options.deductOpenPoQty !== false;
  const items: IReplenishmentOrderItem[] = [];

  for (const part of report.shortageParts) {
    const qtyToOrder = deductOpenPo ? part.netDeficitToOrder : part.shortageQty;
    if (qtyToOrder <= 0) continue;
    items.push({
      ref: part.ref,
      designation: part.designation,
      stock_actuel_moment: part.stockActuel,
      seuil_alerte: part.seuilAlerte,
      quantite_demandee: qtyToOrder,
      quantite_recue: 0,
      prix_unitaire_estime: part.unitPrice,
    });
  }

  if (items.length === 0) return null;

  const estimatedTotal = Number(
    items
      .reduce((sum, it) => sum + it.quantite_demandee * (it.prix_unitaire_estime || 0), 0)
      .toFixed(2)
  );

  const uniqueSuppliers = Array.from(
    new Set(
      report.shortageParts
        .filter((p) => (deductOpenPo ? p.netDeficitToOrder : p.shortageQty) > 0)
        .map((p) => p.fournisseur)
        .filter(Boolean)
    )
  );
  const resolvedSupplier =
    options.fournisseur ||
    (uniqueSuppliers.length === 1 ? uniqueSuppliers[0] : 'Fournisseurs Multiples (Kitting PM)');

  const impactedTasks = Array.from(
    new Set(report.shortageParts.flatMap((p) => p.impactedTaskCodes))
  );

  return {
    fournisseur: resolvedSupplier,
    statut: 'BROUILLON',
    cree_par: options.createdBy || 'Kitting Préventif (J+7)',
    priorite: 'HAUTE',
    date_livraison_prevue: report.horizonEndYmd,
    montant_total_estime: estimatedTotal,
    items,
    notes: `Approvisionnement carence Kitting PM (${report.referenceDateYmd} → ${report.horizonEndYmd}) — OT impactés : ${impactedTasks.join(', ')}.`,
  };
}
