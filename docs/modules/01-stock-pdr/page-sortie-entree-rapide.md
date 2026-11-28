---
id: page-sortie-entree-rapide
groupId: 01-stock-pdr
groupTitle: Stock PDR, Mouvements & Commandes (PO)
docType: page
audience: user
tabId: sortie
title: Sortie & Entrée Rapide (Guichet Magasin & Atelier)
subtitle: Saisie des 5 flux magasin (TEAM_FULL), formulaires internes & liaison directe Correctif/Préventif (SOLO_EXPERT), Demandes Terrain et Journal des Mouvements
summary: Guide opérationnel complet en mode TEAM_FULL et SOLO_EXPERT pour enregistrer les prélèvements machines, les retours atelier, lier directement un retrait à un BT Correctif ou une tâche Préventive, suivre le journal des mouvements et imprimer les bons officiels.
relatedTabs:
  - stock
  - pdr_groups
  - types
  - designations
  - corrective_bt
  - preventive
  - validation_center
---

# Sortie & Entrée Rapide (`Guichet Magasin & Retraits Atelier PDR`)

## 1. Rôle de cet Écran (`TEAM_FULL` vs `SOLO_EXPERT`)

L'écran **Sortie & Entrée Rapide (`#sortie`)** est le point central de traçabilité des pièces de rechange (**PDR**) utilisées dans l'usine. Il s'adapte automatiquement au profil d'exploitation actif :

- **En mode `TEAM_FULL` (Équipe Complète) :** Guichet magasin complet gérant les **5 flux de stock**, le contrôle anti-déficit, les **Demandes de Sortie Terrain (`Maker-Checker`)**, les **Commandes & Livraisons**, les **Bons de Sortie Externes (`Réparation / Bobinage`)** et les équations de solde (`Stock Avant → Stock Après`).
- **En mode `SOLO_EXPERT` (Expert Maintenance Autonome) :** Guichet atelier épuré centré sur les **formulaires internes de l'entreprise** — l'expert enregistre ses sorties vers les machines (`Corrective`, `Préventive`, `Amélioration`, `Usage`) et ses retours atelier (`Entrée Interne`), consulte l'historique complet des quantités prélevées et **lie directement un prélèvement à un Bon de Travail Correctif ou une tâche Préventive**, sans avoir à gérer les soldes d'étagère, les inventaires ou les achats fournisseurs.

---

## 2. Modes d'Affichage (Barre Supérieure)

Selon votre poste de travail (PC magasin ou tablette en atelier), vous disposez de 3 vues commutables en 1 clic :
- **Vue Scindée (`Split View`) :** Formulaire de saisie à gauche et journal des mouvements en direct à droite.
- **Vue Plein Écran (`Journal`) :** Déploie toute la largeur pour filtrer, qualifier et exporter l'historique complet.
- **Mode Assistant (`Wizard Pas-à-Pas`) :** Guide la saisie étape par étape jusqu'à la validation du bon.

---

## 3. Les Flux Opérationnels

### A. Les 5 Flux Complets (`TEAM_FULL`)

| Flux | Effet sur le Stock | Usage Industriel | Disponible en `SOLO_EXPERT` ? |
| :--- | :---: | :--- | :---: |
| **1. `Sortie Interne`** | **$-$ Diminue** | Prélèvement de pièces vers une machine ou une zone selon 5 motifs : **`CORRECTIVE`**, **`PREVENTIVE`**, **`AMELIORATIVE`**, **`USAGE`** et **`INVENTAIRE`** (écart/rebut). | ✅ **Oui** (`CORRECTIVE`, `PREVENTIVE`, `AMELIORATIVE`, `USAGE` uniquement — `INVENTAIRE` masqué). |
| **2. `Entrée Interne`** | **$+$ Augmente** | Retour en magasin/atelier d'une pièce non utilisée ou réintégrée après démontage (`RETOUR`). | ✅ **Oui** (traçabilité des retours internes). |
| **3. `Bon de Sortie` / `Sortie Externe`** | **$-$ / Statut Externe** | Envoi d'un organe (moteur, pompe, variateur) vers un prestataire externe (bobinage, révision) avec date de retour prévue. | Masqué par défaut (flux externe magasin). |
| **4. `Entrée Externe`** | **$+$ Augmente** | Réception d'un arrivage fournisseur (`REAPPRO`) ou retour de réparation externe soldant le bon correspondant. | Masqué par défaut (flux achats/fournisseurs). |
| **5. `COMMANDE`** | **Suivi En Attente** | Enregistrement d'une commande en attente de livraison, convertible en `Entrée Externe` en 1 clic à réception. | Masqué par défaut (flux achats). |

