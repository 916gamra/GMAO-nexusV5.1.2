# Architecture & Developer Guide

This document describes the internal architecture, domain invariants, mathematical formulas, persistence model, cryptographic vault, and UI engineering conventions of **GMAO Field Ledger**.

---

## 1. Architectural Philosophy

The codebase strictly follows **Clean Modular Separation** with three non-negotiable engineering boundaries:

1. **Zero DOM / Zero React inside `src/domain/`**: Every business rule, finite-state machine, reliability metric, cognition algorithm, filter, and validation guard is implemented as a pure, deterministic TypeScript function that executes identically in Node.js unit tests and in the browser.
2. **Illegal States Are Unrepresentable**: Critical lifecycles—such as EN 13306 Sub-Orders (`OPEN → IN_PROGRESS → QC_PENDING → CLOSED_OK / REJECTED`), ISO 55000 external QC gating, and approved record immutability (`Rev. N → Rev. N+1`)—are enforced at the type and domain validation boundary.
3. **Mobile-Locked Ergonomic Shell**: The entire application renders inside a locked `max-w-[430px]` viewport shell with floating glass chrome, `≥ 44px` touch targets, and bottom-sheet drawers rather than desktop multi-column tables.

---

## 2. Repository Structure

```text
├── index.html                           # PWA meta, mobile viewport-fit=cover, dynamic status bar theme
├── vite.config.ts                       # Vite + Tailwind v4 + vite-plugin-pwa (Workbox offline cache)
├── docs/
│   ├── ARCHITECTURE.md                  # This document
│   ├── USER_GUIDE.md                    # Page-by-page field technician operational manual
│   └── STANDARDS_COMPLIANCE.md          # ISO 14224 / IEC 81346 / EN 13306 / ISO 55000 / eCl@ss spec
└── src/
    ├── App.tsx                          # Root coordinator (tabs, sheets, wizard, notifications, deep links)
    ├── index.css                        # Design tokens, Light Mode solid surfaces & Dark Obsidian Glassmorphism
    ├── domain/                          # Pure TypeScript business logic (ZERO DOM, 100% unit-tested)
    │   ├── types.ts                     # Canonical strict interfaces & union types
    │   ├── industrialCognition.ts       # 4-Pillar Deterministic Industrial Cognition Engine
    │   ├── bootPipeline.ts              # Real multi-stage startup FSM & telemetry formatter
    │   ├── notificationEngine.ts        # Rule-based fleet alert synthesizer & read/dismiss state
    │   ├── en13306HoldLogic.ts          # Sub-Order FSM, MTTR vs MLD breakdown, BER >= 60% detector
    │   ├── preventiveCalendarLogic.ts   # Calendar (DAYS) & Meter (HOURS/CYCLES) scheduler + 42-day matrix
    │   ├── isoCatalog.ts                # ISO 14224 taxonomy, IEC 81346 tags, eCl@ss SKUs, Pareto & MTBF/MTTR
    │   ├── correctiveCatalogLogic.ts    # Custom ISO modes/causes/actions & reflex playbooks store
    │   ├── ledgerLogic.ts               # CRUD validation, revisions, audit logs, search, backup serialization
    │   ├── navigationLogic.ts           # Tab routing & bottom-sheet catalog registry
    │   ├── quickActionLogic.ts          # Quick-Action Command FAB definitions & wizard themes
    │   ├── lazyListLogic.ts             # Pure batch-window calculator for progressive virtualization
    │   ├── recordMeta.ts                # Semantic colors, reference prefixes & section labels
    │   ├── seedData.ts                  # Realistic industrial factory baseline dataset
    │   └── ledgerLogic.test.ts          # Comprehensive Node unit test suite (node:test)
    ├── hooks/                           # React state orchestration & browser integration
    │   ├── useLedgerStore.ts            # Transactional persistence, real boot pipeline & audit trail
    │   ├── useThemeMode.ts              # Light / Dark theme toggle + <meta name="theme-color"> sync
    │   ├── useLanguage.ts               # Bilingual FR / AR + document dir="rtl" / "ltr" sync
    │   └── useToast.ts                  # Auto-dismissing accessible status toast
    ├── storage/
    │   └── db.ts                        # IndexedDB v3 primary engine + localStorage fallback + persistence check
    ├── utils/
    │   ├── backupCrypto.ts              # Zero-knowledge PBKDF2-SHA256 + AES-256-GCM encryption
    │   ├── nativeHardware.ts            # Haptics, QR payload parser & system bar theming
    │   └── nativeNotifications.ts       # OS Notification API bridge for PWA alerts
    ├── pwa/
    │   ├── usePwaUpdate.ts              # Headless Service Worker update hook (feeds Notification Center)
    │   └── usePWAInstall.ts             # beforeinstallprompt capture & standalone detection
    ├── i18n/
    │   └── translations.ts              # Strict parity FR / AR dictionary (verified by unit tests)
    └── components/                      # Modular UI components (Cockpit, Wizard, Sheets, Catalogs, A4 Print)
```

