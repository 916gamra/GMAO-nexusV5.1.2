# 🧠 AGENT_HANDOFF.md — NEXUS GMAO (v5.1.3) Continuity & Migration Capsule

> **Purpose:** Complete engineering context transfer for a new AI agent session when migrating/cloning this repository into a fresh workspace or new Google AI Studio project.
> **Read order in a new session:** `AGENTS.md` ➔ `AGENT_HANDOFF.md` (this file) ➔ only the specific `docs/*` file relevant to the user's new request.

---

## 1. Executive Snapshot (State at Migration)

- **Product Brand (UI):** **NEXUS GMAO** (Industrial Maintenance & Digital Twin Platform, 100% Offline-First + LAN Host).
- **Version:** `5.1.3` (`package.json` `"name": "gmao-eam-nexus"`, `metadata.json` `"name": "GMAO-EAM-nexusV5.1.3"` — **never rename either**).
- **Verified Baseline Quality (all green before migration):**
  - `npm run typecheck` (`tsc --noEmit`): **0 errors**
  - `npm run lint` (`eslint .`): **0 errors** (1 known upstream TanStack Virtual compiler warning in `GmaoIndustrialDataGrid.tsx:125`)
  - `npm run build` (`vite build`): **PASS**
  - Targeted UI / Layout / Auth / Loader Vitest suites (`31/31`): **PASS**
  - Playwright E2E (`e2e/specs/gmao.spec.ts`): strict-mode locator fixed + `<title>` assertion synced to `/NEXUS GMAO/i` (re-run full `npm test` and `npm run test:e2e` as first sanity check in the new environment).

---

## 2. Recent Completed Milestones (What Already Happened — Do NOT Redo)

1. **Strict TypeScript Cleanup:** Resolved all type mismatches in `NexusEngine.ts`, `BlueprintMachineView.tsx`, `AppearanceLayoutSelector.tsx` (`ShellMode` / `WorkspaceThemeMode`), and unit test fixtures (`DashboardSoloExpertStep2.test.tsx`, `Phase7AssetBomNexus.test.ts`).
2. **Codebase Hygiene & Dead Code Purge:** Removed obsolete migration plans, dead files, and redundant artifacts while preserving active tests and authoritative docs.
3. **E2E Reliability Fixes:** Fixed strict-mode ambiguity in `e2e/specs/gmao.spec.ts` and synced title assertion to `NEXUS GMAO`.
4. **Visual Identity, 60-30-10 Theme Engine & NEXUS GMAO Rebrand (Latest Milestone):**
   - **Official App Icon (`NexusBrandIcon.tsx` + `public/icon.svg` + 4 PWA PNGs):**
     - **Pure circular (`rounded-full`) frosted light-glass button badge** harmonizing with circular Header/Sidebar buttons (`from-white to-slate-50/95` in light mode; `dark:from-slate-900 dark:to-slate-950` in `.dark`).
     - Houses the clean **`CircuitBrainIcon` in Sea Blue (`#3c8ce0` / `var(--color-accent-500)`)** with **ZERO orbital rings or floating atom dots** (explicit user design preference — never re-add atoms/rings to the app icon; orbital atoms belong exclusively to `NeuralWatermark` page loaders).
     - All 4 PWA PNGs (`public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`) were freshly rasterized from `public/icon.svg` (`#eef5fc` maskable background).
   - **Exact Sea Blue Color Calibration (`Bleu Nexus` — Default Accent):**
     - Calibrated to the exact `NeuralWatermark` blue: `hsl(210, 70%, 55%)` = **`#3c8ce0`** (`--color-accent-500`) and **`#247ad3`** (`--color-accent-600`).
     - **Do NOT darken back to `#2563eb` / `#1d4ed8`** — the user explicitly rejected darker royal blue in favor of luminous `#3c8ce0`.
     - Accent registry SSOT: `src/presentation/theme/themeRegistry.ts` (`DEFAULT_ACCENT_ID = 'blue'`, keeping `'emerald'` (`Vert Usine`), `'indigo'`, `'slate'`, extensible for future accents).
   - **3-Mode Display Architecture (`WorkspaceThemeMode = 'light' | 'sidebar_dark' | 'dark'`):**
     - `'light'`: Light workspace + Light sidebar (`data-theme="light"`, `data-sidebar-theme="light"`, no `.dark`).
     - `'sidebar_dark'`: Contrast mode — Light workspace + Dark sidebar (`data-theme="sidebar_dark"`, `data-sidebar-theme="dark"`, no `.dark`).
     - `'dark'`: Full Deep Industrial Slate Dark Mode (`data-theme="dark"`, `data-sidebar-theme="dark"`, `html.dark`).
     - Hydrated pre-React in `index.html` boot script and `src/presentation/components/layout/appearanceBootstrap.ts`, and managed in `AppearanceLayoutSelector.tsx` (with `data-preview-theme` isolation so dark mode CSS never corrupts live light preview cards).
   - **Semantic Dual-Tone Iconography (Mirrored Sidebar ⇄ Page Headers):**
     - `sortie`: dual-tone `SortieEntreeIcon` (`data-testid="sidebar-sortie-dualtone-icon"`).
     - `dashboard` (Blue), `validation_center` (Rose), `shift_weekly_report` (Amber), `executive_report` (Indigo), `finance` (Emerald) — mirrored between `MobileSidebarDrawer.tsx` and `PageHeaderIcon` in their respective views.
   - **NEXUS GMAO Visible Rebrand:**
     - Removed visible `CIOB` / `Ciob PDR [XLS]` branding from `Header.tsx`, `MobileSidebarDrawer.tsx`, `LoginScreen.tsx`, `SplashScreen`, `AppBootGuard.tsx`, `NeuralLoader.tsx`, `PWAInstallButton.tsx`, `AppearanceLayoutSelector.tsx`, `index.html`, `manifest.json`, and `vite.config.ts`.

