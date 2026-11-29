import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { storageService } from '../../../utils/storageService';
import { AuthorizationService, type AuthActorInput } from '../../../core/security/AuthorizationService';
import { isTechnicianRole } from '../../../core/security/technicianScope';
import {
  DEFAULT_ACCENT_ID,
  isSidebarDarkForMode,
  normalizeAccentColor,
  normalizeThemeMode,
  type AccentThemeId,
  type WorkspaceThemeMode,
} from '../../theme/themeRegistry';

export type TabsCapsuleMode = 'inline' | 'floating_top' | 'floating_bottom';

export function normalizeTabsCapsuleMode(raw: unknown): TabsCapsuleMode {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'floating_top' || clean === 'floating_bottom' || clean === 'inline') {
    return clean;
  }
  return 'inline';
}

export interface AppliedAppearanceDomState {
  accentColor: AccentThemeId;
  density: 'comfortable' | 'compact';
  theme: WorkspaceThemeMode;
  sidebarTheme: 'light' | 'dark';
  animations: 'on' | 'off';
  deviceMode: string;
  sidebarStyle: string;
  tabsCapsuleMode: TabsCapsuleMode;
}

/**
 * Applies the 3-mode theme architecture (`light` | `sidebar_dark` | `dark`) atomically to <html>:
 * - `light`: full Light workspace + Light sidebar (`data-theme="light"`, `data-sidebar-theme="light"`, no `.dark`)
 * - `sidebar_dark`: Light workspace + Dark contrast sidebar (`data-theme="sidebar_dark"`, `data-sidebar-theme="dark"`, no `.dark`)
 * - `dark`: full Deep Industrial Slate Dark Mode (`data-theme="dark"`, `data-sidebar-theme="dark"`, `.dark` enabled)
 */
export function applyThemeModeToDocument(
  mode: WorkspaceThemeMode,
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): void {
  if (!doc?.documentElement) return;
  const normalized = normalizeThemeMode(mode);
  const sidebarDark = isSidebarDarkForMode(normalized);
  doc.documentElement.setAttribute('data-theme', normalized);
  doc.documentElement.setAttribute('data-sidebar-theme', sidebarDark ? 'dark' : 'light');
  if (normalized === 'dark') {
    doc.documentElement.classList.add('dark');
  } else {
    doc.documentElement.classList.remove('dark');
  }
}

/**
 * Hydrates root <html> visual attributes from canonical STORAGE_KEYS before React mounts
 * (Cold Boot SSOT) so F5 reloads preserve density, accent, 3-mode theme, tabs capsule mode, and animation prefs.
 */
export function applyAppearanceDomFromStorage(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): AppliedAppearanceDomState {
  const accentColor = normalizeAccentColor(
    storageService.getItem(STORAGE_KEYS.ACCENT_COLOR) || DEFAULT_ACCENT_ID
  );
  const rawDensity = String(storageService.getItem(STORAGE_KEYS.DENSITY) || 'comfortable');
  const density: 'comfortable' | 'compact' = rawDensity === 'compact' ? 'compact' : 'comfortable';
  const storedTheme = storageService.getItem(STORAGE_KEYS.THEME);
  const storedSidebarTheme = storageService.getItem(STORAGE_KEYS.SIDEBAR_THEME);
  const theme: WorkspaceThemeMode = storedTheme
    ? normalizeThemeMode(storedTheme)
    : storedSidebarTheme === 'dark'
      ? 'sidebar_dark'
      : 'light';
  const sidebarTheme: 'light' | 'dark' = isSidebarDarkForMode(theme) ? 'dark' : 'light';
  const animations: 'on' | 'off' =
    storageService.getItem(STORAGE_KEYS.ANIMATIONS) === 'false' ? 'off' : 'on';
  const deviceMode = String(storageService.getItem(STORAGE_KEYS.DEVICE_MODE) || 'auto');
  const sidebarStyle = String(storageService.getItem(STORAGE_KEYS.SIDEBAR_STYLE) || 'floating');
  const tabsCapsuleMode = normalizeTabsCapsuleMode(
    storageService.getItem(STORAGE_KEYS.TABS_CAPSULE_MODE)
  );

  if (doc?.documentElement) {
    doc.documentElement.setAttribute('data-accent', accentColor);
    doc.documentElement.setAttribute('data-density', density);
    doc.documentElement.setAttribute('data-animations', animations);
    doc.documentElement.setAttribute('data-device-mode', deviceMode);
    doc.documentElement.setAttribute('data-sidebar-style', sidebarStyle);
    doc.documentElement.setAttribute('data-tabs-capsule-mode', tabsCapsuleMode);
    applyThemeModeToDocument(theme, doc);
  }

  return {
    accentColor,
    density,
    theme,
    sidebarTheme,
    animations,
    deviceMode,
    sidebarStyle,
    tabsCapsuleMode,
  };
}

/**
 * Fail-closed guard for Validation Center navigation badges and shortcuts.
 * Prevents unauthenticated sessions, TECHNICIEN, OPERATEUR, and VIEWER from accessing
 * validation badges while keeping the hub accessible in both TEAM_FULL and SOLO_EXPERT for ADMIN.
 */
export function canViewMakerCheckerValidation(user: AuthActorInput): boolean {
  if (!user) return false;
  const actorObj = typeof user === 'string' ? { role: user } : { role: user.role };
  if (isTechnicianRole(actorObj)) return false;
  return AuthorizationService.canAccessTab(user, 'validation_center');
}
