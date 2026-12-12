# Anti-Gaming KPI Cross-Validation, True Industrial Backlog & Rolling Reliability Engine

> **Classification:** Core Domain Architecture & Industrial Reliability Constitution  
> **Standards Alignment:** EN 13306 (Maintenance Terminology & MLD Split) · ISO 14224 (Failure Coding & Reliability Data) · Goodhart's Law Defense  
> **Primary Module:** `src/domain/reliability/antiGamingKpiEngine.ts`  
> **UI Cockpit:** `src/presentation/components/reliability/AntiGamingKpiCockpit.tsx`  
> **Automated Tests:** `src/tests/unit/antiGamingKpiEngine.test.ts`

---

## 1. Industrial Philosophy — Defending Against Goodhart's Law

> *"When a measure becomes a target, it ceases to be a good measure."* — **Goodhart's Law**

In industrial maintenance management (GMAO/EAM), reading any single KPI in isolation creates perverse incentives ("KPI Gaming") that mask true equipment degradation:

| Primary KPI | Common Gaming / Blind Spot | Paired Counter-Metric in Nexus GMAO | Exposed Distortion |
| :--- | :--- | :--- | :--- |
| **MTTR** *(Mean Time To Repair)* | "Tape & Zip-tie" patchwork repairs closed in minutes to look fast. | **FTFR & Rework Rate (14-day window)** | Fast closures followed by repeat failure on the same machine & organ within ≤ 14 days (`PATCHWORK_REPAIR_TRAP`). |
| **MTBF** *(Mean Time Between Failures)* | Sweeping micro-breakdowns "under the rug" (taking spare parts without opening a Work Order). | **Ghost Failure Detector (PDR Sorties ±2d)** | Machine spare-part withdrawals (`Sortie`) with no matching official `BT` or `PM` execution within ±2 days (`GHOST_FAILURES_MTBF_INFLATION`). |
| **Taux Préventif** *(PM Completion Rate)* | "Paper PM / Dusting" — ticking checklists without real inspection while breakdowns stay high. | **PM Yield (Anomaly Detection) & PM/(PM+CM) Ratio** | High PM volume with near-zero detected anomalies alongside persistent corrective failures (`PAPER_PM_DUSTING_TRAP`). |
| **Backlog (Raw Count)** | Counting open tickets without labor hours, capacity, logistics delays, or age — or prematurely closing tickets to make backlog look "zero". | **True Backlog in Weeks + EN 13306 Ready/Waiting (MLD) Split + Aging Buckets** | Distinguishes healthy buffer (`2–4 weeks`) from overload (`>6 weeks`), spare-parts/workshop MLD bottleneck (`>35% waiting`), chronic aging (`>60d`), and suspicious underflow (`<1 week` with high corrective load). |
| **Disponibilité Technique** *(Availability %)* | Confusing mechanical availability with factory productivity (`TRS / OEE`). | **Explicit Scope Transparency Guard** | Reminds executives that `Availability = 100%` measures absence of declared downtime only—it excludes slow-cycle speed loss and quality scrap (`AVAILABILITY_BLIND_SPOT_INFO`). |
| **Single-Month Snapshot** | Judging plant health from one noisy month. | **6-Month & 12-Month Rolling Trend Engine** | Tracks multi-month trajectories for `MTBF`, `MTTR`, `Availability`, `CM vs PM`, `Rework`, and `Ghost Sorties` with half-window trend direction (`IMPROVING | DEGRADING | STABLE`). |

---

## 2. Mathematical Specifications & Explicit Units

All formulas execute deterministically inside `computeAntiGamingKpiReport(...)` with zero React or browser-storage coupling.

