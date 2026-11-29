---
id: page-dev-nexus
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: nexus
title: Spécification Technique — Nexus BOM & Cerveau d'Usine (As-Built SSOT)
summary: Architecture complète de Nexus Matrix (v5.0.2) : NexusEngine.ts, Blueprint.ts, Radar Santé Usine, Promotion Inverse As-Built -> Blueprint, Arbre Organes -> PDR, projection modulaire WorkspaceProfile (TEAM_FULL vs SOLO_EXPERT), boucle fermée RUL et sécurité Excel/RBAC.
relatedTabs:
  - nexus
  - dashboard
  - machines
  - blueprints
  - preventive
  - corrective_bt
  - validation_center
---

# 💻 Spécification Développeur : Nexus BOM & Cerveau d'Usine (`#nexus`)

> **Public :** Architectes Systèmes, Développeurs Core & Ingénieurs Fiabilité.  
> **Composants sources :**
> - `src/presentation/pages/system/NexusView.tsx`
> - `src/presentation/pages/system/components/NexusModals.tsx`
> - `src/presentation/pages/system/components/NexusFleetRadar.tsx`
> - `src/presentation/pages/system/components/NexusTreeView.tsx`
>
> **Moteurs métier purs :**
> - `src/core/domain/NexusEngine.ts` (RUL durci, découverte multi-sources Maker-Checker, Radar Santé Usine, Promotion Inverse Blueprint, Arbre Hiérarchique, projection `WorkspaceProfile`)
> - `src/core/domain/Blueprint.ts` (`buildUnifiedMachineNexusElements`, `buildLedgerEntriesFromBlueprint`, `applyReplacementMovementToLedger`, `matchesExactOrBoundaryToken`)
> - `src/store/slices/assetNexusSlice.ts` (`upsertMachineElementsBatch`, `updateMachineElementsBatch`, `duplicateBOMToTwins`)
> - `src/presentation/router/hooks/buildNexusAutomationCallbacks.ts`
> - `src/utils/activeMachines.ts` (`filterProductionMachines`)
>
> **Clés SSOT :** `STORAGE_KEYS.MACHINE_BOM` (`gmao_machine_bom_ledger_v1`), `STORAGE_KEYS.WAREHOUSE_ITEMS` (`gmao_warehouse_items_v3`), `STORAGE_KEYS.BLUEPRINTS` (`gmao_blueprints_v2`).

---

## 1. Séparation 3-Tiers & Isolation Production

- **Tier 1 (`Family` / `Template`) :** Classification industrielle et spécifications constructeur.
- **Tier 2 (`Machine Registered`) :** Actif physique en atelier possédant sa `Zone`, son `technicien`, son compteur vivant (`compteur_actuel`) et ses éléments montés (`MACHINE_BOM` + `WAREHOUSE_ITEMS` au statut `MONTE`).
- **Tier 3 (`Blueprint`) :** Jumeau cognitif virtuel lié au `Template` (ne possède **jamais** de `Zone`, de `Technicien`, ni de numéro de série physique).
- **Isolation `SYSTEM_GENERAL` :** `filterProductionMachines` exclut les équipements `SYSTEM_GENERAL` de `NexusView`, doublé d'une garde dans `assetNexusSlice.ts` et `dataIntegrityService.ts`.

---

## 2. Unification As-Built & Arbre Hiérarchique (`Organe Parent ➔ PDR`)

1. **Unification (`buildUnifiedMachineNexusElements`) :**
   - Fusionne sans mélanger les tables le registre explicite (`machineElementsLedger`) et les organes physiques d'entrepôt (`warehouseItems` au statut `MONTE` / `En service`).
   - **Anti-shadowing :** l'édition et la synchronisation d'usure (`handleSyncWearHours`) d'un élément `_source === 'ENTREPOT'` mettent à jour `warehouseItems` directement via `onUpdateWarehouseItem` au lieu de créer une copie fantôme dans `machineElementsLedger`.
   - **Compteur usine exact (`countWorkshopMountedElements`) :** unifie `ledger + warehouseItems montés` sur toutes les machines de production actives afin que `totalMounted <= totalWorkshopElements` soit toujours vrai.
2. **Arbre Hiérarchique (`buildNexusHierarchyTree`) :**
   - Regroupe les `PDR` sous leur `COMPONENT`/`PART` parent par `parent_component_key` (résolu via `ref_element`, `designation`, `_compTemplateId`, `_partDesignationId`).
   - Utilise `allMachineElements` comme index de résolution afin d'éviter tout faux positif de parent orphelin lors d'un filtrage `PDR` uniquement.
   - Isole explicitement les liens parents cassés dans `orphanParentGroups` (`isOrphanParent: true`) et les PDR autonomes dans `standalonePdrs`.

---

## 3. Boucle Fermée RUL, Découverte Multi-Sources & Sécurité Maker-Checker

1. **Calcul RUL durci (`calculateElementWearHours` + `resolveInstallationCounter`) :**
   - **Priorité compteur machine :** lorsque `compteur_installation` est ancré et `compteur_actuel >= compteur_installation`, le delta compteur est autoritatif (permettant les ré-ancrages manuels à la baisse sans verrouillage sur une ancienne valeur élevée).
   - **Détection de reset compteur :** si `compteur_actuel < compteur_installation`, `counterResetDetected: true` est levé et le moteur retombe proprement sans valeur négative.
   - **Repli calendaire dynamique :** ne gèle jamais le calcul après une synchronisation (`wear_source: 'CALENDAR'`).
