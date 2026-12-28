/**
 * @file WorkOrderCrdtDocument.ts
 * @module infrastructure/crdt/WorkOrderCrdtDocument
 * @description
 * Conflict-Free Replicated Data Type (CRDT) primitives for Offline-First Multi-Device Sync:
 * - HybridLogicalClock (HLC): monotonic causal ordering resistant to clock skew.
 * - DistributedStockPnCounter: Commutative, Associative, Idempotent PN-Counter matching
 *   the canonical stock invariant `stockInitial + Entrées - Sorties`.
 * - WorkOrderCrdtDocument<TFields>: Field-level LWW-Element-Map enabling concurrent
 *   field edits across mobile & desktop replicas without lost updates.
 */

export interface HlcTimestamp {
  readonly wallTimeMs: number;
  readonly logical: number;
  readonly nodeId: string;
}

export class HybridLogicalClock {
  private lastWallMs = 0;
  private logical = 0;

  public constructor(private readonly nodeId: string) {}

  public now(physicalNowMs = Date.now()): HlcTimestamp {
    if (physicalNowMs > this.lastWallMs) {
      this.lastWallMs = physicalNowMs;
      this.logical = 0;
    } else {
      this.logical += 1;
    }
    return { wallTimeMs: this.lastWallMs, logical: this.logical, nodeId: this.nodeId };
  }

  public receive(remote: HlcTimestamp, physicalNowMs = Date.now()): HlcTimestamp {
    const maxWall = Math.max(physicalNowMs, this.lastWallMs, remote.wallTimeMs);
    if (maxWall === this.lastWallMs && maxWall === remote.wallTimeMs) {
      this.logical = Math.max(this.logical, remote.logical) + 1;
    } else if (maxWall === this.lastWallMs) {
      this.logical += 1;
    } else if (maxWall === remote.wallTimeMs) {
      this.logical = remote.logical + 1;
    } else {
      this.logical = 0;
    }
    this.lastWallMs = maxWall;
    return { wallTimeMs: this.lastWallMs, logical: this.logical, nodeId: this.nodeId };
  }

  public static compare(a: HlcTimestamp, b: HlcTimestamp): number {
    if (a.wallTimeMs !== b.wallTimeMs) return a.wallTimeMs - b.wallTimeMs;
    if (a.logical !== b.logical) return a.logical - b.logical;
    return a.nodeId.localeCompare(b.nodeId);
  }
}

export interface LwwRegister<T> {
  readonly value: T;
  readonly timestamp: HlcTimestamp;
}

export interface DistributedStockPnCounterState {
  readonly stockInitial: number;
  readonly increments: Record<string, number>;
  readonly decrements: Record<string, number>;
}

/**
 * Conflict-Free Distributed Stock Counter (PN-Counter).
 * Guarantees convergence of `stockInitial + Entrées - Sorties` across all replicas
 * regardless of packet arrival order or duplicate deliveries.
 */
export class DistributedStockPnCounter {
  private readonly increments = new Map<string, number>(); // Entrées per nodeId
  private readonly decrements = new Map<string, number>(); // Sorties per nodeId

  public constructor(private readonly stockInitial: number) {}

  public recordEntry(nodeId: string, qty: number): void {
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('INVALID_ENTRY_QTY');
    this.increments.set(nodeId, (this.increments.get(nodeId) ?? 0) + qty);
  }

  public recordIssue(nodeId: string, qty: number): void {
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('INVALID_ISSUE_QTY');
    this.decrements.set(nodeId, (this.decrements.get(nodeId) ?? 0) + qty);
  }

  public value(): number {
    let entries = 0;
    let issues = 0;
    for (const v of this.increments.values()) entries += v;
    for (const v of this.decrements.values()) issues += v;
    return this.stockInitial + entries - issues;
  }

  public merge(other: DistributedStockPnCounter): void {
    for (const [node, count] of other.increments.entries()) {
      this.increments.set(node, Math.max(this.increments.get(node) ?? 0, count));
    }
    for (const [node, count] of other.decrements.entries()) {
      this.decrements.set(node, Math.max(this.decrements.get(node) ?? 0, count));
    }
  }

  public exportState(): DistributedStockPnCounterState {
    return {
      stockInitial: this.stockInitial,
      increments: Object.fromEntries(this.increments),
      decrements: Object.fromEntries(this.decrements),
    };
  }

  public static fromState(state: DistributedStockPnCounterState): DistributedStockPnCounter {
    const counter = new DistributedStockPnCounter(state.stockInitial);
    for (const [node, count] of Object.entries(state.increments)) {
      if (Number.isFinite(count) && count > 0) counter.increments.set(node, count);
    }
    for (const [node, count] of Object.entries(state.decrements)) {
      if (Number.isFinite(count) && count > 0) counter.decrements.set(node, count);
    }
    return counter;
  }
}

/** Field-Level LWW-Element-Map CRDT Document for Offline Work Orders */
export class WorkOrderCrdtDocument<TFields extends Record<string, unknown>> {
  private readonly registers = new Map<keyof TFields, LwwRegister<TFields[keyof TFields]>>();

  public setField<K extends keyof TFields>(key: K, value: TFields[K], ts: HlcTimestamp): void {
    const existing = this.registers.get(key);
    if (!existing || HybridLogicalClock.compare(ts, existing.timestamp) > 0) {
      this.registers.set(key, { value, timestamp: ts });
    }
  }

  public getField<K extends keyof TFields>(key: K): TFields[K] | undefined {
    return this.registers.get(key)?.value as TFields[K] | undefined;
  }

  public getRegister<K extends keyof TFields>(key: K): LwwRegister<TFields[K]> | undefined {
    return this.registers.get(key) as LwwRegister<TFields[K]> | undefined;
  }

  public merge(remote: WorkOrderCrdtDocument<TFields>): void {
    for (const [key, remoteReg] of remote.registers.entries()) {
      const localReg = this.registers.get(key);
      if (!localReg || HybridLogicalClock.compare(remoteReg.timestamp, localReg.timestamp) > 0) {
        this.registers.set(key, remoteReg);
      }
    }
  }

  public snapshot(): Partial<TFields> {
    const result: Partial<TFields> = {};
    for (const [key, reg] of this.registers.entries()) {
      result[key] = reg.value as TFields[typeof key];
    }
    return result;
  }
}
