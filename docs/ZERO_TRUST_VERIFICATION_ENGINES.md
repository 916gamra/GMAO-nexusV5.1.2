# Zero-Trust & Verifiable Engineering Engines (`v5.1.3`)

> **Audience:** Plant Managers, Financial Auditors, Reliability Engineers, Security Reviewers, and Maintenance Architects.
> **Core Principle:** **Never ask the user for blind trust.** Every critical number, inventory balance, audit trail, field intervention, and offline archive inside **GMAO/EAM Nexus** carries a deterministic, mathematically auditable, or cryptographically verifiable proof.

---

## 1. Architectural Placement & Strict Invariants

All 5 engines adhere strictly to the `AGENTS.md` Clean Architecture boundaries and **TypeScript Strict Tier-3** (`tsconfig.strict.json`), running **100% client-side / LAN offline** with **zero external runtime dependencies** (standard Web Crypto API + pure TypeScript):

| # | Engine | Layer & Source File | Purpose |
| :---: | :--- | :--- | :--- |
| **1** | **Glass-Box Explainable Math** | `src/domain/trust/ExplainableMathProofEngine.ts` | Step-by-step mathematical derivations (`Stock O(1)`, `Weibull Conditional Risk`, `Dynamic RCM RPN`, `MTBF`) with live EN/FR Excel formulas and `.xlsx` export |
| **2** | **Tamper-Evident SHA-256 Audit Chain** | `src/infrastructure/security/CryptographicAuditChain.ts` | Canonical recursive JSON + WebCrypto SHA-256 hash chain over `AUDIT_EVENTS` with constant-time digest comparison and exact block tamper forensics |
| **3** | **Live Self-Diagnostic & Integrity Certificate** | `src/domain/trust/SystemSelfDiagnosticEngine.ts` | Read-only live SSOT invariant audit (`INV_01`–`INV_04`) issuing a SHA-256 signed `CERT-NEXUS-...` compliance certificate |
| **4** | **Anti-Pencil-Whipping Physical Presence Verifier** | `src/domain/trust/PhysicalPresenceVerifier.ts` | Constant-time HMAC-SHA256 physical asset QR verification, live camera enforcement, photo hash deduplication, clock rollback detection, and impossible execution speed guard |
| **5** | **Sovereign Offline HTML Vault** | `src/infrastructure/vault/AutonomousHtmlVaultGenerator.ts` | Zero-vendor-lock-in self-contained HTML archive (`ZERO` external URLs, strict XSS escaping, interactive offline search, low-stock highlights, SHA-256 checksum seal) |

**Application & UI Wiring:**
- **SSOT Adapter:** `src/application/services/trust/ZeroTrustAuditAdapter.ts` bridges live `useGmaoStore` collections (`rawStock`, `mouvements`, `machines`, `correctiveInterventions`, `preventiveTasks`, `auditEvents`) into read-only snapshots, live ExcelJS formula workbooks (`buildLiveExcelProofWorkbook`), isolated tamper simulation clones (`simulateIsolatedTamperOnChain` — never mutating real store state), and offline HTML vault generation.
- **Interactive UI Center:** `src/presentation/components/trust/TrustAndProofCenterModal.tsx` (accessible focus-trapped 5-tab modal):
  - **Settings → Sauvegardes, Intégrité & Journal d'Audit** (`SettingsBackupAuditTab.tsx` → `Centre de Preuve & Zero-Trust` button) opens all 5 tabs (`Diagnostic Live`, `Chaîne SHA-256`, `Preuve Math & Excel`, `Présence QR (HMAC)`, `Coffre Souverain HTML`).
  - **Finance → Simulation ISO 55000 & Weibull** (`FinanceApmLifecycleSubTab.tsx` → `Preuve mathématique (Excel)` button) opens directly on the live Weibull conditional failure risk proof for the currently selected machine & parameters.

---

## 2. Engine Specifications

### 2.1 Glass-Box Explainable Math (`ExplainableMathProofEngine`)

Eliminates "black-box" skepticism by exposing every intermediate equation, raw input value, unit, and exact Excel formula (both English `=EXP(...)` and French `=EXP(...; ...)` syntax):

- **`proveStockBalance(input)`**: Proves `stockActuel = stockInitial + Σ(Entrées) − Σ(Sorties)` (`=A2 + B2 - C2`) with exact movement counts and variance `0`.
- **`proveWeibullConditionalRisk(input)`**: Proves conditional failure probability over horizon $\Delta t$ given current age $t_0$:
  $$P(\text{Fail} \le t_0 + \Delta t \mid T > t_0) = 1 - \exp\!\left[\left(\frac{t_0}{\eta}\right)^{\beta} - \left(\frac{t_0 + \Delta t}{\eta}\right)^{\beta}\right]$$
  with direct Excel equivalent `=1 - EXP((t0/eta)^beta - ((t0+dt)/eta)^beta)` and live `.xlsx` workbook export (`ExcelJS` formula cells) so any financial director can open the file in Excel and verify bit-for-bit equality.
- **`proveDynamicRcmRpn(input)`**: Proves $RPN = \text{Severity} \times \text{Occurrence} \times \text{Detection}$ (`=A2 * B2 * C2`) against `CRITICAL` ($\ge 200$) / `HIGH` ($\ge 100$) / `MEDIUM` ($\ge 40$) / `LOW` thresholds.
- **`proveMtbf(input)`**: Proves $\text{MTBF} = \frac{\sum \text{TBF}_i}{N}$ (`=SUM(...) / N`) over real closed corrective failure intervals.

