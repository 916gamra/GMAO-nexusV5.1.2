---
id: page-user-dashboard
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance, Validation Maker-Checker & Système
docType: page
audience: user
tabId: dashboard
title: Tableau de Bord & Pilotage Opérationnel (Équipe & Solo Expert)
subtitle: Tour de contrôle GMAO adaptative — indicateurs temps réel, priorités terrain, logistique et guide de démarrage interactif
summary: Guide d'utilisation du Tableau de Bord en mode Équipe Complète (TEAM_FULL) et en mode Ingénieur Solo Expert (SOLO_EXPERT). Explique les KPIs, le suivi des priorités, les réparations externes et la carte d'aide interactive.
relatedTabs:
  - nexus
  - preventive
  - corrective_bt
  - validation_center
  - settings_workspace_modes
---

# 📊 Guide Utilisateur : Tableau de Bord Opérationnel (`#dashboard`)

> **Module :** Pilotage & Gouvernance  
> **Identifiant d'accès :** `#dashboard`  
> **Modes supportés :** `TEAM_FULL` (Équipe Complète · Maker-Checker) et `SOLO_EXPERT` (Exécution Directe · `SOLO_DIRECT`).

---

## 1. Une Tour de Contrôle Adaptée à Votre Mode d'Exploitation

Le **Tableau de Bord** s'adapte automatiquement à la philosophie de travail choisie dans **Paramètres ➔ Modes d'Exploitation** sans jamais effacer vos données :

### 1.1 Mode Équipe Complète (`TEAM_FULL`)
Conçu pour une organisation multi-rôles (Direction, Responsable Maintenance, Magasinier, Techniciens, Opérateurs) :
- **4 KPIs Magasin & Parc :** Références PDR, Solde physique, Alertes/Ruptures critiques et Disponibilité du Parc Machines.
- **Bandeau Executive Pulse :** Conformité Préventive (`%`), Charge Corrective active (`DI` / `BT` / `Live`), `MTTR` moyen et Flux Logistiques ouverts.
- **Radar de Validation (Maker-Checker) :** centralise les clôtures BT, exécutions préventives et demandes PDR en attente d'approbation superviseur.
- **Watchlist Ruptures & Commandes PO :** suivi direct des articles sous seuil, création de commandes d'achat et validation de réception.

### 1.2 Mode Ingénieur Solo Expert (`SOLO_EXPERT`)
Conçu pour un ingénieur ou technicien autonome en exécution directe (`SOLO_DIRECT`) :
- **4 KPIs Maintenance Directe :** Parc Machines Actif, Conformité Préventive (avec compteur de retards), Maintenance Corrective (`DI` / `Live` / `MTTR`) et Réparations Externes & Flux PDR.
- **Priorités Terrain du Jour :** remplace les alertes magasin par un tableau d'action immédiat listant vos tâches préventives en retard/à venir et vos pannes actives (`LIVE` / `DI` / `BT`) avec boutons d'exécution directe.
- **Activité Mécano Récente :** fil chronologique unifié des exécutions préventives, bons de travail et sorties PDR.
- **Interface épurée :** les commandes d'achat, le Top 5 Stock et le Radar Maker-Checker sont masqués (une bannière compacte n'apparaît que s'il reste d'anciens dossiers en attente issus d'une session Équipe précédente).

---

## 2. Indicateurs Fiables & Honnêteté Usine Vierge

- Lorsqu'une usine démarre à vide (`0` machine ou `0` tâche préventive), les taux de disponibilité, conformité préventive et santé stock affichent **`—`** (et non un faux `100%` ou `0%`).
- Le compteur des **Réparations Externes** lit directement le registre officiel des sorties ateliers (`Sorties Externes / Bobinage`) : dès qu'une pièce ou un moteur revient d'atelier, il disparaît immédiatement de la liste des retours en attente.
- La **Répartition des Interventions** inclut toutes vos interventions préventives et correctives réelles, même lorsqu'aucune pièce de rechange n'a été consommée.

---

## 3. Carte d'Aide Rapide & Guide de Démarrage Contextuel

Au premier démarrage sur une usine vierge — ou à tout moment en cliquant sur **« Guide & Démarrage »** dans l'en-tête du Tableau de Bord — une carte de guidage pédagogique vous accompagne :
- **Compréhension globale :** un bandeau de philosophie et une chaîne logique visuelle expliquent l'enchaînement exact du système (`Zones ➔ Machines ➔ Équipe / Exécution ➔ Préventif & Correctif ➔ Nexus`).
- **Explications détaillées par étape :** chaque étape indique *Pourquoi cette étape compte*, *Ce qu'elle débloque* et une *Note d'ingénierie*.
- **Création rapide auditée :** créez directement vos premières Zones, Machines ou Techniciens sans quitter le Tableau de Bord (chaque création est journalisée dans le registre d'audit).
- **Prérequis adaptés au mode :**
  - En **`TEAM_FULL`** : 3 étapes obligatoires (`Zone`, `Machine active`, `Technicien`).
  - En **`SOLO_EXPERT`** : 2 étapes suffisent (`Zone`, `Machine active`) ; l'ajout d'intervenants reste optionnel.
- **Liens directs vers le `#guide` :** chaque étape et le pied de carte proposent des liens en 1 clic ouvrant directement la page de documentation correspondante dans le Guide Utilisateur.
