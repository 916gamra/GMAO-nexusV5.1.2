# 🏛️ AGENTS.md — GMAO/EAM Nexus (v5.1.3) Engineering Constitution & Agent Gateway

> **STOP — READ THIS FIRST (Token & Context Discipline):**
> Do **NOT** crawl `/docs` or read all markdown files automatically. This file is the authoritative gateway. Open secondary files **only** when your specific task requires them.

---

## 1. Core Architectural Truths (Non-Negotiable)

1. **Single Source of Truth (SSOT):**
   - Application state lives in `src/store/useGmaoStore.ts`, persisted exclusively via `src/application/DataGateway.ts` and canonical `STORAGE_KEYS` (`src/infrastructure/persistence/storageKeys.ts`), governed by the 6-layer write-authority contract in [`docs/STORAGE_CONTRACT.md`](./docs/STORAGE_CONTRACT.md).
   - **Excel is NOT the internal SSOT:** Excel (`excelEngineService.ts` / `excelMirrorService.ts`) is strictly for import, export, and host-side mirror backup.
2. **Zero Silent Seed Reinjection & Unified Ingestion Gateway:**
   - Empty collections (`0` records) are valid factory states. Never auto-inject demo seeds when storage is empty or short.
   - Demo data loads **exclusively** via explicit user action (`DataGateway.loadDemoData` / `loadDemoSection` validated via `validateAndCommitDemoBundle`), and **no production module outside `src/application/DataGateway.ts` may import `src/data/*.json`**.
   - Structured catalog and asset ingestion (`REF_PARC`, `REF_PERSONNEL`, `ASSETS_MACHINES`, `REF_PDR`, `PM_CATALOG`, `ENTREPOT_BOM`, `CM_CATALOG`, and `DEMO_BUNDLE`) must pass through `src/services/import/unifiedImportPipeline.ts` (`docs/DATA_INGESTION_AND_BUNDLES.md`) using **only** official templates (`templates/import/*.template.json`, Type A `.xlsx` workbooks bearing `README_TYPE_A` via `src/services/import/typeAExcelBridge.ts`) or Type A round-trip exports (`exportRefParcBundle` / `exportRefPersonnelBundle` / `exportAssetsMachinesBundle` / `exportRefPdrBundle` / `exportPmCatalogBundle` / `exportEntrepotBomBundle` / `exportCmCatalogBundle`); operational screen exports (Type B) are explicitly labeled non-reimportable and blocked by `executeGuardedGlobalFileImport` (`useAppExcelOperations.ts`) and `handleDirectFileLink` (outbound mirror only). `DataGateway.initRealStock` and `DataGateway.loadDemoSection` route through `UnifiedImportPipeline`, `PreventiveService.bulkImportTasks` enforces active registered machine FKs and execution-history replace protection, and non-dryRun pipeline commits notify LAN host server sync cleanly. Stock movements (`Sortie / Entrée / Ajustement` and `Sortie rapide`) are live guarded transactions—not Level 2 `REF` bundles—and are never bulk-imported via `UnifiedImportPipeline`. When `START_MODE === 'empty'`, all counters and tables remain `0` across reloads (`F5`).
3. **Stock Math Invariant:**
   - `stockActuel = stockInitial + entrées − sorties` computed exclusively via `src/application/IncrementalStockIndex.ts` and `src/domain/pdr/services/StockCalculationService.ts` (re-exported via `src/core/domain/services/StockCalculationService.ts`).
   - Do **not** modify `IncrementalStockIndex` or `StockCalculationService` unless a numeric bug is proven with a failing test case. Never combine direct stock mutation with a `Sortie` movement (prevents double deduction).
