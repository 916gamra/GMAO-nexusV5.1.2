export interface NativeNotificationStatus {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
}

export interface SystemNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

export function getNotificationStatus(): NativeNotificationStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { supported: false, permission: 'unsupported' };
  }
  return {
    supported: true,
    permission: Notification.permission,
  };
}

/**
 * Requests OS notification permission ONLY in response to an explicit user click.
 */
export async function requestGmaoNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Dispatches a real system notification via the active Service Worker
 * registration when available (Android/iOS WebAPK native banner + vibration),
 * falling back cleanly to the Web Notification API.
 */
export async function dispatchSystemNotification(
  payload: SystemNotificationPayload
): Promise<{ ok: boolean; reason?: string }> {
  const status = getNotificationStatus();
  if (!status.supported) {
    return {
      ok: false,
      reason: 'Les notifications système ne sont pas supportées par ce navigateur.',
    };
  }
  if (status.permission !== 'granted') {
    return {
      ok: false,
      reason: 'Autorisez d’abord les notifications système.',
    };
  }

  const safeUrl =
    payload.url && payload.url.startsWith('/') ? payload.url : '/?tab=preventive';

  const options: NotificationOptions = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'gmao-field-alert',
    data: { url: safeUrl },
  };

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(payload.title, options);
        return { ok: true };
      }
    }
    new Notification(payload.title, options);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason:
        (err as Error)?.message ||
        'Impossible d’afficher la notification système.',
    };
  }
}
