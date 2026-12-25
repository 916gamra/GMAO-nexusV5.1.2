---
id: page-bons-travail
groupId: 04-corrective-di-bt
groupTitle: Maintenance Corrective (DI / BT & Clôture)
docType: page
audience: user
tabId: corrective_bt
title: Bons de Travail (BT), Consignation LOTO & Intervention Live
subtitle: Pilotage des ordres de travail, consignation énergétique LOTO, chronomètre Shift-Aware, contrôle de stock temps réel, expressions de besoin et gouvernance Maker-Checker vs SOLO_DIRECT
summary: Guide d'exécution terrain pour les techniciens, superviseurs (TEAM_FULL) et ingénieurs Solo Expert (SOLO_EXPERT). Décrit le cycle BT, le cadenas LOTO, le chronométrage Live (pause déjeuner neutralisée), le calcul temps réel du stock PDR, les Bons d'Atelier (BR/RECT), les Expressions de Besoin (BES) et la clôture directe vs Maker-Checker.
relatedTabs:
  - corrective_di
  - corrective_live
  - corrective_atelier
  - corrective_cloture
  - validation_center
  - stock
---

# 🛠️ Guide Utilisateur : Bons de Travail (`#corrective_bt`), Consignation `LOTO` & Intervention Live (`#corrective_live`)

> **Module :** Maintenance Corrective (`v5.1.2`)  
> **Identifiants d'accès :** `#corrective_bt` et `#corrective_live`  
> **Onglets :** *Bons de Travail* & *Intervention en Direct (Live)*  
> **Public cible :** Techniciens d'atelier, Chefs d'équipe, Responsables Maintenance (`TEAM_FULL`) et Ingénieurs Maintenance autonomes pilotant une équipe terrain (`SOLO_EXPERT`).

---

## 1. Rôle et Objectif

Le **Bon de Travail (`BT`)** est le dossier d'exécution technique et transactionnel d'un dépannage. Il gouverne :
- La sécurité énergétique avant et après démontage (**Consignation `LOTO`**).
- Le chronométrage réel d'immobilisation (**Shifts industriels `08:00–17:00`** avec neutralisation automatique de la pause déjeuner `13:15–14:00`).
- La consommation contrôlée des **Pièces de Rechange (`PDR`)** avec vérification du stock disponible en temps réel (`StockCalculationService`).
- Les passerelles d'attente réelle : **Bons d'Atelier Fabrication Mécanique (`BR / RECT`)**, **Sorties Externes (`SORT-EXT`)** et **Expressions de Besoin (`BES`)**.
- La synchronisation optionnelle de la nomenclature physique montée (**Nexus BOM As-Built**).

---

## 2. Cycle Opérationnel & Distinction Sémantique des Statuts

```text
[ BT Planifié ] ➔ (Consignation LOTO si requis) ➔ [ En Cours (Live) ]
       │
       ├──► [ ATTENTE ATELIER ] (Bon BR / RECT ou Sortie Externe actif — Clôture verrouillée)
       ├──► [ ATTENTE PDR / BESOIN ] (Rupture magasin ou Besoin BES ouvert — Clôture verrouillée)
       ▼
(Déconsignation LOTO si requis) ➔ [ Validation Maker-Checker (TEAM_FULL) OU Clôture Directe (SOLO_DIRECT) ] ➔ [ Clôturé ]
```

- **`BT_PLANIFIE` :** Ordre de travail émis et attribué à un technicien actif, ou en **`ATTENTE_CONSIGNATION` (`LOTO`)**.
- **`EN_COURS` :** Intervention active sur le terrain avec chronomètre Live.
- **`ATTENTE ATELIER` (Badge Indigo) :** Un Bon de Réalisation (`BR-YYYY-NNN`), de Rectification (`RECT-YYYY-NNN`) ou une Sortie Externe est en cours d'usinage/réparation.
- **`ATTENTE PDR` (Badge Ambre) :** Suspension pour rupture de stock PDR ou Expression de Besoin (`BES-YYYY-NNN`) en cours d'approvisionnement. **Déblocage automatique :** dès qu'une réception de commande fournisseur (`PO`) couvre l'ensemble des besoins d'achat et qu'aucun bon d'atelier n'est actif, le `BT` repasse automatiquement en **`BT_PLANIFIE`** avec une trace `PDR_UNBLOCKED` dans son journal.
- **`PENDING_VALIDATION` (`Maker-Checker` en `TEAM_FULL`) :** Travail terminé par le technicien ; pièces réservées sans déduction physique tant que le superviseur n'a pas approuvé.
- **`CLOTURE` :** État terminal immuable ; stock PDR déduit **une seule fois (`1×`)**, coûts consolidés (`cout_pdr + cout_atelier`), machine remise en service.

