/**
 * Native Platform & Hardware Bridge (Android / Capacitor Ready).
 * Today: uses real W3C Web APIs (Web Share Level 2, Battery Status, Storage Manager,
 * Network Information, MediaDevices, Notifications).
 * Tomorrow (Android APK via Capacitor): swap ONLY these adapter functions to call
 * @capacitor/share, @capacitor/filesystem, @capacitor/device, or local LAN/FTP plugins
 * without changing a single UI component or domain rule.
 */

export type RuntimePlatformKind =
  | 'android-capacitor'
  | 'pwa-standalone'
  | 'mobile-web'
  | 'desktop-web';

export interface DeviceHardwareTelemetry {
  platform: RuntimePlatformKind;
  userAgentSummary: string;
  isOnline: boolean;
  cpuCores: number | null;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  batterySupported: boolean;
  batteryLevelPercent: number | null;
  batteryCharging: boolean | null;
  storageSupported: boolean;
  storagePersisted: boolean;
  storageUsedBytes: number;
  storageUsageBytes: number;
  storageQuotaBytes: number;
  networkEffectiveType: string | null;
  networkDownlinkMbps: number | null;
  canNativeShareFiles: boolean;
  canShareFiles: boolean;
  canNativeShareText: boolean;
  canShare: boolean;
  notificationPermission: 'granted' | 'denied' | 'default' | 'unsupported';
  cameraApiAvailable: boolean;
  detectedCameraCount: number;
  serviceWorkerState: 'active' | 'installing' | 'waiting' | 'unregistered' | 'unsupported';
  pwaCacheCount: number;
  wakeLockSupported: boolean;
  screenResolution: string;
  devicePixelRatio: number;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
}

interface NavigatorExtended extends Navigator {
  deviceMemory?: number;
  getBattery?: () => Promise<BatteryManagerLike>;
  connection?: {
    effectiveType?: string;
    downlink?: number;
  };
}

interface WindowWithCapacitor extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
}

export function detectRuntimePlatform(): RuntimePlatformKind {
  if (typeof window === 'undefined') return 'desktop-web';
  const win = window as WindowWithCapacitor;
  if (win.Capacitor?.isNativePlatform?.()) {
    return 'android-capacitor';
  }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (isStandalone) return 'pwa-standalone';

  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) {
    return 'mobile-web';
  }
  return 'desktop-web';
}

function summarizeUserAgent(): string {
  if (typeof navigator === 'undefined') return 'Environnement inconnu';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    const ver = ua.match(/Android\s([0-9.]+)/i)?.[1];
    return ver ? `Android ${ver}` : 'Android Mobile';
  }
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS / iPadOS';
  if (/Linux/i.test(ua)) return 'Linux / Chromium';
  if (/Windows/i.test(ua)) return 'Windows / Chromium';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  return 'Navigateur Web';
}

export function canShareFilesNatively(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false;
  }
  if (typeof navigator.canShare !== 'function') {
    return false;
  }
  try {
    const probe = new File(['probe'], 'probe.txt', { type: 'text/plain' });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export async function collectDeviceTelemetry(): Promise<DeviceHardwareTelemetry> {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') {
    return {
      platform: 'desktop-web',
      userAgentSummary: 'Node',
      isOnline: true,
      cpuCores: null,
      hardwareConcurrency: null,
      deviceMemoryGb: null,
      batterySupported: false,
      batteryLevelPercent: null,
      batteryCharging: null,
      storageSupported: false,
      storagePersisted: false,
      storageUsedBytes: 0,
      storageUsageBytes: 0,
      storageQuotaBytes: 0,
      networkEffectiveType: null,
      networkDownlinkMbps: null,
      canNativeShareFiles: false,
      canShareFiles: false,
      canNativeShareText: false,
      canShare: false,
      notificationPermission: 'unsupported',
      cameraApiAvailable: false,
      detectedCameraCount: 0,
      serviceWorkerState: 'unsupported',
      pwaCacheCount: 0,
      wakeLockSupported: false,
      screenResolution: '375×812',
      devicePixelRatio: 1,
    };
  }

  const nav = navigator as NavigatorExtended;

  let batterySupported = false;
  let batteryLevelPercent: number | null = null;
  let batteryCharging: boolean | null = null;
  try {
    if (typeof nav.getBattery === 'function') {
      const bm = await nav.getBattery();
      batterySupported = true;
      batteryLevelPercent = Math.round((bm.level ?? 0) * 100);
      batteryCharging = Boolean(bm.charging);
    }
  } catch {
    batterySupported = false;
  }

  let storageSupported = false;
  let storagePersisted = false;
  let storageUsedBytes = 0;
  let storageQuotaBytes = 0;
  try {
    if (navigator.storage) {
      storageSupported = true;
      if (typeof navigator.storage.persisted === 'function') {
        storagePersisted = await navigator.storage.persisted();
      }
      if (typeof navigator.storage.estimate === 'function') {
        const est = await navigator.storage.estimate();
        storageUsedBytes = est.usage || 0;
        storageQuotaBytes = est.quota || 0;
      }
    }
  } catch {
    // Graceful fallback
  }

  let detectedCameraCount = 0;
  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
      const devices = await navigator.mediaDevices.enumerateDevices();
      detectedCameraCount = devices.filter((d) => d.kind === 'videoinput').length;
    }
  } catch {
    detectedCameraCount = 0;
  }

  let serviceWorkerState: DeviceHardwareTelemetry['serviceWorkerState'] = 'unsupported';
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) serviceWorkerState = 'unregistered';
      else if (reg.active) serviceWorkerState = 'active';
      else if (reg.waiting) serviceWorkerState = 'waiting';
      else if (reg.installing) serviceWorkerState = 'installing';
      else serviceWorkerState = 'unregistered';
    }
  } catch {
    serviceWorkerState = 'unsupported';
  }

  let pwaCacheCount = 0;
  try {
    if ('caches' in window && typeof caches.keys === 'function') {
      const keys = await caches.keys();
      pwaCacheCount = keys.length;
    }
  } catch {
    pwaCacheCount = 0;
  }

  const notifPerm: DeviceHardwareTelemetry['notificationPermission'] =
    typeof Notification === 'undefined'
      ? 'unsupported'
      : Notification.permission;

  const cores =
    typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null;
  const shareFilesOk = canShareFilesNatively();
  const shareTextOk = typeof navigator.share === 'function';

  return {
    platform: detectRuntimePlatform(),
    userAgentSummary: summarizeUserAgent(),
    isOnline: navigator.onLine,
    cpuCores: cores,
    hardwareConcurrency: cores,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    batterySupported,
    batteryLevelPercent,
    batteryCharging,
    storageSupported,
    storagePersisted,
    storageUsedBytes,
    storageUsageBytes: storageUsedBytes,
    storageQuotaBytes,
    networkEffectiveType: nav.connection?.effectiveType || null,
    networkDownlinkMbps:
      typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null,
    canNativeShareFiles: shareFilesOk,
    canShareFiles: shareFilesOk,
    canNativeShareText: shareTextOk,
    canShare: shareTextOk,
    notificationPermission: notifPerm,
    cameraApiAvailable: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
    detectedCameraCount,
    serviceWorkerState,
    pwaCacheCount,
    wakeLockSupported: Boolean(nav.wakeLock && typeof nav.wakeLock.request === 'function'),
    screenResolution: `${window.screen?.width || window.innerWidth}×${window.screen?.height || window.innerHeight}`,
    devicePixelRatio: Math.round((window.devicePixelRatio || 1) * 10) / 10,
  };
}