### 2.2 Tamper-Evident Cryptographic Audit Chain (`CryptographicAuditChain`)

Complements the server-side SQLite/JSONL audit chain (`src/core/security/auditChain.ts`) with a browser/SSOT canonical-JSON WebCrypto SHA-256 chain:

- **Recursive Canonical Serialization (`canonicalJson`)**: Sorts object keys recursively so semantically identical payloads produce identical SHA-256 digests regardless of JS property insertion order.
- **Genesis Binding & Chain Linkage**: Block $0$ binds to `GENESIS_HASH` (`64 × '0'`); every subsequent block $k$ hashes `blockIndex|timestampIso|actorId|action|entityId|previousHash|canonicalJson(payload)`.
- **Constant-Time Digest Comparison (`constantTimeEqual`)**: Prevents timing side-channel leaks during digest checks.
- **Forensic Tamper Diagnosis (`verifyChain`)**: Detects `SEQUENCE_GAP`, `BROKEN_PREVIOUS_LINK`, and `PAYLOAD_MUTATED` down to the exact tampered `blockIndex`.

### 2.3 Live Self-Diagnostic & Compliance Certificate (`SystemSelfDiagnosticEngine`)

Runs 4 deterministic read-only mathematical invariants on live SSOT state (`runAudit`):

1. **`INV_01_STOCK_ZERO_DRIFT`**: Recomputes `initial + Σ(in) - Σ(out)` for every SKU and compares against `reportedCurrentStock` (`|drift| < 1e-6`).
2. **`INV_02_REFERENTIAL_INTEGRITY`**: Verifies zero dangling machine foreign keys across all corrective work orders and preventive schedules.
3. **`INV_03_LOTO_SAFETY_CLOSURE`**: Verifies zero closed work orders where LOTO lockout/tagout was required yet not verified/removed (`ISO 45001` safety gate).
4. **`INV_04_ASSET_HIERARCHY_ACYCLIC`**: Runs 3-color DFS cycle detection across `parentMachineId` references to guarantee a strict DAG (zero circular asset loops).

Emits a SHA-256 signed `SystemIntegrityCertificate` (`CERT-NEXUS-YYYYMMDD-...`) suitable for print/audit archiving.

### 2.4 Physical Presence & Anti-Pencil-Whipping Verifier (`PhysicalPresenceVerifier`)

Prevents fake desktop closures ("pencil-whipping") of shopfloor preventive or corrective work orders:

- **Signed Physical Asset QR (`generateAssetQrPayload`)**: Issues `NEXUS-QR-V1|<assetId>|<siteCode>|<HMAC-SHA256-16hex>` signed with a site secret; verified in constant time against tampered tags or swapped machines.
- **Live Camera Evidence Guard**: Rejects `GALLERY_UPLOAD` photos when live photo proof is required (`GALLERY_UPLOAD_REJECTED`).
- **Evidence Hash Deduplication**: Flags recycled evidence photos already submitted on prior work orders (`DUPLICATE_EVIDENCE_IMAGE_HASH`).
- **Clock & Physics Guards**: Detects `CLOCK_ROLLBACK_DETECTED` (`completedAt < startedAt`) and `IMPOSSIBLE_EXECUTION_SPEED` when actual elapsed duration is below the minimum credible fraction (default `15%`) of the planned task duration.

### 2.5 Autonomous Offline HTML Vault (`AutonomousHtmlVaultGenerator`)

Eliminates vendor lock-in permanently: generates a **single, standalone `.html` file** readable in any browser 10+ years from now without servers, CDNs, or JavaScript frameworks:

- **Zero External Requests**: Inline CSS + minimal inline search script (`0` external `<script>`, `<link>`, or font URLs).
- **Strict XSS Hardening**: Escapes `&`, `<`, `>`, `"`, `'`, and `/` on every factory name, SKU, machine name, and work order description before HTML interpolation.
- **Operational Utility**: Live client-side search filter, low-stock red highlighting (`<tr class="low">`), executive summary KPIs, and an embedded SHA-256 vault checksum seal.

---

## 3. Automated Forensic Verification

Covered by **`src/tests/unit/ZeroTrustVerificationEngines.test.ts`** (`13` deterministic + `fast-check` property-based tests):
- Algebraic property test (`fast-check` 100 runs) proving exact zero-drift Stock Balance equivalence.
- Mathematical bounds & monotonicity test (`fast-check`) proving Weibull conditional probability invariants.
- Canonical JSON key-order invariance (`fast-check`) + cryptographic SHA-256 tamper detection (`PAYLOAD_MUTATED` & `BROKEN_PREVIOUS_LINK`).
- Live self-diagnostic invariant failure & pass detection (`INV_01`–`INV_04`) + certificate signing.
- Anti-pencil-whipping HMAC QR verification, forged QR rejection, gallery upload rejection, recycled photo hash detection, and impossible execution speed detection.
- Sovereign HTML Vault XSS neutralization (`<script>` & `<img onerror>`), zero external CDN/script checks, low-stock row marking, and Empty Factory SSOT integration.
