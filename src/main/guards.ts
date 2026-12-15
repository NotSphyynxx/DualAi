import { shell, type Session, type WebContents } from 'electron';
import { isAllowedPermission, isSafeExternalUrl, isSameOrigin } from './security';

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
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
}
