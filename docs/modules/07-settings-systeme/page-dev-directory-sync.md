---
id: page-dev-directory-sync
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: architecture
audience: developer
tabId: settings_directory
title: Spécification Technique — Synchronisation Réseau Local LAN (server.ts)
summary: Architecture de la synchronisation multi-clients en réseau local d'atelier. Spécification des routes API Express, de l'authentification X-GMAO-API-TOKEN, des files d'écriture sérialisées et de la détection de conflits HTTP 409.
relatedTabs:
  - settings_directory
  - settings
  - settings_backup_audit
---

# 💻 Spécification Développeur : Synchronisation Réseau Local LAN (`#settings_directory`)

> **Public :** Développeurs Backend, Administrateurs Réseau Industriel & Modèles IA.  
> **Composant source :** `src/presentation/pages/settings/components/SettingsDirectoryTab.tsx`  
> **Serveur hôte :** `server.ts` (Node.js / Express sur port 3000).  
> **Politique de sécurité :** `src/core/security/serverRbacPolicy.ts`.

---

## 1. Topologie de Synchronisation Réseau Local

En atelier de fabrication, les techniciens équipés de tablettes WiFi et les chefs de poste sur PC communiquent avec une instance centrale de **CIOB GMAO Nexus v5.0.2** hébergée sur un PC serveur de l'usine :

```text
[ Client Web Tablette ] ──┐
                          │ HTTP REST + Headers
[ Client Web Bureau ]   ──┼──► [ server.ts (Port 3000) ]
                          │      ├── Auth Guard (X-GMAO-API-TOKEN)
[ Client Web Magasin ]  ──┘      ├── RBAC Filter (x-gmao-role)
                                 ├── Concurrency Lock (Version check)
                                 └── File sérialisée writeQueue
                                          │
                                          ▼
                                   database.json (SSOT)
```

---

## 2. Spécification des En-Têtes & Sécurité API

Toutes les requêtes vers le serveur hôte doivent inclure les en-têtes obligatoires :

```http
POST /api/sync/push HTTP/1.1
Host: 192.168.1.50:3000
Content-Type: application/json
X-GMAO-API-TOKEN: secret_lan_token_ciob_2026
x-gmao-role: SUPERVISEUR
x-gmao-user-id: USR-004
```

### Règles de Contrôle d'Accès Serveur (`serverRbacPolicy.ts`) :
1. **Validation du Jeton :** Si `X-GMAO-API-TOKEN` est absent ou invalide ➔ Rejet immédiat avec statut `401 Unauthorized`.
2. **Filtrage des Entités Autorisées (`ALLOWED_ENTITIES`) :** Seules les entités déclarées dans l'allowlist peuvent être écrites.
3. **Contrôle de Rôle :** Les opérations administratives de bas niveau (purge usine, écriture brute) nécessitent impérativement `x-gmao-role: ADMIN`.

---

## 3. Mécanisme Anti-Collision & Détection de Conflits (`409 Conflict`)

Pour empêcher qu'un technicien n'écrase par inadvertance les modifications apportées simultanément par un autre collègue :
- Chaque écriture transporte un numéro de version incrémental (`version`).
- Si la version soumise est inférieure à la version stockée sur le serveur hôte ➔ Le serveur répond par un code d'erreur `HTTP 409 Conflict`.
- Le client déclenche alors un mécanisme de réconciliation automatique ou invite l'utilisateur à actualiser son état local avant de renvoyer sa transaction.

---

## 4. Écritures Atomiques Sérialisées (`writeQueue`)

Afin d'éliminer toute condition de course (race condition) et tout risque de corruption de fichier lors d'écritures concurrentes :
```typescript
// server.ts : Sérialisation synchrone des écritures
const writeQueue = new SerialTaskQueue();

function saveDatabaseAtomically(data: AppState): Promise<void> {
  return writeQueue.enqueue(async () => {
    const tmpPath = `${DB_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, DB_PATH); // Opération atomique synchrone garantie par l'OS
  });
}
```

---

## 5. File d'Attente Hors-Ligne Idempotente (`SyncQueueService` — Outbox Durci)

Lorsque la connexion Wi-Fi d'atelier est interrompue, `serverSyncService.ts` met en file les écritures dans `src/services/syncQueueService.ts` (stockage IndexedDB `GMAO_SyncQueue`) avec les garanties suivantes :
1. **Identifiants monotones & clé d'idempotence (`opId`) :** chaque opération possède un `opId` unique qui déduplique les ajouts en attente et ignore toute ré-exécution d'une opération déjà acquittée.
2. **Traçabilité de révision (`baseRev`) :** `PUSH_SERVER_STATE` embarque la dernière révision serveur connue (`lastServerVersion`).
3. **Backoff exponentiel avec gigue (`nextRetryAt`) :** les échecs transitoires espacent automatiquement les essais (`1,5 s` à `60 s` ± 20 %) tout en permettant une reprise immédiate au retour réseau (`online`), au retour au premier plan (`visibilitychange`), ou via le bouton manuel **« Rejouer la file »** (`ignoreBackoff: true`).
4. **Référence complète :** `docs/WEB_WORKERS_AND_OFFLINE_OUTBOX.md`.

---

## 6. Découverte LAN Optionnelle `mDNS` (`UDP 5353`) & Repli Garanti `QR / IP`

- Le module `src/server/network/mdnsAdvertiser.ts` implémente un répondeur `RFC 6762 / RFC 6763` sans dépendance externe (`node:dgram`), **désactivé par défaut** et configurable soit via les variables d'environnement initiales (`GMAO_ENABLE_MDNS`, `GMAO_MDNS_HOSTNAME`), soit à chaud par un `ADMIN` via `PUT /api/network/mdns` (persisté dans `gmao_meta` avec trace `MDNS_CONFIG_UPDATED` dans le journal d'audit chaîné).
- La gouvernance opérationnelle de l'Hôte LAN (`backupRetention` entre `1` et `100` sauvegardes SQLite, et `requireSyncPin` imposant un code PIN atelier sur `/api/sync/*`) est configurable à chaud par un `ADMIN` via `PUT /api/network/host-config` directement dans `SettingsDirectoryTab.tsx` (persisté dans `gmao_meta` sous `backup_retention` / `sync_require_pin` avec audit chaîné `HOST_CONFIG_UPDATED` et restitution dans `GET /api/network/info` et `GET /api/security/env-status`).
- L'endpoint `GET /api/security/env-status` (`ADMIN` vérifié uniquement) expose l'état de conformité en **lecture seule** (`CONFIGURED | WEAK | MISSING`) de `GMAO_API_TOKEN` et `GMAO_SESSION_SECRET`, sans jamais divulguer ni modifier aucune valeur secrète.
- En cas de VLAN industriel bloquant `UDP 5353`, le bind échoue en douceur (`active: false`) sans jamais interrompre le serveur HTTP, et `GET /api/network/info` retourne l'état réel `mdns` avec `fallbackMode: 'qr-and-manual-ip'`.
- Le **QR Code hors-ligne** (`qrcode`) et la saisie **IP manuelle** demeurent la voie principale garantie dans `SettingsDirectoryTab.tsx`.
- **Référence complète :** `docs/MDNS_AND_STREAMING_IMPORT.md`.

