---
id: page-dev-shift-weekly-report
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: shift_weekly_report
title: Spécification Technique — Rapport de Vacation & Hebdomadaire (Exploitation)
summary: Architecture du moteur ShiftWeeklyReportEngine.ts et de la vue ShiftWeeklyReportView.tsx. Filtrage temporel strict, étanchéité Maker-Checker, séparation Production / Système Général, ventilation C1/B3/C2/C3, exports Type B et projection technique SOLO_EXPERT.
relatedTabs:
  - shift_weekly_report
  - executive_report
  - validation_center
  - finance
  - dashboard
---

# 💻 Spécification Développeur : Rapport de Vacation & Hebdomadaire (`#shift_weekly_report`)

> **Public :** Développeurs Core, Architectes Logiciels & Auditeurs Qualité/FIabilité.  
> **Composant source :** `src/presentation/components/views/ShiftWeeklyReportView.tsx`  
> **Moteur de calcul :** `src/application/services/ShiftWeeklyReportEngine.ts` (`buildShiftOrWeeklyReport`, réexporté via `MonthlyReportCalculationService.buildShiftOrWeeklyReport`)  
> **Export Type B :** `src/services/monthlyReportExportService.ts` (`MonthlyReportExportService.exportShiftWeeklyReportToExcel`)  
> **Permissions RBAC :** `AuthorizationService.canAccessTab(user, 'shift_weekly_report')` + `report.export` pour Excel / CSV / JSON / Impression.

---

## 1. Architecture & Invariants Métier (`buildShiftOrWeeklyReport`)

Le moteur `buildShiftOrWeeklyReport(params: ShiftOrWeeklyReportParams): ShiftOrWeeklyReportData` est une **fonction pure** qui agrège les données du SSOT sur une fenêtre `[fromYMD, toYMD]` sans jamais muter le store :

1. **Étanchéité Maker-Checker (`isUnapprovedFieldClaim`) :**
   - Tout enregistrement (`BT`, `PreventiveExecution`, `Mouvement`, `SortieExterne`) dont `validation_status` appartient à `{PENDING_VALIDATION, REJECTED, NEEDS_CLARIFICATION}` est **strictement exclu** des totaux officiels (arrêts, coûts, consommations, conformité PM).
   - Ces éléments sont comptabilisés séparément dans `excludedUnapprovedInPeriod` et dans `makerCheckerQueue` (`selectValidationCenterQueues`), garantissant une transparence totale sans polluer les KPIs validés.
2. **Séparation Coût PDR vs Coût Atelier (`resolveCorrectiveBtCosts`) :**
   - Sur chaque BT approuvé, `correctiveSparesCost` comptabilise exclusivement les pièces de rechange PDR (`pieces_utilisees`), tandis que `correctiveWorkshopCost` isole les coûts d'atelier mécanique / usinage (`cout_atelier` / `BON-ATEL`).
   - Les dossiers de bobinage / sous-traitance externe (`externalBobinageCost`) ne retiennent que les dossiers approuvés.
   - **Coût Officiel Total (`C1`) :** `totalOfficialMaintenanceCost = correctiveSparesCost + correctiveWorkshopCost + preventiveTotalCost + externalBobinageCost`.
3. **Isolation Fiabilité Production vs Système Général (`ReportAssetClassFilter`) :**
   - Le filtre `assetClass` accepte `'ALL' | 'PRODUCTION' | 'SYSTEM_GENERAL'`.
   - **Invariant Fiabilité :** Les indicateurs `MTTR`, `MTBF` et `availabilityRate` (`AvailabilityCalculationService`) portent **exclusivement sur les machines actives de production (`PRODUCTION`)** ; les équipements utilitaires (`SYSTEM_GENERAL`) ne diluent jamais la disponibilité des lignes de production et disposent de leur ventilation dédiée `systemGeneralTypeBreakdown`.
4. **Conformité Temporelle Préventive (`B3` — `PmWindowComplianceSummary`) :**
   - Classe les tâches actives éligibles sur la fenêtre en trois états exclusifs : `ON_TIME` (*À temps*), `LATE` (*Fait en retard*) et `OVERDUE` (*En retard / Non réalisé*).
   - Les tâches archivées ou rattachées à une machine archivée sont exclues (`archivedExcludedCount`) ; les exécutions en attente de validation sont signalées (`hasPendingClaim`) sans gonfler artificiellement `onTimeComplianceRate`.
5. **Alertes Réapprovisionnement & Risque Virtuel (`C3` — `computeStockReorderAlerts`) :**
   - Calcule pour chaque article PDR actif (`!isStockItemArchived`) le `netAvailable = stockActuel - reservedQty`, classant les articles en `RUPTURE`, `SOUS_SEUIL` ou `RISQUE_RESERVATION`.

