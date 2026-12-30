# 🏛️ Contrat Unique de Stockage & SSOT (`STORAGE_CONTRACT.md`)

> **Objet :** Définir un **contrat opérationnel unique et sans ambiguïté** sur le rôle exact de chaque couche de persistance dans **NEXUS GMAO (`v5.1.3`)**.
> Ce document complète [`docs/DATA_SSOT.md`](./DATA_SSOT.md) (table des clés `STORAGE_KEYS` et clés étrangères) en répondant à trois questions vitales :
> **1. Où s'écrivent les données ?** · **2. Qui lit au démarrage et gagne en cas de conflit ?** · **3. Qu'est-ce qui est strictement interdit ?**

---

## 1. Règle d'Or & Matrice d'Autorité des 6 Couches de Stockage

Il n'existe **jamais deux sources de vérité parallèles** pour les données métier (machines, stock `PDR`, mouvements, interventions, préventif, audit). Chaque couche dispose d'un **rôle unique autorisé** :

| # | Couche | Pointeurs Code | Rôle Autorisé | Écriture Métier | Priorité de Lecture | Statut Réel (`v5.1.3`) |
| :-: | :--- | :--- | :--- | :---: | :---: | :--- |
| **1** | **Serveur Hôte SQLite WAL (`LAN`)** | `server.ts`, `src/server/persistence/sqliteStateStore.ts` (`data/ciob_gmao.db`, repli JSON `stateStore.ts`), `src/server/persistence/backupScheduler.ts` | **SSOT d'Équipe (`Team SSOT`)** sur réseau local (`1–4+` postes). Protégé par `X-GMAO-API-TOKEN`, `ALLOWED_ENTITIES` (`58` entités), RBAC fail-closed (`src/core/security/serverRbacPolicy.ts`), verrou sérialisé et `version / 409 Conflict`. | **Autorisée** (Maître LAN) | **#1** (si connecté au serveur hôte) | **Production Active** |
| **2** | **Passerelle Client Navigateur (`DataGateway`)** | `src/store/useGmaoStore.ts`, `src/application/DataGateway.ts`, `src/infrastructure/persistence/storageKeys.ts`, `src/utils/storageService.ts`, `src/utils/indexedDBService.ts`, `src/services/multiLevelStorageService.ts` | **Interface d'accès unique de l'application** et **SSOT Local** en mode `SOLO` / hors-ligne. `IDB_PRIMARY_KEYS` stockées en `IndexedDB` + miroir RAM synchrone ; `FULL_STATE_SNAPSHOT` & `MACHINE_DOCUMENTS` en `IDB_ONLY_KEYS`. Repli gracieux `IDB ➔ localStorage ➔ Mémoire` via `multiLevelStorageService.ts`. Synchronisation vers Couche 1 via `src/services/serverSyncService.ts` + `src/services/syncQueueService.ts`. | **Autorisée** (Maître Solo / Cache & Outbox en LAN) | **#2** (démarrage local ou hors-ligne) | **Production Active** |
| **3** | **Compagnon Mobile (`solo-field-ledger`)** | `solo-field-ledger/src/storage/db.ts`, `solo-field-ledger/src/storage/nexusOutbox.ts`, `solo-field-ledger/src/platform/nexusLanClient.ts`, `src/server/routes/fieldLedgerRoutes.ts` | **Carnet terrain hors-ligne (`IndexedDB` + `outbox` append-only).** Ne mute jamais les tables SQLite métier directement : pousse uniquement des deltas terrain vers `/api/gmao/field-ledger/return`, qui entrent en validation **Maker-Checker (`PENDING_VALIDATION`)**. | **Deltas terrain uniquement** (via Maker-Checker) | Autonome sur mobile | **Production Active** |
| **4** | **Dossier Disque & Ponts Excel (`GMAO_Data` / Type A)** | `src/application/folderStore/folderStoreEngine.ts`, `src/application/folderStore/folderSyncService.ts` (`LOCAL_FOLDER_MIRROR`, `writePolicy: 'mirror-only'`), `src/services/excelEngineService.ts`, `src/services/import/typeAExcelBridge.ts`, `src/services/import/unifiedImportPipeline.ts` | **Import structuré Type A, export, miroir sortant et sauvegarde humaine sur disque.** Jamais un écrivain concurrent face à SQLite. Aucune lecture automatique au démarrage (`bootstrapFromSavedHandle` restaure le handle sortant uniquement). L'ancien identifiant `LOCAL_FOLDER_SSOT` est déprécié et normalisé automatiquement en `LOCAL_FOLDER_MIRROR`. Les exports opérationnels (Type B) sont bloqués à la réimportation. | **Interdite en live** (Import manuel contrôlé / Miroir sortant) | Import manuel explicite uniquement (jamais au boot) | **Production Active** |
| **5** | **Journal Forensique & Enveloppes OPFS (`.nxwl`)** | `src/infrastructure/storage/DeltaWalSnapshotStore.ts`, `src/infrastructure/storage/OpfsWorkerStorageBridge.ts`, `src/application/services/forensics/TimeTravelForensicService.ts`, `src/presentation/components/trust/TimeTravelInspectorModal.tsx` | **Reconstitution temporelle en lecture seule (`Point-in-Time`)** à partir d'`auditEvents` et d'archives binaires scellées (`NXWL` + `gzip` + `SHA-256`). Purgé lors de `DataGateway.clearAllForRealFactory()`. | **STRICTEMENT INTERDITE** (Lecture seule / Archive) | Inspecteur temporel uniquement | **Production Active (Lecture seule)** |
| **6** | **Index de Lecture Dérivés (`Columnar` / `MultiKey`)** | `src/infrastructure/storage/ColumnarTelemetryStore.ts`, `src/infrastructure/storage/MultiKeyRelationalIndex.ts` | **Accélérateurs analytiques dérivés** (reconstruits depuis le SSOT). Jamais une seconde copie modifiable du stock, des machines ou des ordres de travail. | **STRICTEMENT INTERDITE** | Aucune en production aujourd'hui | **Prototypes validés par tests (`0` import prod)** |

