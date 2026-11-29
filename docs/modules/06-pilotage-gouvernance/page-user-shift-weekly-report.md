---
id: page-user-shift-weekly-report
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: shift_weekly_report
title: Rapport de Vacation & Hebdomadaire (Exploitation)
subtitle: Suivi opérationnel par poste, semaine ou période personnalisée : pannes, préventif, quantités PDR, fiabilité et coûts officiels
summary: Guide d'utilisation du Rapport de Vacation / Hebdomadaire en mode Équipe Complète (TEAM_FULL) et Solo Expert (SOLO_EXPERT). Explique les filtres de période, la séparation Production / Système Général, la conformité PM B3, les alertes C3 et les exports Excel / CSV / JSON / Impression.
relatedTabs:
  - executive_report
  - dashboard
  - validation_center
  - finance
---

# 📋 Guide Utilisateur : Rapport de Vacation & Hebdomadaire (`#shift_weekly_report`)

> **Module :** Pilotage, Finance & Gouvernance  
> **Composant source :** `src/presentation/components/views/ShiftWeeklyReportView.tsx`  
> **Moteur de calcul :** `src/application/services/ShiftWeeklyReportEngine.ts` (`buildShiftOrWeeklyReport`).  
> **Public cible :** Chefs d'Atelier, Responsables Maintenance, Responsables Magasin, Ingénieurs Solo Expert et Administrateurs.

---

## 1. Objectif Opérationnel

Le **Rapport de Vacation / Hebdomadaire** permet de piloter la passation de consignes et la revue hebdomadaire d'exploitation sans aucune ressaisie manuelle dans Excel.

Il consolide exclusivement les **données officielles validées** sur la période choisie :
- **Maintenance Corrective (`DI / BT`) :** interventions enregistrées, clôturées, en cours et temps d'arrêt cumulé (`Downtime`).
- **Maintenance Préventive & Conformité `B3` :** exécutions horodatées classées en **À temps (`ON_TIME`)**, **Fait en retard (`LATE`)** et **En retard non réalisé (`OVERDUE`)**.
- **Fiabilité Production isolée :** `MTTR`, `MTBF` et **Disponibilité Opérationnelle (%)** calculés exclusivement sur les machines de production (jamais dilués par les utilités du *Système Général*).
- **Mouvements PDR & Bobinage Externe :** sorties validées, quantités retirées par machine et dossiers de sous-traitance / bobinage approuvés.
- **Transparence Maker-Checker :** tout dossier encore en attente de validation (`PENDING_VALIDATION`) est écarté des totaux officiels et signalé séparément.

---

## 2. Filtres & Périmètre d'Analyse

1. **Périodes prédéfinies (`PeriodPreset`) :**
   - `TODAY` (*Aujourd'hui / vacation en cours*)
   - `YESTERDAY` (*Hier*)
   - `LAST_7_DAYS` (*7 derniers jours*)
   - `LAST_12_MONTHS` (*12 derniers mois glissants*)
   - `CUSTOM` (*plage de dates libre `du ... au ...`*)
2. **Filtre de classe d'actifs (`ReportAssetClassFilter`) :** permet d'isoler les **Machines de Production**, les équipements du **Système Général** ou la vue globale de l'usine.
3. **Tri & Recherche multi-critères :** recherche par code/nom machine et tri direct par coût officiel (`TEAM_FULL`), heures d'arrêt, nombre de pannes, préventif ou bobinage externe.

---

## 3. Comportement en Mode Équipe Complète (`TEAM_FULL`)

En mode **Équipe Complète**, le rapport fournit la vision complète exploitation + magasin + finances :
- **Bandeau Maker-Checker permanent :** indique en direct les dossiers en attente de visa et les unités réservées virtuellement au magasin, avec accès direct vers `#validation_center`.
- **Ventilation Financière `C1` par machine :** sépare le coût PDR correctif, le **coût d'atelier mécanique (`BON-ATEL`)**, le coût préventif et le coût de bobinage externe (`SORT-EXT`) dans la devise active.
- **Section Réapprovisionnement `C3` :** affiche les articles en rupture, sous seuil ou à risque de passage sous seuil après prise en compte des réservations virtuelles.
- **Export Excel 5 feuilles (`GMAO_Rapport_Exploitation_*.xlsx`) :** `Synthese_Exploitation`, `Couts_Machines_C1`, `Conformite_PM_B3`, `Mouvements_Valides_C2` et `Alertes_Reappro_C3`.

---

## 4. Comportement en Mode Solo Expert (`SOLO_EXPERT`)

En mode **Solo Expert**, l'écran reste pleinement actif et bascule automatiquement en **Journal Technique d'Exploitation** (badge *Mode Solo Expert*) sans bruit comptable ni gestion d'inventaire magasin :
- **Zéro pollution financière (`showFinance: false`) :** les montants monétaires, prix unitaires et colonnes de coûts sont masqués ; le tableau `C1` se concentre sur l'activité réelle par machine (`Nb BT`, `Nb PM`, `Nb Externe`, `Heures d'Arrêt`) ainsi que les quantités de pièces PDR retirées (`pcs`).
- **Zéro alerte d'achat magasin (`showStockInventory: false`) :** la section `C3` (ruptures et seuils de réapprovisionnement) et les réservations virtuelles sont masquées.
- **Bandeau Maker-Checker discret :** masqué automatiquement dès que la file est vide (il ne réapparaît que si d'anciens dossiers en attente issus d'un passage antérieur en mode équipe nécessitent votre arbitrage).
- **Export Excel Technique 4 feuilles (`GMAO_Journal_Technique_*.xlsx`) :** `Synthese_Exploitation`, `Activite_Machines_C1`, `Conformite_PM_B3` et `Mouvements_Valides_C2` (sans colonnes de prix ni feuille `Alertes_Reappro_C3`).

---

## 5. Transparence des Formules & Exports

- Le bouton **Formules** affiche les équations exactes de fiabilité (`MTTR`, `MTBF`, `Disponibilité`), de conformité préventive `B3` et de coûts officiels.
- Les profils disposant de la permission `report.export` peuvent exporter le rapport en **Excel (.xlsx)**, **CSV**, **JSON** ou lancer une **impression directe** (tous les exports opérationnels sont de Type B, destinés à la diffusion et non réimportables).