---

## 2. Contrats d'Export Type B (Non-Réimportables)

Tous les exports passent par `sanitizeSpreadsheetRows` / `sanitizeCsvCell` (protection anti-injection de formules CSV/Excel) et sont strictement de **Type B** (lecture/archivage uniquement, bloqués à la réimportation) :

| Mode | Méthode / Format | Feuilles / Colonnes | Nom de fichier |
| :--- | :--- | :--- | :--- |
| **`TEAM_FULL`** (`includeFinancials: true`, `includeStockBalances: true`) | `exportShiftWeeklyReportToExcel` (`.xlsx`) | **5 feuilles :** `Synthese_Exploitation`, `Couts_Machines_C1`, `Conformite_PM_B3`, `Mouvements_Valides_C2`, `Alertes_Reappro_C3` | `GMAO_Rapport_Exploitation_${fromYMD}_${toYMD}.xlsx` |
| **`SOLO_EXPERT`** (`includeFinancials: false`, `includeStockBalances: false`) | `exportShiftWeeklyReportToExcel` (`.xlsx`) | **4 feuilles techniques :** `Synthese_Exploitation` (sans lignes monétaires ni réservations stock), `Activite_Machines_C1` (sans colonnes de coûts), `Conformite_PM_B3`, `Mouvements_Valides_C2` (sans P.U./Coût Total). Feuille `Alertes_Reappro_C3` omise. | `GMAO_Journal_Technique_${fromYMD}_${toYMD}.xlsx` |
| **CSV / JSON** | Export direct depuis `ShiftWeeklyReportView.tsx` | Respecte `showFinance` et `showStockInventory` : en `SOLO_EXPERT`, supprime les colonnes financières et les alertes d'inventaire `C3`. | Journal opérationnel de période |

---

## 3. Projection `TEAM_FULL` vs `SOLO_EXPERT`

`ShiftWeeklyReportView.tsx` lit `useWorkspaceProfile()` et dérive deux drapeaux non destructifs (`showFinance`, `showStockInventory`) + `isSoloDirect = workspaceProfile.governanceMode === 'SOLO_DIRECT'` :

| Élément UI / Données | `TEAM_FULL` | `SOLO_EXPERT` (Défaut : `showFinance: false`, `showStockInventory: false`) |
| :--- | :--- | :--- |
| **Badge de mode** | Standard | Badge dédié `data-testid="shift-solo-badge"` (*Mode Solo Expert — Journal Technique*). |
| **Bandeau File Maker-Checker** | Affiché en permanence avec accès `#validation_center` et réservations virtuelles. | **Masqué lorsque la file est vide** (`totalPendingCount === 0 && totalClarificationCount === 0`) ; réapparaît uniquement si des dossiers historiques hérités subsistent. |
| **KPIs & Cartes financières** | Coûts officiels `C1`, consommation magasin en devise ISO active (`useCurrency()`). | **Masqués** ; l'écran met en avant les volumes techniques (`BT`, `PM`, heures d'arrêt, quantités PDR retirées `pcs`, `MTTR`, `MTBF`, `Disponibilité %`). |
| **Tableau `C1` par machine** | Colonnes financières (`Coût BT`, `Coût PM`, `Coût Externe`, `Total Officiel`) + tri par coût. | Colonnes techniques uniquement (`Nb BT`, `Nb PM`, `Nb Bobinage Externe`, `Heures d'Arrêt`) + tri automatique sur `totalDowntimeHours` / `failureCount`. |
| **Section `C3` (`c3-report-reorder-alert-section`)** | Affichée avec Ruptures, Sous-Seuil et Risque après réservation virtuelle. | **Masquée** quand `!showStockInventory` (l'expert ne gère pas les seuils d'achat magasin). |
| **Journal des mouvements `C2`** | Quantités + `P.U.` + `Coût Total`. | Quantités retirées/entrées et références machine uniquement (sans prix unitaires). |

---

## 4. Couverture de Tests Automatisés

- `src/tests/unit/SpecialPagesStep1TeamFull.test.ts` : séparation `cout_atelier` vs `correctiveSparesCost`, exclusion des articles archivés, exclusion des claims `PENDING_VALIDATION`, conformité `B3` et réservations virtuelles `C3`.
- `src/tests/unit/SpecialPagesStep2SoloExpert.test.tsx` : projection `shift-solo-badge`, masquage conditionnel Maker-Checker et `c3-report-reorder-alert-section`, export Excel technique 4 feuilles (`GMAO_Journal_Technique_*.xlsx`).
- `src/tests/unit/PhaseBReportingDashboardAndValidation.test.tsx` : cohérence multi-périodes et fiabilité `PRODUCTION` vs `SYSTEM_GENERAL`.
