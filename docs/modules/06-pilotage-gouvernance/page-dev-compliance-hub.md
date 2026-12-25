---
id: page-dev-compliance-hub
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: compliance_hub
title: Spécification Technique — Conformité Réglementaire, HSE, SLA & EN 13306
summary: Architecture pure et SSOT du module ComplianceGovernanceView (regulatoryControlService.ts, maintenanceWorkloadAndMwtService.ts, ComplianceGovernanceRepo, complianceGovernanceSlice, RBAC serveur et intégration Executive Report).
relatedTabs:
  - compliance_hub
  - executive_report
  - utilisateurs
  - corrective_analyse
  - preventive
---

# 💻 Spécification Développeur : Conformité Industrielle & EN 13306 (`#compliance_hub`)

> **Public :** Développeurs Core, Architectes Logiciels & Auditeurs Sécurité.  
> **Composant principal :** `src/presentation/pages/compliance/ComplianceGovernanceView.tsx`  
> **Moteurs de calcul purs :**  
> - `src/domain/compliance/regulatoryControlService.ts` (`evaluateRegulatoryRegistry`, `evaluateHabilitationsRegistry`, `evaluateMachineWarranties`, `evaluateSupplierContracts`, `computeNextDueDate`)  
> - `src/domain/compliance/vendorScorecardService.ts` (`computeVendorScorecard` — Scorecard OTIF, Rework `< 90j` & Scoring 0–100)  
> - `src/domain/reliability/maintenanceWorkloadAndMwtService.ts` (`computeMwtVsMttrReport`, `computeAnnualPreventiveWorkload`)  
> **Store Slice & Repo :** `src/store/slices/complianceGovernanceSlice.ts` + `src/application/repositories/ComplianceGovernanceRepo.ts`  
> **Clés SSOT :** `STORAGE_KEYS.REGULATORY_CONTROLS`, `STORAGE_KEYS.SUPPLIER_CONTRACTS`, `STORAGE_KEYS.TECHNICIAN_HABILITATIONS`.

---

## 1. Calculs Déterministes (Zéro Effet de Bord)

- **Conformité Légale (`evaluateRegulatoryRegistry`) :** calcule `complianceRatePct`, `expireCount`, `aRenouvelerCount`, `totalOpenReserves`, `criticalOpenReserves` et `annualBudgetEstimate` à partir d'une date de référence explicite (`refDateYmd`).
- **Habilitations HSE (`evaluateHabilitationsRegistry`) :** croise `technicianHabilitations` avec les techniciens actifs (`activeTechniciansCount`, `coveredTechniciansCount`, `expiredCount`, `expiringSoonCount`, fenêtre d'alerte 30 jours).
- **Découpage EN 13306 (`computeMwtVsMttrReport`) :** sépare le **MWT** (*Mean Waiting Time* — réactivité entre `demande_date/heure` et début d'intervention) du **MTTR** (*Mean Time To Repair* — réparation pure) et émet un diagnostic structuré (`REACTIVE_BOTTLENECK | REPAIR_COMPLEXITY | BALANCED | INSUFFICIENT_DATA`).
- **Charge Préventive Annuelle (`computeAnnualPreventiveWorkload`) :** projette les fréquences actives (`1J`, `1S`, `2S`, `1M`, `2M`, `3M`, `6M`, `1A`) en `annualHours`, `weeklyHours` et `estimatedFte` (base configurable `1 600 h/an/ETP`).
- **Scorecard Fournisseurs & Sous-Traitants (`computeVendorScorecard` + `VendorScorecardTab.tsx`) :** unifie `replenishmentOrders` (`OTIF %`, délai moyen réel, taux d'annulation), `sortiesExterne` (délai de retour et détection des reprises qualité `< 90 jours` sur un même actif) et `supplierContracts` en une note composite pondérée (`0–100`), un grade (`A_STRATEGIQUE | B_FIABLE | C_A_SURVEILLER | D_CRITIQUE`) et des drapeaux de risque explicites, avec export Excel Type B.

---

## 2. Intégration SSOT, RBAC Serveur & Persistance

- **RBAC Serveur (`serverRbacPolicy.ts`) :** `regulatoryControls`, `supplierContracts` et `technicianHabilitations` sont protégés dans `ADMIN_ONLY_ENTITIES` (écriture restreinte à `ADMIN` et `RESPONSABLE_MAINTENANCE` sur les routes simples comme sur `/api/gmao/state`).
- **Persistance & Snapshots :** `ComplianceGovernanceRepo` utilise un import dynamique paresseux de `serverSyncService` (zéro cycle ESM) et les 3 clés sont couvertes par `AutoBackupService` ainsi que par `DataGateway.clearAllForRealFactory`.
- **Projection Exécutive :** `MonthlyExecutiveReportView.tsx` consomme directement les 5 fonctions de domaine pour afficher le bandeau `executive-governance-en13306-strip` en `TEAM_FULL` et `SOLO_EXPERT`.