### 2.1 Official Record & Maker-Checker Filtering Invariant
Before any metric is computed:
- **Unapproved Field Claims Excluded:** Records with `statut` in `{ANNULE, CANCELLED, REJECTED, EN_ATTENTE_VALIDATION}` or `validation_status` in `{PENDING_VALIDATION, NEEDS_CLARIFICATION, REJECTED}` are excluded so unvalidated field entries never distort official reliability KPIs.
- **Archived Assets Excluded:** When computing Factory scope, archived machines (`status === 'ARCHIVEE'` or `statut === 'ARCHIVE'`) are filtered via `filterActiveMachines(machines)`.
- **Asset Class Isolation:** Supports `assetClass: 'ALL' | 'PRODUCTION' | 'SYSTEM_GENERAL'` so facility/utility assets never pollute production line reliability.
- **Empty Factory Invariant:** When collections are empty (`0` records), `integrityScore = 100`, `integrityBand = 'FIABLE'`, all counts = `0`, and ratio percentages return `null` (never `NaN` or `Infinity`).

### 2.2 First-Time Fix Rate (`FTFR`) & Rework Rate (`14 days`)
Let $C$ be the set of official closed corrective work orders sorted chronologically per `(machineCode, organKey)` where `organKey` is resolved hierarchically from `id_composant` → `id_part` → `iso_failure_mode` → `type_panne` → `MACHINE_GLOBAL`:
- A closure $c_i$ is classified as **Rework** if there exists a prior closure $c_{i-1}$ on the same `(machineCode, organKey)` with:
  $$0 \le \Delta t = \text{date}(c_i) - \text{date}(c_{i-1}) \le W_{\text{rework}} \quad (W_{\text{rework}} = 14\text{ days by default})$$
- Metrics (unit: `%`):
  $$\text{ReworkRate}(\%) = \frac{N_{\text{rework}}}{N_{\text{closures}}} \times 100, \qquad \text{FTFR}(\%) = 100 - \text{ReworkRate}(\%)$$

### 2.3 Ghost Failure Detector (`±2 days` PDR Cross-Audit)
Let $S_{\text{machine}}$ be the set of official `Sortie` stock movements assigned to a valid target machine (excluding general-atelier transfers or movements explicitly tagged as initial/inventory adjustments):
- A `Sortie` movement $s$ on machine $M$ at date $d_s$ is **matched** if either:
  1. Its reference (`codeBon` / `commentaire` / `bt_ref`) links directly to an existing `BT` or `PM`, **or**
  2. There exists at least one official corrective `BT` or preventive execution `PM` on machine $M$ within $|d_{\text{event}} - d_s| \le W_{\text{ghost}}$ ($W_{\text{ghost}} = 2\text{ days}$).
- Unmatched sorties are flagged as **Ghost Failures**:
  $$\text{GhostRate}(\%) = \frac{N_{\text{ghost}}}{|S_{\text{machine}}|} \times 100, \qquad \text{GhostCost} = \sum_{s \in \text{Ghost}} q_s \cdot P_{\text{unit}}(s)$$

### 2.4 Preventive Effectiveness (`PM Yield` & `PM/CM Ratio`)
For official preventive executions $E_{\text{PM}}$ in the evaluation horizon:
- An execution counts as **anomaly-detecting** when `anomalie_detectee === true`, `has_anomaly === true`, `etat_constate` indicates non-conformity (`NOK`, `ANOMALIE`, `CRITIQUE`), or observations/actions mention concrete industrial defect indicators (`fuite`, `vibration`, `usure`, `jeu`, `surchauffe`, `cassé`, `à remplacer`, etc.).
- Metrics (unit: `%`):
  $$\text{PM Yield}(\%) = \frac{N_{\text{PM anomalies}}}{|E_{\text{PM}}|} \times 100, \qquad \text{PM/CM Ratio}(\%) = \frac{|E_{\text{PM}}|}{|E_{\text{PM}}| + N_{\text{CM}}} \times 100$$

