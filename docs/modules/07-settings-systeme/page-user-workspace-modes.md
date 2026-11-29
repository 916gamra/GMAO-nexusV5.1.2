---
id: page-user-settings-workspace-modes
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: page
audience: user
tabId: settings_workspace_modes
title: Modes d'Exploitation (Équipe Complète, Solo Expert & Solo Light)
subtitle: Adapter l'interface et la gouvernance à votre réalité terrain sans aucune perte de données
summary: Comprendre la philosophie des 3 modes d'exploitation (Équipe Complète, Solo Expert et futur Solo Light), leurs bénéfices respectifs, la matrice de comparaison et la procédure de bascule réversible.
relatedTabs:
  - settings_admin
  - machines
  - corrective
  - preventive
---

# 🧭 Guide Utilisateur : Modes d'Exploitation (`#settings_workspace_modes`)

> **Module :** Paramètres Système & Audit  
> **Emplacement :** *Paramètres ➔ Sécurité & Comptes ➔ Modes d'Exploitation & Profil d'Espace de Travail*  
> **Public cible :** Administrateurs, Responsables Maintenance, Ingénieurs Maintenance Autonomes.

---

## 1. Pourquoi 3 Modes d'Exploitation ?

Toutes les équipes de maintenance ne travaillent pas avec la même organisation :
- Une **grande usine** a besoin d'une séparation stricte entre techniciens, magasiniers, superviseurs et direction financière.
- Un **ingénieur ou technicien de maintenance autonome** qui gère seul son parc machines veut aller droit au but : enregistrer ses machines, suivre ses composants/pièces, exécuter ses préventifs et correctifs, piloter ses travaux d'atelier et demandes d'achat, puis sortir des statistiques fiables (`MTTR`, `MTBF`, heures de travail) — sans valider deux fois ses propres tâches ni gérer un inventaire comptable complet.

**CIOB GMAO Nexus** répond à ces réalités avec **un seul moteur industriel** et **3 profils d'exploitation**.

> **Garantie Zéro Perte :** Changer de mode ne supprime **jamais** vos données. Toutes vos machines, historiques, pièces, blueprints, budgets et comptes restent intégralement conservés dans la base locale (`SSOT`). Vous pouvez basculer librement entre **Équipe Complète** et **Solo Expert** à tout moment.

---

## 2. Les 3 Modes en Détail

### 1. Équipe Complète (`TEAM_FULL`) — *Actif par défaut*
- **Pour qui ?** Usines industrielles multi-équipes avec magasin PDR et direction technique/financière.
- **Ce qu'il offre :**
  - Tous les modules visibles simultanément (Finance & Budgets, Stock Magasin complet, Parc Machines 3-Tiers avec Familles/Modèles/Blueprints, Préventif, Correctif, Entrepôt, Utilisateurs & Rôles).
  - **Gouvernance Maker-Checker :** les interventions et demandes de sortie saisies par les techniciens passent par le *Centre de Validation* avant d'impacter le stock ou les coûts validés.
- **Avantage principal :** Contrôle interne rigoureux et séparation claire des responsabilités.

