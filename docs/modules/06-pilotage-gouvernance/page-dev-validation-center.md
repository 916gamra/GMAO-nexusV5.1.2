---
id: page-dev-validation-center
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: validation_center
title: Spécification Technique — Centre de Validation Maker-Checker (VAL-1..VAL-5)
summary: Architecture de la gouvernance Maker-Checker en TEAM_FULL et projection SOLO_EXPERT. Sélecteur ValidationCenterQueuesResult, index O(M+N) createClaimReconciliationIndex, reconcileFieldClaim, garde Auto-DI, RBAC exact, export Excel Type B et mode SOLO_DIRECT.
relatedTabs:
  - validation_center
  - corrective_bt
  - preventive
  - sortie
  - settings
---

# 💻 Spécification Développeur : Centre de Validation Maker-Checker (`#validation_center`)

> **Public :** Développeurs Core, Architectes Sécurité & Auditeurs.  
> **Composants source :** `src/presentation/pages/validation/ValidationCenterView.tsx` & `ValidationCenterModals.tsx`  
> **Moteur métier :** `src/core/security/validationReconciliation.ts` (`selectValidationCenterQueues`, `createClaimReconciliationIndex`, `reconcileFieldClaim`)  
> **Contrat de conformité :** Règles Maker-Checker `VAL-1` à `VAL-5` + gouvernance `SOLO_DIRECT` fail-closed.

---

## 1. Philosophie & Isolation Transactionnelle

Le principe fondamental de la gouvernance industrielle dans **CIOB GMAO Nexus v5.0.2** est la **séparation stricte entre la déclaration opérationnelle terrain (Maker) et la validation d'inventaire (Checker)** :

```text
[ TECHNICIEN / MAKER ]
        │  Saisit rapport BT, Exécution PM ou Demande de Sortie PDR
        ▼
[ ÉTAT PROVISOIRE ] ➔ validation_status: 'PENDING_VALIDATION'
        │
        │ ⚠️ RÈGLE FONDAMENTALE (VAL-2) :
        │ Le stock magasin (rawStock) N'EST PAS DÉBITÉ.
        │ Aucune écriture officielle ni coût validé n'est généré.
        ▼
[ RESPONSABLE / ADMIN — CHECKER ] (ValidationCenterView)
        │
        ├── Demander clarification ➔ NEEDS_CLARIFICATION (retour terrain)
        ├── Rejeter (motif obligatoire) ➔ REJECTED
        │
        └── Approbation ➔ réconciliation transactionnelle (store slice)
                 │
                 ├── 1. Émission mouvements réels (ou skipStockDeduction si déjà sorti)
                 ├── 2. Mise à jour IncrementalStockIndex O(1)
                 ├── 3. Enregistrement AUDIT_EVENTS (VALIDATION_APPROVED)
                 └── 4. Clôture / officialisation du BT, de l'exécution PM ou de la Sortie
```

---

## 2. Les 5 Règles Canoniques de Validation (`VAL-1..VAL-5`)

| Règle | Nom de la Règle | Description de l'Invariant Technique |
| :--- | :--- | :--- |
| **`VAL-1`** | **Anti-Auto-Validation (Dual Control)** | En `TEAM_MAKER_CHECKER`, un acteur ne peut pas approuver son propre enregistrement (`isMakerCheckerSelfApproval`). Les comptes `TECHNICIEN` sont exclus de l'écran (`!isTechnicianRole(user)`). En `SOLO_DIRECT`, l'auto-approbation n'est autorisée que pour `ADMIN` authentifié (`isSoloDirectAllowedForActor`). |
| **`VAL-2`** | **Étanchéité du Stock Brut** | Les pièces saisies dans `pieces_proposees` / `sparesProposed` / `items` restent virtuelles (`reservedStockMap`) et n'affectent jamais `rawStock` ni l'équation $S_{\text{actuel}} = S_{\text{initial}} + \text{Entrées} - \text{Sorties}$ tant que `validation_status !== 'APPROVED'`. |
| **`VAL-3`** | **Rectification Contrôlée & Auto-DI Sécurisée** | Le valideur peut corriger les quantités/références ou activer `skipStockDeduction` (si un bon magasin existe déjà). Lors d'une revue préventive avec option *Créer DI corrective automatique*, une anomalie non vide (`anomaly_description`) est exigée avant soumission. |
| **`VAL-4`** | **Atomicité & Indexation $O(M+N)$** | `createClaimReconciliationIndex` pré-indexe en $O(M+N)$ le stock, les mouvements et les claims concurrents ; `reconcileFieldClaim({ claimType: 'CORRECTIVE' | 'PREVENTIVE' | 'SORTIE', ... })` détecte en $O(1)$ les ruptures (`STOCK_SHORTAGE`), débordements concurrents (`CONCURRENT_CLAIM_OVERFLOW`), doublons de bons (`DUPLICATE_BON`) et correspondances magasin (`EXACT_BON_MATCH`, `CANDIDATE_STORE_BON_MATCH`). |
| **`VAL-5`** | **Traçabilité Immuable Append-Only** | Toute décision (approbation, demande de clarification, rejet) journalise un événement immuable dans `STORAGE_KEYS.AUDIT_EVENTS` (avec `executionMode: 'SOLO_DIRECT'` si exécuté en mode autonome). |