### 2.5 True Industrial Backlog in Weeks & EN 13306 Ready/Waiting (MLD) Split
- **Open Corrective Load:** Every open `BT`/`DI` (`DEMANDE`, `BT_PLANIFIE`, `EN_COURS`, `EN_ATTENTE_PDR`) contributes its estimated hours (`duree_estimee_h` / `heures_prevues`, fallback `2.0 h` when unspecified) and is partitioned per **EN 13306**:
  - **Waiting Backlog (MLD — Maintenance Logistic Delay):** `EN_ATTENTE_PDR`, pending external workshop order, or open `NeedRequest`.
  - **Ready Backlog:** Executable immediately by maintenance technicians.
- **Due Preventive Load:** Active preventive tasks whose next due date is $\le \text{referenceDate} + 7\text{ days}$ contribute their planned duration (`duree_estimee_h`, fallback `1.5 h`) to Ready Backlog.
- **Weekly Team Capacity (`hours / week`):**
  $$C_{\text{week}} = \max(1,\; N_{\text{active\_techs}}) \times 40\text{ h/week} \quad (\text{or } 40\text{ h/week minimum baseline})$$
- **Backlog Weeks & Waiting Share:**
  $$\text{TotalBacklogWeeks} = \frac{H_{\text{ready}} + H_{\text{waiting}}}{C_{\text{week}}}, \qquad \text{ReadyBacklogWeeks} = \frac{H_{\text{ready}}}{C_{\text{week}}}, \qquad \text{WaitingShare}(\%) = \frac{H_{\text{waiting}}}{H_{\text{total}}} \times 100$$
- **Aging Buckets (days since creation):** `0–14j`, `15–30j`, `31–60j`, and `>60j`, plus `oldestOpenDays` and `oldestOpenRef`.
- **Status Bands:**
  - `LOW_UNDERFLOW`: `< 2.0 weeks`
  - `OPTIMAL`: `2.0 – 4.0 weeks` *(World-Class Maintenance Planning Buffer)*
  - `HIGH_LOAD`: `4.0 – 6.0 weeks`
  - `OVERLOADED`: `> 6.0 weeks`

### 2.6 Multi-Month Rolling Reliability Trend (`6M` / `12M`)
For each calendar month $m_k$ in the rolling window ending at `referenceDate`:
- Planned operating hours $H_{\text{planned}}(m_k)$ are derived from active machines' shift regimes (`AvailabilityCalculationService`) and working days.
- Per-month metrics: `correctiveCount`, `preventiveCount`, `downtimeHours`, `availabilityPct`, `mtbfHours`, `mttrHours`, `reworkCount`, `ghostFailureCount`, and `maintenanceCost`.
- **Trend Direction (`IMPROVING | DEGRADING | STABLE | INSUFFICIENT_DATA`):** Compares the mean of the **second half** of the window against the **first half** using a $\pm 8\%$ significance deadband (inverted for `MTTR` and `Corrective Volume` where lower is better).

---

## 3. Cross-Validation Contradiction Rules & Integrity Score (`0–100`)

Starting from `100` points, each triggered contradiction applies a bounded penalty (`score = clamp(100 - sum(penalties), 0, 100)`):

| Alert Code | Severity | Trigger Condition | Penalty | Band Impact |
| :--- | :--- | :--- | :---: | :--- |
| `PATCHWORK_REPAIR_TRAP` | `CRITICAL` / `WARNING` | `reworkRatePct >= 15%` (Critical when `>= 25%` or paired with low `MTTR <= 2.5h`) | `15 – 28` | Exposes patchwork repairs disguised by fast MTTR. |
| `GHOST_FAILURES_MTBF_INFLATION` | `CRITICAL` / `WARNING` | `ghostFailureCount >= 2` and `ghostRatePct >= 15%` (Critical when `>= 30%`) | `15 – 25` | Exposes hidden micro-failures inflating MTBF. |
| `PAPER_PM_DUSTING_TRAP` | `WARNING` | `pmExecutionsCount >= 5`, `pmYieldPct <= 5%`, and `correctiveCount >= 3` | `18` | Exposes ineffective checklist-only PM. |
| `BACKLOG_OVERLOAD_OR_AGING` | `CRITICAL` / `WARNING` | `totalBacklogWeeks > 6` or `ageOver60d >= 2` | `12 – 20` | Exposes systemic maintenance debt / chronic forgotten tickets. |
| `BACKLOG_MLD_BOTTLENECK` | `WARNING` | `waitingSharePct >= 35%` with `waitingCount >= 2` | `12` | Exposes spare-parts / procurement / external workshop bottleneck (MLD). |
| `BACKLOG_SUSPICIOUS_UNDERFLOW` | `WARNING` | `totalBacklogWeeks < 0.5` while `correctiveCount >= 5` in recent months | `10` | Warns against premature ticket closure or unlogged work. |
| `AVAILABILITY_BLIND_SPOT_INFO` | `INFO` | Active machines present and `availabilityPct >= 95%` | `0` | Transparent reminder: Technical Availability ≠ TRS/OEE (speed & quality losses excluded). |