---

## 3. Critical "Do Not Break" Boundaries (Legacy / Test-Pinned Invariants)

Never blindly find-and-replace `CIOB` across the whole repo! The following identifiers are **intentionally preserved** for backward compatibility, persistence continuity, and existing automated tests:

| Area | Preserved Value | Reason |
| :--- | :--- | :--- |
| `metadata.json` | `"name": "GMAO-EAM-nexusV5.1.3"` | AI Studio platform identity constraint (never rename). |
| `package.json` | `"name": "gmao-eam-nexus"` | Package/release pipeline continuity. |
| `STORAGE_KEYS` (`storageKeys.ts`) | `gmao_*` keys | Persisted LocalStorage / IndexedDB SSOT keys. |
| SQLite DB filename (`server.ts`) | `data/ciob_gmao.db` | Existing Windows/LAN deployments & `SqlitePersistenceEngine.test.ts`. |
| OpenAPI spec (`swagger`) | `'CIOB GMAO API'` | Asserted in `src/tests/integration/EnhancementsAndSsotIntegration.test.ts`. |
| i18n root key `app.title` | `'CIOB GMAO Light'` | Asserted in `src/tests/unit/I18nSystem.test.ts`. |
| `MachinePassport360Modal` footer | `'CIOB GMAO Nexus v...'` | Asserted in `src/tests/unit/Group02ParcMachinesAuditFixes.test.tsx:479`. |
| Operational Safety Colors | Emerald=OK, Amber=Alert, Rose=Critical | Must remain immutable across all accent themes & display modes. |
| Arabic LTR Lock | `document.documentElement.dir = 'ltr'` | Tested invariant in `LayoutHeaderSidebarPhaseA.test.tsx`. |

---

## 4. Key Files Map (Visual Identity, Theme & Layout System)

