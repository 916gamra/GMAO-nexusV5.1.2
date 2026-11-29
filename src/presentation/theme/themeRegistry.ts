/**
 * NEXUS GMAO — Extensible 60-30-10 Theme & Accent Registry (SSOT)
 *
 * Adding a future accent color requires ONLY:
 * 1. Appending one typed entry to `ACCENT_THEMES` below.
 * 2. Defining its matching `[data-accent="<id>"]` CSS custom properties in `src/index.css`.
 *
 * Operational safety semantics (Emerald=OK, Amber=Alert, Rose=Critical) remain
 * strictly immutable across every accent theme and display mode.
 */

export type AccentThemeId = 'blue' | 'emerald' | 'indigo' | 'slate';

export type WorkspaceThemeMode = 'light' | 'sidebar_dark' | 'dark';

export interface AccentThemeDefinition {
  id: AccentThemeId;
  label: string;
  subtitle: string;
  swatchClass: string;
  borderActiveClass: string;
  hexPrimary: string;
  hexDeep: string;
}

export const DEFAULT_ACCENT_ID: AccentThemeId = 'blue';
export const DEFAULT_THEME_MODE: WorkspaceThemeMode = 'light';

export const ACCENT_THEMES: readonly AccentThemeDefinition[] = [
  {
    id: 'blue',
    label: 'Bleu Nexus',
    subtitle: 'Signature officielle',
    swatchClass: 'bg-[#3c8ce0]',
    borderActiveClass: 'border-[#3c8ce0]',
    hexPrimary: '#3c8ce0',
    hexDeep: '#247ad3',
  },
  {
    id: 'emerald',
    label: 'Vert Usine',
    subtitle: 'Classique atelier',
    swatchClass: 'bg-emerald-600',
    borderActiveClass: 'border-emerald-600',
    hexPrimary: '#10b981',
    hexDeep: '#059669',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    subtitle: 'Ingénierie & Bureau',
    swatchClass: 'bg-indigo-600',
    borderActiveClass: 'border-indigo-600',
    hexPrimary: '#6366f1',
    hexDeep: '#4f46e5',
  },
  {
    id: 'slate',
    label: 'Ardoise',
    subtitle: 'Neutre industriel',
    swatchClass: 'bg-slate-700',
    borderActiveClass: 'border-slate-700',
    hexPrimary: '#64748b',
    hexDeep: '#475569',
  },
] as const;

const VALID_ACCENT_IDS = new Set<string>(ACCENT_THEMES.map((t) => t.id));

export function normalizeAccentColor(raw: unknown): AccentThemeId {
  const clean = String(raw || '')
    .trim()
    .toLowerCase();
  if (VALID_ACCENT_IDS.has(clean)) {
    return clean as AccentThemeId;
  }
  return DEFAULT_ACCENT_ID;
}

export function normalizeThemeMode(raw: unknown): WorkspaceThemeMode {
  const clean = String(raw || '')
    .trim()
    .toLowerCase();
  if (clean === 'dark' || clean === 'sidebar_dark' || clean === 'light') {
    return clean;
  }
  return DEFAULT_THEME_MODE;
}

/**
 * Resolves whether the navigation sidebar itself should render in dark contrast.
 * Both `sidebar_dark` (Contrast mode) and `dark` (Full Dark mode) render a dark sidebar.
 */
export function isSidebarDarkForMode(mode: WorkspaceThemeMode): boolean {
  return mode === 'dark' || mode === 'sidebar_dark';
}