---

## 4. Liaison Directe avec la Maintenance Corrective (`BT`) et Préventive (`PM`)

Lors d'une **`Sortie Interne`** (en `SOLO_EXPERT` comme en `TEAM_FULL`), vous pouvez rattacher instantanément le prélèvement à son intervention :

### A. Liaison Directe Correctif (`Action = CORRECTIVE`)
Dans le champ **« Lier directement au Correctif (BT) »** :
1. **`+ Créer et lier automatiquement un nouveau BT Correctif (EN_COURS)` :**
   - Dès la validation du bon de sortie, le système crée automatiquement un **Bon de Travail `BT-YYYY-NNN`** au statut **`EN_COURS`** sur la machine sélectionnée, y inscrit les pièces prélevées et trace l'événement **`BT_CREATED_FROM_SORTIE`** dans `AUDIT_EVENTS`.
2. **Sélectionner un BT ouvert existant :**
   - Les pièces prélevées s'ajoutent au BT choisi (audit **`SORTIE_LINKED_TO_BT`**).
3. **Garantie Zéro Double Déduction :**
   - Chaque mouvement reçoit l'identifiant `source_bt_id` et le BT est marqué **`ALREADY_DEDUCTED_BY_STORE`**. À la clôture du BT, même après plusieurs bons de sortie successifs, les pièces déjà sorties ne sont **jamais déduites une seconde fois**.

### B. Liaison Directe Préventif (`Action = PREVENTIVE`)
- Sélectionnez la **Tâche Préventive active** concernée dans la liste **« Lier à une Tâche Préventive »** (priorisée sur la machine choisie) : la sortie enregistre `source_pm_task_id` et le libellé de la gamme, et pré-remplit le N° OT.

### C. Boucle Fermée BOM Machine (`Tier 2`)
- Toute sortie interne destinée à une machine active synchronise automatiquement son **registre BOM physique (`machineElementsLedger`)** (date d'installation, remise à zéro des heures d'usure et compteur de remplacements).

---

## 5. Circuit `TEAM_FULL` (`Maker-Checker`) vs Expérience `SOLO_EXPERT` (`SOLO_DIRECT`)

| Fonctionnalité | Mode `TEAM_FULL` (Équipe Complète) | Mode `SOLO_EXPERT` (Expert Autonome) |
| :--- | :--- | :--- |
| **Qui saisit ?** | Le **Technicien** crée une **Demande de Sortie Terrain** (`PENDING_VALIDATION`, stock réservé). Le **Magasinier / Responsable** sert et valide (`APPROVED`), ou saisit directement sur poste magasin. | L'Expert (`@admin`) enregistre directement ses sorties/retours internes (**`SOLO_DIRECT`**) sans file d'attente `Validation Terrain`. |
| **Contrôle de Stock & Stock `0`** | **Blocage strict anti-stock négatif** + vérification du stock net réservé (`Maker-Checker`). | **Zéro blocage de déficit :** l'expert peut retirer une pièce vers une machine même si son solde magasin est à `0` (il ne gère pas les quantités en rayon). |
| **Affichage du Journal (`MouvementsJournalTable`)** | Affiche la quantité (`−3 pcs`) **et** l'équation de stock (`10 → 7`). | Affiche strictement la **quantité mouvementée (`−3 pcs`)** et le contexte (Machine, Zone, Action, BT/PM) ; **masque** `Stock Avant → Stock Après`. |
| **Bon Imprimable (`MovementVoucherModal`)** | Titre **`BON DE SORTIE DE STOCK (PDR)`** avec bloc **Équation Stock**. | Titre **`BON DE SORTIE ATELIER (PDR)`** / **`BON DE RÉINTÉGRATION ATELIER`** sans bloc **Équation Stock**. |
| **Sous-onglets Externes & Achats** | `Validation Terrain`, `Commandes & Livraisons`, `Réparation Externe` tous actifs. | `Validation Terrain` et `Commandes & Livraisons` masqués automatiquement pour un poste atelier sans bruit administratif. |

---

## 6. Sécurité & Hygiène Opérationnelle

- **Machines Archivées Exclues :** Seules les machines **actives** (`filterActiveMachines`) sont proposées dans les listes de destination.
- **Qualification des Anciennes Histoires :** Les mouvements anciens marqués `INCONNU` peuvent être requalifiés en 1 clic directement depuis le journal.
- **Zéro Perte lors du Changement de Mode :** Tous les mouvements enregistrés en `SOLO_EXPERT` restent 100 % valides et exploitables si l'usine bascule ultérieurement en `TEAM_FULL`.
