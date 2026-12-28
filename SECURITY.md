# Security Policy — NEXUS GMAO (`GMAO/EAM Nexus v5.1.3`)

## Supported Versions

Only the current minor release line (`5.1.x`) receives active security fixes, LAN hardening updates, and static-analysis remediation.

| Version / Release Line | Status | Security Support |
| :--- | :--- | :--- |
| **5.1.x (`GMAO-EAM-nexusV5.1.3`)** | **Active** | Supported with security fixes & hardening |
| **5.0.x (`5.0.2`)** | End of Life | Upgrade to `5.1.3` |
| **4.x** | End of Life | Upgrade to `5.1.3` |

---

## Security Architecture & Verified Controls (`v5.1.3`)

**NEXUS GMAO** implements defense-in-depth tailored for **Offline-First PWA** workstations and **LAN Multi-Postes** factory deployments (`server.ts` + `src/server/`):

### 1. Client-Side Cryptography & Dual-Key Authentication (`LOGIN-LICENSE-P0`)
- **Dual-Key `AND` Portal (`docs/SECURITY_LICENSE_GATE.md`):** Login requires **both** the workstation local activation secret (`Clé 1`) **AND** the individual account password (`Clé 2`). PIN-only and password-only bypasses are permanently disabled, and `licenseKey === accountPassword` is rejected.
- **Native Cryptography (`src/core/security/nativeCrypto.ts`):** Zero-dependency `PBKDF2-HMAC-SHA256` (**600,000 iterations**) with unique per-install and per-account random salts, `AES-256-GCM` local vault encryption, and `HMAC-SHA256` fail-closed session verification (`AuthService.getCurrentUser` rejects unsigned or tampered `sessionStorage` payloads).
- **Pass-the-Hash & Anti-Bruteforce Defense:** `looksLikeStoredVerifierOrHash()` blocks pasted verifier/hash strings at the login boundary; encrypted failed-attempt counters (`STORAGE_KEYS.LOGIN_ATTEMPTS`) enforce persistent lockout after 5 consecutive failures.
- **Dual-Key Factory Reset:** Full local wipe (`performFactoryResetWipe`) requires simultaneous verification of `Clé 1` + `@admin` `Clé 2` and clears `localStorage`, `sessionStorage`, vault, `IndexedDB`, and WebCrypto keystore.

### 2. Fail-Closed LAN API, Sessions & RBAC (`server.ts` & `src/server/`)
- **API Token & Signed Server Sessions (`src/server/middleware/authenticateApi.ts`, `src/core/security/serverSession.ts`, `src/core/security/serverSessionStore.ts`):**
  - Mutations require a strong `X-GMAO-API-TOKEN` (weak/default tokens are blocked in production) and a valid server-issued signed bearer session.
  - Durable session revocation survives restarts (`gmao_revoked_sessions.json`), paired with `/api/gmao/auth/refresh` rotation and strict session caps.
- **Strict Entity Allowlist & Role Policies (`src/server/types.ts`, `src/core/security/serverRbacPolicy.ts`):**
  - Endpoints validate every collection against **`ALLOWED_ENTITIES` (53 canonical entities)**; unknown entities fail closed with `HTTP 403`.
  - `STRICT_ADMIN_ONLY_ENTITIES` (`users`, `authAccounts`), `replaceAll`, and currency/system configs are restricted strictly to `ADMIN`.
  - `VIEWER` is blocked from all state mutations (`403`); `TECHNICIEN` and `OPERATEUR` cannot directly mutate stock ledgers (`STOCK_LEDGER_ENTITIES`) or hard-delete protected catalog records.
- **Read Sanitization (`src/core/security/serverReadPolicy.ts`):**
  - Sensitive credential fields (`passwordHash`, `defaultPass`, `pin`, `resetToken`, `securityAnswer`) are stripped from API read projections and excluded from `GMAO_Data/` exports and `Type A` import/export bundles.
  - `GET /api/gmao/audit` and `auditEvents` inspection require verified `ADMIN` credentials.

### 3. Specialized Route & File-Upload Hardening
- **LAN Field-Ledger Bridge (`src/server/routes/fieldLedgerRoutes.ts`):** Enforces signed sessions, shared `withMutationLock`, durable restart-safe `envelopeId` idempotency in `SQLite`, atomic `409 STOCK_NEGATIVE_PREVENTED` rollback, and server-side Maker-Checker clamping (`PENDING_VALIDATION` + `sortieDemands`) for `TECHNICIEN`/`OPERATEUR`.
- **Work Order Media Vault (`src/server/routes/mediaRoutes.ts` & `src/infrastructure/persistence/workOrderMediaVault.ts`):** Enforces magic-byte validation (`RIFF/WEBP`, `JPEG`, `PNG`), `path.resolve` directory confinement (blocks path traversal), atomic `.tmp ➔ rename` writes, `X-Content-Type-Options: nosniff`, and RBAC upload/delete restrictions. Machine technical PDF vault (`IDB_ONLY_KEYS`) enforces `3 MB` max and strict MIME allowlist (`PDF/PNG/JPG/WEBP`).
- **Chunked Streaming Import (`src/server/routes/importStreamRoutes.ts`) & ZIP/Excel Ingestion (`src/services/import/unifiedImportPipeline.ts`):** Enforces `2 MiB` / `1,000`-row per-chunk limits, `BEGIN IMMEDIATE` staging transactions, `CRC-32` & Zip-Slip path validation on `GMAO_Data.zip`, and hard blocking of non-reimportable `Type B` operational exports.
- **CRDT Offline Conflict Guard (`src/infrastructure/crdt/lanCrdtBridge.ts`):** Preserves Maker-Checker monotonicity so offline replicas can never regress `CLOTURE` / `APPROVED` work orders or generate negative stock balances.