---

## 3. Sécurité Énergétique : Protocole de Consignation `LOTO` (`Lockout / Tagout`)

Lorsqu'un `BT` comporte l'exigence **`LOTO Requis`** (`requires_loto: true`) :
1. **Avant le démarrage des travaux (`ATTENTE_CONSIGNATION` ➔ `CONSIGNE`) :**
   - Dans la console **Intervention Live (`#corrective_live`)**, ouvrez le panneau **Permis de Consignation LOTO**.
   - Sélectionnez les **Énergies coupées** (`Électrique`, `Pneumatique`, `Hydraulique`, `Mécanique / Gravité`, `Thermique / Vapeur`, `Chimique`), saisissez le **Numéro de Cadenas** et le **Point d'isolement**, puis cochez la **Vérification d'Absence de Tension / Énergie (`VAT Vérifiée`)**.
   - Cliquez sur **« Valider la Consignation »** : l'événement `LOTO_CONSIGNED` est gravé dans `AUDIT_EVENTS` et le `BT` est autorisé à passer en `EN_COURS`.
2. **Avant la clôture du BT (`CONSIGNE` ➔ `DECONSIGNE`) :**
   - Tant que le cadenas est posé (`CONSIGNE`), le système **interdit toute clôture du `BT`** (`canCloseWorkWithLoto`).
   - Une fois les carters remontés et la zone sécurisée, validez la **Déconsignation** (`LOTO_DECONSIGNED`). En cas d'absence du consignateur initial, seuls un **Responsable Maintenance** ou un **Admin** peuvent exécuter un **Forçage de Cadenas (`Break-Lock Override`)** avec motif obligatoire tracé en audit (`LOTO_BREAK_LOCK_OVERRIDE`).

---

## 4. Console `Intervention Live` (`#corrective_live`) : PDR Temps Réel, Besoins (`BES`) & Atelier (`BR / RECT`)

1. **Sélection & Contrôle Temps Réel des Pièces de Rechange (`PDR`) :**
   - Le sélecteur d'articles met en tête les pièces appartenant à la nomenclature de la machine (**`★ BOM`**).
   - **Solde Temps Réel (`TEAM_FULL`) vs Retrait Libre Atelier (`SOLO_EXPERT`) :** en `TEAM_FULL`, le solde disponible est calculé en temps réel (`StockCalculationService`) et bloque tout dépassement cumulé ; en `SOLO_EXPERT` (`showStockInventory: false`), l'expert peut consommer ses pièces en mode **Express Stock** même à solde `0` sans blocage magasin.
   - **Pont Direct depuis `Sortie & Entrée Rapide` (`#sortie`) :** si des pièces ont déjà été sorties depuis `#sortie` en créant ou en ciblant ce `BT` (`source_bt_id`, statut **`ALREADY_DEDUCTED_BY_STORE`**), elles apparaissent déjà dans le dossier et ne sont **jamais déduites une seconde fois** à la clôture (même après plusieurs bons de sortie successifs).
2. **Protection `PENDING_VALIDATION` dans Live (`TEAM_FULL`) :**
   - Dès qu'un technicien soumet son `BT` pour validation Maker-Checker, la console Live verrouille l'édition de ce `BT` afin d'empêcher toute altération avant la revue superviseur.