4. **3-Tier Asset, Blueprint & BOM Nexus Philosophy (Strict Separation of Concerns):**
   - **Tier 1 (`Family` & `Template`):** Standard industrial classification and technical catalog specifications (`puissance`, `vitesse`, manufacturer model).
   - **Tier 2 (`Machine Registered` — Physical Shopfloor Asset):** The real machine on the shopfloor (`gmao_machines_v2`). It **exclusively owns** its physical location (`id_zone_default` / `Zone`), assigned `technician`, live operating counter (`compteur_actuel` / `meterReadings`), and physically mounted `Components`, `Parts`, and `PDR` (`machineElementsLedger` / `warehouseItems`).
   - **Tier 3 (`Blueprint` — Virtual Cognitive Fingerprint):** A dynamic engineering knowledge twin (`gmao_blueprints_v2`) linked to `Template` / `Machine`. It accumulates learned maintenance knowledge (`components_theoriques`, `parts_theoriques`, `pdr_theoriques`, `preventivePlanItems`, `commonFailures`) across corrective and preventive interventions. **A `Blueprint` is virtual: it NEVER owns a physical `Zone` or `Technician`.**
   - **Operational Line Grouping (`MACHINE | LINE` only):** Optional `parent_id` and `asset_level` (`'MACHINE' | 'LINE'`) on `machines` are strictly for operational line/parent-machine KPI rollup (`src/utils/assetHierarchy.ts`). Never conflate `Zone` (geography) or internal `Components/Parts` (`Entrepôt/Nexus`) with `parent_id`, and never inherit `Zone`, `Family`, or `Blueprint` from a parent line.
5. **Temporal Memory, Explicit Lifecycles & Maker-Checker Governance:**
   - **Preventive Maintenance (Calendar + Meter):** Completing a task records an immutable dated `PreventiveExecution` (`src/application/services/preventive/ExecutionService.ts` → `STORAGE_KEYS.PREVENTIVE_EXECUTIONS`) with `periodMonth (YYYY-MM)` and advances meter thresholds (`MeterService.ts`) when applicable.
   - **Corrective Maintenance:** Work orders enforce guarded transitions via `src/domain/corrective/services/WorkOrderStateMachine.ts` (`DEMANDE ➔ BT_PLANIFIE / EN_COURS / EN_ATTENTE_PDR ➔ CLOTURE`).
   - **Maker-Checker Validation (`VAL-1..VAL-5`):** Field technician executions (`BT`, preventive executions, `sortieDemands`) enter `PENDING_VALIDATION` without deducting `rawStock` until approved by a supervisor/manager (`validationReconciliation.ts`).
6. **Institutional Append-Only Audit Ledger (`AUDIT_EVENTS`):**
   - Critical state mutations (initial stock/price adjustments, machine archive/restore, maker-checker approvals/rejections, replenishment `PO` lifecycle, and financial budget updates) record immutable before/after events via `DataGateway.appendAuditEvent` (`store.appendAuditEvent` → `STORAGE_KEYS.AUDIT_EVENTS`).
7. **Referential Discipline & Safe Archive:**
   - Dropdowns for new PM tasks, WOs, and movements must use `filterActiveMachines(machines)` (`src/utils/activeMachines.ts`) from registered `machines` — never hardcoded fallback machine lists.
   - Machines or personnel with historical movements/interventions must be soft-archived (`status: 'ARCHIVEE'` / `is_active: false`), never hard-deleted into orphans. Archiving a parent line detaches its children cleanly (`detachChildrenOnParentArchive`).
8. **LAN Host & Security Boundaries (`server.ts`):**
   - Respect `X-GMAO-API-TOKEN` authentication, `ALLOWED_ENTITIES` allowlist, fail-closed RBAC role guards (`AuthorizationService.tsx` / `serverRbacPolicy.ts` / `x-gmao-role`), serialized atomic disk writes (`writeQueue`: `.tmp` → `rename`), and `version` / `409 Conflict` checks.
9. **Minimal Diffs:**
   - Change only what the task requires. No drive-by refactors, no unrequested UI redesigns, no hardcoded secrets.
