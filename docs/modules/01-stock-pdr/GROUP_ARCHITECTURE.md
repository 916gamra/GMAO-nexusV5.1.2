---
id: group-01-stock-pdr-architecture
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: architecture
audience: developer
title: Architecture & Logique Métier — Groupe 01 : Stock PDR, Mouvements & Commandes (v5.1.2)
summary: Référence d'ingénierie TEAM_FULL & SOLO_EXPERT (hiérarchie 3 niveaux Groupes ➔ Types ➔ Désignations/SKU, moteur O(1) IncrementalStockIndex, liaison directe Sortie ➔ BT Correctif / Préventif sans double déduction, projection hideStockBalances, réservations Maker-Checker, cycle d'achat PO, devises ISO et pistes d'audit).
relatedTabs:
  - stock
  - sortie
  - pdr_groups
  - types
  - designations
---

# Architecture & Logique Métier — Groupe 01 : Stock PDR, Mouvements & Commandes (`v5.1.2`)

## 1. Périmètre & Philosophie du Groupe (`PDR-GROUP-PAGE-P0`, `CATALOG-GROUP-P1` & `POLICY-TAGS-P1`)

Ce groupe constitue le cœur transactionnel et catalogue des **Pièces de Rechange (PDR)** et consommables industriels de **CIOB GMAO Nexus v5.1.2**. Il fédère les écrans PDR autour d'une **hiérarchie canonique à 3 niveaux (`Group ➔ Type ➔ Designation/SKU`)**, projetée sans perte de données selon le profil d'espace de travail actif (**`TEAM_FULL`** vs **`SOLO_EXPERT`**) :

