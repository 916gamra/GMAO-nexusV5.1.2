---
id: page-user-action-board
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: action_board
title: Tableau d’Actions & Notes Atelier (Terrain → DI / PM)
subtitle: Capture rapide des anomalies mineures, consignes d’équipe, suivi par priorité et conversion en 1 clic vers DI corrective ou Planning Préventif
summary: Guide opérationnel du Tableau d'Actions & Notes Atelier (#action_board) en TEAM_FULL et SOLO_EXPERT. Explique la saisie terrain ultra-rapide, le filtrage par priorité/machine/statut, la liaison au Cahier de Passation de Poste et la conversion traçable en Demande d'Intervention (DI) ou tâche Préventive (PM).
relatedTabs:
  - corrective_di
  - preventive
  - shift_weekly_report
  - dashboard
  - machines
---

# 📋 Guide Utilisateur : Tableau d’Actions & Notes Atelier (`#action_board`)

> **Module :** Pilotage & Opérations Atelier  
> **Identifiant d'accès :** `#action_board`  
> **Public cible :** Techniciens, Chefs d'Équipe, Responsables Maintenance (`TEAM_FULL`) et Ingénieurs Maintenance autonomes (`SOLO_EXPERT`).

---

## 1. Rôle et Philosophie Industrielle

En usine, de nombreuses anomalies naissantes (suintement d'huile, bruit léger sur un palier, carter mal fixé, réglage à planifier au prochain arrêt) ne justifient pas immédiatement un arrêt d'urgence, mais finissent en panne majeure si elles restent sur un post-it ou dans un carnet papier.

Le **Tableau d'Actions & Notes Atelier (`#action_board`)** sert de **sas d'entrée rapide et structuré** :
- **Capture en 10 secondes :** titre court, priorité visuelle (`Urgent`, `Moyen`, `Faible`), machine active concernée (optionnelle), zone résolue automatiquement, intervenant assigné et échéance cible.
- **Zéro perte entre les équipes :** les notes actives et urgentes remontent automatiquement dans le **Cahier de Passation de Poste (Shift Handover)** du `#shift_weekly_report`.
- **Escalation 1-Clic traçable :**
  - **« Créer DI » :** transforme instantanément la note en **Demande d'Intervention Corrective (`#corrective_di`)** pré-remplie (`machine`, `zone`, `anomalie`, `priorité`, `travail_a_faire`) et affiche la référence `DI-XXXXXXXX` directement sur la carte.
  - **« Planifier PM » :** marque la note comme orientée vers le préventif et ouvre `#preventive` pour intégrer la vérification dans le planning systématique.

---

## 2. Cycle de Vie d’une Note Atelier

| Statut | Signification | Actions disponibles |
| :--- | :--- | :--- |
| **`Ouverte`** | Observation terrain enregistrée, en attente de prise en charge. | `Démarrer`, `Créer DI`, `Planifier PM`, `Archiver` |
| **`En cours`** | Prise en charge par un technicien ou en attente d'arrêt programmé. | `Créer DI`, `Planifier PM`, `Archiver` |
| **`Convertie`** | Escaladée vers une `DI` corrective ou une tâche `PM` avec lien cliquable **« Ouvrir ➔ »**. | Lecture traçable, `Archiver` |
| **`Archivée`** | Action soldée ou obsolète (masquée de la vue *Actives*, consultable via le filtre *Archivées*). | Consultation / Suppression sécurisée |

---

## 3. Fonctionnalités Associées (Lot 1 — Excellence Opérationnelle)

Le Tableau d'Actions s'intègre nativement avec trois autres outils terrain du même socle :
1. **Passation de Poste (`#shift_weekly_report`) :** en fin de vacation (`Matin`, `Après-midi`, `Nuit`), le chef de poste fige le résumé de relève avec les notes urgentes et machines sous surveillance.
2. **Plan d'Usine 2D Interactif (`#zones`) :** positionnez vos machines actives sur une carte spatiale de l'atelier avec pastilles d'état temps réel (Panne active, Retard PM, Alerte Conformité) et accès direct à la fiche machine.
3. **GED Technique & QR Code (`#machines`) :** chaque fiche machine intègre un onglet *GED & Documents* (notices, schémas électriques, plans hydrauliques) et une étiquette **QR Code imprimable** pour ouvrir la fiche ou déclarer une `DI` depuis le terrain.

---

## 4. Compatibilité `TEAM_FULL` vs `SOLO_EXPERT`

| Capacité | Mode `TEAM_FULL` | Mode `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Accès dans la navigation & Guide** | ✅ Visible (`Opérations` / `Pilotage`) | ✅ **Visible à l'identique** (inclus dans le parcours rapide Solo Expert) |
| **Création, filtrage, statut & archivage** | Tous les profils actifs (sauf `VIEWER` lecture seule) | ✅ Pilotage direct `@admin` + assignation aux techniciens terrain |
| **Conversion 1-Clic `Note ➔ DI`** | Soumise à `corrective.execute` / `corrective.manage` | ✅ **Immédiate** avec mise à jour directe du backlog EN 13306 |
| **Synchronisation & Sauvegardes** | LocalStorage + IndexedDB + Sync LAN + Snapshots JSON | ✅ **Complète et persistée** (vidée proprement sur *Usine Vierge*) |