### 4. Transport, Browser, Storage & Concurrency Protections
- **Security Headers & CSP (`src/server/middleware/securityHeaders.ts`):** Production HTML responses inject per-request cryptographic CSP nonces (`'self' 'nonce-<random>'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`) plus `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and LAN-scoped CORS allowlists.
- **Rate Limiting (`src/server/middleware/rateLimiter.ts`):** In-memory per-IP rate limiting (`HTTP 429 Too Many Requests`) across API and auth endpoints.
- **Client-Side Hardening:**
  - `public/boot-init.js` restricts emergency reload recovery strictly to a hardcoded same-origin relative path allowlist (`__mod_retry` | `__sw_healed`) — eliminating client-side open-redirect vectors.
  - `solo-field-ledger` validates storage structure and keys before writing mirror entries to `localStorage`.
  - `DOMPurify` sanitizes untrusted HTML fragments; Service Worker enforces `NetworkOnly` for `/api/gmao/*` to prevent cross-user cache leakage on shared shopfloor tablets.
- **Atomic Persistence & Optimistic Concurrency:** All server mutations run inside `withMutationLock` (`SQLite WAL` transactions or `.tmp ➔ rename` atomic JSON writes) with `version` / `If-Match` / `HTTP 409 Conflict` checks and append-only audit trails (`data/gmao_audit.jsonl` + `STORAGE_KEYS.AUDIT_EVENTS`).

### 5. Zero-Trust Cryptographic Auditability & Anti-Tamper Verification (`docs/ZERO_TRUST_VERIFICATION_ENGINES.md`)
- **Tamper-Evident Audit Chain (`src/infrastructure/security/CryptographicAuditChain.ts`):** Complements the server-side `auditChain.ts` with client/SSOT canonical-JSON WebCrypto `SHA-256` chaining and constant-time digest verification over `AUDIT_EVENTS`, isolating any `PAYLOAD_MUTATED`, `BROKEN_PREVIOUS_LINK`, or `SEQUENCE_GAP` tampering to the exact block index.
- **Live Self-Diagnostic & Integrity Certificates (`src/domain/trust/SystemSelfDiagnosticEngine.ts`):** Read-only verification of `INV_01` (zero stock drift), `INV_02` (referential integrity), `INV_03` (`LOTO` closure safety), and `INV_04` (acyclic asset DAG), issuing `SHA-256` signed `CERT-NEXUS-...` compliance certificates.
- **Physical Presence & Anti-Pencil-Whipping (`src/domain/trust/PhysicalPresenceVerifier.ts`):** Constant-time `HMAC-SHA256` physical asset QR verification (`NEXUS-QR-V1|...`), live-camera enforcement, duplicate photo hash rejection, clock rollback detection, and minimum physical execution duration guards.
- **XSS-Hardened Offline Sovereign Vault (`src/infrastructure/vault/AutonomousHtmlVaultGenerator.ts`):** Escapes all HTML special characters (`& < > " ' /`) across every exported entity, emits zero external URLs/CDNs, and seals the standalone offline archive with a `SHA-256` checksum.

### 6. Production Deployment Requirements & Threat Model Boundaries
- **Mandatory Secrets (`NODE_ENV=production`):** Always set strong random values (`openssl rand -hex 32`) in `.env.local` for `GMAO_API_TOKEN`, `GMAO_SESSION_SECRET`, `VITE_SECRET_KEY`, and `VITE_CRYPTO_KEY`, and restrict `GMAO_CORS_ORIGINS`. Never commit `.env*` or `/data/*.db` to Git.
- **Scope Honesty:** NEXUS GMAO is architected for local workstation and private factory LAN deployments (optionally fronted by TLS/reverse proxy). Its local activation key (`Clé 1`) is a workstation lock and local vault master key — not a remote anti-tamper cloud DRM against a user who holds OS administrator access on the same machine.

---

## Reporting a Vulnerability

We take security vulnerabilities seriously. If you discover a security issue:

1. **Do NOT disclose the issue publicly** (no public GitHub Issues, PRs, or forum posts).
2. Report privately via **GitHub Security Advisories** ("Report a vulnerability" in the repository **Security** tab).
3. Include:
   - Affected version / commit hash (e.g., `5.1.3`)
   - Component, API route, or file path involved
   - Clear reproduction steps or proof-of-concept payload
   - Potential impact assessment

### Response SLA

- **Acknowledgment:** Within **48 hours**
- **Triage & Severity Assessment:** Within **5 business days**
- **Remediation & Coordinated Advisory:** Target **14–30 days** depending on severity (`Critical` / `High` prioritized immediately)