1. **Niveau 1 — `Groupes PDR` (`pdrGroups` / `STORAGE_KEYS.PDR_GROUPS = 'gmao_pdr_groups_v1'`)** : Domaines technologiques supérieurs (`GRP-PDR-01` Roulements & Paliers, `GRP-PDR-02` Transmission & Courroies, `GRP-PDR-03` Étanchéité & Joints, `GRP-PDR-04` Électrotechnique, `GRP-PDR-05` Hydraulique & Pneumatique, `GRP-PDR-06` Lubrifiants & Fluides, `GRP-PDR-07` Visserie & Fixation) dotés d'un `domaine_technique` et de `default_policy_tags`. Gérés via **`PdrGroupView.tsx` (`#pdr_groups`)** (accessible en `TEAM_FULL` et `SOLO_EXPERT`) ainsi que le raccourci modal `PdrGroupsModal.tsx` depuis `StockView`, avec désactivation sécurisée (`is_active: false` via `safeDeleteOrDeactivatePdrGroup`).
2. **Niveau 2 — `Types PDR` (`stockTypes` / `STORAGE_KEYS.STOCK_TYPES = 'gmao_types_v5'`)** : Familles techniques rattachées au groupe parent via `id_group` (`TYP-01`..`TYP-21`), lues de manière unifiée via `getGroupId(record)` (`src/domain/stock/pdrHierarchyService.ts`) avec filtre canonique `Non classé` (`UNCLASSIFIED` / `UNCATEGORIZED_GROUP_FILTER`) et navigation directe vers `#pdr_groups`.
3. **Niveau 3 — `Désignations & Articles SKU` (`STORAGE_KEYS.DESIGNATIONS` & `STORAGE_KEYS.RAW_STOCK = 'gmao_raw_stock_v8'`)** : Articles identifiés par `ref`, rattachés à `id_type` et `id_group`, enrichis des attributs terrain `P2/P3` (`unite_mesure`, `criticite`, `ref_constructeur`, `code_equivalents`, `delai_appro_jours`, `domaine_technique`, `policy_tags`). **Les soldes et mouvements demeurent exclusivement au niveau du SKU (`ref`).**
4. **Flux Transactionnels — `Sortie & Entrée Rapide` (`SortieRapideView.tsx` / `STORAGE_KEYS.MOUVEMENTS`, `SORTIE_DEMANDS`, `REPLENISHMENT_ORDERS`, `SORTIE_EXTERNE`)** :
   - **5 Flux Opérationnels (`TEAM_FULL`)** :
     1. `Sortie Interne` (Actions : `CORRECTIVE`, `PREVENTIVE`, `AMELIORATIVE`, `USAGE`, `INVENTAIRE`)
     2. `Entrée Interne` (`RETOUR` / réintégration atelier)
     3. `Bon de Sortie` / `Sortie Externe` (Envoi organes vers réparation/bobinage externe)
     4. `Entrée Externe` (`REAPPRO` fournisseur ou retour réparation externe)
     5. `COMMANDE` (Demande d'achat / suivi commande stock)
   - **Flux Interne Atelier (`SOLO_EXPERT`)** : `Sortie Interne` (`CORRECTIVE`, `PREVENTIVE`, `AMELIORATIVE`, `USAGE` — sans `INVENTAIRE`) et `Entrée Interne` (`RETOUR`), avec liaison directe **BT Correctif** et **Tâche Préventive**, sans exposition de soldes magasin ni achats.

### 1.2 Philosophie Comparative : Pourquoi `PDR`, `Components` et `Parts` ont 3 Bases de Groupes Séparées

| Dimension | 1. Magasin `PDR` (`Stock PDR`) | 2. Organes Rotatifs (`Components`) | 3. Pièces Structurelles (`Parts`) |
| :--- | :--- | :--- | :--- |
| **Clé SSOT du Groupe (Niv. 1)** | `STORAGE_KEYS.PDR_GROUPS` (`gmao_pdr_groups_v1`) | `STORAGE_KEYS.COMP_GROUPS` (`gmao_comp_groups_v2`) | `STORAGE_KEYS.PART_GROUPS` (`gmao_part_groups_v1`) |
| **Page Référentielle (Niv. 1)** | `PdrGroupView.tsx` (`#pdr_groups`) | `CompGroupView.tsx` (`#comp_groups`) | `PartGroupView.tsx` (`#part_groups`) |
| **Hiérarchie Complète** | **3 Niveaux :** `PdrGroup ➔ StockType ➔ Designation / SKU` | **4 Niveaux :** `CompGroup ➔ CompFamily ➔ CompTemplate ➔ Entrepôt` | **4 Niveaux :** `PartGroup ➔ PartType ➔ PartDesignation ➔ Entrepôt` |
| **Nature Physique** | Articles fongibles & consommables catalogue (roulements, joints, courroies, filtres, huiles, contacteurs). | Sous-ensembles électromécaniques complets rotatifs (moteurs, pompes, réducteurs, variateurs). | Pièces mécaniques d'usure ou d'usinage (arbres, flasques, engrenages, carters, bagues). |
| **Mode de Gestion** | **Quantitatif pur ($O(1)$) :** `stockActuel = stockInitial + entrées − sorties` sur `ref`. | **Cycle de vie d'état :** `Actif (Monté)` ➔ `En réparation / Bobinage` ➔ `En réserve` ➔ `Réformé`. | **Localisation & Usinage Atelier :** Plan (`ref_plan`), nuance matière, brut, traitement thermique (`BR / RECT`). |

---

## 2. Gouvernance & Projection Duale : `TEAM_FULL` vs `SOLO_EXPERT`

Le groupe PDR lit `useWorkspaceProfile()` (`src/core/workspace/workspaceProfile.ts`) via deux drapeaux orthogonaux :
- `hideStockBalances = !profile.moduleVisibility.showStockInventory`
- `isSoloDirect = profile.governanceMode === 'SOLO_DIRECT'`

| Capacité / Écran | Mode `TEAM_FULL` (Magasin & Achats Complets) | Mode `SOLO_EXPERT` (Expert Maintenance Autonome) |
| :--- | :--- | :--- |
| **`#stock` (`StockView` & Commandes `PO`)** | **Actif :** soldes temps réel, alertes `RUPTURE / ALERTE`, réservations Maker-Checker, valorisation multi-devises (`useCurrency()`), centre de réapprovisionnement `PO`. | **Masqué par défaut** (`showStockInventory: false`) sans aucune suppression de données (réactivable à tout moment). |
| **`#pdr_groups`, `#types`, `#designations`** | **Actifs** avec compteurs `ARTICLES STOCK (SKU)`, colonnes `STOCK ACTUEL` / `ÉTAT` et champs `Stock Initial` / `Seuil`. | **100 % actifs pour la structuration catalogue par l'expert** ; masquent automatiquement les soldes/statuts de stock et les champs `Stock Initial` / `Seuil` (tout en préservant les valeurs stockées lors d'une édition). Bouton direct **`Sortie Rapide`** dans `DesignationView` (`desig-quick-sortie-btn`). |
| **`#sortie` (`SortieRapideView`)** | **5 flux complets** + sous-onglets `Validation Terrain`, `Commandes & Livraisons` et `Réparation Externe` + blocage strict anti-stock négatif + soft-lock Maker-Checker. | **Formulaires internes uniquement** (`Sortie Interne` / `Entrée Interne`) ; sous-onglets `Commandes & Livraisons` et `Validation Terrain`, flux `Entrée Externe`, `Bon de Sortie` et mode `INVENTAIRE` masqués ; retrait autorisé même à stock `0` (zéro blocage de déficit magasin). |
| **Liaison Directe Correctif (`BT`) & Préventif (`PM`)** | Optionnelle dans `SortieRapideView` (`source_bt_id` / `source_pm_task_id`), avec garantie zéro double déduction à la clôture du BT. | **Point central du workflow :** ouverture automatique d'un BT Correctif (`EN_COURS`, `__CREATE_NEW_BT__`) ou rattachement à un BT ouvert + liaison tâche préventive (`source_pm_task_id`), avec marquage `ALREADY_DEDUCTED_BY_STORE` et `execution_mode: 'SOLO_DIRECT'`. |
| **Journal (`MouvementsJournalTable`) & Bons (`MovementVoucherModal`)** | Affiche les quantités (`−N` / `+N`), les équations de solde (`stock_avant → stock_apres`) et l'en-tête **`BON DE SORTIE DE STOCK (PDR)`**. | Affiche les **quantités retirées/réintégrées (`−N` / `+N`)** et la traçabilité machine/intervention ; **masque** `stock_avant → stock_apres` et `Équation Stock`, et génère le bon **`BON DE SORTIE ATELIER (PDR)`**. |
| **`QuickMovementModal`** | Affiche `Stock Actuel`, `Nouveau Solde`, `Entrée Externe`, `Ajustement` et bloque le déficit de stock. | Masque soldes & flux externes/ajustement, autorise le retrait sans déficit et met à jour le registre **Tier 2 BOM** (`machineElementsLedger`). |