---

## 3. Deterministic Industrial Cognition Engine (`src/domain/industrialCognition.ts`)

All cognition functions are pure, deterministic, and strictly typed—zero LLM calls, zero external network dependencies.

### 3.1 Live Asset Health Index (`computeMachineHealthIndex`)

Starts from `100` and applies bounded, transparent deductions clamped to `[0, 100]`:

| Factor | Condition | Deduction | Cap |
| :--- | :--- | :---: | :---: |
| **Operational Status** | `Réparation externe` / `En attente pièce` / `Attente atelier interne` / `Sous surveillance` | `-22` / `-20` / `-18` / `-14` | `-22` |
| **Overdue PM Tasks** | Each non-completed PM with `status === 'OVERDUE'` | `-12 / task` | `-30` |
| **Due-Today PM Tasks** | Each non-completed PM with `status === 'DUE_TODAY'` | `-6 / task` | `-12` |
| **High Meter Wear** | Meter-based PM at `85%–99%` of threshold | `-5 / plan` | `-10` |
| **Open EN 13306 Holds** | Each active sub-order (`OPEN`, `IN_PROGRESS`, `QC_PENDING`) | `-8 / hold` | `-16` |
| **Recent Corrective Failures** | Corrective records within `180 days` of `todayIso` | `-8 / failure` | `-24` |
| **Chronic Class A Organ** | Any Class A BOM node with `failureCount >= 2` | `-10` | `-10` |

**Health Bands (`classifyHealthBand`)**:
- `OPTIMAL`: `85–100`
- `WATCH`: `65–84`
- `DEGRADED`: `40–64`
- `CRITICAL`: `0–39`

### 3.2 Contextual Diagnostic Memory (`recallHistoricalDiagnostics`)

Ranks historical `corrective` and `note` records (strictly excluding `excludeRecordId` to prevent self-matching while editing) using deterministic additive weights:
- `+36`: Same physical `machineId`
- `+18`: Same `machine.family` (cross-fleet knowledge transfer)
- `+32`: Exact IEC 81346 `bomNodeTag` match
- `+26`: Exact ISO 14224 `failureModeCode` match
- `+8` per shared normalized keyword (accent-folded, length `≥ 3`, French stop-words stripped), capped at `+24`.

Minimum match threshold: `26`. Each returned match automatically joins against `spareParts` to expose live `stockQty`, `warehouseBin`, and `inStock` status for every SKU consumed in that historical repair.

### 3.3 Proactive 14-Day PM-to-Stock Lookahead (`detectPmStockConflicts`)

1. Evaluates all fleet PM tasks via `collectFleetPmSchedule(machines, todayIso)`.
2. Filters non-completed items with `daysUntilDue <= 14` that reference `linkedSparePartSku`.
3. Aggregates total 14-day demand (`requiredQty`) per SKU across all machines to catch simultaneous multi-asset collisions.
4. Classifies conflicts:
   - `RUPTURE`: `stockQty <= 0` or `stockQty < requiredQty`
   - `LOW_BUFFER`: `stockQty <= reorderPoint` or `(stockQty - requiredQty) < reorderPoint`

