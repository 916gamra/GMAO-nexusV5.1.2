---
id: page-dev-executive-report
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: executive_report
title: Spécification Technique — Rapport Mensuel Exécutif & Bilan Technique
summary: Architecture de MonthlyExecutiveReportView.tsx, MonthlyReportCalculationService.ts et MonthlyReportExportService. Comparaison M vs M-1 (DeltaBadge), conformité PM B3 unifiée, exclusion des articles archivés et claims non validés, exports 6 vs 5 feuilles et projection SOLO_EXPERT.
relatedTabs:
  - executive_report
  - shift_weekly_report
  - finance
  - dashboard
  - validation_center
---

# 💻 Spécification Développeur : Rapport Mensuel Exécutif (`#executive_report`)

> **Public :** Développeurs Core, Architectes Logiciels & Auditeurs Direction/FIabilité.  
> **Composant source :** `src/presentation/components/views/MonthlyExecutiveReportView.tsx`  
> **Moteur de calcul :** `src/application/services/MonthlyReportCalculationService.ts` (`calculateMonthlyReport`, `calculateMonthOverMonthComparison`, `isStockItemArchived`, `isUnapprovedFieldClaim`, `resolveCorrectiveBtCosts`)  
> **Service d'export :** `src/services/monthlyReportExportService.ts` (`MonthlyReportExportService.exportMonthlyReportToExcel`, `triggerMonthlyReportPrint`)  
> **Permissions RBAC :** `AuthorizationService.canAccessTab(user, 'executive_report')` + `report.export` pour Excel / Impression.

---

## 1. Pipeline de Calcul Mensuel & Comparaison `M vs M-1`

`MonthlyReportCalculationService.calculateMonthOverMonthComparison({ monthYM, ... })` exécute deux passes pures et déterministes de `calculateMonthlyReport` (pour `currentMonth` et `previousMonth = getPreviousMonth(monthYM)`), puis calcule chaque delta via `calculateDelta(current, previous)` :

1. **Invariants de Données & Honnêteté Auditée :**
   - **Zéro claim non approuvé :** `isUnapprovedFieldClaim(record)` exclut strictement tout `BT`, `PreventiveExecution`, `Mouvement` ou `SortieExterne` en `PENDING_VALIDATION`, `REJECTED` ou `NEEDS_CLARIFICATION`. Le volume écarté est exposé dans `excludedUnapprovedInMonth` et affiché dans un bandeau de transparence dédié si `totalExcludedCount > 0`.
   - **Articles PDR archivés (`isStockItemArchived`) :** Les articles archivés (`archived`, `isArchived`, `is_active: false`, `statut: 'ARCHIVE' | 'ARCHIVEE' | 'INACTIF' | 'OBSOLETE'`) restent résolus dans `stockPriceMap` pour valoriser fidèlement les mouvements historiques, mais sont **exclus** de `stockValuationTotal`, `ruptureItems` et `alerteItems`.
   - **Coûts Officiels `C1` & Perte de Production (`cout_arret_horaire`) :** Même formule consolidée que le rapport de vacation (`correctiveSparesCost + correctiveWorkshopCost + preventiveTotalCost + externalBobinageCost`), complétée par l'agrégation de `productionLossCost = Σ (downtimeHours × machine.cout_arret_horaire)`, `totalIndustrialImpactCost = totalOfficialMaintenanceCost + productionLossCost`, `machinesWithDowntimeCostCount`, et `productionLossCost` par ligne machine (`MachineOfficialCostRow`), rendue dans le bandeau `data-testid="monthly-production-loss-strip"` lorsque `showFinance === true` (convertie dynamiquement via `useCurrency()`).
   - **Conformité PM `B3` Unifiée :** `pmCompliance` (`ON_TIME`, `LATE`, `OVERDUE`, `onTimeComplianceRate`, `overallCompletionRate`) utilise le même contrat temporel strict que `ShiftWeeklyReportEngine` en excluant les tâches archivées.
   - **Fiabilité Production Isolée :** `MTTR`, `MTBF` et `availabilityRate` sont calculés uniquement sur les machines actives de classe `PRODUCTION` (jamais dilués par `SYSTEM_GENERAL`).
