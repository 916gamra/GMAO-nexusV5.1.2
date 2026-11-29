---
id: page-dev-finance-budgets
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: finance
title: Spécification Technique — Pilotage des Coûts & Budgets (FIN-P0/P1/P2)
summary: Architecture financière de la maintenance. Principe Field Claim ≠ Coût Validé ≠ Écriture ERP, entité FiscalBudgetConfig en devise canonique MAD, ventilation quadripartite (MO + PDR + Atelier + Externe approuvé), TCO/BER, multi-devises ISO 4217 et projection SOLO_EXPERT.
relatedTabs:
  - finance
  - dashboard
  - executive_report
  - settings_currency
---

# 💻 Spécification Développeur : Coûts, Budgets & TCO (`#finance`)

> **Public :** Développeurs Core, Architectes Systèmes & Auditeurs Comptables.  
> **Composants source :** `src/presentation/pages/finance/FinanceView.tsx`, `FinanceBudgetEditModal.tsx`, `FinanceExportModal.tsx`  
> **Service de calcul :** `src/application/services/FinancialCalculationService.ts` (`FinancialCalculationService.computeFinancialSynthesis`, `convertToMAD`)  
> **Modèle de données :** `src/domain/finance/entities/FinancialBudget.ts` (`FiscalBudgetConfig`, `EMPTY_FISCAL_BUDGET`, `HistoricalExchangeRate`)  
> **Clés SSOT :** `STORAGE_KEYS.BUDGET_ANNUAL`, `STORAGE_KEYS.EXCHANGE_RATES`, `STORAGE_KEYS.AUDIT_EVENTS`.

---

## 1. Principe Directeur : Découplage Terrain vs Comptabilité

Dans **CIOB GMAO Nexus**, les déclarations terrain non validées ne polluent jamais les coûts officiels ni les dotations budgétaires :

```text
1. DÉCLARATION TERRAIN (Field Claim)
   └── Saisie technicien (BT, PM, Sortie Externe) en PENDING_VALIDATION / EN_ATTENTE_VALIDATION.
       Strictement exclue par isUnapprovedFieldClaim().

2. COÛT VALIDÉ GMAO (Operational Validated Cost — Base canonique MAD)
   └── Calculé par FinancialCalculationService.computeFinancialSynthesis().
       Stocké en devise de base MAD puis converti dynamiquement à l'affichage via useCurrency().

3. DIFFUSION & INTÉGRATION COMPTABLE (Exports Type B)
   └── Rapports Excel / JSON / CSV audités pour contrôle de gestion ou ERP (SAP, Odoo, Sage).
```

---

## 2. Modèle de Données Canonique (`FiscalBudgetConfig`)

La configuration budgétaire réside sous `STORAGE_KEYS.BUDGET_ANNUAL` en **devise de base canonique `MAD` (DH)** afin d'éviter toute double conversion lors de l'édition quand l'utilisateur affiche l'interface en `EUR` ou `USD` :

```typescript
export interface FiscalBudgetConfig {
  fiscalYear: number;                    // Année fiscale (ex. 2026)
  allocatedPreventive: number;           // Dotation Préventif (MAD)
  allocatedCorrective: number;           // Dotation Correctif (MAD)
  allocatedExternal: number;             // Dotation Sous-Traitance / Bobinage (MAD)
  allocatedSparesStock: number;          // Dotation Achats & Stock PDR (MAD)
  technicianHourlyRate: number;          // Taux horaire MO interne (défaut: 55 DH/h)
  productionDowntimeCostPerHour: number; // Coût d'arrêt ligne (défaut: 2500 DH/h)
  berThresholdPercent: number;           // Seuil BER recommandé (défaut: 70%)
  defaultVatRate: number;                // TVA par défaut (défaut: 20%)
  periodMode?: 'ANNUAL' | 'MONTHLY' | 'QUARTERLY';
  burnWarningPercent?: number;           // Seuil d'alerte consommation (défaut: 90%)
  monthlyAllocations?: PeriodCategoryAllocations;   // 12 mois par catégorie
  quarterlyAllocations?: PeriodCategoryAllocations; // 4 trimestres par catégorie
  budgetChangeLog?: BudgetAuditEntry[];  // Historique des 5 dernières modifications
  updatedAt: string;
  updatedBy?: string;
}
```