---

## 3. Invariant Mathématique de Stock, Liaison `BT / PM` & Anti-Double Déduction

### 3.1 Équation Canonique & Moteur $O(1)$
$$\text{Stock Actuel} = \text{Stock Initial} + \sum \text{Entrées Validées} - \sum \text{Sorties Validées}$$

- **Calculateurs SSOT :** `src/application/IncrementalStockIndex.ts` et `src/domain/pdr/services/StockCalculationService.ts` (ré-exporté par `src/core/domain/services/StockCalculationService.ts`).
- **Exclusion des articles archivés (`computeStockKPIs`) :** `reactiveCalculationEngine.computeStockKPIs(stockItems)` (`src/services/reactiveCalculationEngine.ts`) exclut systématiquement les articles désactivés ou archivés (`is_active === false`, `actif === false`, `archived === true`, `statut === 'ARCHIVE' / 'ARCHIVEE'`) des compteurs `total`, `ok`, `alertes` et `ruptures`.
- **Devises Dynamiques (`useCurrency`) :** L'ensemble des vues PDR (`StockView`, `StockCockpitBar`, `StockDataGridRow`, `StockReplenishmentModal`, `AddArticleModal`, `EditArticleModal`, `SortieExterneBobinageTab`, `useStockViewController`) utilise `useCurrency().symbol` — zéro devise codée en dur (`DH` / `MAD`).

### 3.2 Liaison Directe `SortieRapideView` ➔ Correctif (`BT`) & Préventif (`PM`)
1. **Correctif (`action_id === 'CORRECTIVE'`) :**
   - Sélecteur `sortie-link-bt-select` proposant `__CREATE_NEW_BT__` (crée immédiatement un BT `EN_COURS` séquentiel `BT-YYYY-NNN` dans `correctiveInterventions` + audit `BT_CREATED_FROM_SORTIE`) ou un BT ouvert existant (fusionne les pièces + audit `SORTIE_LINKED_TO_BT`).
   - Chaque mouvement émis reçoit `source_bt_id`, et le BT est estampillé `stock_deducted: true`, `stock_effect: 'ALREADY_DEDUCTED_BY_STORE'` et `emitted_movement_ids`.
   - **Garantie Multi-Bons (`isPartAlreadyDeductedByStoreBon` dans `storeBootstrapSlice.ts`) :** À la clôture du BT (`handleClotureIntervention`), la vérification croise le numéro de bon **et** `source_bt_id === btId`, garantissant **zéro double déduction** même lorsque plusieurs bons successifs ont été rattachés au même BT.
2. **Préventif (`action_id === 'PREVENTIVE'`) :**
   - Sélecteur `sortie-link-pm-select` alimenté par `activePreventiveTasks` (supporte les clés canoniques `id`, `id_tache`, `code_tache`, `id_machine_registered`, `id_machine`, `frequence`, `periodicite`).
   - Chaque mouvement émis porte `source_pm_task_id` et `pm_task_label`, assurant la traçabilité directe des pièces consommées sur une gamme préventive.