/**
 * Triggers OS camera permission prompt cleanly and immediately releases hardware tracks.
 */
export async function probeAndRequestCameraPermission(): Promise<{
  granted: boolean;
  message: string;
  detail: string;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    const msg = 'API Caméra indisponible dans ce navigateur (HTTPS ou Android APK requis).';
    return {
      granted: false,
      message: msg,
      detail: msg,
    };
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' },
      audio: false,
    });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    const msg = 'Accès caméra arrière autorisé pour le scanner QR machines.';
    return {
      granted: true,
      message: msg,
      detail: msg,
    };
  } catch {
    const msg = 'Permission caméra refusée ou bloquée par le système.';
    return {
      granted: false,
      message: msg,
      detail: msg,
    };
  }
}

export function triggerDirectFileDownload(file: File | Blob, fileName?: string): void {
  const resolvedName =
    fileName || (file instanceof File && file.name ? file.name : 'gmao-export.bin');
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = resolvedName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export interface NativeShareOutcome {
  status: 'shared' | 'downloaded_fallback' | 'downloaded' | 'cancelled' | 'error';
  method:
    | 'native-files'
    | 'native-text'
    | 'download'
    | 'clipboard'
    | 'WEB_SHARE_FILES'
    | 'WEB_SHARE_TEXT'
    | 'DOWNLOAD_FALLBACK'
    | 'CLIPBOARD_FALLBACK';
  detail: string;
  fileName?: string;
}

/**
 * Unified Android Native Share Sheet dispatcher (WhatsApp, Drive, Quick Share, Wi-Fi Direct, Bluetooth).
 * Automatically falls back to direct local download on desktop browsers that lack Web Share Level 2.
 */
export async function shareFilesOrTextNative(params: {
  title: string;
  text: string;
  files?: File[];
  fallbackDownload?: { blob: Blob; fileName: string };
}): Promise<NativeShareOutcome> {
  const files = params.files || [];

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    if (
      files.length > 0 &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files })
    ) {
      try {
        await navigator.share({
          title: params.title,
          text: params.text,
          files,
        });
        return {
          status: 'shared',
          method: 'native-files',
          detail: 'Fichier partagé via la feuille système native Android (Drive / WhatsApp / Wi-Fi).',
        };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return {
            status: 'cancelled',
            method: 'native-files',
            detail: 'Partage annulé par l’utilisateur.',
          };
        }
      }
    }

    if (files.length === 0) {
      try {
        await navigator.share({
          title: params.title,
          text: params.text,
        });
        return {
          status: 'shared',
          method: 'native-text',
          detail: 'Texte partagé via le menu natif Android.',
        };
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') {
          return {
            status: 'cancelled',
            method: 'native-text',
            detail: 'Partage annulé.',
          };
        }
      }
    }
  }

  if (params.fallbackDownload) {
    triggerDirectFileDownload(
      params.fallbackDownload.blob,
      params.fallbackDownload.fileName
    );
    return {
      status: 'downloaded_fallback',
      method: 'download',
      fileName: params.fallbackDownload.fileName,
      detail: `Fichier « ${params.fallbackDownload.fileName} » téléchargé sur l’appareil.`,
    };
  }

  if (files.length > 0) {
    triggerDirectFileDownload(files[0], files[0].name);
    return {
      status: 'downloaded_fallback',
      method: 'download',
      fileName: files[0].name,
      detail: `Fichier « ${files[0].name} » téléchargé sur l’appareil.`,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${params.title}\n\n${params.text}`);
    } catch {
      // Ignore clipboard restriction
    }
  }
  return {
    status: 'shared',
    method: 'clipboard',
    detail: 'Contenu copié dans le presse-papiers.',
  };
}
