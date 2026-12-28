---
name: modern-web-platform-superpowers
description: Harnesses native zero-dependency browser APIs (OPFS, CompressionStream, Web Locks, BroadcastChannel, StructuredClone, Offscreen Workers) for desktop-class speed.
---

# Modern Web Platform Superpowers Protocol

Exploit native browser engines at C++/Rust speed before reaching for JS libraries:

1. **Origin Private File System (`navigator.storage.getDirectory()`):** Use OPFS synchronous access handles inside Web Workers for near-native SQLite/Binary ledger read-write speeds without permission prompts on reload.
2. **Native Streaming Compression (`CompressionStream` / `DecompressionStream`):** Stream-compress snapshots and backups with native `gzip` / `deflate-raw` in chunks—zero JS memory spikes on 100MB factory archives.
3. **Cross-Tab Coordination (`navigator.locks` & `BroadcastChannel`):** Prevent multi-tab split-brain corruption on shop-floor PCs by wrapping storage flushes in `navigator.locks.request('gmao_mutation_lock', ...)` and broadcasting invalidation deltas across open tabs instantly.
4. **Zero-Jank Concurrency (`scheduler.yield()` / `requestIdleCallback` / `Web Workers`):** Keep UI thread input latency `< 16ms` by chunking heavy background indexing or running pure engines inside dedicated module Workers via `Transferable` `ArrayBuffer`s (zero-copy transfer).