10. **NEXUS GMAO Visual Identity, 60-30-10 Accent Engine & 3-Mode Display:**
   - Visible UI branding is **NEXUS GMAO** (do **not** rename `metadata.json`, `package.json`, `STORAGE_KEYS`, `data/ciob_gmao.db`, or test-pinned internal/OpenAPI strings).
   - Official app emblem (`NexusBrandIcon.tsx` / `public/icon.svg`): pure circular (`rounded-full`) frosted light-glass badge with clean `CircuitBrainIcon` in Sea Blue (`#3c8ce0` / `var(--color-accent-500)`) and **zero orbital rings/atoms**.
   - Default accent is `Bleu Nexus` (`'blue'`, calibrated to `hsl(210, 70%, 55%)` = `#3c8ce0` / `#247ad3` matching `NeuralWatermark`) via `src/presentation/theme/themeRegistry.ts`, preserving `Vert Usine` (`'emerald'`), `Indigo`, and `Ardoise`, alongside the 3-mode display architecture (`light | sidebar_dark | dark`). Operational safety colors (Emerald/Amber/Rose) stay static.
   - **Official Icon Badge Standard (`.nexus-icon-box`):** Section headers, quick-access tiles, and pulse cards use the elevated crisp white square frame (`.nexus-icon-box`: white surface + subtle border + soft shadow in Light Mode; elevated dark glass surface in Obsidian Dark Mode) — **never** flat pastel-tinted icon boxes. Inside the frame, each SVG icon carries its authentic designated page color (`Preventive`: indigo, `Corrective / Wrench`: amber, `Nexus`: teal, `Stock / Orders`: cyan, `Sorties & Entrées`: dual-color `SortieEntreeIcon`, `Parc Machines / Factory`: emerald, `Entrepôt`: indigo, `Zones / Users`: purple, `Excel`: emerald, `Guide`: amber).

---

## 2. Targeted Documentation Routing (Read Only When Needed)