2. **Variations `M vs M-1` (`MonthOverMonthComparison`) :**
   - Fournit `stockValuationDelta`, `consumptionCostDelta`, `totalOfficialCostDelta`, `productionLossCostDelta`, `correctiveCountDelta`, `downtimeHoursDelta`, `preventiveDisciplineDelta`, etc.
   - Le composant `DeltaBadge` inverse intelligemment la sémantique de couleur lorsque la baisse est favorable (ex. diminution des pannes, des heures d'arrêt ou des coûts).

---

## 2. Contrats d'Export Excel Type B (`exportMonthlyReportToExcel`)

La méthode accepte `MonthlyExportRawData` avec `includeFinancials?: boolean` (défaut `true`) et `includeStockBalances?: boolean` (défaut `true`) et protège toutes les cellules via `sanitizeSpreadsheetRows` :

| Mode | Nb Feuilles | Feuilles Générées | Nom de Fichier |
| :--- | :---: | :--- | :--- |
| **`TEAM_FULL`** (`includeFinancials: true`, `includeStockBalances: true`) | **6** | 1. `Synthese_Direction`<br>2. `Couts_Machines_C1`<br>3. `Ruptures_et_Alertes`<br>4. `Mouvements_du_Mois` (avec `Prix Unitaire`)<br>5. `Pannes_Correctives_Mois`<br>6. `Executions_Preventives` (avec `Coût Total`) | `GMAO_Rapport_Mensuel_Direction_${currentMonth}.xlsx` |
| **`SOLO_EXPERT`** (`includeFinancials: false`, `includeStockBalances: false`) | **5** | 1. `Synthese_Technique` (sans valorisation stock ni coûts monétaires ; inclut `Sorties PDR du Mois`, `Conformité PM`, `Pannes`, `Downtime`, `MTTR/MTBF/OEE`)<br>2. `Activite_Machines_C1` (sans colonnes financières)<br>3. `Mouvements_du_Mois` (sans `Prix Unitaire`)<br>4. `Pannes_Correctives_Mois`<br>5. `Executions_Preventives` (sans `Coût Total`)<br>*(Feuille `Ruptures_et_Alertes` omise)* | `GMAO_Bilan_Mensuel_Technique_${currentMonth}.xlsx` |

---

## 3. Projection `TEAM_FULL` vs `SOLO_EXPERT`

`MonthlyExecutiveReportView.tsx` projette l'écran selon `useWorkspaceProfile()` (`showFinance`, `showStockInventory`) sans perdre aucune donnée SSOT :

| Section / Élément | `TEAM_FULL` | `SOLO_EXPERT` (`showFinance: false`, `showStockInventory: false`) |
| :--- | :--- | :--- |
| **En-tête & Badge** | Rapport Mensuel Exécutif (Direction) + Devise ISO. | Badge `data-testid="monthly-solo-badge"` (*Mode Solo Expert — Bilan Technique & Fiabilité*). |
| **KPI Carte 1** | Valorisation du Stock + Delta `stockValuationDelta`. | **Sorties PDR du Mois** (nombre de sorties & quantités retirées, zéro valorisation d'étagère). |
| **KPI Carte 2 / Delta Principal** | Coût Consommation / Coût Officiel + `consumptionCostDelta` / `totalOfficialCostDelta`. | **Heures d'Arrêt Machine (`Downtime`)** + **`downtimeHoursDelta`** (`M vs M-1`). |
| **KPI Carte 4** | Alertes Ruptures & Commandes Ouvertes (`PO`). | **Conformité PM & Retards** (`onTimeComplianceRate`, `ON_TIME / LATE / OVERDUE`). |
| **Section 4 (Bas de page)** | Alertes de Ruptures Stock & Réapprovisionnement achats. | Carte dédiée `data-testid="monthly-solo-pm-compliance-card"` résumant la discipline préventive et les tâches en retard. |
| **Tableau `C1` par machine** | Colonnes `Coût BT`, `Coût PM`, `Coût Externe`, `Total Officiel` + `P.U.` / `Coût Total` dans le top pièces consommées. | Colonnes techniques uniquement (`Nb BT`, `Nb PM`, `Nb Externe`, `Arrêt Cumulé h`) et quantités consommées sans prix unitaires. |
| **Pied d'impression (`@media print`)** | 3 colonnes de signatures (Responsable Maintenance / Magasin / Direction). | **2 colonnes techniques** adaptées à l'ingénieur autonome (Ingénieur Maintenance / Direction d'Usine). |

---

## 4. Couverture de Tests Automatisés

- `src/tests/unit/SpecialPagesStep1TeamFull.test.ts` : exclusion des articles archivés de la valorisation et des ruptures tout en conservant le prix historique, conformité PM `B3`, cohérence des coûts `C1` et exclusion des claims non approuvés.
- `src/tests/unit/SpecialPagesStep2SoloExpert.test.tsx` : rendu `monthly-solo-badge` & `monthly-solo-pm-compliance-card`, masquage valorisation/ruptures/colonnes financières, export Excel technique 5 feuilles (`GMAO_Bilan_Mensuel_Technique_*.xlsx`).
- `src/tests/unit/Round6FsmAndMonthlyReport.test.ts` : calculs `M vs M-1`, deltas et fiabilité mensuelle.
- `src/tests/unit/Wave1IndustrialCapabilities.test.tsx` : agrégation `productionLossCost` (`Σ downtimeHours × cout_arret_horaire`), `totalIndustrialImpactCost`, `productionLossCostDelta` et rendu du bandeau `monthly-production-loss-strip`.