- **Theme Registry SSOT:** `src/presentation/theme/themeRegistry.ts`
- **Global Accent & Dark CSS:** `src/index.css`, `src/styles/watermark.css`, `src/styles/neural-loader.css`
- **Official Brand Icon & PWA Assets:** `src/presentation/components/common/icons/NexusBrandIcon.tsx`, `src/presentation/components/common/icons/CircuitBrainIcon.tsx`, `public/icon.svg`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`, `public/apple-touch-icon.png`, `public/manifest.json`, `scripts/tools/generate_icons.js`
- **Shell, Navigation & Appearance:** `index.html`, `vite.config.ts`, `src/presentation/components/layout/appearanceBootstrap.ts`, `MainLayout.tsx`, `Header.tsx`, `MobileSidebarDrawer.tsx`, `FloatingSidebar.tsx`, `TabsCapsuleBar.tsx`, `src/presentation/components/settings/AppearanceLayoutSelector.tsx`, `src/presentation/components/common/PWAInstallButton.tsx`
- **Auth & Boot:** `src/presentation/pages/auth/LoginScreen.tsx`, `src/presentation/components/common/loaders/AppBootGuard.tsx`, `NeuralLoader.tsx`, `NeuralWatermark.tsx`

---

## 5. GitHub Sync, Excluded Files & Security Protocol (CRITICAL FOR MIGRATION)

### 5.1 What IS Uploaded to GitHub (Verified Complete)
All source code (`src/**` including `src/data/**` via `!/src/data/`), all 7 Type A templates (`templates/import/*.template.json`), all PWA icons & SVG (`public/**`), all docs (`AGENTS.md`, `AGENT_HANDOFF.md`, `ARCHITECTURE.md`, `CAPABILITIES_AND_STRENGTHS.md`, `DOCS_INDEX.md`, `docs/**`), CI/Release workflows (`.github/workflows/**`), Windows/tool scripts (`scripts/**`), tests (`src/tests/**`, `e2e/**`), `server.ts`, `package.json`, `package-lock.json`, `metadata.json`, `index.html`, and `.env.example` **ARE** included in GitHub.

### 5.2 Files Intentionally Excluded by `.gitignore` (DO NOT Upload Secrets or Runtime State!)

| Ignored Path / Pattern | Why It Is Excluded from GitHub | Role & How It Works in the New Workspace |
| :--- | :--- | :--- |
| `.env`, `.env.local`, `.env.*.local`, `.env.production.local` | **Security / Secrets:** Contains private encryption & LAN tokens (`VITE_SECRET_KEY`, `VITE_CRYPTO_KEY`, `GMAO_API_TOKEN`, `GMAO_SESSION_SECRET`). **Never commit real values.** | `.env.example` IS committed as the template. In dev, the app falls back safely to isolated RAM/IndexedDB keystore + dev warning. In production (`NODE_ENV=production`), recreate `.env.local` using `openssl rand -hex 32` for each variable in `.env.example`. |
| `/data/` (`data/ciob_gmao.db`, `*-shm`, `*-wal`, `data/gmao_state.json`, `data/backups/`) | **Runtime Operational Data:** Local SQLite DB & WAL journals containing machine/user/session state from a specific workstation. | **Auto-recreated automatically** by `server.ts` on first boot (empty factory state). Never commit live factory DB files to Git. Note: `!/src/data/` ensures demo JSON seeds inside `src/data/` ARE uploaded. |
| `node_modules/` | Dependencies (~hundreds of MB). | Restored deterministically via `npm ci` (or `npm install`) from `package-lock.json`. |
| `dist/`, `dev-dist/`, `coverage/`, `test-results/`, `playwright-report/`, `lint_output*.txt`, `*.log` | Generated build, test coverage, and log outputs. | Rebuilt on demand via `npm run build`, `npm test`, `npm run test:e2e`. |
| `bun.lock`, `bun.lockb`, `yarn.lock`, `pnpm-lock.yaml` | Alternative package manager lockfiles that cause CI/cloud conflicts (`bun` exit 127). | Keep ignored. `package-lock.json` is the single authoritative lockfile. |
| `public/assets/aistudio/` | Temporary chat-uploaded screenshots from AI Studio conversations (never referenced by production code). | Safe to exclude permanently; ignore in `vite.config.ts` Workbox `globIgnores` as well. |
| `.aistudio/` | Internal AI Studio workspace metadata/artifacts. | Must remain ignored so Git stays portable and clean. |
| `/GMAO_x5f_Light_x5f_Template_x5f_V2_x5f_Formules.xlsx` | Legacy scratch Excel workbook at root. | Replaced by canonical `templates/import/*.template.json` & Type A Excel exports. |

### 5.3 Mandatory Security Rule for the Next Agent
- **NEVER weaken `.gitignore`** to commit `.env*`, `/data/*.db`, or `.aistudio/`.
- If `.gitignore` is ever reset during a repository import, **immediately restore** the exact exclusions listed in Section 5.2 (especially `.env`, `.env*.local`, `!.env.example`, `/data/`, `!/src/data/`, `.aistudio/`, and `bun.lock`).

---

## 6. First-Turn Verification Checklist for the New Session

When starting work in the migrated project, verify the new workspace in this order (avoid running heavy `tsc` + `vitest` + `vite build` simultaneously if container RAM is constrained):

1. **Check `.gitignore` & `.env.example`** match Section 5.2 (no leaked secrets, `!/src/data/` preserved).
2. **Install dependencies** if `node_modules/` is absent (`npm ci` or platform dependency installer).
3. **Run static checks:**
   - `npm run typecheck`
   - `npm run typecheck:server`
   - `npm run typecheck:strict`
   - `npm run lint`
4. **Run tests & build:**
   - `npm test`
   - `npm run build`
5. **Note on regenerating PWA PNG icons (if `public/icon.svg` is ever edited again):**
   - `sharp` / `rsvg-convert` may not be installed in container environments. If `scripts/tools/generate_icons.js` fails, rasterize `public/icon.svg` cleanly using Playwright Chromium (`omitBackground: true` for `192/512/180`, and `background: #eef5fc` with `0.78` inner scale for `pwa-maskable-512x512.png`).

---

## 7. Completed Industrial Standards Evolution (Waves 1–4 + R1–R5 — ✅ VERIFIED)

- **Reference:** [`docs/INDUSTRIAL_STANDARDS_ROADMAP.md`](./docs/INDUSTRIAL_STANDARDS_ROADMAP.md)
  - ✅ **Wave 1 (`ISO 14224`):** 4-Axis Failure Coding (`subsystem_code`, `failure_mode_code`, `failure_cause_code`, `maintenance_action_code`), FMEA cascading bar (`Iso14224CodingBar`), custom codes (`ISO14224_CUSTOM_CODES` across storage, `GMAO_Data/config/system_flags.json`, and 46-entity LAN `ALLOWED_ENTITIES`), `TEAM_FULL` uncoded governance warning, Root Cause Pareto, and `Iso14224FailureCatalog.test.ts`.
  - ✅ **Wave 2 (`EN 13306` + `CompTemplate` Inheritance):** Canonical `En13306StrategyType = 'SYSTEMATIC' | 'CBM'` (`normalizeEn13306StrategyType`), `RUNNING | SHUTDOWN` badges & filter, `acceptance_criteria` with nameplate placeholders, `CompTemplate` `default_pm_tasks` & `default_pdr_slots` auto-inheritance on mount/swap + RBAC-guarded `Master Update` + Blueprint conflict guard, and `ComponentTemplateInheritance.test.ts`.
  - ✅ **Wave 3 (`IEC 81346` + `Atomic Asset Swap`):** 4 Sub-Systems (`SYS-CTRL / PWR / MECH / UTIL`), deterministic `functional_location_tag` generator, `AssetSwapService` atomic swap (`SWAP_OUT`/`SWAP_IN`, zero `rawStock` touch, `AUDIT_EVENTS`), Bottom-Up `machineElementsLedger` capture, and `AssetSwapAndFunctionalTag.test.ts`.
  - ✅ **Wave 4 (`Closed-Loop Reliability & MDM`):** Mathematical `0.8 × MTBF ➔ PM` with `1S..6M` mapping (including `2M Bimestriel`), `Auto-Criticality ABC` (`B/C ➔ A`, `stock.edit` guarded), `ISO 22745` `Noun-Modifier` & `findSimilarStockItems` duplicate guard, and `ClosedLoopReliabilityAndMdm.test.ts`.
  - ✅ **Post-Wave Closure (`R1–R5` + Persistence/Guide Audit):** SSOT `normalizeIsoActivityCode`, full `Bimestriel (2M)` scheduler/UI parity, Type A `.xlsx` round-trip fidelity for `PM_CATALOG` (`iso_activity_code`, `strategy_type`, `machine_condition`, `acceptance_criteria`) and `ENTREPOT_BOM` (`default_pm_tasks_json`, `default_pdr_slots_json`), `GMAO_Data/config/finance_currency.json` preservation of `financialBudgetsByYear` & `exchangeRates`, and live `Guide Utilisateur` + `README.md` sync (**146 test files / 1,000 passing tests**).

---

## 8. User Working Style & Engineering Expectations

- **Language:** Explain clearly in Modern Standard Arabic (**فصحى واضحة**); keep code, identifiers, DB terms, and technical concepts in English.
- **Style:** Direct, analytical, concise, zero filler/praise, zero patchwork/hacky fixes ("ممنوع الغش أو الحلول الترقيعية").
- **Standard:** Principal Software Architect + Security Engineer discipline — read existing files first, enforce explicit state machines, strict types, fail-closed security, SSOT integrity, and clean minimal diffs.

---

## 9. Completed Module Hardening & Live Browser Verification (Batches 1–5 — ✅ VERIFIED)

- **Batch 1 — `Coûts & Budgets` (`finance`):** Hardened RBAC, accessibility, performance, and `SOLO_EXPERT` / `TEAM_FULL` parity across `FinanceModals.tsx`, `FinanceSubTabs.tsx`, and `FinanceView.tsx`. Added `src/tests/unit/FinanceGroupHardening.test.tsx` (7 tests).
- **Batch 2 — `Paramètres & Apparence` (`settings` & `appearance`):** Hardened security, accessibility, Obsidian Dark Mode, and `.nexus-icon-box` alignment across `settingsUi.tsx`, `SettingsNavTabs.tsx`, `AuditModals.tsx`, `BackupManagerModal.tsx`, `SettingsAdminTab.tsx`, `WorkspaceModeSelectorCard.tsx`, `AppearanceLayoutSelector.tsx`, and `SettingsView.tsx`. Added `src/tests/unit/SettingsAppearanceHardening.test.tsx` (6 tests).
- **Batch 3 — Live Chromium Audit (Finance + Settings & Appearance):** Verified modal flows, layout, and Dark Mode persistence across reload (`appearance-theme-dark`). Fixed `src/styles/neural-loader.css` (`@keyframes neuralFadeIn` ending with `transform: none` and `animation-fill-mode: backwards`) so `position: fixed` modals stay properly centered.
- **Batch 4 — `Nexus Matrix` (`nexus`) & `Guide & Manuel` (`guide`):** Upgraded `NexusModals.tsx`, `AssetSwapModal.tsx`, `NexusFleetRadar.tsx`, `NexusTreeView.tsx`, `NexusView.tsx`, and `GuideView.tsx` with Obsidian Dark Mode `dark:` styling, `.nexus-icon-box` frames, stack-safe `useModalDialogA11y` Escape/focus traps, ARIA roles/labels (`tablist`/`tab`, `aria-pressed`, `aria-expanded`, `htmlFor`/`id`), keyboard-accessible roadmap cards, `data-export-type="type_b"`, and `EMPTY_ARRAY` defaults. Added `src/tests/unit/NexusGuideHardening.test.tsx` (6 tests).
- **Batch 5 — Live Chromium Verification & Polish (`Nexus Matrix` + `Guide & Manuel`):**
  - Fixed `src/presentation/pages/system/GuideView.tsx` (`renderInlineFormatting`) to recurse up to `depth <= 3` inside bold/italic spans so nested inline code tokens (e.g., `` `As-Built` ``, `` `BOM Ledger` ``, `` `MONTE` ``) render as styled `<code>` pills instead of literal backticks (verified 21 nested `strong code` pills in live Dark Mode).
  - Fixed `src/presentation/pages/system/NexusView.tsx` header layout (`max-w-xl` subtitle, `xl:justify-end shrink-0`, `whitespace-nowrap` action buttons) so all toolbar actions sit cleanly on a single row at `1440×900`.
  - Confirmed `NexusView` empty-state card renders cleanly in Obsidian Dark Mode (`display: block`, `visibility: visible`, `opacity: 1`, `border-style: dashed`) with `.playwright-cli/b5-nexus-dark-check4.png` after confirming the earlier blank frame was captured mid-transition.
  - Extended `src/tests/unit/NexusGuideHardening.test.tsx` to assert nested inline code inside bold markdown renders properly.
  - Fixed CI test drift in `src/tests/unit/LayoutTabsCapsuleAndSidebarStep2.test.tsx` (matched responsive `min-w-[180px] sm:min-w-[215px] xl:min-w-[240px]` on `TabsCapsuleBar`) and `src/tests/unit/MachinePassportAndReplenishment.test.ts` (pinned `referenceDate: '2026-11-01'` for deterministic 60-day BER recurrence).
  - Full verified baseline: `npm run typecheck`, `npm run typecheck:server`, and `npm run typecheck:strict` (**0 errors**), `npm test` (**170/170 test files, 1,143/1,143 tests passed**), `npm run build` (**PASS**, main app + `solo-field-ledger`), and `npm run lint` (**0 errors**, 2 pre-existing warnings).

---

## 10. Central Coordinator Architecture & LAN Field-Ledger Bridge (Phases 1–5)

- **Phase 1 — RBAC Parity & Field Roster Separation (Done):** Closed UI↔server RBAC drift (`STRICT_ADMIN_ONLY_ENTITIES`, `replaceAll` strictly `ADMIN`, soft-archive-only rule for `RESPONSABLE_MAINTENANCE` on `technicians`), separated `showFieldRoster` from `showAccountControls` in `workspaceProfile.ts`, kept `AddMachineModal` technician default empty (`''`), and split Field Roster from RBAC auth accounts in `UtilisateursView.tsx` (`Phase1RbacAndFieldRosterSeparation.test.tsx`).
- **Phase 2 — `CENTRAL_COORDINATOR` Operating Mode (Done):** Added `CENTRAL_COORDINATOR` preset + `COORDINATOR_DIRECT` governance via `isDirectExecutionAllowedForActor` (`SOLO_EXPERT` → `ADMIN` only; `CENTRAL_COORDINATOR` → `ADMIN` + `RESPONSABLE_MAINTENANCE`), audited with `COORDINATOR_DIRECT_EXECUTION`. `TEAM_FULL` remains default and `SOLO_LIGHT` remains locked (`Phase2CentralCoordinator.test.tsx`).
- **Phase 3 — Dual Attribution, Anti-Gaming & Live HSE Guard (Done):** Added `src/core/governance/dualAttributionService.ts` (`recorded_by_*`, `executed_by_*`, `co_executors`, `entry_channel`, `validateProxySortieLinkage`, `evaluateHseComplianceForExecutor`, `canApplyHseOverride`) wired across corrective, preventive, stock, and workforce capacity modules (`Phase3DualAttributionAndProxy.test.tsx`).
- **Phase 4 — End-of-Shift Rapid Proxy Entry (Done):** Added `src/application/services/shiftRapidEntryService.ts` and lazy-mounted `ShiftRapidEntryModal.tsx` (Header `Saisie Poste` + `Alt+Shift+S`, gated to `CENTRAL_COORDINATOR` + `ADMIN`/`RESPONSABLE_MAINTENANCE`) with explicit empty executor default, pre-validated stock sufficiency, LOTO FSM deferral, and live HSE warnings (`Phase4ShiftRapidEntry.test.tsx`).
- **Phase 5 — LAN Field-Ledger API, Idempotency & Wired Client (Done — Unit/Integration Verified):**
  - **Server routes (`src/server/routes/fieldLedgerRoutes.ts`, mounted before `entityRoutes.ts` in `server.ts` with shared `withStateMutationLock` and guarded in `authenticateApi.ts`):** `GET /api/gmao/field-ledger/snapshot` (`GMAO_NEXUS_SOLO_BRIDGE_V1` + live stock balances + active `fieldRoster`, excluding archived machines), `POST /api/gmao/field-ledger/return` (durable restart-safe `envelopeId` idempotency in persisted `dbState.auditEvents`, atomic `409 STOCK_NEGATIVE_PREVENTED` rollback, Dual Attribution for Coordinators, and `clampMakerCheckerRecordForRole` + pending `sortieDemands` clamping for `TECHNICIEN`/`OPERATEUR`), and `GET /api/gmao/field-ledger/envelopes` (`ADMIN`/`RESPONSABLE_MAINTENANCE` only).
  - **Client & Offline Fallback (`src/services/fieldLedgerLanClient.ts`):** Wired into `AuthenticatedApp.tsx` (initial load, `storage`, `BroadcastChannel`, and `focus` return ingestion: tries LAN first, never bypasses server `400/403/409` rejections, falls back seamlessly to local `localStorage` + `BroadcastChannel` bridge when offline) and into Field Ledger launch buttons (`Header.tsx`, `MobileShell.tsx`, `SupervisoryMobileCockpit.tsx` via `launchFieldLedgerPreferLan`).
  - **Tests:** `src/tests/unit/Phase5LanFieldLedgerApi.test.ts` + `src/tests/unit/Phase5FieldLedgerLan.test.ts` + `src/tests/unit/soloFieldLedgerBridge.test.ts`.
  - **Explicit Scope Boundaries:** `SOLO_LIGHT` remains locked; the same-browser `localStorage` + `BroadcastChannel` bridge remains active as the offline fallback; full Playwright browser E2E coverage for the `CENTRAL_COORDINATOR` + Shift Rapid path is not yet a blocking CI gate.

---

## 11. Industrial Capabilities Evolution — Wave 1 (Done — Verified & Documented)

- **Pillar 1A — PO Receipt ➔ `EN_ATTENTE_PDR` Auto-Unblock:** Pure `src/domain/stock/poReceiptUnblockService.ts` wired into `stockSlice.ts` (`handleReceiveReplenishmentOrder`) and `StockReplenishmentModal.tsx`; preserves `StockCalculationService` math untouched, advances covered `ACHAT` `needRequests` (`APPROVISIONNEMENT ➔ RECU_STRUCTURE`), unblocks eligible `EN_ATTENTE_PDR` BTs (`EN_ATTENTE_PDR ➔ BT_PLANIFIE`) only when zero blocking needs/workshop orders remain, appends a `PDR_UNBLOCKED` stream entry, and emits `BT_AUTO_UNBLOCKED_ON_PO_RECEIPT` audit event.
- **Pillar 1B — Live Machine Warranty/OEM Guard & Monthly Production Loss:** Pure `src/domain/machines/warrantyGuardService.ts` + `<WarrantyGuardBanner />` wired into `DemandesInterventionModals.tsx` (DI creation & BT conversion) and `ShiftRapidEntryModal.tsx`. Extended `MonthlyReportCalculationService.ts` and `MonthlyExecutiveReportView.tsx` (`monthly-production-loss-strip`) with `productionLossCost` (`Σ downtimeHours × cout_arret_horaire`), `totalIndustrialImpactCost`, `machinesWithDowntimeCostCount`, and `productionLossCostDelta`.
- **Pillar 1C — Work Order Interactive Stream, Offline WebP Vault & LAN Media API:** Lightweight `work_order_stream` (`src/types/workOrderStream.ts`, zero raw base64 in `localStorage`/SSOT) + `WorkOrderStreamDrawer.tsx` integrated into `BonsTravailTab.tsx` + RBAC-guarded `handleAppendWorkOrderStreamEntry` (`WORK_ORDER_STREAM_UPDATED`). Client WebP compressor (`<= 1280px`, `<= 450 KB`) + IndexedDB LRU vault (`src/infrastructure/persistence/workOrderMediaVault.ts`, `gmao_wo_media_vault_v1`, max 120 blobs / 45 MB). Optional LAN sync via `src/services/workOrderMediaClient.ts` and `src/server/routes/mediaRoutes.ts` (`/api/gmao/media`, mounted before `entityRoutes` in `server.ts`, fail-closed session + RBAC guards in `authenticateApi.ts`, magic-byte validation, `path.resolve` confinement, atomic `.tmp` → rename writes, `nosniff`).
- **Tests & Docs Synced:** `Wave1IndustrialCapabilities.test.tsx`, `Wave1MediaLanApi.test.ts`, in-app `Guide Utilisateur` (`docs/modules/01-stock-pdr/*`, `04-corrective-di-bt/*`, `06-pilotage-gouvernance/page-*-executive-report.md`, `GuideView.tsx` roadmap), `CAPABILITIES_AND_STRENGTHS.md`, `DOCS_INDEX.md`, and `AGENT_HANDOFF.md`.

---

## 12. Industrial Capabilities Evolution — Wave 2 (Done — Verified & Documented)

- **Pillar 2A — Structured PM Checklists (`Gammes de Contrôle`) + Automatic Corrective DI:** Types (`src/types/preventiveChecklist.ts`) + pure engine (`src/domain/preventive/preventiveChecklistService.ts`) + UI (`PmChecklistEditor.tsx` & `PmChecklistRunner.tsx`) wired into `TabMainModals.tsx`, `TabMainView.tsx`, `ExecutionService.ts`, and `preventiveSlice.ts` (`handleMarkTaskDone` + `handleReviewPreventiveExecutionValidation`). Numeric out-of-range readings deterministically flip to `NOK`, trigger `AUTO_DI_PREVENTIF` at highest configured priority, and emit `PREVENTIVE_CHECKLIST_FAILED_AUTO_DI` in `AUDIT_EVENTS`.
- **Pillar 2B — Technician Capacity & PM/CM Scheduling Balancer (`Charge & Capacité`):** Pure engine (`src/domain/workforce/scheduleBalancerService.ts`) + lazy-loaded view (`TechnicianCapacitySchedulerView.tsx`) added as `'capacity'` sub-view in `PreventiveView.tsx` & `TabMainView.tsx`. Excludes archived personnel, computes Shift (8h) / Week (40h) load across active corrective BTs + due/planned PM tasks, flags overload (`>100%`) & HSE habilitation conflicts (`evaluateHseComplianceForExecutor`), and offers ranked 1-click rebalancing audited via `WORKFORCE_SCHEDULE_REASSIGNED`.
- **Pillar 2C — Cycle Counting ABC & Stock IRA Reconciliation (`Inventaire Tournant ABC`):** Pure engine (`src/domain/stock/cycleCountService.ts`) + lazy-loaded `StockCycleCountModal.tsx` wired into `StockView.tsx` (`canEditStock`). Reads theoretical stock strictly via `StockCalculationService.calculateStockActuel` (excluding archived items), computes live IRA % & financial/out-of-tolerance variances, reconciles strictly through RBAC-guarded `handleBatchPhysicalInventory` (`INVENTAIRE` movements), persists sessions under `STORAGE_KEYS.CYCLE_COUNT_SESSIONS`, and emits `CYCLE_COUNT_RECONCILED` in `AUDIT_EVENTS`.
- **Tests & Docs Synced:** `Wave2IndustrialCapabilities.test.tsx`, in-app `Guide Utilisateur` (`docs/modules/01-stock-pdr/*`, `03-preventive-meters/*`, `GuideView.tsx` roadmap), `CAPABILITIES_AND_STRENGTHS.md`, `DOCS_INDEX.md`, and `AGENT_HANDOFF.md`.

---

## 13. Industrial Capabilities Evolution — Wave 3 (Done — Verified & Documented)

- **Pillar 3A — Corrective SLA Watchdog & Escalation Engine (`Watchdog SLA & Escalade`):** Pure engine (`src/domain/corrective/slaGovernanceService.ts`) + UI (`SlaGovernancePanel.tsx` & `SlaStatusBadge`) wired into `BonsTravailTab.tsx` + RBAC-guarded `handleEscalateCorrectiveSla` in `correctiveSlice.ts`. Evaluates priority resolution targets with Criticality A tightening (`× 0.75`), optional `EN_ATTENTE_PDR` pause (`PAUSED_PDR`), live production-loss exposure (`elapsedHours × cout_arret_horaire`), compliance rate `% Respect SLA`, configurable policy (`STORAGE_KEYS.SLA_POLICY_CONFIG`), stream escalation logging (`[ESCALADE SLA #N]`), and audit events (`CORRECTIVE_SLA_ESCALATED`, `SLA_POLICY_UPDATED`).
- **Pillar 3B — Stock MRP, Days-of-Cover & Dynamic ROP Forecaster (`Prévision MRP`):** Pure engine (`src/domain/stock/stockMrpForecastService.ts`) + lazy-loaded `StockMrpForecastModal.tsx` wired into `StockView.tsx` + RBAC-guarded `handleApplyMrpReorderPoints` in `stockSlice.ts`. Reads `stockActuel` strictly via `StockCalculationService.calculateStockActuel` (zero stock math touch), accounts for reservations & open POs, computes `ADC`, `σ`, ABC-weighted safety stock (`SS = ceil(z·σ·√LT)`), `dynamicRop`, `daysOfCover`, and `projectedStockoutDate`, with 1-click ROP recalibration (`STOCK_MRP_ROP_APPLIED`, preserving `stock_initial` & movements) and 1-click MRP PO generation (`handleCreateReplenishmentOrder`).
- **Pillar 3C — Supplier OTIF & Subcontractor Performance Scorecard (`Scorecard OTIF`):** Pure engine (`src/domain/compliance/vendorScorecardService.ts`) + UI (`VendorScorecardTab.tsx`) wired as `'scorecard'` sub-tab in `ComplianceGovernanceView.tsx`. Unifies `replenishmentOrders` (`OTIF %`, lead time, cancellations), `sortiesExterne` (turnaround + `< 90d` repeat-repair `REPRISE_QUALITE` detection), and `supplierContracts` into weighted `0–100` scores, Grades (`A_STRATEGIQUE`..`D_CRITIQUE`), risk flags, and Type B Excel export.
- **Tests & Docs Synced:** `Wave3IndustrialCapabilities.test.tsx`, in-app `Guide Utilisateur` (`docs/modules/01-stock-pdr/page-stock-articles.md`, `docs/modules/04-corrective-di-bt/page-bons-travail.md`, `docs/modules/06-pilotage-gouvernance/page-*-compliance-hub.md`, `GuideView.tsx` roadmap), `CAPABILITIES_AND_STRENGTHS.md`, `DOCS_INDEX.md`, and `AGENT_HANDOFF.md`.

---

## 14. Next-Gen Pure-TS APM Engines & Documentation/Security Sync (Done — Verified)

- **5 Core Pure-TypeScript Engines (`tsconfig.strict.json` Tier-3, Zero External Dependencies):**
  1. `src/domain/reliability/WeibullReliabilityEngine.ts` (Bernard Median Ranks RRY + Lanczos Gamma MTTF + $B_{10}$ + conditional failure probability + `FailureRegime`).
  2. `src/domain/scheduling/ConstraintMaintenanceScheduler.ts` (Risk-weighted greedy + deterministic Mulberry32 Simulated Annealing enforcing `SkillCode`, shift hours, `kitReady`, and `ShutdownWindow`).
  3. `src/domain/graph/AssetDependencyGraphEngine.ts` (IEC 81346 DAG with Kahn cycle check, diamond-safe `computeLotoBlastRadius`, `inferCommonRootCause` LCA).
  4. `src/infrastructure/crdt/WorkOrderCrdtDocument.ts` & `src/infrastructure/crdt/lanCrdtBridge.ts` (`HybridLogicalClock`, `WorkOrderCrdtDocument<TFields>`, `DistributedStockPnCounter`, Maker-Checker monotonicity guard — verified with `fast-check`; live LAN sync still runs on `lanStateMergeService.ts` + `HTTP 409 OCC` while `lanCrdtBridge.ts` is ready for incremental adoption).
  5. `src/domain/finance/MonteCarloLifecycleSimulator.ts` (Seeded conditional Weibull inverse-transform simulator with `MAX_FAILURES_PER_YEAR = 365` saturation guard computing EAC, P95 VaR, budget breach probability, and optimal replacement year).
- **SSOT Adapter & Live Interactive UI Panels:** `src/application/services/apm/ApmIntelligenceAdapter.ts` wired into `FinanceApmLifecycleSubTab.tsx` (7th tab in `FinanceView.tsx`), `PreventiveAutoSchedulerPanel.tsx` (in `PreventiveView.tsx`), and `LotoBlastRadiusGraphCard.tsx` (in `AnalyseCorrectiveTab.tsx`), all preserving Empty Factory (`START_MODE === 'empty'`) and Light + Obsidian Dark modes.
- **Security & Documentation Sync (`v5.1.3`):** Updated `SECURITY.md` (53 `ALLOWED_ENTITIES`, Dual-Key gate, route/CSP/boot-init/CRDT controls), created `docs/APM_ADVANCED_ENGINES.md`, and synced `CAPABILITIES_AND_STRENGTHS.md`, `README.md`, `ARCHITECTURE.md` (`ADR-13`), `DOCS_INDEX.md`, and `GuideView.tsx` roadmap.
- **Verified Baseline:** `194/194` Vitest test files (`1,341/1,341` tests PASS), `typecheck` / `typecheck:server` / `typecheck:strict` (0 errors), `eslint .` (0 errors), `vite build` (PASS), and live Chromium Playwright audit across all 3 APM UI panels.

---

## 15. Zero-Trust & Verifiable Engineering Engines (Done — Verified)

- **5 Core Pure-TypeScript Engines (`tsconfig.strict.json` Tier-3, Zero External Dependencies, Web Crypto API):**
  1. `src/domain/trust/ExplainableMathProofEngine.ts` (Glass-Box derivations for Stock O(1), Weibull conditional risk, Dynamic RCM RPN, and MTBF with live EN/FR Excel formulas + live `.xlsx` export).
  2. `src/infrastructure/security/CryptographicAuditChain.ts` (Canonical recursive JSON + WebCrypto `SHA-256` chain + constant-time digest comparison + forensic block tamper detection; complements server `src/core/security/auditChain.ts`).
  3. `src/domain/trust/SystemSelfDiagnosticEngine.ts` (Live read-only verification of `INV_01` Stock Zero-Drift, `INV_02` Referential Integrity, `INV_03` LOTO Closure Safety, `INV_04` Acyclic Asset Hierarchy + `SHA-256` signed `CERT-NEXUS-...` certificate).
  4. `src/domain/trust/PhysicalPresenceVerifier.ts` (Constant-time `HMAC-SHA256` asset QR verification, live-camera guard, duplicate evidence hash detection, clock rollback & impossible execution speed detection).
  5. `src/infrastructure/vault/AutonomousHtmlVaultGenerator.ts` (Zero-vendor-lock-in standalone offline `.html` archive with strict XSS escaping, interactive offline search, low-stock highlights, and `SHA-256` checksum seal).
- **SSOT Adapter & Interactive UI Center:** `src/application/services/trust/ZeroTrustAuditAdapter.ts` + `src/presentation/components/trust/TrustAndProofCenterModal.tsx` wired into `SettingsBackupAuditTab.tsx` (`Centre de Preuve & Zero-Trust`) and `FinanceApmLifecycleSubTab.tsx` (`Preuve mathématique (Excel)`).
- **Tests & Docs Synced:** `src/tests/unit/ZeroTrustVerificationEngines.test.ts` (`13` forensic + `fast-check` tests), `docs/ZERO_TRUST_VERIFICATION_ENGINES.md`, `CAPABILITIES_AND_STRENGTHS.md` (Section `17n`), `SECURITY.md` (Section 5), `ARCHITECTURE.md` (`ADR-14`), `README.md`, `DOCS_INDEX.md`, and `GuideView.tsx` roadmap.

---

## 16. Closed-Loop OR & Formal Verification Engines (Done)

- **7 Pure-TypeScript Engines (`tsconfig.strict.json` Tier-3, Zero External Dependencies):**
  1. `src/core/types/PhysicalUnits.ts` (zero-cost phantom branded IDs & dimensional algebra).
  2. `src/core/formal/FiniteStateModelChecker.ts` (exhaustive BFS TLA+-style invariant & deadlock verifier).
  3. `src/core/search/SuccinctBitsetTrigramIndex.ts` (`Uint32Array` bitwise AR/FR typo-tolerant trigram index).
  4. `src/domain/diagnostic/BayesianFaultDiagnosticEngine.ts` (log-sum-exp sequential Naive Bayes + Shannon entropy `ΔH/min`).
  5. `src/domain/preventive/OpportunisticPmGroupingEngine.ts` (exact `0/1 Knapsack DP` PM bundling during `SHUTDOWN`).
  6. `src/domain/stock/PoissonCriticalSparesEngine.ts` (Palm's theorem & iterative Poisson CDF/EBO base-stock optimizer).
  7. `src/domain/procurement/ClosedLoopVendorTopsisEngine.ts` (closed-loop TOPSIS ranking with field MTBF & `Effective Cost / 1000h`).
- **SSOT Adapter & Live UI Wiring:** `src/application/services/or/ClosedLoopOrAdapter.ts` wired read-only into `CommandPaletteCtrlK.tsx` (`Header.tsx` `Ctrl+K`), `BayesianDiagnosticDrawer.tsx` & `OpportunisticShutdownBanner.tsx` (`InterventionLiveDiagnosticStep.tsx`), Poisson panel (`StockMrpForecastModal.tsx`), and TOPSIS table (`VendorScorecardTab.tsx`).
- **Tests & Docs Synced:** `src/tests/unit/NextGenIndustrialAndFormalSuite.test.ts` (including exhaustive proof of `WorkOrderStateMachine`), `docs/CLOSED_LOOP_OR_AND_FORMAL_ENGINES.md`, `DOCS_INDEX.md`, `AGENTS.md`, `CAPABILITIES_AND_STRENGTHS.md` (Section `17o`), `ARCHITECTURE.md` (`ADR-15`), and `GuideView.tsx`.

---

## 17. Grand Master Plant Pillars, Hyper-Storage & 11 Agent Skills (Done)

- **11 Agent Skills added under `.agents/skills/*.md` (coexisting with the 16 existing skill folders):**
  - `grandmaster-domain-architect.md`, `formal-verification-and-pbt.md`, `offline-first-security-auditor.md`, `high-performance-algorithms.md`, `industrial-ux-ergonomics.md`, `industrial-reliability-and-or.md`, `zero-regression-refactoring-surgeon.md`, `token-economy-and-context-mastery.md`, `mature-engineering-taste-and-philosophy.md`, `modern-web-platform-superpowers.md`, `autonomous-industrial-research-and-tooling.md`.
- **6 Pure-TS Plant Pillar Engines (`src/domain/`, Tier-3 `tsconfig.strict.json`, Zero External Dependencies):**
  1. `src/domain/warehouse/WarehouseSlottingEngine.ts` (ABC-XYZ + `>= 15 kg` floor rule)
  2. `src/domain/warehouse/StandbyPreservationEngine.ts` (FEFO quarantine + 450° shaft rotation & Megger audit)
  3. `src/domain/tpm/TpmFuguaiTagEngine.ts` (discriminated union Red/White tags + mandatory countermeasure)
  4. `src/domain/hr/PolyvalenceBusFactorEngine.ts` (ILUO 0–4 Bus Factor + mentor/trainee pairing)
  5. `src/domain/metrology/CalibrationMetrologyGate.ts` (ISO 10012 gate + ISO 14253-1 guard band + `TUR >= 4.0`)
  6. `src/domain/executive/OeeSixBigLossesEngine.ts` (Six Big Losses time/MAD waterfall + `OEE = A × P × Q`)
- **4 Hyper-Storage Engines (`src/infrastructure/storage/`, added to `tsconfig.strict.json`):**
  1. `src/infrastructure/storage/DeltaWalSnapshotStore.ts` (WAL delta, FNV-1a, time-travel, auto-compact, `fromBundle`/`exportBundle`)
  2. `src/infrastructure/storage/ColumnarTelemetryStore.ts` (contiguous TypedArray range aggregation)
  3. `src/infrastructure/storage/MultiKeyRelationalIndex.ts` (cardinality-ordered inverted bucket intersection)
  4. `src/infrastructure/storage/OpfsWorkerStorageBridge.ts` (41-byte `NXWL` envelope + `SHA-256` + `CompressionStream('gzip')` + `navigator.locks` + `BroadcastChannel` + optional `LanSyncTransport`, Zero Silent Seed)
- **Verification Suites:** `PlantPillarsGrandMasterSuite.test.ts`, `HyperStorageArchitecture.test.ts`, `OpfsWorkerStorageBridge.test.ts`.
- **Docs & Config Synced:** `AGENTS.md` (Section 4 Dynamic Skill Routing), `tsconfig.strict.json`, `DOCS_INDEX.md`, `ARCHITECTURE.md` (`ADR-16`, `ADR-17`), `CAPABILITIES_AND_STRENGTHS.md` (Section `17p`).