- **Contrat Usine Vide (`EMPTY_FISCAL_BUDGET` — `FIN-P0`) :** toutes les dotations démarrent à `0` (`BudgetVarianceStatus = 'UNCONFIGURED'`), sans jamais injecter de faux montants ni déclencher de fausses alertes de déficit.
- **Édition sans double conversion (`FinanceBudgetEditModal`) :** la saisie budgétaire s'effectue toujours explicitement en base canonique `MAD`, tandis que les cartes, graphiques et simulateur d'achat multi-devises affichent dynamiquement la devise active (`Total Converti TTC (${currencyCode})` + référence `Base: ... DH`).

---

## 3. Modèle de Coût Quadripartite, TCO & Seuil BER

### 3.1 Ventilation Quadripartite Validée
$$C_{\text{maintenance}} = C_{\text{MO}} + C_{\text{PDR (PUMP)}} + C_{\text{Atelier (BON-ATEL)}} + C_{\text{Externe Approuvé (SORT-EXT)}}$$

1. **Main-d'Œuvre Interne ($C_{\text{MO}}$) :** $\text{Heures validées} \times \text{technicianHourlyRate}$.
2. **Pièces de Rechange ($C_{\text{PDR}}$) :** valorisées au PUMP/prix unitaire résolu (les articles archivés restent résolus dans `stockPriceMap` pour l'historique mais sont **exclus** de la valorisation active du stock via `isStockItemArchived`).
3. **Atelier Mécanique ($C_{\text{Atelier}}$) :** coûts `cout_atelier` / ordres de fabrication mécanique `BON-ATEL`, **strictement séparés** du coût PDR magasin pour éviter tout double comptage.
4. **Sous-Traitance / Bobinage Externe ($C_{\text{Externe}}$) :** seuls les dossiers `SORT-EXT` **approuvés** sont comptabilisés ; les dossiers en `EN_ATTENTE_VALIDATION`, `PENDING_VALIDATION` ou `REJECTED` sont exclus.

### 3.2 Dates Canoniques, TCO & BER
- **Rattachement calendaire strict :** l'affectation à l'exercice `fiscalYear` et au mois `1..12` utilise les dates canoniques d'exécution/clôture (`date_cloture`, `executedAt`, `date_demande`, etc.) sans dérive.
- **Ratio BER (*Beyond Economical Repair*) :**
  $$\text{Ratio BER} = \frac{\sum \text{Coûts de Maintenance Machine}}{\text{Valeur à Neuf (`valeur_a_neuf`)}} \times 100\%$$
  - Si `valeur_a_neuf` est absente ou nulle : **zéro estimation fictive** (`berStatus = 'NON_EVALUE'`).
  - Statuts réels : `'OPTIMAL'`, `'ATTENTION'`, `'REPLACE_RECOMMENDED'` (au-delà de `berThresholdPercent`, 70 % par défaut) ou `'NON_EVALUE'`.

---

## 4. Projection `TEAM_FULL` vs `SOLO_EXPERT`

| Critère | `TEAM_FULL` | `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Visibilité navigation (`#finance`)** | ✅ Visible par défaut (`showFinance: true`). | 🙈 **Masqué par défaut** (`moduleVisibility.showFinance: false`) pour épargner la gestion budgétaire/comptable à l'ingénieur terrain autonome. |
| **Intégrité des données SSOT** | Intacte. | **Zéro suppression** : `STORAGE_KEYS.BUDGET_ANNUAL`, `EXCHANGE_RATES` et tous les historiques restent intacts. |
| **Réactivation à la carte** | Déjà actif. | **Réactivable en 1 clic** via l'interrupteur *Finance & Budgets* dans *Paramètres ➔ Sécurité & Comptes* (`WorkspaceModeSelectorCard`) sans quitter `SOLO_EXPERT`. |

---

## 5. Architecture UI/UX & Tests Automatisés

- **Design System v5.0.2 :** En-tête mono-ligne (`Landmark`, boutons circulaires 3D `FormulasModalButton`, `Sliders`, `FileSpreadsheet`), carte dédiée de sélection d'exercice fiscal (`ANNUAL | MONTHLY | QUARTERLY`) et devise rapide (`MAD | EUR | USD`), et modale de formules financières.
- **Tests de non-régression :** `src/tests/unit/SpecialPagesStep1TeamFull.test.ts` (exclusion des dossiers externes non approuvés, séparation `cout_atelier`, exclusion des articles archivés de la valorisation active, cohérence des dates canoniques et base `MAD`).