---

## 2. Flux de Décision : Qui Écrit et Qui Gagne en Cas de Conflit ?

```text
[Action Utilisateur UI]
        │
        ▼
  useGmaoStore  ──►  DataGateway.ts  (Validation + Audit + Stock Math Guard)
        │
        ├──► Stockage Local (IndexedDB / localStorage via storageService)
        │
        ├──► Si Serveur Hôte LAN actif :
        │       └──► serverSyncService.ts (+ SyncQueueService si hors-ligne)
        │                 │
        │                 ▼
        │            server.ts (entityRoutes.ts + serverRbacPolicy + stockInvariantGuard)
        │                 │
        │                 ├── version OK ──► SQLite WAL (data/ciob_gmao.db) [SSOT ÉQUIPE]
        │                 └── version obsolète ──► HTTP 409 Conflict
        │                                             └──► ServerSyncConflictModal
        │                                                  (Pull / Merge / Force explicite)
        │
        └──► Retour Mobile (solo-field-ledger) :
                └──► POST /api/gmao/field-ledger/return
                          └──► File PENDING_VALIDATION (Maker-Checker)
                                    └──► Approbation Responsable ──► Réconciliation SSOT
```

### Règles de Priorité Opérationnelles

1. **Mode Équipe (`LAN` connecté à `server.ts`) :**
   - `data/ciob_gmao.db` (`SQLite WAL`) fait foi pour l'ensemble des postes.
   - Toute écriture passe par `src/server/routes/entityRoutes.ts` avec vérification `X-GMAO-API-TOKEN`, `ALLOWED_ENTITIES`, `serverRbacPolicy.ts` et numéro de `version`.
   - En cas de divergence (`409 Conflict`), aucun écrasement silencieux n'est autorisé : l'opérateur tranche explicitement via `ServerSyncConflictModal`.
   - Les sauvegardes automatiques du serveur utilisent `VACUUM INTO` via `src/server/persistence/backupScheduler.ts`.
2. **Mode Autonome (`SOLO` ou coupure réseau temporaire) :**
   - `DataGateway.ts` + `IndexedDB` assurent la continuité locale.
   - Les opérations en attente sont empilées dans `src/services/syncQueueService.ts` avec identifiant d'idempotence (`opId`) et reprise progressive (`Exponential Backoff + Jitter`).
