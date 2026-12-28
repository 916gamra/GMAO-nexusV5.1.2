---
name: grandmaster-domain-architect
description: Enforces strict Functional Core / Imperative Shell separation, phantom branded physical units, discriminated unions, and zero-illegal-state domain modeling.
---

# Grandmaster Domain Architect Protocol

## 1. Functional Core, Imperative Shell
- Keep mathematical, reliability, inventory, and lifecycle engines in `src/core/**` and `src/domain/**` as **100% pure TypeScript** with zero React, DOM, `fetch`, `localStorage`, `Date.now()`, or `Math.random()` calls.
- Inject clocks (`nowEpochMs`), RNG seeds, and external catalogs explicitly as read-only inputs. Side effects live exclusively in `src/application/**` and `src/infrastructure/**`.

## 2. Make Illegal States Unrepresentable
- Use **Discriminated Unions** for lifecycle entities (`OPEN | ESCALATED_TO_BT | RESOLVED`, `ACTIVE_CALIBRATED | OUT_OF_TOLERANCE_QUARANTINED | LOST`) so missing invariants fail at compile time rather than runtime.
- Tag dimensional numbers and entity identifiers with **Phantom Branded Types** (`src/core/types/PhysicalUnits.ts`: `MachineId`, `SkuId`, `WorkOrderId`, `VendorId`, `Hours`, `Minutes`, `MoneyMAD`, `RatePerHour`, `Probability`) to eliminate silent unit-mixing bugs at zero runtime cost.

## 3. Strict Single Source of Truth (SSOT)
- Preserve `GMAO/EAM Nexus` non-negotiables: `useGmaoStore` + `DataGateway` + `STORAGE_KEYS`, Zero Silent Seed Reinjection, `IncrementalStockIndex` $O(1)$ math invariant, and strict 3-Tier Asset (`Family/Template` → `Machine Registered` → `Blueprint`) separation.
- Enforce `tsconfig.strict.json` (`strict: true`, `strictNullChecks: true`, `noImplicitAny: true`) with zero `any`, zero `@ts-ignore`, and zero unsafe non-null assertions (`!`).
