export const DEFAULT_PUBLIC_SERVER_URL = 'https://cuentas.aescote.es';

/**
 * Validates and normalizes a public server base URL (e.g. Cloudflare Tunnel or https://domain:8443).
 * Rejects non-HTTP(S) schemes such as javascript: or data:.
 */
export function normalizePublicServerUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getDefaultPublicServerUrl(): string {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return normalizePublicServerUrl(metaEnv?.VITE_PUBLIC_SERVER_URL) || DEFAULT_PUBLIC_SERVER_URL;
}

function isPackagedMobileShell(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  if (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:') {
    return true;
  }
  return (
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') &&
    window.location.port === ''
  );
}

function isLocalWebServer(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const isLocalHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(host);
  return isLocalHost && window.location.port !== '';
}

/**
 * Resolves the API base URL for session requests.
 * Uses same-origin ('') when served directly by the app server (including localhost/LAN web access),
 * and uses the configured public URL in packaged Capacitor APKs or external static frontends.
 */
export function resolveApiBaseUrl(configuredUrl?: string): string {
  const normalized = normalizePublicServerUrl(configuredUrl) || getDefaultPublicServerUrl();
  if (!normalized) return '';
  if (typeof window !== 'undefined') {
    if (window.location.origin === normalized) return '';
    if (!isPackagedMobileShell() && isLocalWebServer()) return '';
  }
  return normalized;
}

/**
 * Resolves the public origin embedded into QR invitations (?join=) and WhatsApp payment links (?pay=).
 */
export function resolveShareOrigin(configuredUrl?: string): string {
  const normalized = normalizePublicServerUrl(configuredUrl) || getDefaultPublicServerUrl();
  if (normalized) return normalized;
  if (
    typeof window !== 'undefined' &&
    (window.location.protocol === 'http:' || window.location.protocol === 'https:') &&
    window.location.hostname !== 'localhost'
  ) {
    return window.location.origin;
  }
  if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
    return window.location.origin;
  }
  return 'https://pagamultas.local';
}
