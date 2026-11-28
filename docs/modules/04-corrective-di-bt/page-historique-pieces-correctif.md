---
id: page-historique-pieces-correctif
groupId: 04-corrective-di-bt
groupTitle: Maintenance Corrective (DI / BT, Atelier Mécanique & Clôture)
docType: page
audience: user
tabId: corrective_history
title: Historique Complet & Pièces Consommées en Correctif
subtitle: Traçabilité chronologique des interventions clôturées et suivi consolidé des pièces de rechange consommées sur pannes (TEAM_FULL & SOLO_EXPERT)
summary: Guide opérationnel des vues Historique Correctif (#corrective_history) et Pièces Correctives (#corrective_pieces) en mode TEAM_FULL et SOLO_EXPERT. Explique la recherche rétrospective des BT clôturés, le suivi des pièces consommées (y compris via Sortie Rapide liée au BT) et la projection financière.
relatedTabs:
  - corrective_pieces
  - corrective_bt
  - corrective_cloture
  - corrective_analyse
  - sortie
  - stock
---

# 🗂️ Guide Utilisateur : Historique & Pièces Consommées en Correctif (`#corrective_history` / `#corrective_pieces`)

> **Module :** Maintenance Corrective (`v5.1.2`)  
> **Identifiants d'accès :** `#corrective_history` et `#corrective_pieces`  
> **Public cible :** Techniciens, Chefs d'Atelier, Responsables Maintenance (`TEAM_FULL`) et Ingénieurs Maintenance autonomes (`SOLO_EXPERT`).

---

## 1. Historique des Interventions Correctives (`#corrective_history`)

La vue **Historique Correctif** centralise la mémoire technique complète de toutes les pannes traitées et clôturées :
- Consultation chronologique filtrable par **machine**, **zone**, **catégorie de panne**, **technicien** et **période**.
- Accès direct aux détails de chaque Bon de Travail (`BT`) : symptôme déclaré, cause racine (`RCA`), travaux exécutés, durée d'arrêt (`MTTR`) et pièces remplacées.
- Aide au diagnostic rapide : avant de démonter un équipement, l'intervenant vérifie en quelques secondes si la même panne s'est déjà produite et quelle action l'a résolue durablement.

---

## 2. Suivi des Pièces Consommées en Correctif (`#corrective_pieces`)

La vue **Pièces Correctives** agrège les consommations de pièces de rechange (`PDR`) rattachées aux interventions curatives :
- Identifie les références PDR les plus consommées en dépannage d'urgence et les machines les plus consommatrices.
- Inclut aussi bien les pièces imputées à la clôture d'un `BT` que celles retirées directement depuis **`Sortie & Entrée Rapide` (`#sortie`)** avec liaison `source_bt_id` (`ALREADY_DEDUCTED_BY_STORE`) — **sans jamais les compter deux fois**.
- Alimente la boucle fermée d'usure **Nexus BOM** (`#nexus`) lors des remplacements sur machines enregistrées.

---

## 3. Utilisation en Mode `TEAM_FULL` vs Mode `SOLO_EXPERT`

| Dimension | Mode `TEAM_FULL` (Équipe Complète) | Mode `SOLO_EXPERT` (Expert Autonome) |
| :--- | :--- | :--- |
| **Historique Technique & Recherche Rétrospective** | Filtré par périmètre technicien (`techScopedInterventions`) ou usine complète (Superviseur / Admin). | **100 % complet** sur toute l'usine avec filtre par technicien terrain et par machine. |
| **Suivi des Quantités Consommées (`#corrective_pieces`)** | Distingue les sorties validées des déclarations encore en attente **Maker-Checker** (`#validation_center`) + lien vers `#stock` pour ajuster les seuils. | Affiche les **quantités réellement retirées et posées** par machine et par `BT` (y compris les sorties directes depuis `#sortie`), sans file d'attente `Maker-Checker` ni soldes d'étagère magasin. |
| **Valorisation Financière & Devise** | Coûts valorisés dans la **devise active (`useCurrency()`)** et exportables en Excel. | Montants financiers masqués automatiquement lorsque `showFinance: false` afin de conserver une lecture purement technique (quantités & fréquence de casse). |
