---
id: page-stock-articles
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: page
audience: user
tabId: stock
title: Stock Articles & Centre de Commandes (PO)
subtitle: Pilotage du magasin PDR, seuils d'alerte, réservations Maker-Checker, valorisation multi-devises et bons de commande fournisseurs (TEAM_FULL)
summary: Guide opérationnel complet pour gérer le catalogue des articles en stock, surveiller les ruptures, valoriser le magasin selon la devise active et piloter le cycle de réapprovisionnement (Commandes PO) en mode TEAM_FULL (et comprendre sa projection en SOLO_EXPERT).
relatedTabs:
  - sortie
  - pdr_groups
  - types
  - designations
---

# Stock Articles & Centre de Commandes (`Stock PDR`)

## 1. Rôle de cet Écran (`TEAM_FULL` vs `SOLO_EXPERT`)

L'écran **Stock Articles (`#stock`)** est le tableau de bord central du magasin de pièces de rechange (**PDR**) en mode **Équipe Complète (`TEAM_FULL`)**. Il vous permet à tout instant de :
- Connaître la quantité exacte présente sur les étagères (**Stock Actuel**) ainsi que la quantité engagée sur des interventions en attente de validation (**Stock Réservé Maker-Checker**).
- Identifier immédiatement les pièces en **Rupture (`0`)** ou sous le **Seuil Minimum** (les articles soft-archivés sont automatiquement exclus des KPIs via `computeStockKPIs`).
- Valoriser les articles dans la **devise configurée de l'usine (`useCurrency()`)** et piloter les **Commandes de Réapprovisionnement (`PO`)** jusqu'à leur réception physique.

> **Comportement en mode `SOLO_EXPERT` :**  
> Par philosophie terrain, un expert maintenance autonome n'a pas à gérer les quantités en rayon ni les achats fournisseurs. En mode **`SOLO_EXPERT`**, l'écran **`#stock`** est **masqué par défaut** (`showStockInventory: false`) sans aucune perte de données : l'expert utilise librement **`Groupes PDR`**, **`Types PDR`**, **`Désignations PDR`** et **`Sortie & Entrée Rapide`** pour structurer ses références et enregistrer ses retraits machines. Si besoin, l'écran `#stock` peut être réaffiché à tout moment depuis *Paramètres ➔ Modes d'Exploitation* via l'interrupteur *Inventaire Stock*.

---

## 2. Comprendre les Cartes KPI & Filtres Intelligents (En haut de page)

En cliquant sur l'une des cartes situées en haut de l'écran, le tableau se filtre instantanément (avec réinitialisation automatique de la pagination sur la page 1) :

1. **Total Articles :** Affiche l'intégralité du catalogue magasin actif (hors articles archivés).
2. **Stock Disponible (`OK`) :** Filtre les articles dont le stock est supérieur au seuil de sécurité.
3. **Sous Seuil (`Alerte`) :** Isole les articles dont la quantité atteint ou passe sous le **Seuil Minimum** (badge orange).
4. **Rupture de Stock (`0`) :** Affiche en priorité les articles épuisés (`Stock = 0`, badge rouge) ainsi que les ruptures **Classe A** dans la barre Cockpit.
5. **Réservé (`Maker-Checker`) :** Filtre les articles engagés dans des demandes de sortie terrain ou des `BT` en attente de validation.
6. **Commandes `PO` Actives & Stock Mort 90j :** Ouvre directement le centre d'achats ou isole la valeur immobilisée (exprimée dynamiquement dans votre devise active).

---

## 3. Opérations Courantes Pas-à-Pas

### A. Filtrer par Hiérarchie `Groupe ➔ Type` & Gérer les Groupes PDR
1. Dans la barre de filtres supérieure, sélectionnez un **Groupe PDR** (ex. `GRP-PDR-01 — Roulements & Paliers`) ou **`Non classé`** pour isoler les articles sans groupe.
2. La liste déroulante **Type PDR** se filtre automatiquement sur le groupe choisi.
3. Cliquez sur **« Groupes PDR »** pour ouvrir `PdrGroupsModal` (création, `default_policy_tags`, désactivation sécurisée sans orphelins).
4. Utilisez **Export / Import Catalogue Excel 3 Feuilles** (`PDR_GROUPS`, `PDR_TYPES`, `PDR_ITEMS`) en mode **Fusion (`MERGE`)** ou **Remplacement (`REPLACE_CATALOG`)**.