### 2. Solo Expert (`SOLO_EXPERT`) — *Actif & Basculable*
- **Pour qui ?** Ingénieur maintenance terrain ou chef d'atelier autonome qui pilote seul la GMAO (tout en pouvant coordonner des techniciens de terrain).
- **Ce qu'il offre :**
  - **Exécution directe (`SOLO_DIRECT`) :** en tant qu'administrateur unique, vous créez, exécutez et clôturez directement vos interventions correctives/préventives et sorties de pièces sans étape de double validation artificielle.
  - **Interface centrée terrain :** les pages *Finance*, *Inventaire Magasin complet* et *Blueprints Machine* sont masquées par défaut, tandis que les comptes de connexion multi-utilisateurs sont masqués dans `#utilisateurs` (qui reste visible en mode **Équipe Terrain & Techniciens**).
  - **Tout le cœur technique, le contrôle et les rapports restent actifs :** Parc Machines complet (**Familles ➔ Templates ➔ Machines Registered** dans le même ordre hiérarchique), Passeport 360° (avec **ajout direct de Composants / Parts / PDR sans Blueprint requis**), **Zones & Ateliers (`#zones`)**, **Équipe Terrain & Techniciens (`#utilisateurs` — annuaire, charge & transfert en 1 clic)**, **Équipements & Système Général (`#equipment`)**, Préventif & Compteurs, Correctif complet (`DI`, `BT`, `Live`, `Besoins d'achat`, `Atelier Mécanique BR/RECT`, `Clôture`, `Pareto`), Entrepôt Organes & Pièces (4 niveaux), Journal de retrait rapide (`Sortie Rapide`), **Centre de Validation (`#validation_center` — accessible en mode *Solo Direct* pour solder tout reliquat et accéder rapidement aux modules terrain)**, et **Rapports Vacation/Hebdo & Bilan Mensuel Technique (`#shift_weekly_report`, `#executive_report`)** allégés des coûts et ruptures magasin.
  - **Affichage à la carte :** 4 interrupteurs dédiés permettent de réafficher individuellement la Finance, le Stock Magasin, les Blueprints ou les Comptes & Accès Multi-Utilisateurs (`showTeamManagement`) si besoin.
- **Avantage principal :** Toute la puissance analytique et technique de CIOB GMAO Nexus, avec la rapidité d'un outil pensé pour un pilote unique sur le terrain.

### 3. Solo Light (`SOLO_LIGHT`) — *Bientôt disponible (Verrouillé)*
- **Statut actuel :** Visible dans les paramètres pour préparer la feuille de route, mais **volontairement verrouillé** tant que son ergonomie simplifiée n'est pas finalisée.
- **Vision :** Un futur mode ultra-simplifié destiné aux petits ateliers cherchant un carnet d'entretien minimaliste sans hiérarchies techniques avancées.

---

## 3. Tableau Comparatif Rapide

