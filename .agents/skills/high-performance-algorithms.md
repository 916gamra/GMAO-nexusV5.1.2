---
name: high-performance-algorithms
description: Enforces mechanical sympathy, TypedArrays, O(1)/O(N log N) complexity bounds, zero-allocation hot loops, and Web Worker offloading.
---

# High-Performance Algorithms & Mechanical Sympathy Protocol

## 1. Strict Complexity Ceilings
- **Hot Paths (Selectors, Filters, Live Grids):** Strictly $O(1)$ or $O(N)$ single-pass. NEVER nest `.find()` or `.filter()` inside `.map()` ($O(N^2)$ trap). Pre-index into a `Map<Id, Entity>` first.
- **Combinatorial Optimization:** Use Dynamic Programming (`Float64Array` / `Int32Array` flat 1D buffers with row offsets) or seeded metaheuristics with strict iteration caps.

## 2. Memory Layout & Garbage Collection Control
- Prefer contiguous `Uint32Array` / `Float64Array` bitsets and buffers over deep arrays of short-lived objects in numerical engines.
- Avoid `.reduce((acc, x) => ({ ...acc, [x.id]: x }), {})` object-spread cloning in loops ($O(N^2)$ allocations); mutate a local `Map` inside the pure function and expose it as `ReadonlyMap` or frozen record at return.

## 3. Main-Thread Budget (< 8ms per frame)
- Any computation exceeding `8ms` on 50,000 records (Monte Carlo, full ZIP CRC-32, XLSX parsing) MUST expose a pure serializable payload contract so it can execute cleanly inside a `Web Worker`.