3. **Boucle Fermée Tier 2 BOM (`applyReplacementMovementToLedger`) :**
   - Toute sortie ciblant une machine enregistrée (`SortieRapideView` ou `QuickMovementModal`) réinitialise les compteurs d'usure et incrémente le compteur de remplacement dans `STORAGE_KEYS.MACHINE_BOM` (`machineElementsLedger`).

### 3.3 Stock Disponible vs Réservé (`Maker-Checker VAL-1..VAL-5` — `TEAM_FULL`)
- **`computeReservedStockMap(...)`** (`src/core/security/validationReconciliation.ts`) agrège toutes les quantités engagées dans des dossiers `PENDING_VALIDATION` (`correctiveInterventions`, `preventiveExecutions`, `sortieDemands`) non encore réconciliés.
- **`stockDisponible = Math.max(0, stockActuel - stockReserve)`** contrôle la suffisance nette avant toute validation ou émission de sortie en `TEAM_FULL`.

---

## 4. Cycle d'Achat & Réapprovisionnement (`ReplenishmentOrder` / `PO` — `TEAM_FULL`)

- **Quantité Suggérée (`computeStockReorderAlerts` dans `src/utils/stockReplenishmentUtils.ts`) :**
  $$\text{suggestedOrderQty} = \max\left(1,\ (\text{seuilMin} \times 2) - \text{stockDisponible}\right)$$
- **FSM des Commandes `PO` (`STORAGE_KEYS.REPLENISHMENT_ORDERS`) :**
  `DEMANDE ➔ COMMANDE ➔ RECU_PARTIEL ➔ RECU_CONFORME` (ou `ANNULE`).
- **Garde-Fous de Réception (`handleReceiveReplenishmentOrder`) :** blocage idempotent sur commande déjà `RECU_CONFORME` ou `ANNULE`, plafonnement `acceptedNow = min(receivedNow, max(0, requestedQty - alreadyReceivedQty))`, et génération automatique des mouvements d'`Entrée`.
- **Déblocage Automatique `PO ➔ EN_ATTENTE_PDR` (`src/domain/stock/poReceiptUnblockService.ts` — `evaluatePoReceiptUnblock`) :** service de domaine pur exécuté juste après l'enregistrement des mouvements d'`Entrée` (lecture seule sur `StockCalculationService.calculateStockActuel`). Il promeut les `INeedRequest` (`canal_appro === 'ACHAT'`, `statut === 'APPROVISIONNEMENT'`) couverts vers `RECU_STRUCTURE` via `validateNeedRequestTransition`, vérifie l'absence de tout autre besoin amont ou `IWorkshopOrder` actif, valide la transition `EN_ATTENTE_PDR ➔ BT_PLANIFIE` via `WorkOrderStateMachine.validateTransition`, ajoute une entrée `PDR_UNBLOCKED` dans `work_order_stream` et émet l'audit `BT_AUTO_UNBLOCKED_ON_PO_RECEIPT`.
- **Inventaire Tournant ABC & Rapprochement `IRA` (`src/domain/stock/cycleCountService.ts` + `StockCycleCountModal.tsx`) :** génère des campagnes ciblées (`CLASS_A_CRITICAL`, `RUPTURE_AND_ALERT`, `EMPLACEMENT`, `DORMANT_HIGH_VALUE`, `ALL_ACTIVE`) en lecture seule sur `StockCalculationService.calculateStockActuel` (excluant les articles archivés), calcule l'indicateur `IRA %` (*Inventory Record Accuracy*), les écarts hors tolérance et financiers, délègue les ajustements exclusivement à `handleBatchPhysicalInventory` (mouvements `INVENTAIRE` gardés par RBAC), persiste l'historique dans `STORAGE_KEYS.CYCLE_COUNT_SESSIONS` et journalise `CYCLE_COUNT_RECONCILED` dans `AUDIT_EVENTS`.

---

## 5. Sécurité RBAC, Audit Immuable (`AUDIT_EVENTS`) & Vérification Automatisée

### 5.1 Matrice des Permissions (`AuthorizationService.tsx` & `serverRbacPolicy.ts`)

