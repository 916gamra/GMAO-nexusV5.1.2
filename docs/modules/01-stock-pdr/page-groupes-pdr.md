---
id: page-groupes-pdr
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: page
audience: user
tabId: pdr_groups
title: Référentiel des Groupes PDR (Niveau 1)
subtitle: Classification technologique supérieure du catalogue de pièces de rechange (TEAM_FULL & SOLO_EXPERT)
summary: Guide d'utilisation de l'écran Groupes PDR (PdrGroupView.tsx — #pdr_groups), Niveau 1 de la hiérarchie Group ➔ Type ➔ Désignation/SKU en mode TEAM_FULL et SOLO_EXPERT, avec domaine technique, politique REPLACING et désactivation sécurisée.
relatedTabs:
  - types
  - designations
  - sortie
  - stock
---

# Référentiel des Groupes PDR (`Niveau 1 — #pdr_groups`)

## 1. Rôle & Philosophie Industrielle (`Groupes PDR` vs `Groupes Composants` vs `Groupes Parts`)

L'écran **Groupes PDR** (`PdrGroupView.tsx`) constitue le **premier niveau de classement** du catalogue des **Pièces de Rechange consommables (`PDR`)** (`STORAGE_KEYS.PDR_GROUPS = 'gmao_pdr_groups_v1'`). Il est **pleinement actif aussi bien en mode `TEAM_FULL` qu'en mode `SOLO_EXPERT`** afin que l'expert maintenance puisse structurer librement ses propres familles de pièces.

Dans **CIOB GMAO Nexus v5.1.2**, les trois familles de groupes sont **strictement indépendantes** (trois bases SSOT distinctes) :

| Référentiel de Groupe | Clé SSOT | Ce qu'il classe | Politique & Flux Naturels |
| :--- | :--- | :--- | :--- |
| **1. `Groupes PDR`** (`#pdr_groups`) | `gmao_pdr_groups_v1` | **Consommables & Pièces fongibles** (roulements standard, courroies, joints, filtres, contacteurs, huiles). | **`REPLACING`** — Remplacement par sortie atelier/magasin (`Sortie Interne`) et suivi quantitatif. |
| **2. `Groupes Composants`** (`#comp_groups`) | `gmao_comp_groups_v2` | **Organes complets rotatifs & sous-ensembles réparables** (moteurs électriques, réducteurs, pompes, variateurs). | **`REPAIRABLE` / `REPLACING`** — Suivis individuellement par état de cycle de vie et indice `BER`. |
| **3. `Groupes Parts`** (`#part_groups`) | `gmao_part_groups_v1` | **Pièces mécaniques d'atelier & organes structurels** (arbres usinés, flasques, engrenages, vérins, brides). | **`REPAIRABLE` / `MODIFYING` / `REPLACING`** — Usinage / rectification à l'Atelier Mécanique (`BR / RECT`). |

---

## 2. Structure d'un Groupe PDR

Chaque groupe PDR structure un domaine technologique :
1. **Identifiant Canonique (`id` / `id_group`) :** Clé normalisée (ex. `GRP-ROUL`, `GRP-ETAN`, `GRP-TRAN`, `GRP-HYDR`, `GRP-ELEC`, `GRP-FIXA`, `GRP-DIV`).
2. **Code Mnémonique (`code`) :** Code court affiché dans les badges de `TypeView`, `DesignationView` et `StockView`.
3. **Domaine Technique (`domaine_technique` — P3) :** Spécialité métier (`MECANIQUE`, `ELECTRIQUE`, `HYDRAULIQUE`, `PNEUMATIQUE`, `AUTOMATISME`, `LUBRIFIANTS`, `CONSOMMABLES`) héritée automatiquement par les Types et Articles rattachés.
4. **Politique par Défaut (`default_policy_tags`) :** Verrouillée sur **`REPLACING`** afin qu'aucun consommable PDR ne soit routé par erreur vers l'atelier d'usinage.
5. **Ordre de Tri (`sort_order`) & Statut (`is_active`) :** Contrôle l'ordre des listes déroulantes et permet la désactivation sans perte d'historique.

---

## 3. Comportement en `TEAM_FULL` vs `SOLO_EXPERT`

| Élément d'Interface | Mode `TEAM_FULL` | Mode `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Création / Édition / Désactivation de Groupes** | ✅ Complet (rôles autorisés) | ✅ **100 % autonome** par l'expert (`@admin`) |
| **Compteur & Lien vers `Types PDR` (`#types`)** | ✅ Affiché (clic filtre `#types`) | ✅ Affiché (clic filtre `#types`) |
| **Colonne, Tri & Export `ARTICLES STOCK (SKU)`** | ✅ Affichés + lien vers `#stock` | **Masqués automatiquement** (`hideStockBalances`) pour ne jamais exposer les soldes magasin |

---

## 4. Désactivation Sécurisée (`Safe Archive vs Hard Delete`)

La suppression d'un groupe PDR est protégée par `safeDeleteOrDeactivatePdrGroup` (`src/domain/stock/pdrHierarchyService.ts`) :
- **Groupe vide (`0` type et `0` article rattaché) :** Suppression définitive autorisée (`DELETED`).
- **Groupe contenant des types ou des articles :** La suppression physique est bloquée et remplacée automatiquement par une **désactivation sécurisée (`is_active: false`)**, préservant l'intégralité des classifications historiques.
