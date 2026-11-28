---
id: page-designations-pdr
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: page
audience: user
tabId: designations
title: Référentiel des Désignations PDR (Niveau 3)
subtitle: Références normalisées d'articles, préfixes intelligents et accès direct à la Sortie Rapide (TEAM_FULL & SOLO_EXPERT)
summary: Guide d'utilisation du référentiel des Désignations PDR (Niveau 3 de la hiérarchie Groupes ➔ Types ➔ Désignations/SKU) en mode TEAM_FULL et SOLO_EXPERT, avec préfixes intelligents, masquage des soldes en Solo Expert et bouton direct Sortie Rapide.
relatedTabs:
  - pdr_groups
  - types
  - sortie
  - stock
---

# Référentiel des Désignations PDR (`Classification Niveau 3 — #designations`)

## 1. Rôle de cet Écran (`Hiérarchie Groupe ➔ Type ➔ Désignation / SKU`)

L'écran **Désignations PDR (`DesignationView.tsx`)** constitue le **troisième niveau opérationnel** du catalogue PDR, directement rattaché à un **Type PDR (Niveau 2)** lui-même classé sous un **Groupe PDR (Niveau 1)** :

- **Groupe PDR (Niveau 1) :** `GRP-PDR-01 — Roulements & Paliers`
  - **Type PDR (Niveau 2) :** `TYP-01 — Roulements Rigides à Billes`
    - **Désignation / Référence (Niveau 3) :** `ROUL001 — Roulement 6205-2RS`, `ROUL002 — Roulement 6308-2Z`...

---

## 2. Fonctionnalités Clés de l'Écran

### A. Préfixe Intelligent Automatique
- Lors de la création d'une **Désignation PDR**, le système génère automatiquement un code normalisé basé sur le Type PDR parent suivi d'un compteur séquentiel (ex. `ROUL001`, `COUR002`, `ELEC004`).

### B. Accès Direct à la Sortie Rapide (`Sortie Rapide`)
- Chaque ligne de désignation dispose d'un bouton direct **Sortie Rapide** (`onNavigateToQuickSortie`) qui bascule instantanément vers **`Sortie & Entrée Rapide` (`#sortie`)** avec la référence et la désignation déjà pré-remplies pour un prélèvement machine en quelques secondes.

---

## 3. Comportement en `TEAM_FULL` vs `SOLO_EXPERT`

| Élément d'Interface | Mode `TEAM_FULL` | Mode `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Création / Modification / Recherche de Désignations** | ✅ Complet | ✅ **100 % autonome** par l'expert maintenance |
| **Colonnes `STOCK ACTUEL` & `ÉTAT` (`OK / ALERTE / RUPTURE`)** | ✅ Affichées + tri & export Excel stock | **Masquées automatiquement** (`hideStockBalances`) |
| **Champs `Stock Initial` & `Seuil` dans la modale** | ✅ Éditables | **Masqués** (les valeurs déjà stockées en base sont **intégralement préservées** lors d'une modification) |
| **Bouton direct vers `#stock`** | ✅ Affiché | Masqué (remplacé au premier plan par le bouton **`Sortie Rapide`**) |
| **Bouton `Sortie Rapide` (`#sortie`)** | ✅ Actif | ✅ **Action principale** pour prélever la pièce sur une machine (`Corrective` / `Préventive`) |

---

## 4. Bonnes Pratiques d'Organisation

- Utilisez des désignations claires et normalisées (ex. `Roulement 6205-2RS SKF`, `Courroie XPA 1250`, `Joint Spi 40x62x10`) afin que la recherche au guichet **`Sortie & Entrée Rapide`** et le raccordement aux **BT Correctifs** soient instantanés.
- En **`SOLO_EXPERT`**, vous pouvez enregistrer vos nouvelles pièces à la volée dans `#designations` puis cliquer immédiatement sur **Sortie Rapide** pour les imputer sur une machine sans jamais saisir d'inventaire initial.
