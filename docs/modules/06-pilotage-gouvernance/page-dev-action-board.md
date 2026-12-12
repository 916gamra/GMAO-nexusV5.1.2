---
id: page-dev-action-board
groupId: 06-pilotage-gouvernance
groupTitle: Pilotage, Finance & Gouvernance
docType: architecture
audience: developer
tabId: action_board
title: Spécification Technique — Tableau d’Actions, Passation, Plan 2D & GED
summary: Architecture SSOT du socle Excellence Opérationnelle (AtelierActionBoardView, OperationalExcellenceRepo, operationalExcellenceSlice, STORAGE_KEYS, RBAC serveur et intégration AutoBackupService / DataGateway).
relatedTabs:
  - action_board
  - zones
  - machines
  - shift_weekly_report
  - corrective_di
---

# 💻 Spécification Développeur : Excellence Opérationnelle (`#action_board`)

> **Public :** Développeurs Core & Architectes Logiciels.  
> **Composant principal :** `src/presentation/pages/operations/AtelierActionBoardView.tsx`  
> **Store Slice :** `src/store/slices/operationalExcellenceSlice.ts`  
> **Repository :** `src/application/repositories/OperationalExcellenceRepo.ts`  
> **Clés SSOT :** `STORAGE_KEYS.ATELIER_NOTES`, `STORAGE_KEYS.SHIFT_HANDOVERS`, `STORAGE_KEYS.PLANT_LAYOUT_2D`, `STORAGE_KEYS.MACHINE_DOCUMENTS`.

---

## 1. Architecture SSOT & Persistance

Toutes les collections d'excellence opérationnelle suivent strictement le flux unidirectionnel :
`UI View` ➔ `useGmaoStore (operationalExcellenceSlice)` ➔ `OperationalExcellenceRepo` ➔ `storageService + indexedDBService` ➔ `serverSyncService.scheduleAutoPush()` (import dynamique paresseux évitant tout cycle ESM avec `useGmaoStore`).

- **Sauvegardes (`AutoBackupService.tsx`) :** les 4 clés (`ATELIER_NOTES`, `SHIFT_HANDOVERS`, `PLANT_LAYOUT_2D`, `MACHINE_DOCUMENTS`) sont enregistrées dans `MASTER_REFERENTIAL_KEYS` / `OPERATIONS_HISTORY_KEYS` et `CANONICAL_PROP_TO_STORAGE_KEY` pour garantir un export/restore complet.
- **Usine Vierge (`DataGateway.clearAllForRealFactory`) :** les 4 clés sont remises à zéro dans `emptyBatch` (LocalStorage + IndexedDB), maintenant l'invariant `0` après rechargement (`F5`).

---

## 2. Sécurité RBAC Serveur (`serverRbacPolicy.ts`)

- `atelierNotes` et `shiftHandovers` appartiennent à `FIELD_WRITABLE_ENTITIES` et `MAGASIN_WRITABLE_ENTITIES` (écriture autorisée aux équipes terrain authentifiées, bloquée pour `VIEWER`).
- `plantLayout2D` est protégé dans `ADMIN_ONLY_ENTITIES` (`ADMIN` / `RESPONSABLE_MAINTENANCE` uniquement).
- `machineDocuments` est protégé contre la suppression non autorisée via `CATALOG_PROTECTED_ENTITIES`.

---

## 3. Contrat de Conversion `Note Atelier ➔ DI`

`AtelierActionBoardView.handleConvertToDI` appelle `handleAddDemandeIntervention` avec les champs canoniques (`code_machine`, `id_machine_registered`, `machine`, `zone`, `anomalie`, `travail_a_faire`, `priorite`, `type_panne`, `demandeur`, `demande_date`, `date_demande`).
- Si `handleAddDemandeIntervention` retourne `null` (ex. permission insuffisante ou garde active), la conversion est **annulée** (la note conserve son statut initial).
- En cas de succès, la note passe à `CONVERTIE` avec `convertedTo: { type: 'DI', refId }` formaté proprement (`DI-XXXXXXXX` si UUID) et un événement est journalisé dans `AUDIT_EVENTS`.