2. **Découverte multi-sources filtrée Maker-Checker (`discoverUnregisteredMachinePdrs`) :**
   - Scanne les **Sorties PDR**, les **Interventions Correctives** (`pieces_utilisees` / `pdr_utilisees`) et les **Exécutions Préventives** (`sparesUsed` / `pieces_utilisees`).
   - **Fail-closed Maker-Checker :** exclut strictement tout enregistrement non approuvé (`PENDING_VALIDATION`, `EN_ATTENTE_VALIDATION`, `REJECTED`, `NEEDS_CLARIFICATION`, en `snake_case` ou `camelCase`).
   - Retient chronologiquement la **date la plus récente** par référence, capture `compteur_installation` à cette date via `meterReadings`, et conserve les PDR hors catalogue (`inCatalog: false`).
3. **Écritures Atomiques par Lot :**
   - `upsertMachineElementsBatch` et `updateMachineElementsBatch` exécutent un seul commit Zustand + `DataGateway.saveMachineBom` + un événement d'audit agrégé.

---

## 4. Radar Santé Usine & Promotion Inverse `As-Built ➔ Blueprint`

1. **Radar Transversal (`computeFleetHealthRadar` ➔ `NexusFleetRadar.tsx`) :**
   - Analyse l'ensemble des machines de production actives en un seul passage pur et produit un score déterministe `healthScore` (`0–100%`) pondéré : Couverture BOM (30%), Couverture PM sur éléments critiques (30%), Intégrité structurelle & catalogue (20%), Santé Usure/RUL (20%).
   - Détecte et permet de corriger en 1 clic : machines sans BOM, éléments critiques sans PM (`collectMachinePreventiveRefs` + création directe PM), historique de consommation non monté, liens `parent_component_key` orphelins (ouverture directe du modal d'édition), et PDR hors catalogue (uniquement si `showStockInventory === true`).
2. **Promotion Inverse (`buildBlueprintPromotionPatch`) :**
   - Accessible depuis la section C de la modale d'Analyse d'Écarts (`NexusModals.tsx`), elle promeut les ajouts terrain vers `pdr_theoriques`, `components_theoriques` ou `parts_theoriques` via `onUpdateBlueprint` (`BLUEPRINT_UPDATED` dans `AUDIT_EVENTS`).
   - **Garde 3-Tiers stricte :** supprime toute donnée d'instance physique (`Zone`, `technicien`, `heures_actuelles`, `compteur_installation`) et résout les organes `ENTREPOT` via `_compTemplateId` / `_partDesignationId` (ignore tout organe sérialisé sans modèle catalogue pour ne jamais polluer un Blueprint).

---

## 5. Adaptation Modulaire `WorkspaceProfile` (`TEAM_FULL` vs `SOLO_EXPERT`)

`resolveNexusWorkspaceProjection(profile)` et `resolveDefaultMachineTechnician(...)` projettent la vue **sans jamais muter ni perdre aucune donnée SSOT** :

| Capacité / Élément UI | `TEAM_FULL` (Défaut) | `SOLO_EXPERT` (Défaut) | Override Modulaire |
| :--- | :--- | :--- | :--- |
| **Badge d'en-tête** | `As-Built SSOT` | `As-Built SSOT` + `Solo Expert · Direct` | Selon `preset` |
| **Gouvernance / Validation** | Maker-Checker (`TEAM_MAKER_CHECKER`) | Direct (`SOLO_DIRECT`) | `governanceMode` |
| **Colonne `Dispo Magasin` & KPI 4** | Affichée + KPI *Ruptures Stock PDR* | Masquée + KPI cliquable *Critiques sans PM* (`CRITICAL_NO_PM`) | `moduleVisibility.showStockInventory` |
| **Export Excel (Type B)** | Inclut `Stock Magasin Dispo` & `Statut Stock` | Omet les colonnes de stock magasin | `moduleVisibility.showStockInventory` |
| **Radar — Onglet PDR hors catalogue** | Actif | Masqué (exclu du `totalGapCount`) | `moduleVisibility.showStockInventory` |
| **Boutons/Bannière/Modale `Blueprint` & Promotion Inverse** | Actifs | Masqués | `moduleVisibility.showBlueprintsInPrimaryNav` |
| **Technicien Référent** | Requis (repli `'Technicien'`) | Optionnel (`user.name` ou vide `—`, jamais `'Technicien'` factice) | `preset === 'SOLO_EXPERT'` |

---

## 6. Passerelles Opérationnelles & Sécurité

- **Ponts 1-clic (`buildNexusAutomationCallbacks.ts`) :** Sortie Rapide pré-remplie, DI Corrective avec `pdr_ref` et `pieces_prevues` structurés pour les PDR, et création de tâche Préventive.
- **Sécurité Excel (`NexusModals.tsx`) :** `sanitizeSheetObjects` neutralise les injections de formules (`=`, `+`, `-`, `@`) sur tous les exports/modèles Excel ; l'import Excel signale précisément les lignes ignorées (machine inconnue/archivée ou référence vide) et bloque les classeurs Type A vers `UnifiedImportPipeline`.
- **RBAC (`AuthorizationService` + `serverRbacPolicy.ts`) :** mutations protégées par `machine.edit` côté client et refusées aux rôles `TECHNICIEN`/`OPERATEUR` côté serveur (`machineElementsLedger`).
- **Couverture automatisée :** `src/tests/unit/Phase7AssetBomNexus.test.ts` (**30 tests unitaires** couvrant `Blueprint`, `assetNexusSlice`, `NexusEngine`, projection `WorkspaceProfile`, Radar Usine, Promotion Inverse, Arbre Hiérarchique, RBAC et parité i18n FR/AR/EN).