3. **Émission d'un Bon Atelier Mécanique (`BR / RECT`) en 1 Clic :**
   - Cliquez sur **« Bon atelier mécanique (BR / RECT) »**, choisissez `REALISATION` (`BR`) ou `RECTIFICATION` (`RECT`), la quantité et la description d'usinage.
   - Le bon est émis sans impacter le stock PDR et le `BT` passe automatiquement en **`ATTENTE ATELIER`**. Dès que l'atelier marque la pièce **`PRET_LIVRAISON`**, le bouton **« Réceptionner Montage »** apparaît directement dans la console Live pour passer à `RECEPTIONNE_MONTAGE` et déverrouiller la clôture.
4. **Expression de Besoin Corrective (`BES-YYYY-NNN` — `NeedRequestsModal`) :**
   - Si une pièce est absente ou nécessite un arbitrage (`STOCK`, `ACHAT`, `ATELIER` ou `EXTERNE`), cliquez sur **« Exprimer un Besoin »**.
   - Le moteur `policyTagsService` suggère les canaux valides (en interdisant par exemple `ATELIER` pour un consommable `PDR` standard) et verrouille la clôture du `BT` tant que le besoin bloquant n'est pas servi et posé (`POSE_ESSAI_OK`).
5. **Codification Normalisée `ISO 14224` (4 Axes en Cascade — `Iso14224CodingBar`) :**
   - Disponible dans les formulaires **DI**, **Intervention Live**, **Clôture BT** et **Revue de Validation**, la barre **ISO 14224** structure le diagnostic en 4 axes liés : **Sous-Système (`subsystem_code`) ➔ Mode de Défaillance (`failure_mode_code`) ➔ Cause Racine (`failure_cause_code`) ➔ Action de Maintenance (`maintenance_action_code`)**.
   - Les listes sont filtrées dynamiquement selon le **profil AMDEC (`fmea_profile_code`)** ou le domaine technique de l'organe ciblé, tout en permettant aux administrateurs/superviseurs d'ajouter des **codes personnalisés** persistés (`ISO14224_CUSTOM_CODES`).
   - En mode **`TEAM_FULL`**, la fenêtre de revue de validation (`BtValidationReviewModal`) affiche une alerte de gouvernance si un `BT` est soumis sans Mode ni Cause ISO 14224 ; en **`SOLO_EXPERT`**, la saisie reste rapide et optionnelle (repérée ensuite par le badge *Non codé ISO* dans l'analyse).

---

## 5. Clôture et Gouvernance : `TEAM_FULL` (`Maker-Checker`) vs `SOLO_EXPERT` (`SOLO_DIRECT`)

| Fonctionnalité | Mode `TEAM_FULL` (Équipe Complète) | Mode `SOLO_EXPERT` (Ingénieur Terrain + Équipe) |
| :--- | :--- | :--- |
| **Démarrage depuis une DI ou Sortie Rapide** | Conversion en `BT_PLANIFIE` puis lancement par le technicien. | Bouton 1-clic **`Créer BT & Démarrer Live ⚡`** **OU** création automatique d'un `BT` (`EN_COURS`) directement lors d'une **`Sortie Interne`** sur `#sortie`. |
| **Fin d'intervention & Stock PDR** | Le **Technicien** clique sur **« Soumettre pour Validation »** (`PENDING_VALIDATION`, stock réservé, verrouillé dans Live). Le **Superviseur** valide dans `#corrective_bt` ou `#validation_center` ➔ déduction unique `1×`. | L'Ingénieur (`@admin`) clique sur **« Clôturer le BT »** : clôture directe en **1 seule étape** (`SOLO_DIRECT`), mode Express Stock sans blocage de solde `0`, garantie zéro double déduction si déjà sorti via `#sortie`, et audit `executionMode: 'SOLO_DIRECT'`. |
| **Assignation / Correction du Technicien Exécutant** | Technicien assigné lors de la planification (techniciens archivés exclus des recommandations). | Possibilité d'**assigner ou modifier le technicien exécutant directement à la clôture** du `BT` afin de fiabiliser le `MTTR` et la charge individuelle sans multi-comptes. |
| **Traitement d'un Besoin (`BES`)** | Workflow multi-acteurs complet (Soumission ➔ Revue Superviseur ➔ Approvisionnement ➔ Pose & Essai). | Bouton **`Fast-Track ⚡`** (`handleFastTrackNeedRequest`) permettant de valider et réceptionner un besoin terrain en circuit court. |
| **Affichage Financier (`showFinance`)** | Coûts PDR & Atelier affichés dans la devise configurée (`useCurrency()`). | Coûts financiers masqués par défaut (`showFinance: false`) dans les panneaux Live/Handoff pour rester centré sur le technique. |
| **Gardes de Sécurité & Vérité Terrain** | Bloque la clôture si `LOTO` non déconsigné, `BR/RECT` actif ou `BES` ouvert. | **Strictement identiques :** même en `SOLO_EXPERT`, aucun `BT` ne peut être clôturé par erreur si un cadenas `LOTO` est encore posé ou si une pièce est encore à l'atelier d'usinage. |

---

## 6. Fil d'Activité Interactif & Coffre Photos Hors-Ligne (`Journal & Photos`)

Chaque carte de **Bon de Travail (`#corrective_bt`)** dispose d'un bouton dédié **« Journal & Photos »** (avec compteur d'entrées) ouvrant le tiroir latéral **`WorkOrderStreamDrawer`** :
- **Chronologie unifiée (`work_order_stream`) :** rassemble les notes de terrain (`NOTE`), les constats de panne illustrés (`PHOTO`), les décisions d'attente/déblocage automatique sur réception de commande (`PDR_UNBLOCKED`), ainsi que les alertes sécurité ou garantie (`WARRANTY_ALERT`), chaque entrée portant l'auteur, le rôle et l'horodatage exact.
- **Photos compressées en `WebP` 100 % hors-ligne :** toute photo ajoutée depuis un smartphone ou PC est redimensionnée (`≤ 1280 px`) et compressée localement en **`WebP` (`≤ 450 Ko`)** avant d'être stockée dans le coffre **`IndexedDB`** (`gmao_wo_media_vault_v1`, éviction LRU jusqu'à 120 médias / 45 Mo) — **aucune image base64 brute n'alourdit `localStorage` ni le SSOT**.
- **Synchronisation LAN optionnelle et sécurisée (`/api/gmao/media`) :** lorsque le serveur local LAN est joignable, la photo est synchronisée automatiquement avec vérification de session, contrôle des signatures binaires réelles (`WebP / JPEG / PNG`) et droits par rôle (`VIEWER` en lecture seule ; suppression réservée à `ADMIN` / `RESPONSABLE_MAINTENANCE`). En mode déconnecté, la photo reste immédiatement consultable sur l'appareil.

