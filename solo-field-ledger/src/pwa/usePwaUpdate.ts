import { useCallback, useEffect, useState } from 'react';

export interface PwaUpdateState {
  hasUpdate: boolean;
  applyUpdate: () => void;
}

/**
 * Headless Service Worker update listener (`registerType: 'prompt'`).
 * Never injects intrusive floating banners over the UI — instead exposes clean state
 * for the In-App Notification Center Bottom Sheet so technicians choose when to reload.
 */
export function usePwaUpdate(): PwaUpdateState {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let mounted = true;
    let registration: ServiceWorkerRegistration | null = null;

    const handleUpdateFound = () => {
      if (!registration || !mounted) return;
      const newWorker = registration.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (
          newWorker.state === 'installed' &&
          navigator.serviceWorker.controller &&
          mounted
        ) {
          setWaitingWorker(newWorker);
        }
      });
    };

    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!reg || !mounted) return;
        registration = reg;
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener('updatefound', handleUpdateFound);
      })
      .catch(() => {
        // Ignore SW lookup failures inside sandboxed iframes
      });

    return () => {
      mounted = false;
      if (registration) {
        registration.removeEventListener('updatefound', handleUpdateFound);
      }
    };
  }, []);

  const applyUpdate = useCallback(() => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    setWaitingWorker(null);
    window.location.reload();
  }, [waitingWorker]);

  return {
    hasUpdate: waitingWorker !== null,
    applyUpdate,
  };
}