| Action / Ressource | `OPERATEUR` | `TECHNICIEN` | `RESPONSABLE_MAGASIN` | `RESPONSABLE_MAINT` | `ADMIN` (`TEAM` & `SOLO`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Consultation du Stock (`stock.view`) | ❌ | ✅ | ✅ | ✅ | ✅ |
| Création / Édition d'Article (`stock.edit`) | ❌ | ❌ | ✅ | ✅ | ✅ |
| Suppression / Archivage (`stock.delete`) | ❌ | ❌ | ❌ | ✅ | ✅ |
| Mouvement / Demande (`movement.create`) | ✅ (Demande) | ✅ (Demande) | ✅ (Direct) | ✅ (Direct) | ✅ (Direct / `SOLO_DIRECT`) |
| Validation Sorties & Réception `PO` (`movement.edit` / `validation.approve`) | ❌ | ❌ | ✅ | ✅ | ✅ |

### 5.2 Événements Tracés dans `STORAGE_KEYS.AUDIT_EVENTS`
- `STOCK_INITIAL_CHANGED`, `STOCK_PRICE_CHANGED`, `PO_CREATED`, `PO_STATUS_CHANGED`
- `VALIDATION_APPROVED` / `VALIDATION_REJECTED` (avec `executionMode: 'SOLO_DIRECT'` si applicable)
- `BT_CREATED_FROM_SORTIE` et `SORTIE_LINKED_TO_BT` (traçabilité complète des liaisons Sortie Rapide ➔ Correctif)
- `BT_AUTO_UNBLOCKED_ON_PO_RECEIPT` (déblocage automatique des `BT` en `EN_ATTENTE_PDR` lors d'une réception `PO`)
- `INVENTORY_BATCH_ADJUSTED` et `CYCLE_COUNT_RECONCILED` (clôture et rapprochement des campagnes d'inventaire tournant ABC & IRA)

### 5.3 Cartographie des Fichiers & Couverture Tests

| Fichier | Rôle Architectural |
| :--- | :--- |
| `src/presentation/pages/stock/StockView.tsx` & `hooks/useStockViewController.ts` | Vue magasin PDR (`TEAM_FULL`), filtres cascadés `Group ➔ Type ➔ SKU`, reset de pagination complet, `useCurrency()`, centre `PO`, accès `Inventaire Tournant ABC`. |
| `src/presentation/pages/movements/SortieRapideView.tsx` & `components/SortieInterneContextSection.tsx` | Guichet opérationnel 5 flux (`TEAM_FULL`) / flux atelier interne (`SOLO_EXPERT`), liaison directe `BT` & `PM`, `Maker-Checker` vs `SOLO_DIRECT`. |
| `src/presentation/pages/warehouse/QuickMovementModal.tsx`, `MouvementsJournalTable.tsx`, `MovementVoucherModal.tsx` | Modale rapide, journal filtrable et bons imprimables adaptés à `hideStockBalances` + synchronisation BOM Tier 2. |
| `src/presentation/pages/referentiel/PdrGroupView.tsx`, `TypeView.tsx`, `DesignationView.tsx` | Référentiel 3 niveaux (`#pdr_groups`, `#types`, `#designations`) autonome en `SOLO_EXPERT` et complet avec soldes en `TEAM_FULL`. |
| `src/application/IncrementalStockIndex.ts` & `src/domain/pdr/services/StockCalculationService.ts` | Moteur mathématique $O(1)$ du stock. |
| `src/services/reactiveCalculationEngine.ts` | Calcul réactif et `computeStockKPIs` avec exclusion des articles archivés. |
| `src/domain/stock/poReceiptUnblockService.ts` | Boucle fermée réception `PO` ➔ avancement `INeedRequest` (`RECU_STRUCTURE`) ➔ déblocage FSM `EN_ATTENTE_PDR ➔ BT_PLANIFIE` avec zéro mutation directe du stock. |
| `src/domain/stock/cycleCountService.ts` & `src/presentation/pages/stock/components/StockCycleCountModal.tsx` | Campagnes d'inventaire tournant ABC (`CLASS_A_CRITICAL`, `RUPTURE_AND_ALERT`, `EMPLACEMENT`, `DORMANT_HIGH_VALUE`), calcul `IRA %`, historique `CYCLE_COUNT_SESSIONS` et rapprochement via `handleBatchPhysicalInventory`. |
| `src/tests/unit/PdrGroupSoloAndTeamHardening.test.tsx` | Suite de non-régression couvrant `SOLO_EXPERT` & `TEAM_FULL` (retrait stock 0, création BT auto, multi-bons zéro double déduction, liaison PM, journal/bon atelier, référentiels, devise ISO et exclusion archivés). |
| `src/tests/unit/Wave1IndustrialCapabilities.test.tsx` & `Wave2IndustrialCapabilities.test.tsx` | Suites Waves 1 & 2 couvrant `evaluatePoReceiptUnblock`, l'inventaire tournant ABC / IRA (`generateCycleCountSession`, `evaluateCycleCountSession`, garde RBAC + invariant stock), le garde garantie/contrats et la perte de production. |