### 3.4 Chronic Bad Actor Detector (`detectBadActors`)

Flags any BOM node where `failureCount >= 2` **or** `(criticality === 'A' && failureCount >= 1 && cumulativeDowntimeMinutes >= 120)`.
- Computes observed inter-failure intervals (`mtbfDays`) from sorted corrective dates.
- Flags `isAccelerating = true` when the most recent failure interval drops below `85%` of the preceding interval (Crow-AMSAA deterioration signal).
- Recommends `CBM` strategy for Class A or accelerating organs, and tightens periodicity to `clamp(round(mtbfDays * 0.75), 7, 90)` days.

---

## 4. Persistence & Cryptographic Security

### 4.1 IndexedDB Primary Store (`src/storage/db.ts`)
- Stores the full ledger inside IndexedDB database `gmao_field_ledger_idb_v2` (schema `v3`) across 4 atomic object stores: `machines`, `records` (indexed by `machineId`, `date`, `status`), `audit_logs` (indexed by `timestamp`), and `spare_parts` (indexed by `domainPrefix`).
- Serializes writes through a sequential promise queue (`writeQueue`) and atomically commits all 4 stores in a single `readwrite` transaction.
- Gracefully falls back to `localStorage` if IndexedDB is blocked, and exposes real-time `onProgress` callbacks consumed by the Samsung One UI boot pipeline (`src/domain/bootPipeline.ts`).
- Supports `navigator.storage.persist()` diagnostics to guard against mobile OS cache eviction.

### 4.2 Zero-Knowledge Backup Vault (`src/utils/backupCrypto.ts`)
Encrypted `.gmao.enc.json` backups use Web Crypto API (`crypto.subtle`) strictly on-device:
- **Key Derivation**: `PBKDF2-SHA256`, `120,000` default iterations (verified on decrypt within `[100,000 .. 600,000]`), random `16-byte` salt, minimum passphrase length `8` characters.
- **Authenticated Encryption**: `AES-256-GCM` with random `12-byte` IV per export. Any tampering with ciphertext or wrong passphrase fails GCM authentication immediately.
- **Import Integrity**: Every plaintext or decrypted backup passes `parseAndValidateBackupJson` before merging or replacing local state, rejecting malformed schemas, invalid dates, or broken references.

---

## 5. UI System, Dark Glassmorphism & Performance

- **Dual Theme Engine (`src/index.css`)**:
  - **Light Mode** preserves crisp solid surfaces (`#F2F4F7` background, white cards, high-contrast status chips) optimized for bright outdoor/workshop lighting.
  - **Dark Mode** (`html.dark`) activates **Obsidian Glassmorphism**: `#09090B` obsidian base with radial graphite depth, frosted translucent cards (`rgba(24, 24, 27, 0.72)` + `backdrop-filter: blur(22px) saturate(165%)`), subtle specular top highlights, and desaturated precision colors to eliminate visual glare.
- **Progressive Virtualization (`LazyListBuilder.tsx` & `lazyListLogic.ts`)**: Renders lists in deterministic batches (`20` items initially, expanding via `IntersectionObserver` + manual load-more fallback) to maintain smooth `60fps` scrolling on mobile even with thousands of records.
- **Zero-Popup PWA Updates (`src/pwa/usePwaUpdate.ts`)**: Service Worker updates never interrupt active field typing with floating toasts; instead, they route cleanly into the Top Bar Notification Center (`NotificationCenterSheet`).

---

## 6. Testing & Verification Workflow

Before merging any change, run all three gates:

```bash
# 1. Pure domain & utility unit tests
npx tsx --test src/domain/ledgerLogic.test.ts src/components/oneUiSelectUtils.test.ts

# 2. Strict TypeScript check
npm run lint

# 3. Full production Vite + PWA build
npm run build
```

> **Rule for Translation Updates**: `ledgerLogic.test.ts` enforces 100% key parity between `TRANSLATIONS.fr` and `TRANSLATIONS.ar`. Any new key added to `src/i18n/translations.ts` must exist in both languages with non-empty text.