---

## 3. Structure des Files d'Attente (`selectValidationCenterQueues`)

Le sélecteur pur `selectValidationCenterQueues` retourne le contrat générique `ValidationCenterQueuesResult` (les 3 files sont rendues sous forme de **3 sections empilées** filtrables par statut `ACTIVE_QUEUES`, `PENDING_ONLY`, `CLARIFY_ONLY`, `REJECTED_ONLY` et par section `ALL | CORRECTIVE | PREVENTIVE | SORTIE`) :

```typescript
export interface ValidationCenterQueuesResult<TCorrective, TPrevExec, TDemand> {
  pendingCorrective: TCorrective[];
  clarificationCorrective: TCorrective[];
  rejectedCorrective: TCorrective[];
  pendingPreventive: TPrevExec[];
  clarificationPreventive: TPrevExec[];
  rejectedPreventive: TPrevExec[];
  pendingSortieDemands: TDemand[];
  clarificationSortieDemands: TDemand[];
  rejectedSortieDemands: TDemand[];
  totalPending: number;
  totalClarification: number;
  totalRejected: number;
  approvedTodayCorrective: number;
  approvedTodayPreventive: number;
  approvedTodaySortieDemands: number;
  totalApprovedToday: number;
  hasAnyApprovedTimestamp: boolean;
  reservedRefsCount: number;
  totalReservedUnits: number;
  reservedStockMap: Map<string, ReservedStockEntry>;
}
```

### 3.1 Export Excel Type B de la File de Validation
Réservé aux profils détenant `report.export`, l'export génère un classeur Type B sanitizé :
1. `BT_Correctifs_A_Valider`
2. `Executions_PM_A_Valider`
3. `Demandes_Sortie_Magasin`
4. `Reservations_PDR_Virtuelles` *(incluse uniquement lorsque `!hideStockBalances`, c.-à-d. `showStockInventory === true`)*

---

## 4. Matrice de Sécurité RBAC Exacte (`ValidationCenterView.tsx`)

Accès global à l'écran : `Boolean(user) && !isTechnicianRole(user) && AuthorizationService.canAccessTab(user, 'validation_center')`.

| Rôle Utilisateur (`UserRole`) | Accès Écran | Approuver Correctif (`corrective.manage`) | Approuver Préventif (`preventive.manage`) | Approuver Sortie PDR (`movement.create`) | Exporter File (`report.export`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **`ADMIN`** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **`RESPONSABLE_MAINTENANCE`** | ✅ | ✅ | ✅ | ✅ | ✅ |
| **`RESPONSABLE_MAGASIN`** | ✅ | ❌ | ❌ | ✅ | ✅ |
| **`TECHNICIEN`** | ❌ *(Bloqué `VAL-1`)* | ❌ | ❌ | ❌ | ❌ |
| **`OPERATEUR`** | ❌ | ❌ | ❌ | ❌ | ❌ |
| **`VIEWER`** | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## 5. Comportement en Mode `SOLO_EXPERT` (`SOLO_DIRECT`)

Contrairement aux modules purement comptables, **`#validation_center` reste accessible dans les deux modes (`TEAM_FULL` et `SOLO_EXPERT`)** (`isTabVisibleInWorkspace('validation_center') === true` et `canViewMakerCheckerValidation` autorise `ADMIN` en `SOLO_EXPERT`) afin de ne jamais laisser orphelins des dossiers historiques soumis par d'anciens comptes techniciens lors d'un basculement de mode :

- **Badge & Bandeau d'orientation (`isSoloDirect`) :** affiche `data-testid="vc-solo-mode-badge"` (*Mode Solo Direct*) et le bandeau `data-testid="vc-solo-direct-info"` expliquant que les nouvelles saisies `ADMIN` s'exécutent directement, tout en offrant des raccourcis rapides vers **Correctif**, **Préventif** et **Sortie Rapide**.
- **Projection Sans Inventaire (`hideStockBalances = !moduleVisibility.showStockInventory`) :**
  - Masque le bouton et le panneau **Réservations Virtuelles Stock** dans l'en-tête.
  - Omet la 4ᵉ feuille Excel `Reservations_PDR_Virtuelles`.
  - Masque les soldes `(Dispo: X)` dans les sélecteurs du *Catalogue PDR* à l'intérieur des modales de revue (`ValidationCenterModals.tsx`), tout en laissant l'expert arbitrer et clôturer proprement tout dossier en attente.
- **Sécurité préservée :** les rôles non-privilégiés (`TECHNICIEN`, `OPERATEUR`, `VIEWER`) demeurent strictement bloqués même en `SOLO_EXPERT`.
