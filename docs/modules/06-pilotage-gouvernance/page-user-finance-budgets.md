---
id: page-user-finance-budgets
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: finance
title: Coûts, Budgets & TCO Machine
subtitle: Suivi budgétaire annuel/mensuel/trimestriel, ventilation quadripartite des coûts et coût total de possession (TCO / BER)
summary: Guide d'utilisation du module Coûts, Budgets & TCO en mode Équipe Complète (TEAM_FULL) et comportement optionnel en mode Solo Expert (SOLO_EXPERT). Couvre le paramétrage du budget en base MAD, l'affichage multi-devises ISO 4217, les 4 postes de coûts et l'indicateur BER.
relatedTabs:
  - dashboard
  - executive_report
  - validation_center
  - settings_currency
---

# 💰 Guide Utilisateur : Coûts, Budgets & TCO (`#finance`)

> **Module :** Pilotage, Finance & Gouvernance  
> **Identifiant d'accès :** `#finance`  
> **Public cible :** Responsables Maintenance, Contrôleurs de Gestion Industriels, Directeurs Financiers (`TEAM_FULL` — optionnel en `SOLO_EXPERT`).

---

## 1. Rôle du Module Financier & Comportement par Mode

L'écran **Coûts & Budgets** permet aux équipes structurées (`TEAM_FULL`) de :
1. **Piloter le budget de maintenance :** répartition en mode **Annuel**, **Mensuel (12 mois)** ou **Trimestriel (T1..T4)** sur 4 enveloppes dédiées (*Préventif*, *Correctif*, *Externe/Bobinage*, *Stock PDR*).
2. **Suivre uniquement les coûts officiellement validés :** les déclarations terrain non encore approuvées (`PENDING_VALIDATION`) et les dossiers externes non validés sont automatiquement écartés des totaux.
3. **Arbitrer les investissements machines (TCO & BER) :** comparer les coûts de maintenance cumulés à la valeur d'acquisition de chaque équipement.

> **Note sur le Mode Solo Expert (`SOLO_EXPERT`) :**  
> Cet écran est **volontairement masqué par défaut** en mode *Solo Expert* (`showFinance: false`) afin que l'ingénieur de maintenance autonome se concentre sur la technique, la fiabilité (`MTTR/MTBF`) et ses interventions. **Aucune donnée financière n'est supprimée** : vous pouvez réafficher le module en 1 clic à tout moment depuis *Paramètres ➔ Sécurité & Comptes ➔ Projection Modulaire* sans quitter le mode *Solo Expert*.

---

## 2. Tableau de Bord Budgétaire & Alertes de Consommation

En mode usine vide, les budgets commencent à `0` (**Non configuré**) sans fausse alerte. Une fois configurés, l'écran affiche :
- **Budget Alloué :** dotation totale de l'exercice fiscal choisi (convertie dynamiquement dans la devise d'affichage active `MAD`, `EUR` ou `USD`).
- **Dépenses Validées Engagées :** cumul des interventions et prestations approuvées sur la période.
- **Solde / Reste à Engager :** enveloppe disponible avant dépassement.
- **Jauge d'Alerte (*Burn Rate*) :**
  - 🟢 **Favorable :** consommation sous le seuil d'alerte configuré.
  - 🟡 **Attention (`WARNING`) :** seuil critique atteint (par défaut **90 %** de la dotation).
  - 🔴 **Déficit (`DEFICIT`) :** dotation dépassée.

---

## 3. Ventilation Quadripartite des Dépenses

Les coûts officiels de maintenance sont séparés en **4 postes distincts** sans double comptage :
1. **Main-d'Œuvre Interne (MO) :** heures validées × taux horaire interne configuré (`technicianHourlyRate`, par défaut `55 DH/h`).
2. **Pièces de Rechange Magasin (PDR) :** sorties validées valorisées au prix unitaire / PUMP (les articles archivés sont exclus de la valeur de stock actif tout en conservant leur prix sur les mouvements passés).
3. **Atelier Mécanique (`BON-ATEL`) :** travaux d'usinage et de fabrication interne (`cout_atelier`), isolés des pièces magasin.
4. **Sous-Traitance & Bobinage Externe (`SORT-EXT`) :** uniquement les dossiers externes **approuvés** (les dossiers en attente ou rejetés sont exclus).

---

## 4. Analyse du TCO et Seuil de Rentabilité (`BER`)

Dans l'analyse par équipement :
- Le **BER (*Beyond Economical Repair*)** rapporte le coût cumulé d'entretien à la valeur à neuf (`valeur_a_neuf`) de la machine.
- Si aucune valeur à neuf n'est renseignée sur la fiche machine, le statut reste honnêtement **Non évalué** (`NON_EVALUE`) sans inventer de valeur arbitraire.
- Au-delà du seuil configuré (**70 %** par défaut), la machine passe en **Remplacement recommandé** (`REPLACE_RECOMMENDED`) pour étayer un dossier CAPEX.

---

## 5. Paramétrage du Budget & Multi-Devises (`ISO 4217`)

1. Cliquez sur le bouton circulaire 3D violet **« Configurer le Budget »** (`Sliders`) dans l'en-tête.
2. Saisissez les dotations dans la **devise de base canonique (`MAD`)** : cette règle garantit l'absence totale de double conversion lorsque vous basculez l'affichage en `EUR` ou `USD`.
3. Ajustez le mode de suivi (**Annuel / Mensuel / Trimestriel**), le taux horaire MO, le coût horaire d'arrêt ligne, le seuil BER et la TVA, puis enregistrez : chaque modification est consignée dans l'historique `budgetChangeLog` et dans `AUDIT_EVENTS`.
4. Dans la carte des paramètres sous les KPIs, changez librement d'exercice fiscal ou de devise d'affichage (`MAD`, `EUR`, `USD`) et consultez à tout moment la modale des **Formules Financières** ($f(x)$) ou le **Simulateur d'Achat Multi-Devises** (`Total Converti TTC` + équivalent base `DH`).
