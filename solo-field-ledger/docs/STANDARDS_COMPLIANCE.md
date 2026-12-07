# International Maintenance Standards Compliance Matrix

**GMAO Field Ledger** translates five industrial maintenance engineering standards directly into TypeScript types, finite-state machines, deterministic scoring algorithms, and audit controls.

---

## 1. EN 13306 & IEC 60050-192 — Maintenance Terminology & Time Accounting

### Core Engineering Problem Solved
In traditional factory logs, if a 3-phase motor fails, takes **3 hours** of technician hands-on labor (`1h30` removal + `1h30` reinstall & commissioning), and sits **65 hours** at an external motor rewinding vendor plus **4 hours** waiting for bearings, naive CMMS tools report `MTTR = 72h`. This corrupts maintenance KPIs and unfairly blames technicians for supply-chain or vendor lead times.

### Formal Implementation (`src/domain/en13306HoldLogic.ts`)
- **Strict Decomposition**:
  - `Active Maintenance Time (MTTR)` = `interventionDuration` (or fallback `max(0, totalDowntime - documentedDelays)`).
  - `Logistic Delay (MLD)` = sum of `HOLD-PDR` sub-orders (`PR-YYYY-NNN` — Purchase / Warehouse Wait).
  - `Internal Workshop Delay` = sum of `HOLD-INT-WS` sub-orders (`BR-YYYY-NNN` — Turning, Milling, Welding, Fabrication).
  - `External Subcontract Delay` = sum of `HOLD-EXT-SUB` sub-orders (`SORT-EXT-YYYY-NNN` — External Rewinding / Overhaul).
- **Fleet MTTR Invariant**: `computeFleetReliabilityMetrics` strictly calculates MTTR from `activeMaintenanceMinutes`, never from total calendar downtime.
- **Preventive Maintenance Scheduling (`src/domain/preventiveCalendarLogic.ts`)**:
  - Supports both **Time-Based** (`DAYS`) and **Condition / Usage-Based** (`HOURS` / `CYCLES`) intervals.
  - Projects calendar due dates transparently from `(nextDueMeter - currentMeter) / dailyOperatingHours`.

---

## 2. ISO 55000 — Asset Management & Controlled Sub-Order Lifecycle

### Guarded Sub-Order Finite-State Machine (`src/domain/en13306HoldLogic.ts`)
Every controlled hold (`PR` / `BR` / `SORT-EXT`) obeys an explicit guarded FSM (`SUB_ORDER_ALLOWED_TRANSITIONS`):

```text
OPEN ─────────► IN_PROGRESS ─────────► QC_PENDING ─────────► CLOSED_OK
  │                 │                      │                     │
  ├────────────────►│                      ├──► REJECTED         └──► QC_PENDING (re-open)
  └────────────────►┴─────────────────────►┘
```

- **Illegal Jump Guard**: Direct transitions from `OPEN` to `CLOSED_OK` are rejected by `validateSubOrderTransition`.
- **Mandatory Technical Reception QC Gate**: Any external asset repair (`HOLD-EXT-SUB` / `SORT-EXT`) **cannot** transition to `CLOSED_OK` unless `qcPassed === true` (validating no-load current test, insulation resistance `MΩ`, or dimensional check).
- **Beyond Economical Repair (BER) Assessment (`computeBerAssessment`)**: Automatically computes `repairCost / replacementValue` and triggers an ISO 55000 CapEx replacement alert whenever the ratio reaches **`≥ 60%`**.
- **Document Immutability & Audit Trail (`src/domain/ledgerLogic.ts`)**:
  - Approved records (`isApproved: true`) are locked read-only.
  - Editing an approved record invokes `createRevisionDraftFromApprovedRecord`, incrementing `revision` (`Rev. N → Rev. N+1`) while preserving audit continuity via `AuditLogEntry`.

---

## 3. ISO 14224 — Petroleum, Petrochemical & Natural Gas Reliability Data Collection

