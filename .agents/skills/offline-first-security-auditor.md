---
name: offline-first-security-auditor
description: Hardens offline-first browser storage, OPFS/WAL envelopes, WebCrypto integrity chains, LAN APIs, and fail-closed RBAC against tampering and XSS.
---

# Offline-First Security Auditor Protocol

## 1. Zero-Trust Local Storage & Tamper Evidence
- Never trust raw persisted bytes on reload. Frame binary WAL/snapshot envelopes with magic bytes, version tag, byte length, compression flag, and a `SHA-256` digest verified before hydration.
- Detect and reject bit-rot, magic mismatches, truncated buffers, and checksum mismatches fail-closed (never silently coerce corrupted frames into partial state).
- Protect append-only audit logs and delta WAL entries with checksums (`FNV-1a` for fast per-delta bit-rot detection; `SHA-256` canonical hash chains for tamper-evident audit ledgers).

## 2. Strict Web & LAN Security Boundaries
- Zero hardcoded secrets, API keys, or fallback admin passwords in client code.
- Validate all external inputs at the boundary (`Zod`, `Units.*`, strict allowlists). Never inject untrusted strings via raw `innerHTML` / `dangerouslySetInnerHTML` without escaping/sanitization.
- Respect `server.ts` LAN guards: `X-GMAO-API-TOKEN`, `ALLOWED_ENTITIES`, fail-closed RBAC (`serverRbacPolicy.ts` / `x-gmao-role`), serialized atomic writes (`writeQueue`: `.tmp` → `rename`), and `version` / `409 Conflict` checks.

## 3. Zero Silent Seed & Data Hygiene
- Empty storage (`0` records) is a valid factory state; never silently re-inject demo or mock records during hydration, boot, or error recovery.
- Coordinate multi-tab writes via `navigator.locks` and keep storage quotas, eviction, and logout wipe flows explicit and observable.
