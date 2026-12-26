/**
 * @module poReceiptUnblockService
 * @description
 * Pure domain service closing the Purchase Order Receipt ➔ Waiting Work Order (`EN_ATTENTE_PDR`) loop.
 *
 * Architectural Invariants:
 * 1. Stock Math Untouched: uses `StockCalculationService.calculateStockActuel` read-only.
 * 2. Need Request FSM Guard: only `INeedRequest` records in `APPROVISIONNEMENT` with `canal_appro === 'ACHAT'`
 *    matching a received `ref` whose post-receipt live stock covers `quantite` transition to `RECU_STRUCTURE`.
 * 3. Work Order FSM Guard: `EN_ATTENTE_PDR ➔ BT_PLANIFIE` occurs strictly when:
 *    - The BT was waiting on at least one received `ref` (via an advanced `INeedRequest` or direct BT PDR refs),
 *    - Zero remaining linked `INeedRequest` items are still upstream of `RECU_STRUCTURE`
 *      (`DEMANDE_TECH`, `REVUE_SUPERVISEUR`, `APPROVISIONNEMENT`, `CLARIFICATION`),
 *    - Zero linked internal `IWorkshopOrder` items are still active, and
 *    - `WorkOrderStateMachine.validateTransition(bt, 'BT_PLANIFIE')` succeeds.
 * 4. Full Traceability: appends an immutable `PDR_UNBLOCKED` entry to `bt.work_order_stream`.
 */

import { StockCalculationService } from '../pdr/services/StockCalculationService';
import { randomBytesHex } from '../../core/security/nativeCrypto';
import {
  getLinkedNeedRequestsForIntervention,
  validateNeedRequestTransition,
  type INeedRequest,
  type NeedRequestStatus,
} from '../corrective/needRequestService';
import {
  getLinkedWorkshopOrdersForIntervention,
  isWorkshopOrderActive,
  type IWorkshopOrder,
} from '../corrective/workshopOrderService';
import { WorkOrderStateMachine } from '../corrective/services/WorkOrderStateMachine';
import type { IMouvement, IStockItem } from '../../types/domain';
import type { CorrectiveInterventionItem } from '../../types/store';
import type { WorkOrderStreamEntry } from '../../types/workOrderStream';

const UPSTREAM_BLOCKING_NEED_STATUSES: ReadonlySet<NeedRequestStatus> = new Set([
  'DEMANDE_TECH',
  'REVUE_SUPERVISEUR',
  'APPROVISIONNEMENT',
  'CLARIFICATION',
]);

export interface EvaluatePoReceiptUnblockParams {
  receivedRefs: ReadonlyArray<string>;
  bonCode: string;
  orderNumber?: string;
  actorId?: string;
  actorName?: string;
  actorRole?: string;
  nowIso?: string;
  rawStock: ReadonlyArray<IStockItem>;
  mouvements: ReadonlyArray<IMouvement>;
  needRequests: ReadonlyArray<INeedRequest>;
  correctiveInterventions: ReadonlyArray<CorrectiveInterventionItem>;
  workshopOrders?: ReadonlyArray<IWorkshopOrder>;
}

export interface PoReceiptUnblockResult {
  updatedNeedRequests: INeedRequest[];
  updatedInterventions: CorrectiveInterventionItem[];
  advancedNeedIds: string[];
  advancedNeedCodes: string[];
  unblockedBtIds: string[];
  unblockedBtCodes: string[];
  streamEntriesByBtId: Record<string, WorkOrderStreamEntry>;
}

function normalizeRef(raw?: unknown): string {
  return String(raw || '').trim().toUpperCase();
}

function collectDirectBtRequestedSpares(bt: CorrectiveInterventionItem): Array<{ ref: string; qty: number }> {
  const byRef = new Map<string, number>();

  const addRef = (refRaw: unknown, qtyRaw: unknown) => {
    const ref = normalizeRef(refRaw);
    if (!ref) return;
    const qty = Math.max(1, Number(qtyRaw) || 1);
    byRef.set(ref, Math.max(byRef.get(ref) || 0, qty));
  };

  if (bt.pdr_ref) {
    addRef(bt.pdr_ref, bt.pdr_quantite ?? 1);
  }

  const arrays = [bt.pieces_proposees, bt.pieces_utilisees, bt.pdr_proposees, bt.pdr_utilisees];
  for (const list of arrays) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item) continue;
      addRef(
        item.ref || (item as Record<string, unknown>).code_article || (item as Record<string, unknown>).pdr_ref,
        item.quantite ?? (item as Record<string, unknown>).qte ?? (item as Record<string, unknown>).qty ?? 1
      );
    }
  }

  return Array.from(byRef.entries()).map(([ref, qty]) => ({ ref, qty }));
}

