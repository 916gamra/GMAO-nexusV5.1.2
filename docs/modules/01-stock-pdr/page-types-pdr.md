---
id: page-types-pdr
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: page
audience: user
tabId: types
title: Référentiel des Types PDR (Niveau 2)
subtitle: Familles techniques rattachées aux Groupes PDR — Niveau 2 de la hiérarchie (TEAM_FULL & SOLO_EXPERT)
summary: Guide d'utilisation du référentiel des Types PDR (TYP-XX, Niveau 2) en mode TEAM_FULL et SOLO_EXPERT, rattachés aux Groupes PDR avec filtre Non classé (UNCLASSIFIED) et navigation croisée.
relatedTabs:
  - pdr_groups
  - designations
  - sortie
  - stock
---

# Référentiel des Types PDR (`Classification Niveau 2 — #types`)

## 1. Rôle de cet Écran (`Hiérarchie Groupe ➔ Type ➔ Désignation/SKU`)

L'écran **Types PDR (`TypeView.tsx`)** représente le **deuxième niveau de classement** du catalogue des pièces de rechange, directement rattaché à un **Groupe PDR parent (`id_group`)** :
- Sous **`GRP-PDR-01` (Roulements & Paliers) :** `TYP-01` Roulements rigides à billes, `TYP-02` Roulements à rouleaux coniques, `TYP-03` Paliers auto-aligneurs.
- Sous **`GRP-PDR-02` (Transmission & Courroies) :** `TYP-04` Courroies trapézoïdales, `TYP-05` Chaînes à rouleaux, `TYP-06` Accouplements élastiques.
- Sous **`GRP-PDR-04` (Électrotechnique & Automatisme) :** `TYP-10` Contacteurs & Relais, `TYP-11` Disjoncteurs & Fusibles, `TYP-12` Capteurs inductifs & cellules.

---

## 2. Fonctionnalités Clés de l'Écran

### A. Rattachement au Groupe Parent (`id_group`) & Filtre `Non classé`
- Lors d'une création (**« + Nouveau Type »**), l'identifiant **`TYP-XX`** est attribué automatiquement et rattaché au **Groupe PDR parent** (`id_group`).
- Le filtre **Groupe PDR** prend en charge l'option canonique **`Non classé` (`UNCLASSIFIED`)** pour isoler immédiatement tout type sans groupe parent, et un bouton **`Groupes PDR`** dans l'en-tête permet d'accéder directement à `#pdr_groups`.

### B. Compteurs Croisés & Navigation Directe
- **Badge du Groupe PDR parent :** Identifie le domaine technologique.
- **Nombre de Désignations rattachées :** Un clic ouvre **`Désignations PDR` (`#designations`)** pré-filtré sur ce type.
- **Ajout rapide (`+`) :** Crée une nouvelle **Désignation PDR** déjà pré-rattachée à ce type sans quitter l'écran.

---

## 3. Comportement en `TEAM_FULL` vs `SOLO_EXPERT`

| Élément d'Interface | Mode `TEAM_FULL` | Mode `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Gestion autonome des Types (`TYP-XX`) & Groupes** | ✅ Complet | ✅ **100 % actif** pour organiser le catalogue PDR de l'atelier |
| **Filtre `Non classé` (`UNCLASSIFIED`) & Bouton `Groupes PDR`** | ✅ Actifs | ✅ Actifs |
| **Compteur `ARTICLES EN STOCK` & Lien `#stock`** | ✅ Affichés avec santé de stock | **Masqués automatiquement** (`hideStockBalances`) afin de rester concentré sur la nomenclature technique |

---

## 4. Règles de Gouvernance & Sécurité des Données

- **Cohérence `Groupe ➔ Type` :** Modifier le `id_group` d'un Type PDR propage proprement le nouveau groupe aux articles rattachés (`item.id_group === type.id_group`).
- **Protection Anti-Orphelins :** Un Type PDR contenant déjà des désignations ou articles est protégé contre la suppression destructive (`canDeactivateOrDeletePdrType`).
