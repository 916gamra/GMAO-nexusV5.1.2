---
id: page-dev-appearance
groupId: 07-settings-systeme
groupTitle: Paramètres Système, Sauvegardes & Registre d’Audit
docType: page
audience: developer
tabId: appearance
title: Architecture Shell — Barre Supérieure, Capsule d'Onglets, Sidebars & Sécurité UI
subtitle: Contrats techniques de Header.tsx, TabsCapsuleBar.tsx, FloatingSidebar / MobileSidebarDrawer, appearanceBootstrap.ts et copySelectionGuard.ts
summary: Référence d'architecture pour le shell applicatif desktop : modes de la capsule d'onglets (inline / floating_top / floating_bottom), décongestion adaptative TEAM_FULL vs SOLO_EXPERT, déduplication Header/Sidebar, hydratation Cold Boot et garde globale anti-sélection/anti-copie.
relatedTabs:
  - appearance
  - settings
  - settings_workspace_modes
---

# 🏗️ Architecture Shell : Barre Supérieure, Capsule d'Onglets, Sidebars & Sécurité UI

> **Module :** Shell & Ergonomie Système (`src/presentation/components/layout/*`)  
> **Composants clés :** `Header.tsx`, `TabsCapsuleBar.tsx`, `MainLayout.tsx`, `Sidebar.tsx`, `FloatingSidebar.tsx`, `MobileSidebarDrawer.tsx`, `AppearanceLayoutSelector.tsx`, `appearanceBootstrap.ts`  
> **Sécurité & Iconographie (Étape 1) :** `src/core/security/copySelectionGuard.ts`, `src/presentation/components/common/icons/CircuitBrainIcon.tsx`

---

## 1. Clés Canoniques SSOT & Hydratation Cold Boot (`appearanceBootstrap.ts`)

Toutes les préférences d'interface transitent exclusivement par `STORAGE_KEYS` (`src/infrastructure/persistence/storageKeys.ts`) — aucune chaîne brute dispersée :

| Clé `STORAGE_KEYS` | Nom persistant | Attribut `<html ...>` | Défaut |
| :--- | :--- | :--- | :--- |
| `SIDEBAR_STYLE` | `gmao_sidebar_style` | `data-sidebar-style` | `'floating'` |
| `SIDEBAR_BEHAVIOR` | `gmao_sidebar_behavior` | — | `'push'` |
| `SIDEBAR_THEME` / `THEME` | `gmao_sidebar_theme` / `gmao_theme` | `data-sidebar-theme` | `'light'` |
| `DESKTOP_SIDEBAR_COLLAPSED` | `gmao_desktop_sidebar_collapsed` | — | `'false'` |
| `TABS_CAPSULE_MODE` | `gmao_tabs_capsule_mode` | `data-tabs-capsule-mode` | `'inline'` |
| `DENSITY` | `gmao_density` | `data-density` | `'comfortable'` |
| `ACCENT_COLOR` | `gmao_accent_color` | `data-accent` | `'emerald'` |
| `ANIMATIONS` | `gmao_animations` | `data-animations` | `'on'` |
| `HEADER_CLOCK` | `gmao_header_clock` | — | `'true'` |

- **`applyAppearanceDomFromStorage()`** s'exécute avant le montage React (`main.tsx`) pour éviter tout flash au rechargement `F5`.
- **`normalizeTabsCapsuleMode(raw)`** garantit un fallback sûr (`'inline'`) contre toute valeur corrompue ou inconnue.
- Le mode sombre reste strictement cantonné à `data-sidebar-theme="dark"` (`documentElement.classList.remove('dark')`) afin de préserver la cohérence **Light UI Excel** de la zone métier.

---

## 2. Capsule d'Onglets Unifiée (`TabsCapsuleBar.tsx`) & Décongestion du `Header`

### 2.1 Pourquoi un composant SSOT `TabsCapsuleBar.tsx` ?
Auparavant, la barre de sous-onglets était intégrée dans `Header.tsx` avec `flex-1 min-w-0` tandis que les boutons de droite (`shrink-0`) cumulaient jusqu'à ~910px — ce qui écrasait la capsule à `0px` sur les écrans `1024px–1440px`, notamment en mode `SOLO_EXPERT` (ajout du badge `SOLO EXPERT` + cloche Maker-Checker encore affichée à vide).

### 2.2 Trois modes d'affichage (`TabsCapsuleMode`)
1. **`inline` (dans `Header.tsx`) :**
   - Protégé par une largeur minimale (`min-w-[130px] sm:min-w-[175px]`) avec défilement horizontal fluide et chevrons `ChevronLeft/Right` dès 3 sous-onglets.
   - Décongestion dynamique du `Header` :
     - Fil d'Ariane compacté (`hidden xl:flex` en mode flottant si `childTabs.length > 1`).
     - Libellés secondaires (`SOLO EXPERT` ➔ `SOLO`, `Sync Serveur`, `Export`, `À valider`) basculés à `2xl:inline` tant que les onglets inline sont actifs.
     - `ShellModeSwitcher` masqué sous `xl` en barre fixe déployée + onglets inline.
     - Cloche Maker-Checker (`header-notifications-bell`) strictement conditionnée à `canViewValidation` (masquée en `SOLO_EXPERT` et pour `TECHNICIEN`/`OPERATEUR`/`VIEWER`).
