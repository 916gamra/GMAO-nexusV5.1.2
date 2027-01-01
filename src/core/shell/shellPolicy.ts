import { useState, useEffect, useCallback } from 'react';
import { STORAGE_KEYS } from '../../infrastructure/persistence/storageKeys';
import { getSafeLocalStorage } from '../../infrastructure/persistence/safeStorage';

export const SHELL_OVERRIDE_STORAGE_KEY = 'gmao_shell_override';
export const SHELL_POLICY_CHANGED_EVENT = 'gmao_shell_policy_changed';

export type ShellMode = 'auto' | 'desktop' | 'mobile';
export type ResolvedShell = 'desktop' | 'mobile';
export type ShellOverrideSource = 'query' | 'storage' | 'default';

export interface ShellEnvironmentSnapshot {
  innerWidth: number;
  pointerCoarse: boolean;
  maxTouchPoints: number;
}

export interface ShellPolicyState {
  mode: ShellMode;
  resolved: ResolvedShell;
  source: ShellOverrideSource;
}

export function isValidShellMode(value: unknown): value is ShellMode {
  return value === 'auto' || value === 'desktop' || value === 'mobile';
}

/**
 * 1) Parse ?shell=mobile | ?shell=desktop | ?shell=auto from URL query string
 */
export function parseShellQueryParam(search?: string): ShellMode | null {
  const rawSearch =
    typeof search === 'string'
      ? search
      : typeof window !== 'undefined' && window.location
      ? window.location.search
      : '';

  if (!rawSearch) return null;
  try {
    const params = new URLSearchParams(rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`);
    const val = params.get('shell')?.trim().toLowerCase();
    if (isValidShellMode(val)) {
      return val;
    }
  } catch {
    // ignore malformed query strings
  }
  return null;
}

/**
 * 1b) Parse #mobile | #desktop from URL hash (e.g. LAN Host QR code `http://IP:3000/#mobile`
 * or printed machine stickers `/?machine_qr=CODE#mobile`).
 */
export function parseShellHashParam(hash?: string): ShellMode | null {
  const rawHash =
    typeof hash === 'string'
      ? hash
      : typeof window !== 'undefined' && window.location
      ? window.location.hash
      : '';

  if (!rawHash) return null;
  const normalized = rawHash.trim().replace(/^#/, '').toLowerCase();
  if (normalized === 'mobile' || normalized === 'desktop') {
    return normalized;
  }
  return null;
}

/**
 * 2) Read persisted override from localStorage ('gmao_shell_override', fallback to canonical DEVICE_MODE)
 */
export function readShellOverrideFromStorage(
  storage?: Pick<Storage, 'getItem'> | null
): ShellMode | null {
  let targetStorage: Pick<Storage, 'getItem'> | null = null;
  try {
    targetStorage = storage !== undefined ? storage : getSafeLocalStorage();
  } catch {
    targetStorage = null;
  }

  if (!targetStorage) return null;

  try {
    const rawPrimary = targetStorage.getItem(SHELL_OVERRIDE_STORAGE_KEY)?.trim().toLowerCase();
    if (isValidShellMode(rawPrimary)) {
      return rawPrimary;
    }
    const rawLegacy = targetStorage.getItem(STORAGE_KEYS.DEVICE_MODE)?.trim().toLowerCase();
    if (isValidShellMode(rawLegacy)) {
      return rawLegacy;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/**
 * Capture current browser viewport & pointer capabilities without relying on User-Agent alone.
 */
export function getBrowserShellEnvironment(): ShellEnvironmentSnapshot {
  if (typeof window === 'undefined') {
    return {
      innerWidth: 1440,
      pointerCoarse: false,
      maxTouchPoints: 0,
    };
  }

  let pointerCoarse = false;
  try {
    if (typeof window.matchMedia === 'function') {
      pointerCoarse = window.matchMedia('(pointer: coarse)').matches;
    }
  } catch {
    pointerCoarse = false;
  }

  const maxTouchPoints =
    typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints
      : 0;

  return {
    innerWidth: typeof window.innerWidth === 'number' ? window.innerWidth : 1440,
    pointerCoarse,
    maxTouchPoints,
  };
}

/**
 * Deterministic auto-resolution from viewport + input pointer fidelity:
 * - Narrow phone/responsive viewport (< 768px) -> 'mobile'
 * - Touch/coarse tablet or field terminal (< 1024px with coarse pointer or touch points) -> 'mobile'
 * - Fine pointer + wide viewport -> 'desktop'
 */
export function detectAutoShell(env?: Partial<ShellEnvironmentSnapshot>): ResolvedShell {
  const snapshot: ShellEnvironmentSnapshot = {
    ...getBrowserShellEnvironment(),
    ...(env || {}),
  };

  const isNarrowPhone = snapshot.innerWidth < 768;
  const isTouchTabletOrHandheld =
    snapshot.innerWidth < 1024 && (snapshot.pointerCoarse || snapshot.maxTouchPoints > 0);

  if (isNarrowPhone || isTouchTabletOrHandheld) {
    return 'mobile';
  }
  return 'desktop';
}

/**
 * Resolve effective ShellPolicy with strict precedence:
 * a) URL query string (?shell=mobile|desktop|auto)
 * b) URL hash (#mobile | #desktop — used by LAN QR codes and machine QR stickers)
 * c) localStorage ('gmao_shell_override')
 * d) Default ('auto')
 */
export function resolveShellPolicy(options?: {
  search?: string;
  hash?: string;
  storage?: Pick<Storage, 'getItem'> | null;
  env?: Partial<ShellEnvironmentSnapshot>;
}): ShellPolicyState {
  const queryMode = parseShellQueryParam(options?.search);
  if (queryMode) {
    return {
      mode: queryMode,
      resolved: queryMode === 'auto' ? detectAutoShell(options?.env) : queryMode,
      source: 'query',
    };
  }

  const hashMode = parseShellHashParam(options?.hash);
  if (hashMode) {
    return {
      mode: hashMode,
      resolved: hashMode === 'auto' ? detectAutoShell(options?.env) : hashMode,
      source: 'query',
    };
  }

  const storageMode = readShellOverrideFromStorage(options?.storage);
  if (storageMode) {
    return {
      mode: storageMode,
      resolved: storageMode === 'auto' ? detectAutoShell(options?.env) : storageMode,
      source: 'storage',
    };
  }

  return {
    mode: 'auto',
    resolved: detectAutoShell(options?.env),
    source: 'default',
  };
}

function cleanUrlShellQueryParamIfPresent(): void {
  if (typeof window === 'undefined' || !window.location || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    let dirty = false;
    if (url.searchParams.has('shell')) {
      url.searchParams.delete('shell');
      dirty = true;
    }
    const cleanHash = url.hash.trim().replace(/^#/, '').toLowerCase();
    if (cleanHash === 'mobile' || cleanHash === 'desktop') {
      url.hash = '';
      dirty = true;
    }
    if (dirty) {
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // ignore URL errors in test environments
  }
}

function notifyShellPolicyChanged(
  state: ShellPolicyState,
  emitAppearanceEvent = true
): void {
  if (typeof window === 'undefined') return;
  try {
    document.documentElement?.setAttribute('data-device-mode', state.mode);
    document.documentElement?.setAttribute('data-resolved-shell', state.resolved);
  } catch {
    // ignore DOM attribute errors
  }

  window.dispatchEvent(
    new CustomEvent(SHELL_POLICY_CHANGED_EVENT, {
      detail: state,
    })
  );

  if (emitAppearanceEvent) {
    window.dispatchEvent(
      new CustomEvent('gmao_appearance_changed', {
        detail: {
          deviceMode: state.mode,
        },
      })
    );
  }
}

/**
 * Persist manual shell mode ('auto' | 'desktop' | 'mobile') in localStorage
 * and notify all mounted listeners immediately.
 */
export function setShellMode(
  mode: ShellMode,
  options?: { emitAppearanceEvent?: boolean }
): ShellPolicyState {
  const validMode: ShellMode = isValidShellMode(mode) ? mode : 'auto';
  try {
    const ls = getSafeLocalStorage();
    if (ls) {
      ls.setItem(SHELL_OVERRIDE_STORAGE_KEY, validMode);
      ls.setItem(STORAGE_KEYS.DEVICE_MODE, validMode);
    }
  } catch {
    // ignore quota or SecurityError errors
  }

  // If the URL had a conflicting ?shell= query param, clean it so manual button takes immediate effect
  cleanUrlShellQueryParamIfPresent();

  const nextState = resolveShellPolicy();
  notifyShellPolicyChanged(nextState, options?.emitAppearanceEvent !== false);
  return nextState;
}

/**
 * Clear manual shell override back to 'auto' and strip ?shell= from URL.
 */
export function clearShellOverride(): ShellPolicyState {
  try {
    const ls = getSafeLocalStorage();
    if (ls) {
      ls.removeItem(SHELL_OVERRIDE_STORAGE_KEY);
      ls.setItem(STORAGE_KEYS.DEVICE_MODE, 'auto');
    }
  } catch {
    // ignore storage errors
  }

  cleanUrlShellQueryParamIfPresent();

  const nextState = resolveShellPolicy();
  notifyShellPolicyChanged(nextState);
  return nextState;
}

/**
 * React Hook: useAppShell()
 * Single Source of Truth for App Shell decision ('desktop' vs 'mobile').
 */
export function useAppShell() {
  const [policy, setPolicy] = useState<ShellPolicyState>(() => resolveShellPolicy());

  const refreshPolicy = useCallback(() => {
    setPolicy((prev) => {
      const next = resolveShellPolicy();
      if (
        prev.mode === next.mode &&
        prev.resolved === next.resolved &&
        prev.source === next.source
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-device-mode', policy.mode);
      document.documentElement.setAttribute('data-resolved-shell', policy.resolved);
    }
  }, [policy.mode, policy.resolved]);

  useEffect(() => {
    refreshPolicy();

    const handleResize = () => {
      refreshPolicy();
    };

    const handleShellChanged = () => {
      refreshPolicy();
    };

    const handleAppearanceChanged = (e: Event) => {
      const customEvent = e as CustomEvent;
      const incomingMode = customEvent?.detail?.deviceMode;
      if (isValidShellMode(incomingMode)) {
        try {
          getSafeLocalStorage()?.setItem(SHELL_OVERRIDE_STORAGE_KEY, incomingMode);
        } catch {
          // ignore
        }
      }
      refreshPolicy();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('popstate', handleResize);
    window.addEventListener('hashchange', handleResize);
    window.addEventListener(SHELL_POLICY_CHANGED_EVENT, handleShellChanged);
    window.addEventListener('gmao_appearance_changed', handleAppearanceChanged);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('popstate', handleResize);
      window.removeEventListener('hashchange', handleResize);
      window.removeEventListener(SHELL_POLICY_CHANGED_EVENT, handleShellChanged);
      window.removeEventListener('gmao_appearance_changed', handleAppearanceChanged);
    };
  }, [refreshPolicy]);

  const setMode = useCallback((nextMode: ShellMode) => {
    const nextState = setShellMode(nextMode);
    setPolicy(nextState);
  }, []);

  const clearOverride = useCallback(() => {
    const nextState = clearShellOverride();
    setPolicy(nextState);
  }, []);

  return {
    mode: policy.mode,
    resolved: policy.resolved,
    source: policy.source,
    setMode,
    clearOverride,
  };
}
