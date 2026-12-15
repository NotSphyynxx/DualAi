import { shell, type Session, type WebContents } from 'electron';
import {
  NAVIGATION_HOSTS,
  POPUP_HOSTS,
  SECURE_WEB_PREFERENCES,
  isAllowedHost,
  isAllowedPermission,
  isSafeExternalUrl,
  isSameOrigin,
} from './security';

function openExternal(url: string): void {
  if (isSafeExternalUrl(url)) void shell.openExternal(url);
}

export function hardenSession(session: Session): void {
  session.setPermissionRequestHandler((_contents, permission, callback) => {
    callback(isAllowedPermission(permission));
  });
  session.setPermissionCheckHandler((_contents, permission) => isAllowedPermission(permission));
}

/** The UI window never leaves the app and never opens windows. */
export function guardUi(contents: WebContents, uiUrl: string): void {
  contents.on('will-navigate', (event) => {
    if (!isSameOrigin(event.url, uiUrl)) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
}

/** Applied to the AI panes and, recursively, to the sign-in windows they open. */
export function guardPane(contents: WebContents, homeUrl: string): void {
  // Server redirects are not blocked: sign-in flows depend on them.
  contents.on('will-navigate', (event) => {
    if (isSameOrigin(event.url, homeUrl) || isAllowedHost(event.url, NAVIGATION_HOSTS)) return;
    event.preventDefault();
    openExternal(event.url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    if (!isAllowedHost(url, POPUP_HOSTS)) {
      openExternal(url);
      return { action: 'deny' };
    }
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: 520,
        height: 700,
        autoHideMenuBar: true,
        webPreferences: { ...SECURE_WEB_PREFERENCES },
      },
    };
  });
  contents.on('did-create-window', (window) => guardPane(window.webContents, homeUrl));
}
