---
id: page-user-validation-center
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: validation_center
title: Centre de Validation Maker-Checker
subtitle: Sas de contrôle managérial, arbitrage des dossiers terrain et réconciliation sans double décompte (TEAM_FULL & SOLO_EXPERT)
summary: Guide d'utilisation du Centre de Validation en mode Équipe Complète (Maker-Checker VAL-1..VAL-5) et en mode Solo Expert (Mode Solo Direct). Explique les 3 sections empilées, les filtres KPI, la réconciliation des pièces PDR et l'export Excel de contrôle.
relatedTabs:
  - corrective_bt
  - preventive
  - sortie
  - stock
  - settings
---

# 🛡️ Guide Utilisateur : Centre de Validation (`#validation_center`)

> **Module :** Pilotage, Finance & Gouvernance  
> **Identifiant d'accès :** `#validation_center`  
> **Public cible :** Administrateurs (`ADMIN`), Responsables Maintenance (`RESPONSABLE_MAINTENANCE`) et Responsables Magasin (`RESPONSABLE_MAGASIN`).

---

## 1. Rôle du Centre de Validation dans les Deux Modes

### En Mode Équipe Complète (`TEAM_FULL`)
Sur le terrain, un technicien déclare rapidement ses travaux et les pièces consommées sans être bloqué par des règles comptables. Pour protéger la justesse du stock magasin et des coûts officiels, **aucune déclaration terrain n'est déduite du stock brut ni comptabilisée avant son visa dans le Centre de Validation** (`VAL-1` à `VAL-5`).

### En Mode Solo Expert (`SOLO_EXPERT`)
Le **Centre de Validation reste accessible** pour votre compte Administrateur avec le badge **« Mode Solo Direct »** :
- Vos nouvelles interventions (Correctif, Préventif, Sortie Rapide) sont exécutées et clôturées directement sans passer par la file d'attente.
- Un bandeau dédié vous propose des accès rapides vers **Correctif**, **Préventif** et **Sortie Rapide**.
- Si d'anciens dossiers en attente (ex. saisis par un technicien avant le basculement en mode Solo) existent encore dans la base, vous pouvez les examiner et les solder proprement depuis cet écran — sans affichage des soldes d'étagère ni des réservations virtuelles magasin lorsque l'inventaire est masqué.

---

## 2. Organisation de l'Écran : KPI de Filtrage & 3 Sections Empilées

L'interface affiche **4 cartes/pastilles KPI interactives** permettant de filtrer immédiatement la vue :
- **À valider (`PENDING_VALIDATION`)** — dossiers en attente de décision.
- **À clarifier (`NEEDS_CLARIFICATION`)** — dossiers renvoyés au terrain pour complément d'information.
- **Rejetés (`REJECTED`)** — dossiers refusés conservés pour traçabilité.
- **Validés Aujourd'hui** — compteur des dossiers approuvés sur la journée.

Sous les filtres de périmètre, les dossiers sont organisés en **3 sections empilées** (filtrables globalement ou individuellement) :
1. **Bons de Travail Correctifs (`BT`) :** dépannages soumis par les techniciens (heures, action réalisée, pièces proposées).
2. **Exécutions Préventives (`PM`) :** visites systématiques ou sur compteur incluant pièces consommées ou anomalie détectée.
3. **Demandes de Sortie Magasin (`Sortie Demands`) :** prélèvements PDR demandés par l'atelier en attente d'approbation magasinier/responsable.

---

## 3. Procédure Pas-à-Pas : Examiner et Arbitrer un Dossier

1. Cliquez sur le bouton **« Ouvrir »** sur la ligne du dossier concerné.
2. Vérifiez dans la fenêtre d'examen :
   - La machine, la zone, l'intervenant et le compte-rendu technique.
   - Les alertes automatiques de réconciliation : rupture potentielle, conflit de réservation concurrente, doublon de numéro de bon ou bon magasin déjà saisi.
   - La liste des pièces proposées (ajustable directement avant validation).
3. **Options de contrôle :**
   - **Déjà sortie au guichet (`skipStockDeduction`) :** cochez cette option si un bon de sortie magasin correspond déjà à la pièce afin d'éviter toute double déduction d'inventaire.
   - **Création automatique de DI (sur exécution préventive) :** si une anomalie est signalée lors d'une visite préventive, renseignez obligatoirement la description de l'anomalie avant d'approuver.
4. **Décision finale :**
   - **Approuver :** officialise l'intervention, applique la sortie de stock (sauf si `skipStockDeduction` est coché) et horodate votre visa dans le registre d'audit immuable.
   - **Demander clarification :** renvoie le dossier au technicien avec votre commentaire explicatif.
   - **Rejeter :** annule la déclaration avec motif obligatoire archivé dans l'audit.

---

## 4. Export Excel & Bonnes Pratiques

- Les profils disposant de `report.export` peuvent exporter la file en **Excel (.xlsx)** (`BT_Correctifs_A_Valider`, `Executions_PM_A_Valider`, `Demandes_Sortie_Magasin`, plus `Reservations_PDR_Virtuelles` lorsque l'inventaire magasin est actif).
- **Rythme conseillé (`TEAM_FULL`) :** traiter la file en fin de chaque vacation afin que les rapports d'exploitation et les alertes de stock reflètent en temps réel l'état physique de l'atelier.