3. **Export / Dossier Disque (`GMAO_Data` en mode `LOCAL_FOLDER_MIRROR` & Excel) :**
   - L'écriture vers Excel ou le dossier disque est strictement un **miroir sortant** (`writePolicy: 'mirror-only'`) ou une **sauvegarde** ; le démarrage (`AuthenticatedApp` ➔ `folderSyncService.bootstrapFromSavedHandle()`) ne recharge **jamais** automatiquement le dossier par-dessus SQLite Hôte ou `DataGateway`.
   - Toute réinjection de données passe obligatoirement par une action manuelle explicite (`loadLiveStateFromFolder` ou `src/services/import/unifiedImportPipeline.ts` via gabarits officiels JSON ou classeurs Excel Type A porteurs de `README_TYPE_A`).

---

## 3. Lignes Rouges Non-Négociables (Invariants de Sécurité & Cohérence)

1. **Invariant Mathématique du Stock (`Zero Double-Deduction`) :**
   - `stockActuel = stockInitial + entrées − sorties` est calculé **exclusivement** par `src/application/IncrementalStockIndex.ts` et `src/domain/pdr/services/StockCalculationService.ts` (avec garde serveur `src/server/stockInvariantGuard.ts`).
   - Aucune couche de stockage secondaire, aucun module `OPFS`, aucun index analytique et aucun moteur de recommandation ne peut muter `rawStock` directement ni contourner les mouvements de stock.
2. **Interdiction de SSOT Parallèle (`OPFS` / `DeltaWal` / `Columnar` / `MultiKey`) :**
   - `DeltaWalSnapshotStore` et `OpfsWorkerStorageBridge` sont confinés à la **reconstitution forensique en lecture seule** (`TimeTravelForensicService.ts`).
   - `ColumnarTelemetryStore` et `MultiKeyRelationalIndex` ne peuvent être branchés en production que comme **caches de lecture jetables** reconstruits depuis `useGmaoStore` / `DataGateway`.
3. **Zero Silent Seed & Purge Totale (`START_MODE === 'empty'`) :**
   - Une collection vide (`0` enregistrements) est un état d'usine valide. Aucun seed de démonstration ne peut être réinjecté automatiquement.
   - `DataGateway.clearAllForRealFactory()` doit purger de manière atomique : `localStorage`, `IndexedDB` (`app_data` et tous les object stores), `CYCLE_COUNT_SESSIONS`, `gmao_pending_deleted_ids_v1`, `GMAO_SyncQueue`, les clés legacy et les archives forensiques `OPFS` (`clearPersistedForensicWal`).
4. **Périmètre Serveur Fermé (`Fail-Closed`), Sécurité LOTO & Sel Legacy Dev-Only :**
   - Seules les clés explicitement déclarées dans `ALLOWED_ENTITIES` (`src/server/types.ts`, `58` entités) sont acceptées par `server.ts`.
   - Le garde-fou vital `src/server/lotoInvariantGuard.ts` rejette en `409 Conflict` (`LOTO_SAFETY_VIOLATION`) toute tentative de clôture (`CLOTURE`) ou de contournement d'un BT sous cadenas actif (`CONSIGNE`) sur `POST /api/gmao/state`, `POST/PUT /api/gmao/correctiveInterventions` et `POST /api/gmao/field-ledger/return`.
   - Le sel de repli legacy de `storageService.ts` (`getLegacyPersistenceSecret`, migration `NC1:/U2FsdGVkX1`) est **strictement réservé au développement** et refusé en production (`PROD` / `NODE_ENV=production`).

---

## 4. Registre Transparent des Écarts Connus (Suivi d'Assainissement)

Ce document reflète l'état **réel du code** sans embellissement :