**Integrity Bands:**
- `FIABLE`: `score >= 80`
- `VIGILANCE`: `55 <= score < 80`
- `BIAIS_DETECTE`: `score < 55`

---

## 4. Integration Map (UI Entry Points)

The reusable `<AntiGamingKpiCockpit />` component renders in both **Factory Scope** (`mode="FACTORY"`) and **Single-Machine Scope** (`mode="MACHINE"`), with full Light Mode and Obsidian Glassmorphism Dark Mode compatibility:

1. **Analyse & Fiabilité Corrective (`src/presentation/pages/corrective/AnalyseCorrectiveTab.tsx`):**
   - Full Factory/Asset-Class cockpit positioned directly below the Top KPI cards, with `6M / 12M` switcher, interactive SVG rolling trend chart, and expandable Forensic Evidence tables (Rework BT pairs & Ghost PDR Sorties).
2. **Passeport Technique Machine 360° (`src/presentation/pages/machines/components/MachinePassport360Modal.tsx`):**
   - Compact per-machine cockpit inside the `OVERVIEW` tab, auditing the specific machine's FTFR, Ghost PDR sorties, PM Yield, Backlog, and 6/12-month reliability trajectory.
3. **Rapport Exécutif Mensuel (`src/presentation/components/views/MonthlyExecutiveReportView.tsx`):**
   - Executive Factory cockpit dynamically anchored to the selected report month (`selectedMonth`), providing management with an immediate integrity score alongside the monthly KPI strip.

---

## 5. Automated Verification (`Vitest`)

Verified in `src/tests/unit/antiGamingKpiEngine.test.ts`:
1. **Empty Factory Invariant:** Zero records yield `integrityScore = 100`, `FIABLE`, zero `NaN`s, and clean zeroed rolling months.
2. **Patchwork Repair Trap + Maker-Checker Guard:** Detects repeat 14-day failures on the same machine/organ, triggers `PATCHWORK_REPAIR_TRAP`, and ignores unapproved `PENDING_VALIDATION` claims.
3. **Ghost Failure Detection:** Flags machine PDR `Sortie` movements lacking any matching `BT`/`PM` within ±2 days, computes untracked cost, and triggers `GHOST_FAILURES_MTBF_INFLATION`.
4. **Paper PM ("Dusting") Detection:** Flags high-volume zero-anomaly PM paired with ongoing corrective breakdowns (`PAPER_PM_DUSTING_TRAP`).
5. **True Backlog Weeks, EN 13306 MLD Split & Aging:** Accurately computes `readyBacklogWeeks`, `waitingSharePct`, aging buckets (`0-14d`, `15-30d`, `31-60d`, `>60d`), `oldestOpenDays`, and triggers `BACKLOG_MLD_BOTTLENECK` + `BACKLOG_OVERLOAD_OR_AGING`.
6. **Single-Machine Scope & 12-Month Rolling Trend:** Isolates a single machine cleanly from sibling assets and verifies 12-month rolling point aggregation and trend classification.
