---
name: formal-verification-and-pbt
description: Applies exhaustive finite-state model checking (TLA+-style BFS), property-based testing (fast-check), and algebraic conservation proofs to critical GMAO engines.
---

# Formal Verification & Property-Based Testing Protocol

## 1. Exhaustive Model Checking for State Machines
- Whenever adding or modifying a safety- or finance-critical lifecycle (Work Order FSM, LOTO lock/unlock, Maker-Checker approval, TPM Fuguai escalation, PO receipt), verify transitions with `FiniteStateModelChecker` (`src/core/formal/FiniteStateModelChecker.ts`) to prove:
  - Zero reachable deadlocks outside declared terminal states.
  - Zero invariant violations (e.g., no double stock deduction, no closing a WO while energized/locked, no negative stock).
  - Shortest counterexample traces emitted on failure.

## 2. Property-Based Testing (`fast-check`)
- Pair example unit tests with `fc.assert(fc.property(...))` invariants covering boundary regimes:
  - **Conservation Laws:** e.g., `OEE` time waterfall sum equals `plannedProductionMinutes`, FEFO allocation sum + shortage equals `requestedQty`.
  - **Equivalence Oracles:** compare optimized TypedArray/bitset engines against naive reference `.filter().reduce()` implementations over random inputs.
  - **Safety Monotonicity:** e.g., heavy items (`>= 15 kg`) always map to `FLOOR_HEAVY_PALLET`; expired calibration or quarantined instruments never yield `accepted: true`.

## 3. Tamper & Edge-Case Proofs
- Explicitly test empty arrays (`0` records), zero denominators, clock rollbacks (`now < openedAt`), bit-flip corruption, and duplicate replay idempotency.
