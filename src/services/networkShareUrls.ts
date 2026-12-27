export interface LanShareUrls {
  desktop: string;
  mobile: string;
  soloMobile: string;
}

/**
 * Pure URL builder for LAN Desktop, Mobile Shell (`/#mobile`), and Field Ledger (`/solo-mobile/`).
 * Zero browser/Vite dependencies so it can be shared across client UI and Node tests.
 */
export function buildLanShareUrls(ipOrHost: string, port = 3000): LanShareUrls {
  const cleanHost = String(ipOrHost || '127.0.0.1')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');
  const hasPort = /:\d+$/.test(cleanHost);
  const baseUrl = hasPort ? `http://${cleanHost}` : `http://${cleanHost}:${port}`;
  return {
    desktop: baseUrl,
    mobile: `${baseUrl}/#mobile`,
    soloMobile: `${baseUrl}/solo-mobile/`,
  };
}
