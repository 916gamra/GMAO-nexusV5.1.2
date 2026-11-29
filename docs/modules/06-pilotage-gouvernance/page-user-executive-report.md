---
id: page-user-executive-report
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: executive_report
title: Rapport Mensuel Exécutif (Direction) & Bilan Technique
subtitle: Synthèse mensuelle avec variations M vs M-1 (Month-over-Month), fiabilité, conformité PM B3, coûts officiels et exports Excel
summary: Guide d'utilisation du Rapport Mensuel Exécutif en mode Équipe Complète (TEAM_FULL) et en mode Solo Expert (SOLO_EXPERT — Bilan Technique & Fiabilité). Couvre les variations M/M-1, la décomposition C1 par équipement et les exports officiels 6 ou 5 feuilles.
relatedTabs:
  - shift_weekly_report
  - finance
  - dashboard
  - validation_center
---

# 📊 Guide Utilisateur : Rapport Mensuel Exécutif (`#executive_report`)

> **Module :** Pilotage, Finance & Gouvernance  
> **Composant source :** `src/presentation/components/views/MonthlyExecutiveReportView.tsx`  
> **Moteur de calcul :** `MonthlyReportCalculationService` + `MonthlyReportExportService`.  
> **Public cible :** Direction Générale, Directeurs d'Usine, Responsables Maintenance, Contrôle de Gestion, Ingénieurs Solo Expert (`VIEWER`, `RESPONSABLE_MAGASIN`, `RESPONSABLE_MAINTENANCE`, `ADMIN`).

---

## 1. Vue Mensuelle Consolidée (`M vs M-1`)

Le **Rapport Mensuel Exécutif** transforme l'ensemble des données validées du mois en une synthèse prête pour le comité de direction ou le bilan d'atelier :
- **KPIs de fiabilité et d'activité :** volume de pannes approuvées, cumul d'heures d'arrêt (`Downtime`), `MTTR`, `MTBF`, disponibilité opérationnelle (%) sur le parc de production et taux de conformité préventive `B3` (`À temps / Fait en retard / En retard`).
- **Variations Mensuelles (`M vs M-1`) :** chaque indicateur clé affiche un badge d'évolution automatique par rapport au mois précédent (`DeltaBadge`), avec lecture inversée intelligente (une baisse des pannes, des arrêts ou des dépenses est mise en valeur en vert).
- **Intégrité Auditée :** les articles archivés sont exclus de la valorisation active et des alertes de rupture (tout en conservant leur prix historique sur les anciens mouvements), et les déclarations terrain non encore validées sont écartées des totaux officiels avec bandeau d'information transparent.

---

## 2. Mode Équipe Complète (`TEAM_FULL`) — Vue Direction & Coûts

En mode **Équipe Complète**, le bilan mensuel réunit l'ensemble des axes financiers, logistiques et techniques :
- **4 Cartes KPI Direction :** Valorisation totale du stock actif, Coût de consommation PDR & Maintenance Officielle `C1` (dans la devise configurée dans `#settings_currency`), Pannes & Fiabilité (`MTTR/MTBF/OEE`), et Alertes de ruptures / commandes ouvertes (`PO`).
- **Classement Pareto des Coûts (`C1`) par machine :** ventile pour chaque actif les coûts PDR correctifs, les coûts d'atelier mécanique séparés, le préventif et le bobinage externe, afin d'identifier immédiatement les machines *bad actors*.
- **Section 4 — Ruptures & Réapprovisionnement :** liste les articles actifs en rupture (`0`) ou sous seuil avec quantité conseillée et estimation budgétaire.
- **Export Excel Direction 6 feuilles (`GMAO_Rapport_Mensuel_Direction_YYYY-MM.xlsx`) :** `Synthese_Direction`, `Couts_Machines_C1`, `Ruptures_et_Alertes`, `Mouvements_du_Mois`, `Pannes_Correctives_Mois`, `Executions_Preventives`.

---

## 3. Mode Solo Expert (`SOLO_EXPERT`) — Bilan Mensuel Technique & Fiabilité

En mode **Solo Expert**, la page reste accessible et s'adapte automatiquement en **Bilan Mensuel Technique & Fiabilité** (badge *Mode Solo Expert*) :
- **Cartes KPI recentrées sur le terrain :**
  - La carte *Valorisation Stock* devient **Sorties PDR du Mois** (volume de retraits et pièces consommées, sans solde d'étagère).
  - La variation principale `M vs M-1` suit les **Heures d'Arrêt Machine (`Downtime`)** au lieu des dépenses financières.
  - La carte 4 et la Section 4 affichent la **Conformité Préventive `B3` & Retards** (`ON_TIME / LATE / OVERDUE`) à la place des ruptures d'achat magasin.
- **Tableau `C1` & Pièces Consommées sans prix :** classement des équipements par nombre de pannes, préventifs, dossiers externes et heures d'arrêt, et liste des pièces les plus consommées en quantités pures (`pcs`) sans colonnes `P.U.` ni `Coût Total`.
- **Impression & Export Excel Technique 5 feuilles (`GMAO_Bilan_Mensuel_Technique_YYYY-MM.xlsx`) :** pied d'impression simplifié à 2 colonnes (Ingénieur Maintenance / Direction) et classeur Excel sans feuille `Ruptures_et_Alertes` ni colonnes financières (`Synthese_Technique`, `Activite_Machines_C1`, `Mouvements_du_Mois`, `Pannes_Correctives_Mois`, `Executions_Preventives`).

---

## 4. Filtrage d'Actifs & Exports Officiels

- **Filtre de classe d'actifs :** sépare les lignes de **Production** des utilités du **Système Général** ou affiche la vue consolidée de l'usine.
- **Impression mise en page :** génère une sortie A4 prête pour PDF ou archivage de réunion mensuelle.
- **Export Excel (`MonthlyReportExportService`) :** accessible aux profils dotés de `report.export` (format Type B non réimportable, protégé contre l'injection de formules).
