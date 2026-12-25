---
id: page-user-compliance-hub
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: page
audience: user
tabId: compliance_hub
title: Conformité Industrielle, Contrôles Légaux (VGP/Q18), Contrats SLA & HSE
subtitle: Registre réglementaire et levée de réserves vers DI, annuaire fournisseurs & SLA, radar garanties machines et matrice des habilitations HSE
summary: Guide utilisateur complet du module Conformité & Contrats (#compliance_hub) en TEAM_FULL et SOLO_EXPERT. Couvre les contrôles obligatoires (VGP, Q18, Étalonnage, DESP, ATEX), la levée des réserves en 1 clic vers une DI corrective, le suivi des contrats prestataires SLA, les garanties constructeur et les habilitations HSE des techniciens.
relatedTabs:
  - executive_report
  - utilisateurs
  - machines
  - corrective_di
  - dashboard
---

# 🛡️ Guide Utilisateur : Conformité Industrielle & Gouvernance Contrats (`#compliance_hub`)

> **Module :** Pilotage, Conformité & Gouvernance  
> **Identifiant d'accès :** `#compliance_hub`  
> **Public cible :** Responsables Maintenance, Responsables HSE, Direction d'Usine (`TEAM_FULL`) et Ingénieurs Maintenance autonomes (`SOLO_EXPERT`).

---

## 1. Vue d’Ensemble des 5 Piliers

Le centre **Conformité & Contrats (`#compliance_hub`)** centralise les obligations légales, contractuelles, l'évaluation fournisseurs et la sécurité de l'usine dans 5 onglets dédiés, directement connectés au parc machines, aux interventions correctives, aux commandes `PO` et au **Rapport Mensuel Exécutif (`#executive_report`)** :

1. **Contrôles Légaux (`VGP / Q18 / Étalonnage / DESP / ATEX`) :**
   - Enregistrez chaque vérification réglementaire par machine active (organisme agréé, n° de certificat, date de visite, périodicité en mois, résultat `Conforme / Avec réserves / Non conforme` et coût annuel).
   - Le moteur calcule automatiquement la **prochaine échéance** et le statut en temps réel : `CONFORME`, `À RENOUVELER (≤ 30j)`, `RÉSERVE OUVERTE` ou `EXPIRÉ`.
   - **Levée de Réserves traçable :** ajoutez chaque réserve constatée par l'inspecteur (`Critique`, `Majeure`, `Mineure`), cliquez sur **« Créer DI »** pour ouvrir instantanément une **Demande d'Intervention Corrective** liée à la réserve, puis marquez la réserve comme **« Levée »** dès la remise en conformité effectuée.
2. **Fournisseurs & Contrats SLA :**
   - Pilotez vos sous-traitants, constructeurs OEM, organismes de contrôle et ateliers externes (`Full Service`, `Préventif Constructeur`, `Astreinte SLA`, `Cadre Appro PDR`).
   - Définissez les engagements contractuels (**délai d'intervention SLA** et **délai de résolution SLA**), dates d'échéance et coût annuel, et visualisez automatiquement le **volume d'interventions externes liées**.
3. **Radar Garanties Parc Machines :**
   - Identifie instantanément les machines encore **sous garantie constructeur**, celles qui **expirent sous 60 jours** (moment idéal pour déclencher une inspection pré-fin de garantie) et les équipements hors garantie.
   - Permet d'éditer en ligne la date de fin de garantie et le fournisseur directement sur la fiche machine active.
4. **Habilitations HSE (`Électrique B1V/B2V/BR/BC/H0V`, `CACES`, `SST`, `ATEX`, `Travail en Hauteur`) :**
   - Consolide les titres d'habilitation de l'ensemble de votre équipe terrain avec alertes d'expiration (`Expiré`, `≤ 30 jours`, `Valide`).
   - Directement synchronisé avec la fiche de chaque technicien dans **Utilisateurs / Équipe Terrain (`#utilisateurs`)**.
5. **Scorecard `OTIF` Fournisseurs & Sous-Traitants (`Scorecard OTIF`) :**
   - Évalue objectivement chaque fournisseur `PDR` et atelier sous-traitant sur une note **0 à 100** et un grade industriel (**`Classe A · Stratégique`**, **`Classe B · Fiable`**, **`Classe C · À Surveiller`**, **`Classe D · Critique`**).
   - Croise automatiquement 3 sources SSOT réelles : les **commandes `PO`** (`OTIF %` livrées à temps et complètes, délai moyen réel, taux d'annulation), les **sorties externes / bobinage** (`sortiesExterne` : délai de retour et détection automatique des **reprises qualité `< 90 jours`** sur une même machine/organe) et la **santé des contrats SLA**.
   - Permet de filtrer par grade ou cible délai `PO`, d'identifier les alertes risque (`Retards Récurrents`, `Reprise Qualité`, `Contrat Expiré`, `Annulations Élevées`) et d'exporter le scorecard au format Excel Type B.

---

## 2. Intégration dans le Cœur du Système

- **Rapport Mensuel Exécutif (`#executive_report`) :** le bandeau *Conformité Réglementaire, HSE & Performance EN 13306* reprend automatiquement le taux de conformité légal, les contrôles expirés, les réserves ouvertes, les habilitations expirées et les contrats SLA actifs.
- **Maintenance Corrective (`#corrective_di`) :** chaque réserve réglementaire convertie crée une `DI` prioritaire (`Sécurité / Réglementaire`) avec lien retour permanent.
- **Journal d'Audit (`AUDIT_EVENTS`) :** la création/suppression de contrôles, la levée de réserves, la gestion des contrats et la mise à jour des garanties sont toutes journalisées de façon immuable.

---

## 3. Utilisation en Mode `TEAM_FULL` vs Mode `SOLO_EXPERT`

| Fonctionnalité | Mode `TEAM_FULL` | Mode `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **Contrôles Légaux VGP / Q18 & Levée de Réserves** | ✅ Complet (RBAC `ADMIN` / `RESPONSABLE_MAINTENANCE`) | ✅ **Complet à l'identique** (pilotage direct `@admin`) |
| **Conversion Réserve ➔ DI Corrective** | Soumise aux droits `corrective.execute` / `manage` | ✅ **Active en 1 clic** |
| **Radar Garanties Parc & Habilitations HSE** | ✅ Complet | ✅ **Complet à l'identique** pour l'ingénieur et son équipe terrain |
| **Engagements Financiers (Coûts contrats / Budget VGP)** | ✅ Affichés dans la devise ISO active | Masqués dans le Rapport Exécutif si `showFinance: false` (focus 100 % conformité & délais) |
