# 🧠 AGENT_HANDOFF.md — NEXUS GMAO (v5.1.2) Continuity & Migration Capsule

> **Purpose:** Complete engineering context transfer for a new AI agent session when migrating/cloning this repository into a fresh workspace or new Google AI Studio project.
> **Read order in a new session:** `AGENTS.md` ➔ `AGENT_HANDOFF.md` (this file) ➔ only the specific `docs/*` file relevant to the user's new request.

---

## 1. Executive Snapshot (State at Migration)

- **Product Brand (UI):** **NEXUS GMAO** (Industrial Maintenance & Digital Twin Platform, 100% Offline-First + LAN Host).
- **Version:** `5.1.2` (`package.json` `"name": "ciobgmao-nexus"`, `metadata.json` `"name": "GMAO-nexusV5.1.2"` — **never rename either**).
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
| `metadata.json` | `"name": "GMAO-nexusV5.1.2"` | AI Studio platform identity constraint (never rename). |
| `package.json` | `"name": "ciobgmao-nexus"` | Package/release pipeline continuity. |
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
