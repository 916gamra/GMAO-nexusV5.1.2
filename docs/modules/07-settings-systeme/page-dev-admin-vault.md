---
id: page-dev-settings-admin-vault
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: architecture
audience: developer
tabId: settings_admin
title: Architecture Sécurité — Portail Double Clé (AND), Sessions HMAC, Coffre-Fort AES-256-GCM & Reset Protégé
summary: Spécification d'ingénierie complète du socle cryptographique et d'authentification de CIOB GMAO Nexus : Double Clé AND (PBKDF2 600k), sessions signées HMAC-SHA256 Fail-Closed, défense anti-bruteforce chiffrée persistante, réinitialisation usine à double clé avec purge multi-couches, et portail adaptatif SOLO_EXPERT / TEAM_FULL.
relatedTabs:
  - settings_admin
  - settings
  - utilisateurs
---

# 💻 Architecture Sécurité & Authentification : Portail Double Clé, Coffre-Fort & Gouvernance (`#settings_admin`)

> **Public :** Architectes Logiciels, Ingénieurs Sécurité, Développeurs Core & Auditeurs Techniques.  
> **Composants & Services Sources :**
> - `src/core/security/AuthService.ts` — Moteur d'authentification `AND`, sessions signées HMAC-SHA256 et vérification Dual-Key de réinitialisation.
> - `src/core/security/LicenseGateService.ts` — Verrou d'activation local (`ILicenseRecord`), dérivation PBKDF2-SHA256 (600 000 itérations) et parseur `.lic / .json`.
> - `src/core/security/SecurityService.tsx` — Chiffrement authentifié AES-256-GCM, séparation de clés WebCrypto non extractibles (`gmao_security_keystore_v1`) et purge cryptographique.
> - `src/context/AuthContext.tsx` — Validation Zod (`LoginSchema`), anti-bruteforce chiffré persistant (`STORAGE_KEYS.LOGIN_ATTEMPTS`) et orchestration de `authorizedFactoryReset`.
> - `src/presentation/pages/auth/LoginScreen.tsx` & `src/presentation/components/auth/FactoryResetDualKeyModal.tsx` — Portail adaptatif `SOLO_EXPERT` / `TEAM_FULL` et modale de formatage protégé.
> - `src/utils/vaultService.ts` — Coffre-fort local chiffré AES-256-GCM.
> **Garde RBAC (`#settings_admin`) :** `settings.manage` **ET** `users.manage` (`ADMIN` uniquement).

---

## 1. Philosophie d'Authentification : Double Clé Cryptographique (`AND` Strict)

