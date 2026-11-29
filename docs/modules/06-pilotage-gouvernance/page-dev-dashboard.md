---
id: page-dev-dashboard
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance, Validation Maker-Checker & Système
docType: architecture
audience: developer
tabId: dashboard
title: Spécification Technique — Tableau de Bord, Moteur DashboardEngine & Guidance Contextuelle
summary: Architecture logicielle du tableau de bord exécutif et Solo Expert. Pipeline pur DashboardEngine.ts, réconciliation SSOT sortiesExterne, projection modulaire TEAM_FULL vs SOLO_EXPERT, système d'assistance contextuelle partagé (ContextualGuideCard + guidanceRegistry) et deep-linking #guide.
relatedTabs:
  - dashboard
  - nexus
  - validation_center
  - preventive
  - corrective_bt
---

# 💻 Spécification Développeur : Tableau de Bord & Moteur d'Agrégation (`#dashboard`)

> **Public :** Développeurs Full-Stack, Ingénieurs Performance & Mainteneurs.  
> **Composant source :** `src/presentation/pages/dashboard/DashboardView.tsx`  
> **Contrôleur :** `src/presentation/pages/dashboard/hooks/useDashboardController.ts`  
> **Moteur pur :** `src/core/domain/DashboardEngine.ts`  
> **Guidance partagée :** `src/core/guidance/guidanceRegistry.ts` & `src/presentation/components/common/ContextualGuideCard.tsx`

---

## 1. Pipeline d'Agrégation Pur (`DashboardEngine.ts`)

Le `DashboardView` agit comme une **projection fonctionnelle pure** de `useGmaoStore` et du profil actif (`useWorkspaceProfile`), sans état métier persistant dupliqué :

```text
useGmaoStore (Zustand SSOT) + useWorkspaceProfile()
  ├── machines & zones
  ├── stockItems (rawStock) & mouvements
  ├── sortiesExterne (STORAGE_KEYS.SORTIE_EXTERNE)
  ├── preventiveTasks & preventiveExecutions
  ├── correctiveInterventions & sortieDemands
  └── serverSyncService (LAN Trust)
         │
         ▼
[ DashboardEngine.ts — Fonctions Pures Testées ]
  ├── 1. reconcileExternalRepairs()         ➔ SSOT sortiesExterne (supprime les miroirs retournés)
  ├── 2. computeExecutiveMaintenanceSummary() ➔ Sépare DI / EN_ATTENTE_VALIDATION / BT / Live / MTTR
  ├── 3. computeMachineHealthSummary()      ➔ Santé parc actif + Top Machines (PM + CM + sorties dédupliquées)
  ├── 4. computeDashboardActivityMix()      ➔ Mix réel d'activité (y compris interventions sans PDR)
  ├── 5. computeFieldPriorities()           ➔ Priorités terrain du jour (PM en retard + BT actifs)
  ├── 6. computeRecentFieldActivities()     ➔ Fil chronologique unifié (PM + BT + PDR)
  └── 7. resolveDashboardWorkspaceProjection() ➔ Projection UI TEAM_FULL vs SOLO_EXPERT
         │
         ▼
[ Rendu Modulaire RBAC + Workspace Profile ]
```

---

## 2. Invariants Mathématiques & Honnêteté d'Usine Vierge

- **Zéro taux factice (`null` ➔ `—`) :**
  - Si `totalMachines === 0`, `availabilityRate = null` (affiché `—`, jamais `100%` ni `0%`).
  - Si `pmTotalCount === 0`, `pmComplianceRate = null` (affiché `—`).
  - Si `totalArticles === 0`, `computeStockComplianceRate` retourne `null` (affiché `—`).
- **Réconciliation des Réparations Externes :**
  - Source primaire : `sortiesExterne` évalué par `SortieExterneService.isWorkshopOrderOpen(etat)`.
  - Tout miroir présent dans `mouvements` partageant le même `code_bon` ou `id` est dédupliqué pour éviter les dossiers fantômes après retour atelier.
