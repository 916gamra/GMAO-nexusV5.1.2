<div align="center">

# GMAO Field Ledger

**Mobile-First Industrial Maintenance Engineering Cockpit & Deterministic Cognition Engine**

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)](https://react.dev/)
[![PWA Offline-First](https://img.shields.io/badge/PWA-Offline--First-047857?style=flat-square)](./docs/ARCHITECTURE.md)
[![Standards](https://img.shields.io/badge/ISO%2014224%20%7C%20IEC%2081346%20%7C%20EN%2013306%20%7C%20ISO%2055000-0369A1?style=flat-square)](./docs/STANDARDS_COMPLIANCE.md)
[![Zero AI](https://img.shields.io/badge/Cognition-100%25%20Deterministic%20Math-B45309?style=flat-square)](#deterministic-industrial-cognition-engine)

*Engineered for real factory floors, harsh gloves-on mobile operation, zero connectivity dead-zones, and ISO-grade audit traceability.*

[Architecture Guide](./docs/ARCHITECTURE.md) · [Field Technician User Guide](./docs/USER_GUIDE.md) · [Standards Compliance Matrix](./docs/STANDARDS_COMPLIANCE.md)

</div>

---

## Why GMAO Field Ledger Exists

Most CMMS/GMAO tools are built as bloated desktop spreadsheets awkwardly squeezed onto a phone screen. On the shop floor—standing beside a stopped hydraulic press, an electric forklift charger, or a 3-phase motor—a maintenance technician needs **clarity in 3 seconds, one-hand ergonomics, and zero guesswork**.

**GMAO Field Ledger** is a strictly mobile-framed (`430px` cockpit), offline-first Progressive Web App built from first principles around five international maintenance standards (`ISO 14224`, `IEC 81346`, `EN 13306`, `ISO 55000`, `eCl@ss`) and powered by a **100% deterministic, zero-AI Industrial Cognition Engine**.

### Core Engineering Principles

| Principle | How It Serves the Technician & Plant Manager |
| :--- | :--- |
| **Strict Mobile-First Ergonomics** | Locked `430px` phone shell, `≥ 44px` touch targets, sticky action headers, bottom sheets, and a floating Quick-Action Command FAB designed for one-thumb operation. |
| **Deterministic Industrial Cognition (Zero AI / Zero Hallucinations)** | Real-time Asset Health Scoring (`0–100`), Historical Diagnostic Memory, 14-day PM-to-Stock Conflict Detection, and Chronic Bad-Actor Trend Detection—computed locally with transparent, auditable math. |
| **EN 13306 MTTR vs. MLD Separation** | Technicians are **never penalized** in MTTR for missing warehouse parts (`HOLD-PDR`), internal machining queues (`HOLD-INT-WS`), or external motor rewinding vendors (`HOLD-EXT-SUB`). |
| **Offline-First & Zero-Knowledge Security** | Persists locally in **IndexedDB** (with automatic `localStorage` fallback & Persistent Storage API protection) and exports **PBKDF2-SHA256 + AES-256-GCM** encrypted vaults. |
| **Audit-Proof Immutability** | Approved reports lock into read-only mode; any subsequent edit spawns a versioned **Revision (`Rev. N+1`)** backed by an immutable audit trail (`AuditLogEntry`). |

---

## Deterministic Industrial Cognition Engine

Located in [`src/domain/industrialCognition.ts`](./src/domain/industrialCognition.ts), the cognition engine gives the application genuine operational awareness **without any external LLM, cloud dependency, or probabilistic black box**:

1. **Live Asset Health Index (`0–100`) — `computeMachineHealthIndex`**
   - Computes a transparent health score per machine (`OPTIMAL ≥ 85`, `WATCH 65–84`, `DEGRADED 40–64`, `CRITICAL < 40`) combining operational status, overdue/due-today PMs, high meter wear (`≥ 85%`), open EN 13306 holds, recent corrective breakdowns, and chronic Class A BOM failures.
   - Displays **every exact penalty point** (`-14 pts`, `-12 pts`, etc.) directly inside the Machine Dossier so engineers see the root reason immediately.
2. **Contextual Diagnostic Memory ("Mémoire Terrain") — `recallHistoricalDiagnostics`**
   - Inside Step 2 (**Diagnostic / RCA**) of the 5-step Intervention Wizard, ranks the plant's own historical incidents matching the current machine, equipment family, IEC 81346 BOM tag, ISO 14224 failure mode, and technical keywords.
   - Cross-checks **LIVE warehouse stock** (`stockQty` & bin location) for every spare part SKU consumed in the past fix, with a 1-tap **"Appliquer cause & travaux"** button.
3. **Proactive 14-Day PM-to-Stock Conflict Lookahead — `detectPmStockConflicts`**
   - Scans all upcoming 14-day preventive tasks (both calendar `DAYS` and meter-projected `HOURS`/`CYCLES`) referencing spare part SKUs, aggregates multi-machine demand, and flags `RUPTURE` or `LOW_BUFFER` **before** a planned shutdown is wasted.
   - Automatically escalates conflicts to the **Morning Shift Pulse** and the **Top Bar Notification Bell**.
4. **Morning Shift Pulse & Chronic "Bad Actor" Detector — `detectBadActors` & `computeFleetCognitionSummary`**
   - Identifies BOM nodes with repeat failures, severe Class A downtime, or accelerating failure rates (shrinking inter-failure intervals / Crow-AMSAA trend) and prescribes tightened PM frequencies (`75% MTBF`) or `CBM` upgrades.
   - Synthesizes a single **Top Priority N°1** shift action card with 1-tap deep-link navigation.

---

## Full Functional Capabilities

- **Poste Terrain (`DashboardView`)**: Sticky live counter capsule (`PM Dues`, `Attentes EN 13306`, `Machines à suivre`), **Pulse Industriel & Relève** cognition card, 1-tap PM verification, active holds & QC tracking, and quick-access report actions.
- **5-Step Intervention Wizard (`EntryWizardModal`)**: Step-by-step mobile modal for **Corrective**, **Preventive**, and **Field Note** entries—complete with Quick Playbooks, **Mémoire Terrain**, ISO 14224 4-Question RCA Matrix, EN 13306 Controlled Holds (`PR` / `BR` / `SORT-EXT`), LOTO safety sign-off, custom metrology measurements, auto-saved crash-proof drafts, and live A4 PDF preview.
- **Preventive Calendar & Meter Engine (`PreventiveCatalogView`)**: 42-day Monday-first interactive calendar grid, time-based (`DAYS`) and meter-based (`HOURS`/`CYCLES`) projection, 1-tap PM execution generating real audit records, standard procedures catalog, and quick PM-to-machine assignment.
- **Machine Registry, Plug & Play BOM & QR Scanner (`MachineRegistryView`, `MachineDossierView`, `QrMachineScannerModal`)**: Sticky search + status/family/zone filters, live Health Index badges, Horamètre (Operating Hours) bottom sheet, IEC 81346 functional tree (`SYS-CTRL`, `SYS-PWR`, `SYS-MECH`), Plug & Play assembly mounting with inherited PM plans, and native `BarcodeDetector` camera QR scanner.
- **Technical Catalogs**:
  - **Composants BOM** (`ComponentsCatalogView`)
  - **Magasin Pièces eCl@ss** (`SparePartsCatalogView`) with 4-layer canonical nomenclature & stock adjustments
  - **Catalogue Correctif ISO 14224** (`CorrectiveCatalogView`) with custom failure modes, causes, actions & reflex playbooks
- **In-App Notification Center (`NotificationCenterSheet`)**: Top Bar Bell with live unread badge, severity/category filtering (`Toutes`, `Critiques`, `Opérations`, `Système`), deep-link actions, and native PWA update control without intrusive popups.
- **Reliability Analytics & Pareto (`StatsView`)**: Fleet MTTR (pure active repair time), MTBF, EN 13306 delay breakdown (`MLD` vs. `Atelier` vs. `Externe`), Pareto failure mode charts, and monthly activity breakdown.
- **Bilingual FR / AR (RTL-Aware) & Dual Visual System**:
  - **Light Mode**: Crisp industrial daylight palette (`#F2F4F7` canvas, solid white cards, high-contrast semantic pills).
  - **Dark Mode**: Obsidian Glassmorphism (`#09090B` canvas, translucent specular frosted glass cards, muted precision tones).

---

## Architecture Overview

```mermaid
flowchart TB
    subgraph UI["Presentation Layer (src/components · Mobile 430px Shell)"]
        H["AppHeader + NotificationCenterSheet"]
        D["DashboardView (Shift Pulse & Cockpit)"]
        W["EntryWizardModal (5-Step + Mémoire Terrain)"]
        P["PreventiveCatalogView + MachineRegistryView + Catalogs"]
        A4["A4ReportSheet (Print / PDF Engine)"]
    end

    subgraph STATE["State & Lifecycle Layer (src/hooks · src/pwa)"]
        UL["useLedgerStore.ts (IndexedDB + Real Boot Pipeline + Audit Trail)"]
        UF["useThemeMode.ts · useLanguage.ts · useToast.ts"]
        PW["usePwaUpdate.ts · usePWAInstall.ts"]
    end

    subgraph DOMAIN["Pure Domain Layer (src/domain · Zero DOM · 100% Unit-Tested)"]
        IC["industrialCognition.ts (Health · Memory · 14d Stock · Bad Actors)"]
        BP["bootPipeline.ts (Real Multi-Stage Boot FSM & Telemetry)"]
        NE["notificationEngine.ts (Rule-Based Alert Synthesizer)"]
        EN["en13306HoldLogic.ts (Sub-Order FSM · MTTR/MLD · BER)"]
        PM["preventiveCalendarLogic.ts (Calendar + Meter Projections)"]
        ISO["isoCatalog.ts (ISO 14224 · IEC 81346 · eCl@ss · Pareto)"]
        LL["ledgerLogic.ts (Validation · Revisions · Backup · Stats)"]
    end

    subgraph INFRA["Persistence, Crypto & Hardware (src/storage · src/utils)"]
        IDB["db.ts (IndexedDB gmao_field_ledger_idb_v2 v3 + localStorage fallback)"]
        CR["backupCrypto.ts (PBKDF2-SHA256 + AES-256-GCM)"]
        HW["nativeHardware.ts · nativeNotifications.ts (Haptics · QR · OS Alerts)"]
    end

    UI --> STATE
    STATE --> DOMAIN
    UI --> DOMAIN
    STATE --> INFRA
```

---

## Standards Compliance Summary

| Standard | Domain Covered | Implemented In |
| :--- | :--- | :--- |
| **ISO 14224** | Taxonomy of equipment, 4-question RCA, Failure Modes/Causes/Actions, MTBF/MTTR & Pareto | `isoCatalog.ts`, `correctiveCatalogLogic.ts`, `industrialCognition.ts` |
| **IEC 81346** | Structured Functional Location Tagging (`MACHINE-SUBSYSTEM-ORGAN`) & 3-tier BOM | `isoCatalog.ts`, `MachineDossierView.tsx` |
| **EN 13306 / IEC 60050-192** | Separation of Active Maintenance Time (`MTTR`) vs. Logistic/Admin Delays (`MLD`), Guarded Hold FSM | `en13306HoldLogic.ts`, `preventiveCalendarLogic.ts` |
| **ISO 55000** | Asset Lifecycle Traceability, External Repair Gate Pass (`SORT-EXT`), Mandatory Reception QC Gate & BER (`≥ 60%`) | `en13306HoldLogic.ts`, `EditorHoldSubOrdersSection.tsx` |
| **eCl@ss / ISO 8000** | 4-Layer Canonical Spare Part Nomenclature (`Noun · Modifier · Specs · OEM/DIN`) & Domain SKU Prefixes (`10`/`20`/`30`) | `isoCatalog.ts`, `SparePartsCatalogView.tsx` |

See [`docs/STANDARDS_COMPLIANCE.md`](./docs/STANDARDS_COMPLIANCE.md) for full technical mapping and mathematical invariants.

---

## Quick Start

### Prerequisites
- **Node.js** `>= 20`
- **npm** `>= 10`

### Installation & Development
```bash
# 1. Install dependencies
npm install

# 2. Launch the development server on http://localhost:3000
npm run dev
```

### Verification & Quality Gates
```bash
# Run full pure-domain & utility unit test suite (Node built-in test runner via tsx)
npx tsx --test src/domain/ledgerLogic.test.ts src/components/oneUiSelectUtils.test.ts

# Strict TypeScript type-check (zero errors required)
npm run lint

# Production PWA bundle build (generates dist/ + Service Worker + Web App Manifest)
npm run build
```

---

## Documentation Map

| Document | Audience | Contents |
| :--- | :--- | :--- |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) | Developers & Architects | Folder layout, domain invariants, Cognition formulas, IndexedDB/AES-256-GCM vault, glassmorphism CSS architecture, virtualization & testing rules. |
| [`docs/USER_GUIDE.md`](./docs/USER_GUIDE.md) | Maintenance Technicians & Supervisors | Page-by-page operational handbook for every screen, button, workflow, QR scan, PM 1-tap check, and encrypted backup restore. |
| [`docs/STANDARDS_COMPLIANCE.md`](./docs/STANDARDS_COMPLIANCE.md) | Reliability Engineers & Auditors | Formal engineering compliance specification mapping every rule, FSM transition, and KPI formula to ISO/IEC/EN standards. |
