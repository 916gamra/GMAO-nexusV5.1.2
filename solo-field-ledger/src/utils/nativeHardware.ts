import { Machine } from '../domain/types';

/**
 * Dynamic System Bar Colors matching One UI 8 Light & Dark canvas tokens
 * so Android status bar / notch and iOS top chrome blend seamlessly.
 */
export const THEME_BAR_COLORS = {
  light: '#F2F4F7',
  dark: '#09090B',
} as const;

export type HapticPatternName = 'light' | 'success' | 'warning' | 'error';

export const HAPTIC_PATTERNS: Record<HapticPatternName, number[]> = {
  light: [14],
  success: [32, 42, 32],
  warning: [65, 45, 65],
  error: [110, 55, 110],
};

const HAPTICS_STORAGE_KEY = 'gmao_haptics_enabled_v1';

/**
 * Synchronizes <meta name="theme-color"> and iOS status-bar meta tag
 * whenever the user switches Light <-> Dark mode.
 */
export function updateSystemBarsColor(hexColor: string, isDark: boolean): void {
  if (typeof document === 'undefined') return;

  const metaTheme =
    document.getElementById('meta-theme-color') ||
    document.querySelector('meta[name="theme-color"]');

  if (metaTheme) {
    metaTheme.setAttribute('content', hexColor);
  } else {
    const created = document.createElement('meta');
    created.id = 'meta-theme-color';
    created.name = 'theme-color';
    created.content = hexColor;
    document.head.appendChild(created);
  }

  const appleStatus = document.querySelector(
    'meta[name="apple-mobile-web-app-status-bar-style"]'
  );
  if (appleStatus) {
    appleStatus.setAttribute(
      'content',
      isDark ? 'black-translucent' : 'black-translucent'
    );
  }
}

export function isHapticsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
  );
}

export function isHapticsEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const stored = window.localStorage.getItem(HAPTICS_STORAGE_KEY);
    if (stored === '0' || stored === 'false') return false;
  } catch {
    // Ignore storage read restrictions
  }
  return true;
}

export function setHapticsEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(HAPTICS_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write restrictions
  }
}

/**
 * Triggers native tactile vibration feedback when enabled and supported.
 * Safe no-op in Node.js tests, desktop browsers, or restricted environments.
 */
export function triggerHaptic(pattern: HapticPatternName = 'light'): boolean {
  if (!isHapticsEnabled() || !isHapticsSupported()) return false;
  try {
    return navigator.vibrate(HAPTIC_PATTERNS[pattern]);
  } catch {
    return false;
  }
}

/**
 * Extracts a normalized machine code candidate from a QR/barcode payload.
 * Supports:
 * - Plain code: "ELV-06", " prm-11 "
 * - Prefixed industrial tags: "GMAO:ELV-06", "ASSET:POI-04", "MACHINE=ELV-06"
 * - JSON payloads: '{"code":"ELV-06"}' or '{"machineCode":"PRM-11"}'
 * - Deep-link URLs: "https://factory.local/?machine=ELV-06" or "/?code=POI-04"
 */
export function extractMachineCodeFromQr(rawPayload: string): string | null {
  const trimmed = rawPayload.trim();
  if (!trimmed) return null;

  // 1. JSON payload
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      const candidate =
        parsed.code ?? parsed.machineCode ?? parsed.machine ?? parsed.assetCode;
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim().toUpperCase();
      }
    } catch {
      // Fall through to other formats
    }
  }

  // 2. URL or query string containing ?machine=... or ?code=...
  if (
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/?') ||
    trimmed.includes('machine=') ||
    trimmed.includes('code=')
  ) {
    try {
      const url = /^https?:\/\//i.test(trimmed)
        ? new URL(trimmed)
        : new URL(
            trimmed.startsWith('/') ? trimmed : `/?${trimmed.replace(/^\?/, '')}`,
            'https://gmao.local'
          );
      const paramCode =
        url.searchParams.get('machine') ||
        url.searchParams.get('code') ||
        url.searchParams.get('asset');
      if (paramCode && paramCode.trim()) {
        return paramCode.trim().toUpperCase();
      }
    } catch {
      // Fall through
    }
  }

  // 3. Industrial prefix (GMAO:ELV-06, ASSET:PRM-11, EQ:POI-04)
  const prefixMatch = trimmed.match(/^(?:GMAO|ASSET|MACHINE|EQ)[:=\s]+([A-Z0-9_-]{2,32})$/i);
  if (prefixMatch?.[1]) {
    return prefixMatch[1].trim().toUpperCase();
  }

  // 4. Plain code
  return trimmed.toUpperCase();
}

/**
 * Resolves a scanned QR/barcode string against the registered machine fleet.
 * Matches by exact machine code (case-insensitive), machine id, or serialNumber.
 */
export function parseMachineQrPayload(
  rawPayload: string,
  machines: ReadonlyArray<Pick<Machine, 'id' | 'code' | 'name' | 'serialNumber'>>
): Pick<Machine, 'id' | 'code' | 'name' | 'serialNumber'> | null {
  const candidate = extractMachineCodeFromQr(rawPayload);
  if (!candidate) return null;

  // Exact machine code match first
  const byCode = machines.find((m) => m.code.trim().toUpperCase() === candidate);
  if (byCode) return byCode;

  // Exact ID match
  const byId = machines.find((m) => m.id.trim().toUpperCase() === candidate);
  if (byId) return byId;

  // Exact Serial Number match
  const bySerial = machines.find(
    (m) => m.serialNumber && m.serialNumber.trim().toUpperCase() === candidate
  );
  if (bySerial) return bySerial;

  return null;
}