- **Séparation stricte DI vs Validation Maker-Checker :**
  - `openDiCount` compte uniquement `DEMANDE` / `DEMANDE_CREEE`.
  - `EN_ATTENTE_VALIDATION` / `PENDING_VALIDATION` est isolé dans `pendingValidationBtCount` et dans le Radar de Validation.
- **Zéro double comptage dans le Mix d'Activité :**
  - Les interventions correctives et exécutions préventives sont comptées directement même sans sortie PDR ; les mouvements liés au même `code_bon` / `num_bt` ne sont pas recomptés une seconde fois.

---

## 3. Projection Modulaire `TEAM_FULL` vs `SOLO_EXPERT`

`resolveDashboardWorkspaceProjection(workspaceProfile, pendingValidationTotal)` projette l'interface **sans jamais supprimer ni altérer aucune collection du store** :

| Zone UI | `TEAM_FULL` | `SOLO_EXPERT` |
| :--- | :--- | :--- |
| **KPIs Supérieurs (4 cartes)** | Stock (Réf., Solde, Ruptures) + Parc Machines | Parc Machines, Préventif (`%`), Correctif (`MTTR`), Réparations Externes & Flux PDR |
| **Bandeau Executive Pulse** | Visible (4 mini-cartes) | Masqué (déjà synthétisé dans les 4 KPIs supérieurs, zéro doublon) |
| **Trust & Radar Strip** | Bandeau LAN + Radar Maker-Checker complet | Masqué si sain ; alerte compacte `solo-operational-trust-strip` si dossiers résiduels `PENDING_VALIDATION > 0` |
| **Section Centrale** | Watchlist Ruptures Stock + Derniers Mouvements | **Priorités Terrain du Jour** (`PM` + `DI/BT`) + **Activité Mécano Récente** |
| **Hub Logistique** | Commandes PO + Réparations Externes (`2 cols`) | Réparations Externes uniquement (`1 col` étendue) |
| **Section Analytique** | Répartition (avec Réappro) + Top 5 PDR + Top Machines (`3 cols`) | Répartition (sans Réappro) + Top Machines (`2 cols`) |

---

## 4. Système d'Assistance Contextuelle Partagé & Deep-Linking `#guide`

- **Registre centralisé (`src/core/guidance/guidanceRegistry.ts`) :** définit les parcours pédagogiques multilingues (`FR / AR / EN`) adaptés par mode (`TEAM_FULL` vs `SOLO_EXPERT`) pour chaque surface (`dashboard_onboarding`, `nexus_hub`, `preventive_plan`, `corrective_hub`).
- **Composant réutilisable (`src/presentation/components/common/ContextualGuideCard.tsx`) :** affiche la philosophie du mode, la chaîne causale de bout en bout, le stepper interactif, les 3 cartes pédagogiques (*Pourquoi ?*, *Ce que cela débloque*, *Note d'ingénierie*), un slot d'action inline (`renderStepAction`) et des liens directs vers `#guide`. Son identité visuelle repose exclusivement sur l'icône SSOT **Cerveau à Circuit Électronique** (`CircuitBrainIcon.tsx`, partagée avec `NeuralLoader.tsx` et `DashboardHeaderBanner.tsx`) — aucune icône évoquant un assistant IA (`Sparkles`).
- **Deep-Linking `#guide` (`STORAGE_KEYS.GUIDE_TARGET_DOC`) :** `requestGuideDeepLink()` stocke une cible à usage unique consommée immédiatement par `GuideView.tsx` (`consumeGuideDeepLink()` + événement `gmao:guide_deep_link`) pour ouvrir exactement le groupe et le document demandés.
- **Audit Trail (`FactoryOnboardingWizard.tsx`) :** chaque création rapide (Zone, Machine, Technicien) journalise un événement immuable (`ZONE_CREATED`, `MACHINE_CREATED`, `TECHNICIAN_CREATED`) via `appendAuditEvent`.
