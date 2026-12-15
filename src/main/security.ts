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

function parse(url: string): URL | null {
  return URL.canParse(url) ? new URL(url) : null;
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

/** The UI needs only its "Copy" buttons and full-screen video. */
export function isAllowedPermission(permission: string): boolean {
  return permission === 'clipboard-sanitized-write' || permission === 'fullscreen';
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