**CIOB GMAO Nexus** repose sur une séparation rigoureuse de deux secrets indépendants, évalués conjointement selon une logique booléenne **`AND`** stricte (aucun raccourci `PIN-only` ni `Password-only`) :

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                     PORTAIL D'AUTHENTIFICATION (AND)                       │
├────────────────────────────────────────────────────────────────────────────┤
│  CLÉ 1 : Code d'Activation Local (Verrou d'Installation / Poste)           │
│    • Stockage : STORAGE_KEYS.LICENSE_RECORD (`gmao_license_record_v1`)     │
│    • Vérification : PBKDF2-HMAC-SHA256 (600 000 itérations + sel 128-bit)  │
│    • Empreinte publique non réversible : `LIC-FPR-XXXX-XXXX-XXXX`          │
│                                                                            │
│                                  ET (AND)                                  │
│                                                                            │
│  CLÉ 2 : Mot de Passe Individuel du Compte (Identité RBAC / Personnel)     │
│    • Stockage : STORAGE_KEYS.AUTH_ACCOUNTS (`gmao_auth_accounts_v2`)       │
│    • Vérification : PBKDF2-HMAC-SHA256 (600 000 itérations, sel par compte)│
│    • Invariant : Clé 1 !== Clé 2 imposé à l'activation et à la rotation    │
└────────────────────────────────────┬───────────────────────────────────────┘
                                     ▼
            [ Évaluation Parallèle + Rejet Pass-the-Hash ]
              • looksLikeStoredVerifierOrHash() bloque tout
                hash `pbkdf2:v1:...`, enveloppe `AG1:...` ou digest hex
              • Erreur générique uniforme (zéro fuite d'oracle)
                                     │
                                     ▼
            [ Session Signée HMAC-SHA256 + Coffre AES-256-GCM ]
```

---

## 2. Intégrité des Sessions Signées (`Fail-Closed`) & Séparation de Clés

### 2.1 Vérification Stricte `Fail-Closed` (`AuthService.getCurrentUser`)
- Chaque session active est encapsulée dans une enveloppe `{ token, payload }` signée par **HMAC-SHA256** et isolée dans `sessionStorage` (`gmao_session_v2`), jamais en clair dans `localStorage`.
- **Politique `Fail-Closed` absolue :** Tout objet JSON non signé, altéré, incomplet (`token` absent, `username`/`role` manquants) ou dont la signature HMAC échoue est **immédiatement rejeté et purgé** via `logout()`. Aucun chemin de promotion automatique d'une session brute non signée n'existe.
- **Renouvellement glissant :** Au-delà de 24 h d'âge (`iat`), une session valide est re-signée de manière transparente.

### 2.2 Séparation Cryptographique Non-Extractible (`SecurityService`)
- La clé d'enveloppement AES-256-GCM est générée via WebCrypto (`extractable: false`) et conservée exclusivement dans une base IndexedDB isolée (`gmao_security_keystore_v1`), tandis que le secret d'exécution déballé demeure uniquement en mémoire vive (RAM).
- **Coffre-Fort Zero-Knowledge (`vaultService.ts`) :** Les artefacts du coffre (`gmao_vault_salt_v2`, `gmao_vault_cipher_v2`, `gmao_vault_iv_v2`, `gmao_vault_pin_hash_v2`) sont chiffrés en AES-256-GCM et strictement masqués du DOM ainsi que des exports de diagnostic.

---

## 3. Défense Anti-Bruteforce Chiffrée & Persistante (`STORAGE_KEYS.LOGIN_ATTEMPTS`)

- Les compteurs d'échecs par identifiant et par opération critique (`__factory_reset_attempts__`, `__pin_login_attempts__`) sont chiffrés en **AES-256-GCM** et persistés dans `localStorage` sous la clé canonique `STORAGE_KEYS.LOGIN_ATTEMPTS` (`gmao_login_attempts_v1`).
- **Lecture fraîche à chaque tentative :** Le moteur relit l'état chiffré persistant à chaque vérification, garantissant qu'un rechargement de page ou l'ouverture d'un nouvel onglet ne contourne jamais le verrouillage temporaire (**5 échecs consécutifs ➔ blocage 15 minutes**).
- Les enregistrements expirés sont automatiquement purgés afin de garder le stockage propre.

---

## 4. Réinitialisation Usine Protégée à Double Clé (`FactoryResetDualKeyModal`)

La réinitialisation complète depuis le portail de connexion suit une architecture **défense en profondeur** :

1. **Contrôle discret non intrusif :** Le déclencheur en pied de portail reste volontairement discret pour éviter toute manipulation accidentelle tout en restant accessible aux équipes techniques.
2. **Garde Double Clé (`AuthService.verifyDualKeyForFactoryReset`) :**
   - Sur un poste activé, le bouton destructeur reste **verrouillé** tant que **Clé 1** (Code d'activation local) **ET Clé 2** (Mot de passe `@admin`) ne sont pas saisies.
   - Les deux secrets sont vérifiés en parallèle (`Promise.all`) sous la même protection anti-bruteforce persistante et sans fuite d'oracle.
   - Sur un poste non encore activé (dépannage pré-activation), une saisie explicite du mot `RESET` est exigée.
3. **Purge Intégrale Multi-Couches (`performFactoryResetWipe`) :**
   - Révocation de session serveur LAN + `authService.logout()` + nettoyage du coffre RAM (`vaultService.clearMasterPin`).
   - Vidage de tous les object stores et suppression complète de la base `CIOB_GMAO_INDUSTRIAL_DB` (`indexedDBService.wipeAllStoresAndDeleteDb()`).
   - Purge complète du keystore cryptographique non extractible `gmao_security_keystore_v1` (`SecurityService.purgeKeystore()`).
   - Nettoyage final de `localStorage` et `sessionStorage` suivi d'un redémarrage propre.

---

## 5. Ergonomie du Portail & Adaptation `SOLO_EXPERT` / `TEAM_FULL`

- **Architecture à 2 onglets + Bandeau `Clé 1` rétractable (`LoginScreen.tsx`) :**
  - L'onglet **`Connexion`** concentre l'attention sur l'authentification quotidienne : lorsque la `Clé 1` est déjà mémorisée sur le poste ou importée via `.lic`, son bandeau se rétracte automatiquement en une ligne de statut discrète (`Clé 1 : Mémorisée / Prête`).
  - L'onglet **`Clé 1 & Poste`** regroupe l'empreinte `LIC-FPR-...`, l'import `.lic / .json` et l'option de mémorisation sur terminal d'atelier.
- **Adaptation native au mode d'exploitation (`useWorkspaceProfile`) :**
  - En **`SOLO_EXPERT`**, le portail présente une carte focalisée **`@admin (Solo Expert — SOLO_DIRECT)`** sans grille multi-rôles superflue, tout en conservant un lien discret vers les comptes d'équipe si besoin.
  - Pour le compte **`@admin`**, un sélecteur de mode d'ouverture (**`Solo Expert` ⇄ `Équipe Complète`**) est disponible au portail et dans l'assistant d'activation initiale.
  - **Invariant de sécurité `Fail-Closed` :** Le changement de `WORKSPACE_PROFILE` choisi au portail n'est **jamais** appliqué avant la validation cryptographique complète des 2 clés et la confirmation du rôle `ADMIN`.
