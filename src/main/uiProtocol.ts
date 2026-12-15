import { net, protocol, type Session } from 'electron';
import { pathToFileURL } from 'node:url';
import { resolveUiFile } from './uiPath';
import { UI_CSP, UI_CSP_DEV } from './security';

const SCHEME = 'app';
export const UI_URL = `${SCHEME}://ui/index.html`;

/** Must run before app is ready. */
export function registerUiScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
}

/** Serves the built UI from disk, with the CSP as a real response header. */
export function serveUi(session: Session, root: string): void {
  session.protocol.handle(SCHEME, async (request) => {
    const file = resolveUiFile(root, request.url);
    if (!file) return new Response('Not found', { status: 404 });
    try {
      const response = await net.fetch(pathToFileURL(file).toString());
      const headers = new Headers(response.headers);
      headers.set('Content-Security-Policy', UI_CSP);
      headers.set('X-Content-Type-Options', 'nosniff');
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

export function applyDevCsp(session: Session): void {
  session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [UI_CSP_DEV] },
    });
  });
}