### Structured 4-Question Failure Matrix (`src/domain/isoCatalog.ts`, `src/domain/correctiveCatalogLogic.ts`)
Every corrective RCA row captures four standardized dimensions:
1. **What failed?** → Sub-System (`SYS-CTRL` / `SYS-PWR` / `SYS-MECH`) + Functional Location Tag (`bomNodeTag`) + Maintainable Item (`comp`).
2. **How did it fail?** → Standardized ISO Failure Mode (`SHC`, `ISO`, `ELP`, `VIB`, `OVH`, `FTS`, `ELK`, etc.).
3. **Why did it fail?** → Standardized ISO Failure Cause (`WEA`, `MCH`, `LUB`, `OVL`, `MNT`, `MIS`, `FAT`, etc.).
4. **What restored it?** → Standardized ISO Maintenance Action (`RPL`, `REP`, `LOTO`, `ADJ`, `CLN`, `LUB`, `RET`) + consumed Spare Part SKU.

### Closed-Loop Reliability Feedback (`src/domain/isoCatalog.ts` & `src/domain/industrialCognition.ts`)
- **Pareto Analytics**: Ranks failure modes by cumulative downtime minutes and incident frequency.
- **Bad Actor Acceleration Detector**: Computes observed inter-failure intervals (`mtbfDays`) per BOM node, flags accelerating deterioration (`latestGap < prevGap * 0.85`), and recommends tightened PM intervals (`75% MTBF`) or `CBM` upgrades.
- **Contextual Diagnostic Memory**: Reuses structured ISO 14224 tuples (`machineId`, `bomNodeTag`, `failureModeCode`) to recall proven past fixes during new corrective interventions.

---

## 4. IEC 81346 — Industrial Systems, Installations & Equipment Structuring

### Functional Location Tagging (`generateIecFunctionalTag`)
Every assembly mounted on a machine receives a deterministic, collision-free functional tag:

```text
<MACHINE_CODE_ALPHANUM>-<SUBSYSTEM>-<PREFIX><SEQ>
Example: ELV06-PWR-CHR01  |  PRM11-PWR-M01  |  PRS99-HYD-P01
```

- **3 Canonical Sub-Systems**:
  - `SYS-CTRL`: Automation, PLC, Sensors, Safety Barriers & Interlocks
  - `SYS-PWR`: Power Drive, Motors, Chargers, Variable Frequency Drives, Hydraulic Power Packs
  - `SYS-MECH`: Mechanical Transmission, Actuators, Bearings, Frames & Tooling
- **Criticality Stratification**: Every BOM node carries an explicit criticality tier (`A`: Critical / Heartbeat, `B`: Essential, `C`: Secondary) that feeds directly into the **Live Asset Health Index** and **Bad Actor** prioritization.
- **Plug & Play Template Inheritance (`instantiateAssemblyTemplateOnMachine`)**: Mounting a standard assembly template automatically creates its IEC 81346 BOM node, links nameplate specs and spare part SKUs, and inherits standardized preventive maintenance plans.

---

## 5. eCl@ss & ISO 8000 — Master Data Governance for Spare Parts

### Canonical 4-Layer Spare Part Taxonomy (`src/domain/isoCatalog.ts`)
Prevents duplicate warehouse entries (e.g., *"Roulement 6205"*, *"Rlt 6205-2RS"*, *"Bearing 25x52"*) through strict structured naming (`buildCanonicalShortDescription`):

1. **Domain Prefix**:
   - `10-XX-XXXX`: Mechanical (`ROULEMENT`, `COURROIE`, `JOINT`, `VERIN`)
   - `20-XX-XXXX`: Electrical & Automation (`FUSIBLE`, `CONTACTEUR`, `VARIATEUR`, `CAPTEUR`)
   - `30-XX-XXXX`: Hydraulic & Pneumatic (`FILTRE`, `DISTRIBUTEUR`, `FLEXIBLE`, `POMPE`)
2. **Layer 1 — Noun (`groupNoun`)**: Uppercase canonical noun (e.g., `ROULEMENT`)
3. **Layer 2 — Modifier (`typeModifier`)**: Functional subtype (e.g., `A BILLES`)
4. **Layer 3 — Specs (`designationSpecs`)**: Dimensions & technical ratings (e.g., `6205-2RS (25x52x15mm)`)
5. **Layer 4 — OEM / DIN Standard (`oemStandard`)**: Manufacturer reference or DIN/ISO norm (e.g., `SKF 6205-2RS1`)

All spare parts link bi-directionally to IEC 81346 machine tags and PM plans, enabling **Proactive 14-Day PM-to-Stock Conflict Detection** and **Live Warehouse Verification** inside Contextual Diagnostic Memory.