export function evaluatePoReceiptUnblock(
  params: EvaluatePoReceiptUnblockParams
): PoReceiptUnblockResult {
  const nowIso = params.nowIso || new Date().toISOString();
  const actorId = String(params.actorId || 'SYSTEM').trim() || 'SYSTEM';
  const actorName = String(params.actorName || 'Magasin / Réception PO').trim() || 'Magasin';
  const actorRole = String(params.actorRole || 'RESPONSABLE_MAINTENANCE').trim().toUpperCase();
  const bonCode = String(params.bonCode || 'BR').trim();
  const orderNumber = String(params.orderNumber || '').trim();

  const receivedRefSet = new Set(
    (params.receivedRefs || []).map((r) => normalizeRef(r)).filter(Boolean)
  );

  const origNeeds = Array.isArray(params.needRequests) ? [...params.needRequests] : [];
  const origInterventions = Array.isArray(params.correctiveInterventions)
    ? [...params.correctiveInterventions]
    : [];
  const workshopOrders = Array.isArray(params.workshopOrders) ? params.workshopOrders : [];

  if (receivedRefSet.size === 0) {
    return {
      updatedNeedRequests: origNeeds,
      updatedInterventions: origInterventions,
      advancedNeedIds: [],
      advancedNeedCodes: [],
      unblockedBtIds: [],
      unblockedBtCodes: [],
      streamEntriesByBtId: {},
    };
  }

  // Compute post-receipt live stock strictly via StockCalculationService (SSOT math invariant)
  const stockByRef = new Map<string, number>();
  for (const item of params.rawStock || []) {
    const key = normalizeRef(item?.ref);
    if (!key) continue;
    const liveQty = StockCalculationService.calculateStockActuel(
      item as IStockItem,
      (params.mouvements || []) as IMouvement[]
    );
    stockByRef.set(key, Math.max(0, Number(liveQty) || 0));
  }

  // 1. Advance eligible ACHAT needRequests from APPROVISIONNEMENT -> RECU_STRUCTURE
  const advancedNeedIds: string[] = [];
  const advancedNeedCodes: string[] = [];
  const advancedNeedIdSet = new Set<string>();

  const updatedNeedRequests: INeedRequest[] = origNeeds.map((req) => {
    if (!req) return req;
    const refKey = normalizeRef(req.id_ref_pdr);
    if (!refKey || !receivedRefSet.has(refKey)) return req;
    if (req.statut !== 'APPROVISIONNEMENT' || req.canal_appro !== 'ACHAT') return req;

    const neededQty = Math.max(1, Number(req.quantite) || 1);
    const liveStock = stockByRef.get(refKey) ?? 0;
    if (liveStock < neededQty) return req;

    const check = validateNeedRequestTransition(req.statut, 'RECU_STRUCTURE', {
      actorRole,
      existingCanalAppro: req.canal_appro,
      material_class: req.material_class,
    });
    if (!check.valid) return req;

    advancedNeedIds.push(req.id);
    advancedNeedCodes.push(req.code_demande || req.id);
    advancedNeedIdSet.add(req.id);

    const receiptNote = `Réception commande ${orderNumber || bonCode} (${bonCode}) — stock disponible (${liveStock} u.)`;
    const mergedNotes = req.notes_superviseur
      ? `${req.notes_superviseur} | ${receiptNote}`
      : receiptNote;

    return {
      ...req,
      statut: 'RECU_STRUCTURE' as NeedRequestStatus,
      date_statut: nowIso,
      notes_superviseur: mergedNotes,
      timestamps: {
        ...(req.timestamps || {}),
        RECU_STRUCTURE: nowIso,
      },
    };
  });

  // 2. Unblock eligible EN_ATTENTE_PDR work orders -> BT_PLANIFIE
  const unblockedBtIds: string[] = [];
  const unblockedBtCodes: string[] = [];
  const streamEntriesByBtId: Record<string, WorkOrderStreamEntry> = {};

  const updatedInterventions: CorrectiveInterventionItem[] = origInterventions.map((bt) => {
    if (!bt) return bt;
    const normalizedStatus = WorkOrderStateMachine.normalizeStatus(bt.statut || bt.status);
    if (normalizedStatus !== 'EN_ATTENTE_PDR') return bt;

    const linkedNeeds = getLinkedNeedRequestsForIntervention(bt, updatedNeedRequests);
    const hasAdvancedNeed = linkedNeeds.some((n) => advancedNeedIdSet.has(n.id));

    const directSpares = collectDirectBtRequestedSpares(bt);
    const directMatchedRefs = directSpares.filter((sp) => receivedRefSet.has(sp.ref));
    const allDirectSparesCovered =
      directSpares.length > 0 &&
      directSpares.every((sp) => (stockByRef.get(sp.ref) ?? 0) >= sp.qty);

    // Must actually be touched by the received PO (either via an advanced NeedRequest or direct BT PDR refs)
    if (!hasAdvancedNeed && !(directMatchedRefs.length > 0 && allDirectSparesCovered)) {
      return bt;
    }

    // Must have ZERO remaining upstream blocking NeedRequests
    const stillBlockingNeed = linkedNeeds.some((n) =>
      UPSTREAM_BLOCKING_NEED_STATUSES.has(n.statut)
    );
    if (stillBlockingNeed) return bt;

    // Must have ZERO active linked WorkshopOrders
    const linkedWorkshops = getLinkedWorkshopOrdersForIntervention(bt, workshopOrders);
    const hasActiveWorkshop = linkedWorkshops.some((wo) => isWorkshopOrderActive(wo.statut));
    if (hasActiveWorkshop) return bt;

    // Enforce WorkOrderStateMachine FSM invariant
    const fsmCheck = WorkOrderStateMachine.validateTransition(bt, 'BT_PLANIFIE');
    if (!fsmCheck.valid) return bt;

    const btId = String(bt.id || bt.num_bt || '');
    const btCode = String(bt.num_bt || bt.id || 'BT');
    const matchedRefsList = Array.from(
      new Set([
        ...linkedNeeds
          .filter((n) => advancedNeedIdSet.has(n.id) && n.id_ref_pdr)
          .map((n) => normalizeRef(n.id_ref_pdr)),
        ...directMatchedRefs.map((d) => d.ref),
      ])
    ).filter(Boolean);

    const streamEntry: WorkOrderStreamEntry = {
      id: `WOS-PO-${Date.now()}-${randomBytesHex(4)}`,
      type: 'PDR_UNBLOCKED',
      createdAt: nowIso,
      authorId: actorId,
      authorName: actorName,
      authorRole: actorRole,
      body: `PDR réceptionnée (${matchedRefsList.join(', ') || 'stock'}) via ${orderNumber ? `commande ${orderNumber} / ` : ''}${bonCode}. BT automatiquement débloqué (EN_ATTENTE_PDR ➔ BT_PLANIFIE).`,
      meta: {
        bonCode,
        ...(orderNumber ? { orderNumber } : {}),
        matchedRefs: matchedRefsList.join(', '),
      },
    };

    unblockedBtIds.push(btId);
    unblockedBtCodes.push(btCode);
    if (btId) {
      streamEntriesByBtId[btId] = streamEntry;
    }

    const existingStream = Array.isArray(bt.work_order_stream) ? bt.work_order_stream : [];
    return {
      ...bt,
      statut: 'BT_PLANIFIE',
      pdr_unblocked_at: nowIso,
      pdr_unblocked_by_po: orderNumber || bonCode,
      work_order_stream: [...existingStream, streamEntry],
      updated_at: nowIso,
    };
  });

  return {
    updatedNeedRequests,
    updatedInterventions,
    advancedNeedIds,
    advancedNeedCodes,
    unblockedBtIds,
    unblockedBtCodes,
    streamEntriesByBtId,
  };
}
