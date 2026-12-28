---
name: zero-regression-refactoring-surgeon
description: Guarantees surgical, backward-compatible code evolution, schema migration safety for IndexedDB/GMAO_Data/SQLite, and zero broken imports.
---

# Zero-Regression Refactoring Surgeon Protocol

## 1. Storage & Schema Backward Compatibility
- Existing factory folders (`GMAO_Data/*.json`), `IndexedDB` stores, and `SQLite` tables contain live customer production history.
- **Additive-First Rule:** New fields on persisted entities MUST have safe defaults during hydration/Zod parsing so older `v5.1.x` backups load with zero data loss.

## 2. Blast-Radius Containment Before Editing
- Before modifying any shared type, `STORAGE_KEYS` contract, or `DataGateway` method, trace all callers across `domain/`, `application/`, `presentation/`, and `server/`.
- Keep commits modular: 1 cohesive domain engine + its dedicated `Vitest` / `fast-check` proof file before wiring UI selectors.

## 3. Definition of Done (Verification Gate)
No task is complete until all four checks pass cleanly:
1. `npm run typecheck:strict` -> 0 errors.
2. `npm run typecheck:server` -> 0 errors.
3. `npm test` -> 100% suites PASS.
4. No secret, token, or hardcoded mock seed introduced into production boot paths.
