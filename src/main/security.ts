import type { WebPreferences } from 'electron';

/** Pure security policy, with no Electron runtime import so it can be unit tested. */

export const SECURE_WEB_PREFERENCES = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  nodeIntegrationInWorker: false,
  nodeIntegrationInSubFrames: false,
  webSecurity: true,
  webviewTag: false,
} as const satisfies WebPreferences;

/** Hosts that may open a new window inside the app. Everything else uses the system browser. */
export const POPUP_HOSTS: ReadonlySet<string> = new Set([
  'accounts.google.com',
  'claude.ai',
  'gemini.google.com',
  'appleid.apple.com',
]);

/**
 * Hosts a pane may navigate to in place. Slightly wider than POPUP_HOSTS because Google's
 * sign-in hops through these before returning to the site.
 */
export const NAVIGATION_HOSTS: ReadonlySet<string> = new Set([
  ...POPUP_HOSTS,
  'accounts.google.co.ma',
  'accounts.google.fr',
  'accounts.youtube.com',
  'consent.google.com',
  'gds.google.com',
  'myaccount.google.com',
]);

function parse(url: string): URL | null {
  return URL.canParse(url) ? new URL(url) : null;
}

/** Exact host match over https on the default port, with no embedded credentials. */
export function isAllowedHost(url: string, hosts: ReadonlySet<string>): boolean {
  const parsed = parse(url);
  return (
    parsed !== null &&
    parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.username === '' &&
    parsed.password === '' &&
    hosts.has(parsed.hostname)
  );
}

/** Only these schemes are handed to the OS; others (file:, smb:, ms-*:) can launch programs. */
export function isSafeExternalUrl(url: string): boolean {
  const protocol = parse(url)?.protocol;
  return protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:';
}

export function isSameOrigin(url: string, base: string): boolean {
  const a = parse(url);
  const b = parse(base);
  // Compare protocol + host: URL.origin is "null" for custom schemes such as app://.
  return a !== null && b !== null && a.protocol === b.protocol && a.host === b.host;
}

/** Turns Electron's user agent into the plain Chrome one (drops the app and Electron tokens). */
export function toChromeUserAgent(userAgent: string): string {
  return userAgent
    .replace(/(\(KHTML, like Gecko\)) .*?(Chrome\/)/, '$1 $2')
    .replace(/ Electron\/\S+/, '');
}

const ALLOWED_PERMISSIONS: ReadonlySet<string> = new Set([
  'clipboard-sanitized-write', // "Copy" buttons
  'fullscreen', // video playback
]);

export function isAllowedPermission(permission: string): boolean {
  return ALLOWED_PERMISSIONS.has(permission);
}

export const UI_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  // blob: shows project media, which the UI receives as bytes over IPC.
  "img-src 'self' data: blob:",
  'media-src blob:',
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Vite's dev server needs inline scripts/styles and a websocket. Never used in builds. */
export const UI_CSP_DEV = UI_CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
  .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
  .replace("connect-src 'self'", "connect-src 'self' ws:");
