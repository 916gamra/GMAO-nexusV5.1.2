/**
 * @file lanCrdtBridge.ts
 * @module infrastructure/crdt/lanCrdtBridge
 * @description
 * Conflict-Free Offline Multi-Device Sync Bridge combining:
 * - WorkOrderCrdtDocument (field-level LWW-Element-Map with HLC timestamps)
 * - DistributedStockPnCounter (commutative/associative/idempotent PN-Counter matching
 *   the canonical SSOT equation `stockInitial + Entrées - Sorties`)
 * Preserves Maker-Checker terminal lifecycle safety (`CLOTURE` / `APPROVED` never regressed).
 */

import {
  DistributedStockPnCounter,
  HybridLogicalClock,
  WorkOrderCrdtDocument,
  type DistributedStockPnCounterState,
  type HlcTimestamp,
} from './WorkOrderCrdtDocument';

export interface WorkOrderCrdtPayload extends Record<string, unknown> {
  readonly id: string;
  readonly statut?: string;
  readonly validation_status?: string;
  readonly diagnostic?: string;
  readonly action_realisee?: string;
  readonly intervenant?: string;
  readonly temps_intervention_minutes?: number;
}

export interface CrdtWorkOrderMergeResult {
  readonly merged: Partial<WorkOrderCrdtPayload>;
  readonly terminalGuardApplied: boolean;
}

const TERMINAL_STATUSES = new Set(['CLOTURE', 'CLÔTURÉ', 'TERMINE', 'TERMINÉ']);

function isTerminalStatus(status: unknown): boolean {
  return typeof status === 'string' && TERMINAL_STATUSES.has(status.trim().toUpperCase());
}

/**
 * Merges two WorkOrder CRDT replicas using causal HLC ordering while enforcing the
 * Maker-Checker monotonicity invariant: once a Work Order is `CLOTURE` or `APPROVED`,
 * a concurrent offline replica cannot regress its lifecycle status back to an open state.
 */
export function mergeWorkOrderReplicasWithGuard(
  localDoc: WorkOrderCrdtDocument<WorkOrderCrdtPayload>,
  remoteDoc: WorkOrderCrdtDocument<WorkOrderCrdtPayload>,
  guardClockNodeId = 'LAN-GUARD'
): CrdtWorkOrderMergeResult {
  const localSnap = localDoc.snapshot();
  const remoteSnap = remoteDoc.snapshot();

  const mergedDoc = new WorkOrderCrdtDocument<WorkOrderCrdtPayload>();
  mergedDoc.merge(localDoc);
  mergedDoc.merge(remoteDoc);

  let terminalGuardApplied = false;
  const mergedSnap = mergedDoc.snapshot();

  const localTerminal = isTerminalStatus(localSnap.statut);
  const remoteTerminal = isTerminalStatus(remoteSnap.statut);
  if ((localTerminal || remoteTerminal) && !isTerminalStatus(mergedSnap.statut)) {
    const winningStatus = localTerminal ? localSnap.statut : remoteSnap.statut;
    const localTs = localDoc.getRegister('statut')?.timestamp;
    const remoteTs = remoteDoc.getRegister('statut')?.timestamp;
    const maxWall = Math.max(localTs?.wallTimeMs ?? 0, remoteTs?.wallTimeMs ?? 0, Date.now());
    const guardTs: HlcTimestamp = {
      wallTimeMs: maxWall + 1,
      logical: 0,
      nodeId: guardClockNodeId,
    };
    if (winningStatus !== undefined) {
      mergedDoc.setField('statut', winningStatus, guardTs);
      terminalGuardApplied = true;
    }
  }

  const localApproved = String(localSnap.validation_status ?? '').toUpperCase() === 'APPROVED';
  const remoteApproved = String(remoteSnap.validation_status ?? '').toUpperCase() === 'APPROVED';
  if ((localApproved || remoteApproved) && String(mergedSnap.validation_status ?? '').toUpperCase() !== 'APPROVED') {
    const localTs = localDoc.getRegister('validation_status')?.timestamp;
    const remoteTs = remoteDoc.getRegister('validation_status')?.timestamp;
    const maxWall = Math.max(localTs?.wallTimeMs ?? 0, remoteTs?.wallTimeMs ?? 0, Date.now());
    mergedDoc.setField('validation_status', 'APPROVED', {
      wallTimeMs: maxWall + 1,
      logical: 1,
      nodeId: guardClockNodeId,
    });
    terminalGuardApplied = true;
  }

  return {
    merged: mergedDoc.snapshot(),
    terminalGuardApplied,
  };
}

export interface StockReplicaDelta {
  readonly nodeId: string;
  readonly type: 'ENTRY' | 'ISSUE';
  readonly qty: number;
}

/**
 * Reconciles offline stock movements across two devices using DistributedStockPnCounter
 * and enforces the canonical GMAO non-negative stock floor `Math.max(0, stockInitial + Entrées - Sorties)`.
 */
export function reconcileOfflineStockPnCounters(
  stockInitial: number,
  replicaAState: DistributedStockPnCounterState,
  replicaBState: DistributedStockPnCounterState
): { readonly stockActuel: number; readonly rawSignedBalance: number; readonly mergedState: DistributedStockPnCounterState } {
  const merged = new DistributedStockPnCounter(stockInitial);
  merged.merge(DistributedStockPnCounter.fromState(replicaAState));
  merged.merge(DistributedStockPnCounter.fromState(replicaBState));
  const rawSignedBalance = merged.value();
  return {
    stockActuel: Math.max(0, rawSignedBalance),
    rawSignedBalance,
    mergedState: merged.exportState(),
  };
}

export function createDeviceHlc(nodeId: string): HybridLogicalClock {
  return new HybridLogicalClock(nodeId);
}