| Sujet | État Actuel Constaté dans le Code | Risque / Limitation | Plan de Clôture |
| :--- | :--- | :--- | :--- |
| **5 clés des Piliers Usine** (`oeeShiftLogs`, `iluoPolyvalenceMatrix`, `tpmFuguaiTags`, `metrologyInstruments`, `metrologyMeasurements`) | **Clos (Étape 2 complétée)** : câblées de bout en bout dans `ALLOWED_ENTITIES` (`58`), `serverRbacPolicy.ts`, `lanStateMergeService.ts`, `serverSyncService.ts`, `DataGateway.loadFullServerState`, `AutoBackupService.tsx` et validées par test multi-clients SQLite (`plantPillarsLanSync.node.test.ts`). | Aucun écart de synchronisation LAN restant (`iluoPolyvalenceMatrix` & `metrologyInstruments` réservées `ADMIN / RESPONSABLE_MAINTENANCE` ; historique `metrologyMeasurements` protégé contre `DELETE` terrain). | **Terminé ✅** |
| **Lisibilité SSOT dans l'UI Paramètres (`Overview` + `Sauvegardes & Audit`)** | **Clos (G0-RESIDUAL)** : carte `StorageAuthorityClarityCard.tsx` affichée en vue complète dans `Vue d'ensemble` et en variante compacte dans `Sauvegardes & Audit` (au-dessus de SQLite `VACUUM INTO`, `GMAO_Data/` et Snapshots Navigateur), avec distinction explicite du moteur dégradé `memory-degraded` (RAM volatile). | Zéro ambiguïté utilisateur sur l'emplacement d'écriture actif ni entre sauvegardes SQLite et navigateur. | **Terminé ✅** |
| **Clés strictement locales au poste (`Device-Local Only`)** (`CYCLE_COUNT_SESSIONS`, `SLA_POLICY_CONFIG`) | **Clos (Décision G0-06 Option A)** : `gmao_cycle_count_sessions_v1` (`cycleCountService.ts`) et `gmao_sla_policy_config_v1` (`slaGovernanceService.ts`) sont volontairement **locales au poste navigateur uniquement** (hors `ALLOWED_ENTITIES` 58 de SQLite LAN), documentées ici et affichées dans `StorageAuthorityClarityCard`. `CYCLE_COUNT_SESSIONS` est purgée lors de `DataGateway.clearAllForRealFactory()`. | Non répliquées entre postes LAN ; toute évolution multi-postes future devra passer par la check-list Section 5. | **Décision Actée ✅** |
| **Preuve Opérationnelle Niveau B (LAN + Field Ledger + LOTO Serveur + Backup SQLite)** | **Clos (Étape 4 complétée)** : garde-fou serveur `lotoInvariantGuard.ts` branché sur toutes les routes de mutation + preuve bout-en-bout (`levelBOperationalSmokeAndFormal.node.test.ts`) couvrant BFS `FiniteStateModelChecker`, `fast-check`, retour `Field Ledger`, rayon d'impact IEC 81346, 4 vecteurs de rejet `409 LOTO_SAFETY_VIOLATION`, `VACUUM INTO`, chaîne SHA-256 et redémarrage à froid SQLite. | Preuve exécutée sur serveur HTTP/SQLite local réel ; test physique sur 2 terminaux Wi-Fi d'atelier reste à confirmer sur le terrain. | **Terminé ✅** |
| **`ColumnarTelemetryStore` & `MultiKeyRelationalIndex`** | Présents dans `src/infrastructure/storage/` avec tests unitaires (`HyperStorageArchitecture.test.ts`), **`0` import en production**. | Peuvent prêter à confusion sur leur statut s'ils ne sont pas marqués comme prototypes dérivés. | Restent **hors chemin d'écriture** ; activation future uniquement sur besoin mesuré (benchmark `> 50k` lignes) en cache de lecture pur. |

---

## 5. Liste de Contrôle Obligatoire pour Toute Future Évolution

Avant d'ajouter une nouvelle clé de persistance ou un nouvel adaptateur de stockage, chaque PR / agent doit vérifier ces **5 points** :

1. La clé est déclarée dans `STORAGE_KEYS` (`src/infrastructure/persistence/storageKeys.ts`) et documentée dans `docs/DATA_SSOT.md`.
2. Si la collection est volumineuse, elle figure dans `IDB_PRIMARY_KEYS` et est purgée dans `DataGateway.clearAllForRealFactory()`.
3. Si l'entité est partagée en équipe, elle est ajoutée conjointement à `ALLOWED_ENTITIES` (`src/server/types.ts`), à la politique RBAC (`src/core/security/serverRbacPolicy.ts`) et à `serverSyncService.ts`, avec test de synchronisation aller-retour.
4. La couche ne crée aucun second état mutable concurrent à `useGmaoStore` / `DataGateway` / `SQLite WAL`.
5. Aucune donnée de démonstration ne s'injecte automatiquement lorsque la collection est vide (`START_MODE === 'empty'`).
