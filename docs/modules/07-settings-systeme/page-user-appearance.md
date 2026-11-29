---
id: page-user-appearance
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: page
audience: user
tabId: appearance
title: Apparence, Barre Supérieure, Capsule d'Onglets & Barre Latérale
subtitle: Personnalisation locale de la barre supérieure, des modes de capsule d'onglets (Intégrée / Flottante Haut / Flottante Bas), du menu latéral et de la protection d'interface
summary: Guide d'utilisation complet de l'écran Apparence & Ergonomie. Décrit le mode appareil (Auto / Desktop / Mobile), les 3 modes de la capsule d'onglets, l'adaptation de la barre supérieure en TEAM_FULL et SOLO_EXPERT, la barre latérale sans doublons et les réglages enregistrés localement par poste.
relatedTabs:
  - settings
  - settings_workspace_modes
  - settings_performance
---

# 🎨 Guide Utilisateur : Apparence, Barre Supérieure & Navigation (`#appearance`)

> **Module :** Paramètres Système & Audit  
> **Composant source :** `src/presentation/components/settings/AppearanceLayoutSelector.tsx`  
> **Clés SSOT locales :** `STORAGE_KEYS.DEVICE_MODE`, `SIDEBAR_STYLE`, `SIDEBAR_BEHAVIOR`, `SIDEBAR_THEME`, `DESKTOP_SIDEBAR_COLLAPSED`, `TABS_CAPSULE_MODE`, `THEME`, `DENSITY`, `ACCENT_COLOR`, `ANIMATIONS`, `HEADER_CLOCK`.

---

## 1. Personnalisation Locale par Poste

Les réglages d'**Apparence** s'appliquent immédiatement sur le poste de travail courant (et persistent après rechargement `F5`) sans jamais modifier les données métier de l'usine ni la base partagée LAN :

1. **Mode d'affichage & Cible de l'appareil (`DEVICE_MODE`) :**
   - **Auto :** adapte automatiquement l'interface entre bureau et mobile/tablette selon la largeur d'écran.
   - **Poste Bureau (`desktop`) :** force le shell complet avec barre latérale et tableaux larges.
   - **Compagnon (`mobile`) :** force l'ergonomie tactile simplifiée de terrain.
2. **Disposition & Style de la barre latérale (`SIDEBAR_STYLE` / `SIDEBAR_BEHAVIOR` / `SIDEBAR_THEME`) :**
   - **Menu Flottant (`floating`) :** bulle d'accès rétractable sur le bord gauche + barre supérieure en forme de capsule flottante. Choisissez entre **Décalage (`push`)** ou **Superposition (`overlay`)**.
   - **Barre Fixe (`standard`) :** barre latérale ancrée à gauche (`270px`, repliable à la demande) + en-tête continu. Sur ordinateur (`>= 1024px`), les outils déjà présents dans la barre supérieure (Export Excel, Import Type A, installation PWA et badge `SOLO`) ne sont pas répétés dans la barre latérale afin de garder un espace épuré.
   - **Thème Clair / Sombre (`THEME` / `SIDEBAR_THEME`) :** applique le contraste sombre uniquement à la barre latérale tout en préservant la lisibilité **Light UI Excel** des grilles et formulaires.
3. **Capsule de navigation des onglets (`TABS_CAPSULE_MODE`) :**
   - **Intégrée (`inline`) :** affiche les sous-onglets du module actif directement au centre de la barre supérieure, avec décongestion automatique des boutons latéraux afin que la capsule reste toujours visible en **Équipe Complète (`TEAM_FULL`)** comme en **Solo Expert (`SOLO_EXPERT`)**.
   - **Flottante Haut (`floating_top`) :** détache la capsule des sous-onglets sous la barre supérieure sous forme d'une capsule verre flottante qui reste ancrée lors du défilement, libérant toute la largeur de la barre supérieure.
   - **Flottante Bas (`floating_bottom`) :** place la capsule flottante en bas au centre de l'écran (accès rapide à la souris ou au pouce) avec une marge basse automatique pour ne jamais masquer le bas des tableaux.
   - **Bascule directe Haut ⇄ Bas :** en mode flottant, un bouton dédié sur le côté droit de la capsule permet d'inverser instantanément sa position entre **Haut** et **Bas**, ou de la **réintégrer** dans la barre supérieure en un clic.
4. **Densité des tableaux & Couleur d'accent (`DENSITY` / `ACCENT_COLOR`) :**
   - Ajuste l'espacement vertical des grilles de données (**Confortable** / **Compacte**) et la couleur dominante (**Vert Usine**, **Bleu**, **Indigo**, **Ardoise**).
5. **Options de barre supérieure & fluidité (`HEADER_CLOCK` / `ANIMATIONS`) :**
   - Active ou masque l'horloge industrielle temps réel dans la barre supérieure et permet de réduire les animations sur les postes d'atelier anciens.

---

## 2. Adaptation Intelligente de la Barre Supérieure (`TEAM_FULL` vs `SOLO_EXPERT` & Rôles)

- **En mode `SOLO_EXPERT` :** la barre supérieure masque automatiquement la cloche et le compteur de validation *Maker-Checker* (inutiles en exécution directe `SOLO_DIRECT`), compresse intelligemment les libellés secondaires et affiche l'indicateur cliquable **`SOLO` / `SOLO EXPERT`** (qui ouvre directement *Paramètres > Sécurité & Comptes*).
- **Selon le rôle connecté (`RBAC`) :** les boutons *Export*, *Import Type A*, *Lien Excel*, *Sync Serveur* et *Centre de Validation* ne s'affichent que pour les profils autorisés.
- **Accès rapide depuis le menu compte :** le menu utilisateur en haut à droite donne accès en un clic à **Paramètres & Sécurité**, **Apparence & Ergonomie**, **Raccourcis clavier (`F1`)** et au **Verrouillage d'écran instantané**.

---

## 3. Confort & Sécurité de l'Interface

- **Protection anti-sélection et anti-copie aléatoire :** pour éviter les sélections involontaires et les copies non maîtrisées dans les champs d'atelier, la sélection au double-clic et les raccourcis `Ctrl/Cmd+C`, `Ctrl/Cmd+X` et `Ctrl/Cmd+A` sont bloqués globalement, tandis que la saisie normale, le collage (`Ctrl+V`) et les **boutons de copie explicites** dédiés (codes machines, références PDR, paramètres) restent 100 % fonctionnels.
- **Identité logique (Cerveau Électronique) :** les guides contextuels de prise en main affichent l'icône **Cerveau à Circuit Électronique** (identique à l'écran d'accueil), reflétant la logique déterministe industrielle du logiciel.

---

## 4. Aperçu en Direct & Réinitialisation

- La maquette intégrée **« Aperçu en direct de l'espace de travail »** reflète instantanément le style de barre latérale, le thème, la densité, l'horloge et la position exacte de la **capsule d'onglets** (**Intégrée**, **Flottante Haut** ou **Flottante Bas**).
- Le bouton **« Valeurs d'usine »** rétablit en un clic le profil standard **Light UI Excel** (Menu Flottant, Décalage `push`, Capsule Intégrée, Densité Confortable, Vert Usine).