| Need | Authoritative File | Rule |
| :--- | :--- | :--- |
| **Session Continuity, Recent Changes & GitHub Exclusions** | [`AGENT_HANDOFF.md`](./AGENT_HANDOFF.md) | Read at the start of a migrated/new session to restore exact visual/theme invariants, `.gitignore` rules, and test-pinned boundaries. |
| **Implemented Capabilities & Code Pointers** | [`CAPABILITIES_AND_STRENGTHS.md`](./CAPABILITIES_AND_STRENGTHS.md) | Read when verifying existing features, services, or automated test coverage. |
| **Architecture & ADR Decisions** | [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Read when reviewing system boundaries, 3-Tier Asset/Blueprint architecture, or ADRs (`ADR-01` to `ADR-10`). |
| **Canonical Storage Keys & FK Schema** | [`docs/DATA_SSOT.md`](./docs/DATA_SSOT.md) | Read when touching persistence, `STORAGE_KEYS`, migrations, or entity relationships. |
| **6-Layer Storage Authority & Conflict Contract** | [`docs/STORAGE_CONTRACT.md`](./docs/STORAGE_CONTRACT.md) | Read before touching SQLite/LAN sync, `DataGateway`, `GMAO_Data`, `OPFS` WAL, or adding any new persistence key. |
| **Layered Data Ingestion & Bundles (`REF_PARC` / `ASSETS`)** | [`docs/DATA_INGESTION_AND_BUNDLES.md`](./docs/DATA_INGESTION_AND_BUNDLES.md) | Read when working on `UnifiedImportPipeline`, bundle schemas, or seed boundaries. |
| **Dual-Key Gate & Commercial License (`LOGIN-LICENSE-P0`)** | [`docs/SECURITY_LICENSE_GATE.md`](./docs/SECURITY_LICENSE_GATE.md) | Read when working on `LicenseGateService`, `AuthService.login`, or license rotation. |
| **Closed-Loop OR & Formal Engines (`ADR-15`)** | [`docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md`](./docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md) | Read when touching `PhysicalUnits`, `FiniteStateModelChecker`, `SuccinctBitsetTrigramIndex`, Bayesian, Knapsack PM, Poisson spares, or TOPSIS engines. |
| **Documentation Map** | [`DOCS_INDEX.md`](./DOCS_INDEX.md) | Read when looking up the exact documentation file for a specific module or screen. |
| **Specific UI Screen Specs** | `docs/*_VIEW.md` | Open **only** the single `*_VIEW.md` matching the screen you are actively editing. |

---

## 3. Curated On-Demand Engineering & UI Polish Skills (`.agents/skills/`)

> **Token Discipline & Visual Precedence:** Open a local skill file **only** when the active task matches its scope. Every file below is plain, audited Markdown (no third-party scripts). When using any UI/Design skill for final polish or retouches, [`docs/DESIGN_SYSTEM_UI_UX.md`](./docs/DESIGN_SYSTEM_UI_UX.md) and **Section 1 Rule 10** (`NEXUS GMAO` brand, `Bleu Nexus #3c8ce0`, 3-mode display, Samsung One UI 8 mobile grammar) **always take precedence** over generic palettes or templates.

| Skill | Trigger Scope | Path |
| :--- | :--- | :--- |
| **`frontend-design`** | Visual hierarchy, typography, restraint, anti-generic self-critique, and crisp UI microcopy | [`.agents/skills/frontend-design/SKILL.md`](./.agents/skills/frontend-design/SKILL.md) |
| **`senior-frontend`** | Production UI polish checklist (`references/ui-checklist.md`: WCAG 2.2, focus, forms, `tabular-nums`, `min-w-0`, dark mode) | [`.agents/skills/senior-frontend/SKILL.md`](./.agents/skills/senior-frontend/SKILL.md) |
| **`tailwind-patterns`** | Tailwind CSS v4 `@theme` tokens, container queries, and clean utility composition | [`.agents/skills/tailwind-patterns/SKILL.md`](./.agents/skills/tailwind-patterns/SKILL.md) |
| **`react-ui-patterns`** | Loading/empty/error states, progressive disclosure, optimistic UI, zero spinner flash | [`.agents/skills/react-ui-patterns/SKILL.md`](./.agents/skills/react-ui-patterns/SKILL.md) |
| **`mobile-design`** | Touch psychology (48dp/thumb-zone), mobile typography, OLED dark contrast, and navigation (`solo-field-ledger` One UI 8) | [`.agents/skills/mobile-design/SKILL.md`](./.agents/skills/mobile-design/SKILL.md) |
| **`accessibility-auditor`** | WCAG 2.1 AA, keyboard listeners (`S1082`), semantic tables (`S5256`) | [`.agents/skills/accessibility-auditor/SKILL.md`](./.agents/skills/accessibility-auditor/SKILL.md) |
| **`systematic-debugging`** | Any bug, failing test, CI/build error, or crash (root-cause-first) | [`.agents/skills/systematic-debugging/SKILL.md`](./.agents/skills/systematic-debugging/SKILL.md) |
| **`verification-before-completion`** | Mandatory fresh command/test verification before claiming completion | [`.agents/skills/verification-before-completion/SKILL.md`](./.agents/skills/verification-before-completion/SKILL.md) |
| **`code-reviewer`** | Diff/PR review for correctness, security, concurrency, and missing tests | [`.agents/skills/code-reviewer/SKILL.md`](./.agents/skills/code-reviewer/SKILL.md) |
| **`typescript-pro`** | Strict typing (`tsconfig.strict.json`), generics, and inference fixes | [`.agents/skills/typescript-pro/SKILL.md`](./.agents/skills/typescript-pro/SKILL.md) |
| **`react-best-practices`** | Eliminating render waterfalls, bundle bloat, and hook bottlenecks | [`.agents/skills/react-best-practices/SKILL.md`](./.agents/skills/react-best-practices/SKILL.md) |
| **`react-component-performance`** | Profiling & isolating fast-changing state in heavy tables/dashboards | [`.agents/skills/react-component-performance/SKILL.md`](./.agents/skills/react-component-performance/SKILL.md) |
| **`zod-validation-expert`** | Strict schema validation, ingestion transforms, and boundary guards | [`.agents/skills/zod-validation-expert/SKILL.md`](./.agents/skills/zod-validation-expert/SKILL.md) |
| **`progressive-web-app`** | Offline-first PWA (`solo-field-ledger`), Workbox SW, and installability | [`.agents/skills/progressive-web-app/SKILL.md`](./.agents/skills/progressive-web-app/SKILL.md) |
| **`security-review`** | Auth/RBAC, XSS/storage sanitization (`S8475`), secrets, and API routes | [`.agents/skills/security-review/SKILL.md`](./.agents/skills/security-review/SKILL.md) |
| **`npm-supply-chain-check`** | Mandatory registry/OSV/advisory vetting before installing npm packages | [`.agents/skills/npm-supply-chain-check/SKILL.md`](./.agents/skills/npm-supply-chain-check/SKILL.md) |

---

## 4. Grand Master Engineering & Architecture Skills — Dynamic Skill Routing (`.agents/skills/*.md`)

> **Token Discipline:** Load only the 1–2 matching protocols below before designing or modifying core engines, storage, or verification suites. These 11 protocols complement (never replace) Section 1 invariants and the 16 UI/audit skills in Section 3.

| Task Trigger / Domain | Skill Protocol | Path |
| :--- | :--- | :--- |
| **New domain engines, branded units, discriminated unions, Functional Core** | **`grandmaster-domain-architect`** | [`.agents/skills/grandmaster-domain-architect.md`](./.agents/skills/grandmaster-domain-architect.md) |
| **State machines, conservation laws, `fast-check` property proofs, edge-case testing** | **`formal-verification-and-pbt`** | [`.agents/skills/formal-verification-and-pbt.md`](./.agents/skills/formal-verification-and-pbt.md) |
| **OPFS/WAL binary envelopes, SHA-256/FNV-1a tamper checks, RBAC, XSS, Zero Silent Seed** | **`offline-first-security-auditor`** | [`.agents/skills/offline-first-security-auditor.md`](./.agents/skills/offline-first-security-auditor.md) |
| **Hot loops, TypedArrays, bitsets, columnar scans, `< 8ms` main-thread budget** | **`high-performance-algorithms`** | [`.agents/skills/high-performance-algorithms.md`](./.agents/skills/high-performance-algorithms.md) |
| **Shop-floor touch UX (`>= 44px`), RTL/LTR symmetry, Poka-Yoke confirmations** | **`industrial-ux-ergonomics`** | [`.agents/skills/industrial-ux-ergonomics.md`](./.agents/skills/industrial-ux-ergonomics.md) |
| **ISO 14224, EN 13306, IEC 81346, ISO 55000, ISO 10012, TPM, OR math** | **`industrial-reliability-and-or`** | [`.agents/skills/industrial-reliability-and-or.md`](./.agents/skills/industrial-reliability-and-or.md) |
| **Schema migrations, `GMAO_Data`/IndexedDB backward compat, blast-radius audits** | **`zero-regression-refactoring-surgeon`** | [`.agents/skills/zero-regression-refactoring-surgeon.md`](./.agents/skills/zero-regression-refactoring-surgeon.md) |
| **Large codebase navigation, surgical line-slice reads, minimal diffs** | **`token-economy-and-context-mastery`** | [`.agents/skills/token-economy-and-context-mastery.md`](./.agents/skills/token-economy-and-context-mastery.md) |
| **Data-first modeling, parse-don't-validate, eliminating premature abstractions** | **`mature-engineering-taste-and-philosophy`** | [`.agents/skills/mature-engineering-taste-and-philosophy.md`](./.agents/skills/mature-engineering-taste-and-philosophy.md) |
| **OPFS, `CompressionStream`, `navigator.locks`, `BroadcastChannel`, Workers** | **`modern-web-platform-superpowers`** | [`.agents/skills/modern-web-platform-superpowers.md`](./.agents/skills/modern-web-platform-superpowers.md) |
| **Researching unfamiliar industrial standards & building micro-verifier scripts** | **`autonomous-industrial-research-and-tooling`** | [`.agents/skills/autonomous-industrial-research-and-tooling.md`](./.agents/skills/autonomous-industrial-research-and-tooling.md) |

