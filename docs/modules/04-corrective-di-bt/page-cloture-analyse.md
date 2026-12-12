---
id: page-cloture-analyse
groupId: 04-corrective-di-bt
groupTitle: Maintenance Corrective (DI / BT & Clôture)
docType: page
audience: user
tabId: corrective_cloture
title: Clôture des Rapports, Rapport Technique A4 (RCA) & Analyse Pareto
subtitle: Archive immuable des BT clôturés, Rapport d'Expertise RCA / 5 Pourquoi persisté dans le SSOT, diagrammes de Pareto 80/20 et indicateurs MTTR/MTBF
summary: Guide opérationnel des onglets Rapports Clôturés (#corrective_cloture) et Analyse Corrective (#corrective_analyse) en TEAM_FULL et SOLO_EXPERT. Détaille la rédaction et la sauvegarde SSOT du Rapport Technique A4 (RCA), la consolidation des coûts PDR + Atelier, et l'exploitation des analyses Pareto et MTTR/MTBF.
relatedTabs:
  - corrective_bt
  - corrective_atelier
  - corrective_history
  - dashboard
  - finance
  - machines
---

# 📊 Guide Utilisateur : Clôture des Rapports, Rapport Technique `RCA` & Analyse Corrective (`#corrective_cloture` / `#corrective_analyse`)

> **Module :** Maintenance Corrective (`v5.1.2`)  
> **Identifiants d'accès :** `#corrective_cloture` et `#corrective_analyse`  
> **Onglets :** *Rapports Clôturés* & *Analyse Corrective & Pareto*  
> **Public cible :** Responsables Maintenance, Ingénieurs Fiabilité, Chefs d'Atelier (`TEAM_FULL`) et Ingénieurs Maintenance autonomes (`SOLO_EXPERT`).

---

## 1. Rôle et Objectif

La clôture d'un Bon de Travail (`BT`) transforme l'intervention terrain en mémoire technique et analytique exploitable :
- **Rapports Clôturés (`#corrective_cloture`) :** Registre immuable des interventions finalisées, permettant de consulter la fiche 360° du dépannage, de suivre les Bons d'Atelier (`BR / RECT`) associés, d'éditer le **Rapport Technique d'Intervention A4 (`RCA` — Analyse de Cause Racine)** sauvegardé directement dans le SSOT, et d'exporter les données en Excel Type B.
- **Analyse Corrective (`#corrective_analyse`) :** Moteur décisionnel calculant en temps réel les indicateurs normés **EN 13306** (`MTTR`, `MTBF`, Disponibilité opérationnelle $D_o$), les courbes de **Pareto 80/20** (par machine, par symptôme et par famille technique) et les **recommandations automatiques de plans préventifs**.

---

## 2. Rapport Technique d'Intervention A4 & Analyse de Cause Racine (`RCA` Persisté SSOT)

Au-delà du simple compte-rendu de clôture, chaque `BT` dispose d'un **Rapport Technique d'Expertise au format A4 normalisé** (`InterventionReportModal.tsx`) :

1. **Ouverture du Rapport Technique A4 :**
   - Dans `#corrective_cloture`, cliquez sur l'icône **Aperçu (`👁️`)** d'un `BT` puis sur **« Rapport Technique A4 »** (ou directement sur l'icône **`📄` Rapport** de la ligne).
   - Le rapport pré-remplit automatiquement les faits certains du `BT` (Date, Code & Désignation Machine, Référence `BT`, Type de maintenance, Durée d'arrêt, Nature du défaut, Intervenant et Référence documentaire `RT-BT-...`) **sans jamais inventer d'analyse fictive**.
2. **Saisie de l'Expertise & Analyse `RCA` :**
   - **Synthèse Exécutive :** Résumé du contexte et de l'impact opérationnel.
   - **Tableau d'Expertise Technique (`RCA`) :** Renseignez les composants inspectés, les observations physiques constatées et leur impact (avec bouton **`+ Ajouter une ligne d'observation`** pour documenter autant d'organes que nécessaire).
   - **Cause Racine (`Root Cause`) & Facteur Déclencheur :** Détaillez la cause première de la défaillance et son effet.
   - **Travaux Réalisés, Contrôles de Remise en Service & Actions Préventives / Recommandations :** Documentez les essais de validation et les actions préventives proposées pour éviter la récidive.
   - **Visas :** Signature de l'intervenant et visa du responsable maintenance.
3. **Sauvegarde Directe dans le SSOT (`handleSaveInterventionReport`) & Impression A4 :**
   - Cliquez sur **« Enregistrer » (`💾`)** :
     - Le rapport est **persisté directement dans le SSOT** sur l'intervention (`intervention.technical_report`), met à jour `cause_racine` ainsi que l'indicateur `rapport_redige = 'OUI'`, et écrit un événement d'audit immuable **`CORRECTIVE_RCA_SAVED`** dans `STORAGE_KEYS.AUDIT_EVENTS` (avec miroir local pour résilience hors-ligne).
     - *Note d'intégrité :* l'enrichissement post-mortem d'un rapport `RCA` sur un `BT` déjà `CLOTURE` est explicitement autorisé sans jamais altérer le statut, les mouvements de stock PDR ni les coûts financiers verrouillés.
   - Cliquez sur **« Imprimer / PDF A4 » (`🖨️`)** pour générer la fiche officielle A4 prête pour l'archivage qualité ISO ou la revue de direction.

---

## 3. Fiche Récapitulative du BT, Passerelle Atelier (`BR / RECT`) & Export Excel Type B

En ouvrant la fiche détaillée (`👁️`) d'une intervention dans `#corrective_cloture` :
- **Traçabilité Technique & Temporelle :** Demandeur, intervenant résolu par matricule (`TECH-XX`), heures de début/fin, temps d'intervention calculé (pause déjeuner neutralisée) et indicateur d'arrêt machine.
- **Bilan Pièces de Rechange (`PDR`) :** Liste complète des références consommées, quantités et valorisation au PUMP (`cout_pdr`).
- **Suivi & Émission des Bons d'Atelier Mécanique (`BR / RECT`) :**
  - Affiche tous les ordres d'usinage/rectification liés (`code_bon`, type, quantité, statut `EMIS` ➔ `RECEPTIONNE_MONTAGE`).
  - Permet d'émettre un bon complémentaire ou de basculer en 1 clic vers **`Ouvrir Suivi Atelier` (`#corrective_atelier`)**.
- **Export Excel Filtré (Type B) :** Le bouton **« Exporter Excel (.xlsx) »** génère un classeur structuré multi-colonnes incluant désormais les **4 colonnes normalisées ISO 14224** (`Sous-Système`, `Mode de Défaillance`, `Cause`, `Action`) sur le périmètre filtré à l'écran.

---

## 4. Analyse de Fiabilité (`MTTR`, `MTBF`, Pareto `ISO 14224`, Boucle Fermée `MTBF ➔ PM` & Criticité `ABC`)

L'onglet **Analyse Corrective (`#corrective_analyse`)** exploite les données réelles des `BT` :
1. **Indicateurs Normés EN 13306 :**
   - **`MTTR` (Temps Moyen de Réparation)**, **`MTBF` (Temps Moyen Entre Pannes)** et **Disponibilité Opérationnelle ($D_o$)** calculés dynamiquement sans aucune donnée simulée.
2. **Analyse de Pareto 80/20 & Causes Racines `ISO 14224` :**
   - **Pareto par Machine (`correctiveParetoMachines`)**, **par Anomalie (`correctiveParetoAnomalies`)** et **par Domaine Technique (`correctiveParetoTypes`)**.
   - **Pareto Causes Racines `ISO 14224` (`computeIso14224RootCausePareto`) :** classe automatiquement les causes codées ISO 14224 responsables de 80 % des pannes et affiche le compteur/badge **`Non codé ISO`** pour mesurer la qualité de saisie de l'équipe.
3. **Tableau de Bord Performance & Charge des Techniciens (`AnalyseCorrectiveTab`) :**
   - Affiche l'ensemble des **techniciens actifs** du parc, avec leur **`MTTR` individuel**, le volume d'interventions traitées et la **charge de vacation (Shift Load)** pour équilibrer les affectations terrain.
4. **Boucle Fermée Mathématique `MTBF ➔ PM` (`0.8 × MTBF`) :**
   - Dès qu'un couple `(Machine, Anomalie / Mode ISO)` présente une récurrence mesurable, le moteur calcule le **MTBF réel en jours**, applique un facteur de sécurité de **`0.8 × MTBF`** et projette l'intervalle vers la fréquence standard la plus proche (**`1S` Hebdomadaire**, **`2S` Bi-mensuel**, **`1M` Mensuel**, **`2M` Bimestriel**, **`3M` Trimestriel**, **`6M` Semestriel**).
   - En 1 clic *(réservé `preventive.manage`)*, vous pouvez **Injecter la gamme préventive** directement dans `#preventive` (ou ajuster une gamme existante sans doublon) avec journalisation `AUDIT_EVENTS`.
5. **Reclassement Automatique de Criticité `ABC` (`B/C ➔ A`) :**
   - Détecte les pièces de rechange classées `B` ou `C` dont la consommation corrective ou les ruptures ont causé des arrêts répétés, et propose leur promotion vers la **Classe A** en 1 clic *(gouverné par `stock.edit`, tracé en audit)*.

---

## 5. Utilisation en Mode `TEAM_FULL` vs Mode `SOLO_EXPERT`

| Fonctionnalité | Mode `TEAM_FULL` (Équipe Complète) | Mode `SOLO_EXPERT` (Ingénieur Terrain + Équipe) |
| :--- | :--- | :--- |
| **Périmètre de visibilité** | Les techniciens voient leurs interventions assignées (`techScopedInterventions`) ; les superviseurs/admins voient toute l'usine. | L'Ingénieur (`@admin`) visualise l'ensemble de l'usine et pilote son équipe terrain depuis un tableau unique. |
| **Rapport Technique A4 (`RCA`)** | Rédigé par le technicien ou l'ingénieur fiabilité et visé par le responsable maintenance (`CORRECTIVE_RCA_SAVED`). | **Identique et 100 % actif :** permet à l'expert solo de documenter ses analyses `RCA` sur les pannes critiques et d'imprimer un rapport A4 professionnel. |
| **Valorisation Financière & Devise** | Coûts PDR, atelier et coûts totaux affichés et exportés dans la **devise active (`useCurrency()`)**. | Blocs et colonnes financières masqués automatiquement lorsque `showFinance: false` afin de garder une vue 100 % fiabilité/temps (réactivables à tout moment). |
| **Pareto 80/20, `MTTR` / `MTBF` & Performance Techniciens** | Pilotage par le service Méthodes / Fiabilité. | **Outil d'aide à la décision directe :** suit le `MTTR` et la charge de vacation de **tous les techniciens actifs**, isole les machines critiques et propose les gammes préventives prioritaires. |

---

## 6. Cockpit Anti-Gaming KPI & Découpage `EN 13306` (`MWT` vs `MTTR`)

Pour éviter les biais classiques des indicateurs lus isolément, l'analyse corrective et le rapport mensuel intègrent un **moteur de validation croisée Anti-Gaming (`antiGamingKpiEngine.ts`)** ainsi que le **découpage normé EN 13306 (`maintenanceWorkloadAndMwtService.ts`)** :
- **`FTFR` & Taux de Récidive (14 jours) :** détecte les réparations superficielles (« scotch ») qui font baisser artificiellement le `MTTR` mais provoquent un retour de panne sur la même machine dans les 14 jours.
- **Pannes Fantômes (`Ghost Failures`) :** croise les sorties de pièces `PDR` affectées à une machine avec les `BT` et exécutions `PM` sur une fenêtre de `±2 jours` afin de repérer les dépannages non déclarés qui gonflent artificiellement le `MTBF`.
- **Rendement Préventif Réel :** vérifie que le taux de préventif produit une détection réelle d'anomalies et ne repose pas sur des gammes de remplissage sans valeur.
- **Backlog Réel (`EN 13306` en semaines d'équipe) :** sépare le backlog *Prêt à exécuter* du backlog bloqué en attente logistique (`MLD — En attente PDR`).
- **Séparation `MWT` (Temps Moyen d'Attente / Réactivité) vs `MTTR` (Temps Moyen de Réparation) :** identifie automatiquement si un arrêt long provient d'un **goulot de réactivité (`REACTIVE_BOTTLENECK`)** ou d'une **complexité technique de réparation (`REPAIR_COMPLEXITY`)**.

