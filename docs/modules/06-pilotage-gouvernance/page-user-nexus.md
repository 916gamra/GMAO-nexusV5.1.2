---
id: page-user-nexus
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: nexus
title: Nexus — Nomenclature Réelle (As-Built) & Cerveau d'Usine
subtitle: Anatomie physique des machines, Radar Santé Usine, arbre hiérarchique Organes -> PDR, promotion Blueprint et adaptation TEAM_FULL / SOLO_EXPERT
summary: Guide complet d'utilisation de Nexus Matrix pour les équipes complètes (TEAM_FULL) et les experts indépendants (SOLO_EXPERT). Explique le Radar Santé Usine, la vue Tableau et Arbre hiérarchique, le suivi RUL par compteur, l'analyse d'écarts et la promotion inverse vers le Blueprint, ainsi que les passerelles 1-clic.
relatedTabs:
  - dashboard
  - machines
  - blueprints
  - sortie
  - preventive
  - corrective_bt
---

# 🧬 Guide Utilisateur : Nexus — Nomenclature Réelle & Cerveau d'Usine (`#nexus`)

> **Module :** Pilotage & Gouvernance (voir aussi [Arborescence Nexus — Parc Machines](../02-parc-machines/page-arborescence-nexus.md))  
> **Identifiant d'accès :** `#nexus`  
> **Public cible :**
> - **Mode `TEAM_FULL` :** Responsables Méthodes, Ingénieurs Fiabilité, Chefs d'Atelier, Magasiniers et Techniciens (lecture/remplacement).
> - **Mode `SOLO_EXPERT` :** Technicien ou Responsable Maintenance autonome pilotant directement son parc machines sans lourdeur administrative.

---

## 1. Le Rôle de Nexus : le Cerveau Central de l'Usine

L'écran **Nexus** centralise la **nomenclature physique réelle (`As-Built`)** de chaque machine de production active (les utilités *Système Général* restent isolées dans `#equipment`). Il relie tous les fils de la GMAO :

1. **Unification automatique :** combine les pièces déclarées dans le registre BOM (`PDR`, `COMPONENT`, `PART`) avec les organes physiques montés depuis l'**Entrepôt** (statut `MONTE`).
2. **Deux modes de lecture instantanés :**
   - **Vue Tableau :** idéale pour filtrer, comparer les durées de vie (`RUL`), vérifier le stock et déclencher des actions rapides.
   - **Vue Arbre Organes (`Organe Parent ➔ PDR`) :** regroupe visuellement chaque pièce d'usure sous son organe parent (`Moteur`, `Broche`, `Réducteur`) et met immédiatement en évidence les liens parents orphelins à corriger.

---

## 2. Radar Santé & Lacunes Usine (Vision Globale du Parc)

Placé en haut de l'écran, le **Radar Santé Usine** scanne en direct **toutes les machines de production actives** et calcule un score global **Santé BOM Usine (0–100%)**. Il détecte automatiquement les lacunes de données et propose une correction directe :

- **Machines sans BOM :** identifie les machines actives dont la nomenclature est encore vide ➔ clic sur *Sélectionner* pour la compléter.
- **Éléments critiques sans PM :** repère les pièces classées `CRITIQUE` qui n'ont aucune routine préventive active ➔ clic sur **Créer PM** directement depuis le radar.
- **PDR consommées non montées (Découverte Historique) :** détecte les pièces consommées via Sorties Magasin, Correctif ou Préventif (validées) mais absentes du BOM ➔ sélection de la machine puis import en 1 clic.
- **Liens parents orphelins :** signale une PDR rattachée à un organe parent inexistant ➔ clic sur **Réparer lien** pour ouvrir directement sa fiche d'édition.
- **PDR hors catalogue magasin** *(affiché lorsque le module Stock est activé)* : signale les références montées non encore créées dans le catalogue PDR.

---

## 3. Suivi d'Usure (RUL) & Boucle Fermée Atelier