| Fonctionnalité | Équipe Complète (`TEAM_FULL`) | Solo Expert (`SOLO_EXPERT`) | Solo Light (`SOLO_LIGHT`) |
| :--- | :---: | :---: | :---: |
| **Disponibilité** | ✅ Actif (Défaut) | ✅ Actif (Basculable) | 🔒 En conception |
| **Validation croisée (`Maker-Checker`)** | Obligatoire | Exécution directe (`ADMIN`) | Non requise (prévu) |
| **Machines (`Familles ➔ Templates ➔ Machines`)** | ✅ Complet + Blueprints | ✅ Même hiérarchie (sans Blueprint) + BOM directe 360° + Tech optionnel | Simplifié (prévu) |
| **Entrepôt Organes & Parts (4 Niveaux)** | ✅ 7 écrans + Responsable + Coûts | ✅ Mêmes 7 écrans (sans Responsable ni coûts) | Optionnel (prévu) |
| **Zones, Équipe Terrain & Utilités (`#zones`, `#utilisateurs`, `#equipment`)** | ✅ Complets + Comptes RBAC + Coûts 12m | ✅ **Tous visibles** : Zones (heures d'arrêt), Équipe Terrain (charge + transfert 1 clic, sans multi-comptes) & Utilités (sans coûts, Tech optionnel) | Simplifié (prévu) |
| **Correctif (`DI / BT / Live / Atelier / Besoins`)** | ✅ Complet (Maker-Checker + Coûts ISO) | ✅ Complet (`SOLO_DIRECT`, Express Stock sans blocage `0`, `Fast-Track`, édition technicien à la clôture, coûts masqués, MTTR/Shift tous techniciens) | Simplifié (prévu) |
| **Préventif & Compteurs** | ✅ Complet | ✅ Complet (Exécution directe) | Simplifié (prévu) |
| **Catalogue & Sortie Rapide PDR (`Groupes`, `Types`, `Désignations`, `Sortie`)** | ✅ 5 flux + Soldes + Maker-Checker + Liaison `BT`/`PM` | ✅ **Autonome sur Groupes/Types/Désignations** + **Sortie/Entrée Interne** sans soldes ni achats + **Liaison directe `BT` Correctif & `PM`** + Bon Atelier | Simplifié (prévu) |
| **Centre de Validation (`#validation_center`)** | ✅ Obligatoire (`Maker-Checker` + réservations stock) | ✅ **Accessible (`ADMIN` — Mode Solo Direct)** sans soldes ni réservations virtuelles | Masqué |
| **Rapports Vacation/Hebdo & Mensuel (`#shift_weekly_report`, `#executive_report`)** | ✅ Complets (Fiabilité, `B3`, Coûts `C1`, Ruptures `C3`, Excel 5/6 feuilles) | ✅ **Mode Technique** (`MTTR/MTBF/OEE`, `B3`, `Downtime` `M vs M-1`, quantités PDR sans prix ni ruptures, Excel 4/5 feuilles) | Simplifiés (prévu) |
| **Inventaire Magasin (`Stock`, `PO`) & Finance (`#finance`)** | ✅ Visibles | Masqués par défaut (réactivables en 1 clic) | Masqués |
| **Sécurité `LOTO` & Journal d'Audit** | ✅ Toujours actifs | ✅ Toujours actifs (`executionMode: SOLO_DIRECT`) | ✅ Toujours actifs |

---

## 4. Comment Changer de Mode en Toute Sécurité ?

1. Connectez-vous avec votre compte **Administrateur** (`@admin`).
2. Ouvrez **Paramètres ➔ Sécurité & Comptes**.
3. Repérez la carte **Modes d'Exploitation & Profil d'Espace de Travail**.
4. Cliquez sur **Activer Solo Expert** (ou **Activer Équipe Complète** pour revenir au mode initial).
5. Un badge discret **SOLO EXPERT** apparaît alors dans la barre supérieure pour vous rappeler le mode actif ; cliquez dessus à tout moment pour revenir rapidement au réglage.
6. Si vous souhaitez conserver un module habituellement masqué (par exemple les *Blueprints*, *Stock Articles* ou *Comptes Multi-Utilisateurs*), cochez simplement son interrupteur dans **Projection Modulaire de la Navigation**.

---

## 5. Mode d'Emploi Pas-à-Pas en `SOLO_EXPERT` (Parc Machines, Entrepôt & Zones/Équipements)

Voici l'ordre logique recommandé pour exploiter toute la puissance technique du mode **Solo Expert** dès le premier jour :

1. **Structurer vos Zones, votre Équipe Terrain et vos Utilités (`#zones` ➔ `#utilisateurs` ➔ `#equipment`) :**
   - Créez vos **Zones & Ateliers** (`#zones`) : le Cockpit suit les zones critiques, les zones sans technicien et les **heures d'arrêt 12m** (sans bruit financier).
   - Référencez vos intervenants dans **Équipe Terrain & Techniciens (`#utilisateurs`)** : vous pilotez leurs fiches, leur charge réelle (`Surchargés`) et le **Transfert de Charge en 1 clic (`⇄`)** sans avoir à gérer de mots de passe ni de comptes multi-utilisateurs.
   - Enregistrez vos compresseurs, chaudières, groupes électrogènes et organes HSE dans **Équipements & Système Général (`#equipment`)** avec Cockpit Utilités, **Pilotage Rapide** et Passeport 360° (le Technicien reste optionnel et les montants financiers sont masqués).
2. **Structurer votre Parc Machines (`#families` ➔ `#templates` ➔ `#machines`) :**
   - Créez vos **Familles** (`FAM-01`), puis vos **Modèles / Templates** (`TPL-RCF100`), puis enregistrez vos **Machines Physiques** (`RCF100-01`).
   - Les champs *Blueprint* et *Coût d'arrêt horaire* sont masqués automatiquement ; le **Technicien** reste optionnel si vous souhaitez assigner vos intervenants terrain.
   - Ouvrez le **Passeport 360°** d'une machine ➔ onglet **Organes & BOM** pour attacher directement ses `Components`, `Parts` et `PDR` sans avoir à créer de Blueprint.
3. **Construire votre Entrepôt Technique (`#comp_groups`..`#comp_templates`, `#part_groups`..`#part_designations`, `#entrepot`) :**
   - Conservez exactement la même **double hiérarchie à 4 niveaux** qu'en mode Équipe Complète :
     - **Components :** `Groupes Organes ➔ Familles Organes ➔ Modèles Organes ➔ Entrepôt`
     - **Parts :** `Groupes Parts ➔ Types Parts ➔ Désignations Parts ➔ Entrepôt`
   - Dans **Entrepôt (`#entrepot`)**, la colonne *Responsable* et les montants financiers sont masqués ; la **Santé Technique `/100`** et l'archivage sécurisé restent pleinement actifs.
4. **Structurer votre Catalogue PDR & Enregistrer vos Retraits Atelier (`#pdr_groups` ➔ `#types` ➔ `#designations` ➔ `#sortie`) :**
   - Créez vos **Groupes PDR**, **Types PDR** et **Désignations** en toute autonomie, sans aucun champ de solde ou d'inventaire initial.
   - Depuis **`#designations`** (bouton **Sortie Rapide**) ou directement depuis **`#sortie`**, enregistrez vos **Sorties Internes** vers vos machines (`Corrective`, `Préventive`, `Amélioration`, `Usage`) et vos **Entrées Internes (Retours)** — même à solde `0`, sans blocage magasin.
   - **Liaison directe Correctif & Préventif :** lors d'une sortie **`CORRECTIVE`**, sélectionnez **`+ Créer et lier automatiquement un nouveau BT Correctif (EN_COURS)`** (ou un BT ouvert existant) pour enregistrer instantanément votre dépannage avec garantie **zéro double déduction** ; lors d'une sortie **`PREVENTIVE`**, liez directement la gamme préventive concernée. Le journal affiche uniquement vos quantités (`−N` / `+N`) et imprime un **`BON DE SORTIE ATELIER (PDR)`**.
5. **Exécuter vos Interventions Correctives & Préventives en Direct (`#corrective_di`, `#corrective_bt`, `#corrective_live`, `#preventive`) :**
   - Convertissez une `DI` en **`Créer BT & Démarrer Live ⚡`**, utilisez **Express Stock** & **Fast-Track**, assignez ou corrigez le technicien exécutant à la clôture, suivez le **`MTTR` et la charge de vacation de tous vos techniciens actifs** dans `#corrective_analyse`, et conservez intacts les garde-fous **`LOTO`**, **Atelier Mécanique (`BR / RECT`)** et **Rapport Technique `RCA`**.
6. **Contrôler & Exporter vos Bilans Techniques (`#validation_center`, `#shift_weekly_report`, `#executive_report`) :**
   - Utilisez le **Centre de Validation (`#validation_center`)** en *Mode Solo Direct* si d'anciens dossiers en attente nécessitent clôture ou pour basculer rapidement vers *Correctif / Préventif / Sortie Rapide*.
   - Générez vos comptes-rendus hebdomadaires (`#shift_weekly_report`) et votre **Bilan Mensuel Technique (`#executive_report`)** centrés sur la fiabilité (`MTTR`, `MTBF`, `Disponibilité %`, heures d'arrêt `M vs M-1`), la conformité préventive `B3` et les quantités PDR retirées — avec exports Excel techniques (`GMAO_Journal_Technique_*.xlsx` et `GMAO_Bilan_Mensuel_Technique_*.xlsx`) sans bruit financier ni alertes d'achat.