2. **`floating_top` (dans `MainLayout.tsx`) :**
   - Capsule verre `sticky` positionnée sous le `Header` (`z-25`), centrée dynamiquement sur la zone utile (`lg:ml-[270px]` en barre fixe, `lg:pl-20`/`lg:pl-16` en dock flottant), rendue uniquement pour les modules multi-onglets (`childTabs.length > 1`).
   - Libère intégralement le centre du `Header` (fil d'Ariane large + libellés complets).
3. **`floating_bottom` (dans `MainLayout.tsx`) :**
   - Capsule verre `fixed bottom-3 sm:bottom-4` centrée sur la zone utile, avec dégagement bas automatique du `<main>` (`pb-24 lg:pb-24`) pour éviter tout recouvrement des paginations ou pieds de tableaux.
   - Inclut deux contrôles rapides (`data-testid="tabs-capsule-toggle-position"` pour basculer **Haut ⇄ Bas**, et `data-testid="tabs-capsule-pin-inline"` pour réintégrer en barre supérieure), synchronisés via `STORAGE_KEYS.TABS_CAPSULE_MODE` et l'événement unique `gmao_appearance_changed`.

### 2.3 Garde Fail-Closed & Projection Workspace
- `TabsCapsuleBar` filtre chaque sous-onglet par **`AuthorizationService.canAccessTab(currentUser, child.id)`** **ET** **`isTabVisibleInWorkspace(child.id, workspaceProfile)`**.
- Si `currentUser === null`, aucun onglet ni compteur n'est rendu.

---

## 3. Audit & Déduplication des Barres Latérales (`Sidebar.tsx`, `FloatingSidebar.tsx`, `MobileSidebarDrawer.tsx`)

En mode **`standard`** (barre latérale fixe desktop `270px`), `Header.tsx` et `MobileSidebarDrawer.tsx` coexistent à l'écran dès `lg` (`>= 1024px`). Pour éliminer tout doublon sans pénaliser les écrans mobiles/tablettes (`< 1024px`) :

- **Actions Excel (`data-testid="sidebar-mobile-excel-actions"`) :** Export Excel Type B & Import Type A dans `MobileSidebarDrawer` sont bornés à `flex lg:hidden` (le `Header` porte le menu unifié 4 classeurs + Import Type A sur desktop).
- **Installation PWA (`data-testid="sidebar-mobile-pwa-install"`) :** bornée à `lg:hidden` dans la barre latérale (`Header` porte `<PWAInstallButton variant="header" />`).
- **Badge `SOLO` (`data-testid="sidebar-solo-expert-badge"`) :** en `isFixedDesktop`, borné à `inline-flex lg:hidden` (`Header` porte la pilule interactive `header-workspace-mode-pill`).
- **Carte Utilisateur & Brand :** en mode fixe déployé, `Header` masque son propre brand et menu utilisateur sur `lg+` (`lg:hidden`) et les réaffiche automatiquement lorsque la barre latérale fixe est repliée (`desktopSidebarCollapsed === true`).

---

## 4. Sécurité d'Interface & Identité Visuelle (Étape 1)

### 4.1 Garde Globale Anti-Sélection & Anti-Copie (`src/core/security/copySelectionGuard.ts` + `src/index.css`)
- **Initialisation :** `installCopySelectionGuard()` est exécuté au démarrage dans `src/main.tsx` en phase `capture`.
- **Blocage défensif :** intercepte `copy`, `cut`, `selectstart`, `dblclick` (efface toute sélection sur les champs texte), `select` (rabat la plage `selectionStart === selectionEnd` sur les types d'input compatibles), `dragstart` (éléments non `draggable="true"`), ainsi que `Ctrl/Cmd+C`, `Ctrl/Cmd+X`, `Ctrl/Cmd+A`.
- **Préservation ergonomique :** la frappe normale, le déplacement du curseur, `Backspace/Delete` et le collage (`Ctrl/Cmd+V`) restent pleinement opérationnels.
- **Copie explicite autorisée :** les boutons de copie dédiés appellent `copyToClipboardGuarded(text)` (API `navigator.clipboard.writeText` + fallback sécurisé `execCommand` temporaire) sans jamais réouvrir la sélection libre dans le DOM. Les classes `select-text` résiduelles ont été retirées (`MouvementsJournalTable.tsx`, `GuideView.tsx`).

### 4.2 Icône SSOT Cerveau Électronique (`CircuitBrainIcon.tsx`)
- Extrait du `NeuralLoader.tsx` comme source unique de vérité (`src/presentation/components/common/icons/CircuitBrainIcon.tsx`).
- Remplace les icônes `Sparkles` (évocatrices d'assistants IA) dans `ContextualGuideCard.tsx`, `DashboardHeaderBanner.tsx`, `ShellModeSwitcher.tsx` (`Laptop`) et `AppearanceLayoutSelector.tsx` (`Sliders`).

---

## 5. Couverture de Tests Automatisés

- `src/tests/unit/CopySelectionGuardAndIconStep1.test.tsx` — vérification de `CircuitBrainIcon`, blocage anti-sélection/anti-copie dans les champs, préservation de `Ctrl+V` et `copyToClipboardGuarded`.
- `src/tests/unit/LayoutHeaderSidebarPhaseA.test.tsx` — sécurité Fail-Closed, Cold Boot, SSOT `navConfig`, ergonomie `FloatingSidebar`, et localisation FR/AR/EN.
- `src/tests/unit/LayoutTabsCapsuleAndSidebarStep2.test.tsx` — hydratation `data-tabs-capsule-mode`, visibilité de la capsule en `SOLO_EXPERT` dans les 3 modes, bascule directe `floating_top ⇄ floating_bottom`, réserve basse `MainLayout`, déduplication `MobileSidebarDrawer`, et aperçu en direct `AppearanceLayoutSelector`.