- **Calcul prioritaire par compteur machine :** dès qu'une machine possède un compteur (`compteur_actuel`), l'usure réelle est calculée par différence depuis le compteur d'installation (`compteur_installation`). En l'absence de compteur, l'estimation calendaire dynamique prend le relais.
- **Synchronisation complète :** le bouton **Actualiser Usure (RUL)** met à jour à la fois les éléments du registre BOM et les organes montés de l'Entrepôt, et passe automatiquement en alerte `A_REMPLACER` tout élément atteignant **85 %** de sa durée de vie.
- **Remise à zéro automatique :** un remplacement validé (Sortie PDR, clôture Corrective ou exécution Préventive) remet l'usure à `0 h` sur le compteur du jour.

---

## 4. Utilisation en Mode `TEAM_FULL` vs Mode `SOLO_EXPERT`

Nexus s'adapte automatiquement au profil actif (`WorkspaceProfile`) **sans jamais supprimer vos données** si vous changez de mode :

### 🏭 En mode `TEAM_FULL` (Équipe & Gouvernance Complète)
- **Conformité Blueprint bidirectionnelle :**
  - *Blueprint ➔ Machine :* comparez le théorique au réel dans **Analyser Écarts BOM** et montez les pièces manquantes en 1 clic.
  - *Machine ➔ Blueprint (**Promotion Inverse**) :* dans la section *Éléments Hors-Blueprint* de l'Analyse d'Écarts, cliquez sur **Promouvoir** (ou **Tout Promouvoir**) pour enrichir le Blueprint standard à partir des améliorations terrain — sans jamais copier de numéro de série physique ni d'heures d'usure.
- **Disponibilité Magasin en direct :** chaque ligne `PDR`, le KPI *Ruptures Stock PDR* et l'export Excel affichent le stock temps réel (*En stock*, *Stock bas*, *Rupture*).
- **Sécurité Maker-Checker :** la découverte automatique depuis l'historique ignore strictement les déclarations en attente de validation ou rejetées.
- **Clonage vers Machines Jumelles :** duplique proprement le BOM vers les machines sœurs du même modèle (`0 h`, compteur et technicien de chaque machine cible).

### 🛠️ En mode `SOLO_EXPERT` (Autonome & Sans Friction)
- **Interface épurée et directe :** la badge **Solo Expert · Direct** confirme le pilotage direct ; les écrans *Blueprints* et colonnes *Stock Magasin* sont masqués tant que leurs modules ne sont pas activés dans les réglages.
- **KPI orienté fiabilité terrain :** la 4ᵉ carte KPI affiche directement **Critiques sans PM** (cliquable pour filtrer immédiatement les pièces critiques non protégées par le préventif).
- **Technicien optionnel :** votre identité est pré-sélectionnée automatiquement (ou laissée vide), sans jamais imposer un annuaire d'équipe ni un libellé générique factice.
- **Toute la puissance reste active :** Radar Santé Usine, Arbre Organes ➔ PDR, suivi RUL compteur, découverte automatique depuis l'historique Correctif/Préventif, clonage vers machines jumelles, import/export Excel et ponts 1-clic vers Préventif/Correctif fonctionnent à 100 %.

---

## 5. Passerelles d'Action Directe (1-Clic)

Depuis chaque ligne (en vue **Tableau** ou en vue **Arbre**) :
- ⚡ **Sortie Rapide PDR :** ouvre `#sortie` pré-rempli avec la machine et la pièce.
- 🔧 **Intervention Corrective :** crée une Demande d'Intervention pré-liée à l'élément (avec `pdr_ref` et pièce prévue).
- 📅 **Plan Préventif :** crée immédiatement une routine préventive rattachée à l'élément.
- 📊 **Modèle, Import & Export Excel (.xlsx) :** protégés contre les formules malveillantes, avec diagnostic clair des lignes ignorées à l'import.
