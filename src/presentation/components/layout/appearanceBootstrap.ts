import { STORAGE_KEYS } from '../../../infrastructure/persistence/storageKeys';
import { storageService } from '../../../utils/storageService';
import { AuthorizationService, type AuthActorInput } from '../../../core/security/AuthorizationService';
import { isTechnicianRole } from '../../../core/security/technicianScope';

export type TabsCapsuleMode = 'inline' | 'floating_top' | 'floating_bottom';

export function normalizeTabsCapsuleMode(raw: unknown): TabsCapsuleMode {
  const clean = String(raw || '').trim().toLowerCase();
  if (clean === 'floating_top' || clean === 'floating_bottom' || clean === 'inline') {
    return clean;
  }
  return 'inline';
}

export interface AppliedAppearanceDomState {
  accentColor: string;
  density: 'comfortable' | 'compact';
  theme: 'light' | 'dark';
  animations: 'on' | 'off';
  deviceMode: string;
  sidebarStyle: string;
  tabsCapsuleMode: TabsCapsuleMode;
}

/**
 * Hydrates root <html> visual attributes from canonical STORAGE_KEYS before React mounts
 * (Cold Boot SSOT) so F5 reloads preserve density, accent, dark sidebar/theme, tabs capsule mode, and animation prefs.
 */
export function applyAppearanceDomFromStorage(
  doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): AppliedAppearanceDomState {
  const accentColor = String(storageService.getItem(STORAGE_KEYS.ACCENT_COLOR) || 'emerald');
  const rawDensity = String(storageService.getItem(STORAGE_KEYS.DENSITY) || 'comfortable');
  const density: 'comfortable' | 'compact' = rawDensity === 'compact' ? 'compact' : 'comfortable';
  const rawTheme = String(
    storageService.getItem(STORAGE_KEYS.THEME) ||
      storageService.getItem(STORAGE_KEYS.SIDEBAR_THEME) ||
      'light'
  );
  const theme: 'light' | 'dark' = rawTheme === 'dark' ? 'dark' : 'light';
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
    doc.documentElement.setAttribute('data-sidebar-theme', theme);
    doc.documentElement.setAttribute('data-tabs-capsule-mode', tabsCapsuleMode);
    // Keep workspace strictly coherent in Light UI Excel; dark contrast is scoped to navigation/sidebars via data-sidebar-theme="dark"
    doc.documentElement.classList.remove('dark');
  }

  return { accentColor, density, theme, animations, deviceMode, sidebarStyle, tabsCapsuleMode };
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