### B. Créer un Nouvel Article de Stock (`+ Nouvel Article`) — Normalisation ISO 22745
1. Cliquez sur **« + Nouvel Article »** en haut à droite.
2. Sélectionnez le **Groupe PDR**, le **Type PDR** et la **Désignation PDR** (avec boutons rapides **`+`** intégrés), ou utilisez le **Générateur Structuré `ISO 22745` (Nom + Modificateur + Attributs)** pour produire automatiquement une désignation normalisée sans fautes de saisie.
3. Le **Code / Référence SKU (`ref`)** est vérifié contre les doublons stricts **et** la détection de doublons sémantiques (`findSimilarStockItems` sur référence constructeur / désignation similaire) ; l'article hérite automatiquement des **Policy Tags** du groupe.
4. Renseignez :
   - **Stock Initial** & **Seuil Minimum**
   - **Prix Unitaire** (dans la devise active de l'usine — aucun symbole figé)
   - **Unité de mesure (`PCS`, `M`, `L`, `KG`…)**, **Criticité (`A / B / C`)**, **Réf. Constructeur**, **Délai d'approvisionnement** et **Emplacement Magasin**.
5. *(Optionnel)* Liez l'article à une **Machine**, un **Organe** ou une **Pièce** pour l'afficher dans le passeport technique 360°.
6. **Reclassement Automatique de Criticité `ABC` (`B/C ➔ A`) :** Lorsque le moteur analytique détecte qu'un article classé `B` ou `C` est impliqué dans des arrêts correctifs répétés (`#corrective_analyse`), une proposition gouvernée de promotion vers la **Classe A** est soumise à validation (`stock.edit`) avec journalisation dans `AUDIT_EVENTS`.

### C. Enregistrer une Entrée ou une Sortie Rapide depuis une Ligne Article
Sur chaque ligne du tableau :
- **`+ Entrée`** / **`- Sortie`** : Ouvre `QuickMovementModal` pré-rempli sur cet article (avec synchronisation automatique du registre BOM Tier 2 lors d'une sortie vers une machine).
- **Historique (Horloge)** : Consulte la fiche complète des mouvements de cet article.

### D. Lancer et Réceptionner une Commande Fournisseur (`Centre de Réapprovisionnement PO`)
1. Cliquez sur **« Réapprovisionnement / PO »** dans la barre d'outils.
2. **Onglet 1 — Alertes & Création `PO` :**
   - Liste automatiquement tous les articles en rupture ou sous seuil en tenant compte du **Stock Réservé**.
   - Quantité suggérée : $\max(1,\ 2 \times \text{Seuil Min} - \text{Stock Disponible})$.
3. **Onglet 2 — Suivi & Réception :**
   - Cycle : **`DEMANDE` ➔ `COMMANDE` ➔ `RECU_PARTIEL` ➔ `RECU_CONFORME`** (ou **`ANNULE`**).
   - La validation de réception plafonne strictement le reliquat livrable et génère **automatiquement** les mouvements d'**`Entrée`** correspondants.
   - **Déblocage Automatique des `BT` en Attente (`EN_ATTENTE_PDR ➔ BT_PLANIFIE`) :** dès qu'une réception couvre une référence attendue sur un besoin d'achat (`ACHAT` en `APPROVISIONNEMENT`), le système fait avancer le besoin en **`RECU_STRUCTURE`**. Si tous les autres besoins et bons d'atelier liés au `BT` sont levés, le `BT` passe **automatiquement** en **`BT_PLANIFIE`**, reçoit une entrée horodatée `PDR_UNBLOCKED` dans son **Journal & Photos**, journalise `BT_AUTO_UNBLOCKED_ON_PO_RECEIPT` dans `AUDIT_EVENTS` et affiche immédiatement les numéros des `BT` débloqués dans la notification de réception.
   - **Visibilité Réservé / Dispo Net :** chaque ligne du tableau stock affiche en temps réel la quantité réservée (`Réservé: -X`) et le disponible net (`Dispo net: Y`) calculés via `computeReservedStockMap` sans altérer le stock physique.

### E. Piloter les Campagnes d'Inventaire Tournant ABC & Audit Fiabilité Stock (`IRA`)
1. Cliquez sur le bouton **`Inventaire Tournant ABC`** dans la barre d'outils du stock *(réservé aux profils disposant du droit d'édition stock `canEditStock`)*.
2. **Sélection ABC & Plan de Comptage :** le moteur `cycleCountService.ts` classe automatiquement chaque article actif par **valeur stock immobilisée** en classes **A** *(top ~80% valeur — comptage fréquent)*, **B** *(15% suivants)* et **C** *(5% restants)*, avec filtres par classe ABC, magasin/emplacement et sélection ciblée des articles critiques ou à écart historique.
3. **Comptage Terrain & Indicateur `IRA` en Direct :** saisissez la quantité physiquement comptée pour chaque référence. L'indicateur **Fiabilité Stock (`IRA %` — Inventory Record Accuracy)**, le nombre de lignes conformes/en écart et la valorisation financière nette des écarts (`+` / `-`) se mettent à jour en temps réel.
4. **Réconciliation Transactionalisée & Journal Historique :**
   - La validation de la campagne appelle exclusivement **`handleBatchPhysicalInventory`** (contrôlé par RBAC) qui génère les mouvements d'**`Ajustement`** réguliers sans jamais altérer la formule SSOT (`stockActuel = stockInitial + entrées − sorties`).
   - La session clôturée est archivée de façon immuable dans **`CYCLE_COUNT_SESSIONS`** (`gmao_cycle_count_sessions_v1`) et journalisée dans **`AUDIT_EVENTS`** (`CYCLE_COUNT_RECONCILED`), consultable à tout moment depuis l'onglet **Historique des Campagnes** de la modale.

### F. Anticiper les Ruptures via la Prévision `MRP`, Jours de Couverture (`DoC`) & Seuil Dynamique (`ROP`)
1. Cliquez sur le bouton **`Prévision MRP`** dans la barre d'outils du stock pour ouvrir **`StockMrpForecastModal`** *(consultation ouverte à tous les profils ; actions de mise à jour réservées à `canEditStock`)*.
2. **Paramétrage Statistique :** choisissez la fenêtre de consommation réelle (`30 / 90 / 180 / 365 jours`), le délai fournisseur par défaut (`LT`) et le cycle de réapprovisionnement. Le moteur `stockMrpForecastService.ts` lit strictement `stockActuel` via `StockCalculationService`, déduit les quantités réservées (`computeReservedStockMap`), intègre les commandes `PO` en transit et exclut les articles archivés.
3. **Calculs Industriels :** pour chaque référence active, le moteur calcule la **Consommation Moyenne Journalière (`ADC`)**, l'écart-type (`σ`), le **Stock de Sécurité pondéré ABC** ($SS = \lceil z \cdot \sigma \cdot \sqrt{LT} \rceil$ avec $z_A=1.96$, $z_B=1.65$, $z_C=1.28$), le **Point de Commande Dynamique (`ROP`)**, les **Jours de Couverture (`DoC`)** et la **date projetée de rupture** (`RUPTURE_IMMINENTE`, `SOUS_ROP`, `SURSTOCK_EXCES`, `SAIN`).
4. **Actions 1-Clic Gouvernées (`RBAC`) :**
   - **`Appliquer Seuils Min MRP`** (`handleApplyMrpReorderPoints`) : met à jour `seuil_min` sans jamais altérer `stock_initial` ni les mouvements, avec trace immuable **`STOCK_MRP_ROP_APPLIED`** dans `AUDIT_EVENTS`.
   - **`Créer Demande Réappro`** : génère instantanément une demande de commande fournisseur (`PO` `BROUILLON`) regroupant les quantités MRP suggérées via `handleCreateReplenishmentOrder`.

---

## 4. Points de Vigilance & Bonnes Pratiques

- **Modification du Stock Initial vs Mouvement d'Entrée :** Ne modifiez jamais le **Stock Initial** pour enregistrer un achat courant (toute modification du stock initial ou du prix unitaire est tracée dans **`AUDIT_EVENTS`**). Utilisez toujours un mouvement **`Entrée`** ou une réception **`PO`**.
- **Archivage Sécurisé :** Un article possédant un historique de mouvements est soft-archivé plutôt que détruit afin de préserver les coûts historiques et le journal des sorties.