---

## 7. Watchdog `SLA` & Escalade Corrective (`SlaGovernancePanel`)

En tête de l'écran **Bons de Travail (`#corrective_bt`)**, le bandeau **Watchdog SLA & Escalade Corrective** surveille en continu la tenue des engagements de résolution sur tous les `BT` ouverts :
- **Politique SLA configurable (`SLA_POLICY_CONFIG`) :** délais cibles par priorité (`HAUTE` = 4h, `MOYENNE` = 24h, `BASSE` = 72h par défaut), multiplicateur automatique de resserrement sur les équipements de **Criticité `A` / Critique** (`× 0.75`), et option de **mise en pause SLA pendant `EN_ATTENTE_PDR`** afin de distinguer le délai d'approvisionnement du délai d'intervention maintenance.
- **Indicateurs en direct :** taux de **`Respect SLA (%)`**, compteurs `Dépassé(s)` (`BREACHED`), `À risque` (`AT_RISK ≥ 75%`), `Pause PDR` (`PAUSED_PDR`) et **exposition financière de perte de production en cours** (`heures écoulées × cout_arret_horaire`).
- **Escalade en 1 clic (`handleEscalateCorrectiveSla`) :** réservée aux rôles habilités (`ADMIN` / `RESPONSABLE_MAINTENANCE`), l'escalade promeut immédiatement la priorité du `BT` en **`HAUTE`**, incrémente le compteur d'escalade, ajoute une entrée horodatée `[ESCALADE SLA #N]` dans le **Journal & Photos** (`work_order_stream`) et grave l'événement **`CORRECTIVE_SLA_ESCALATED`** dans `AUDIT_EVENTS`. Toute modification de la politique SLA est également journalisée (`SLA_POLICY_UPDATED`).

