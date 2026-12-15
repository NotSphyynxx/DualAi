import { BrowserWindow, Menu, app, session } from 'electron';
import path from 'node:path';
import { guardUi, hardenSession } from './guards';
import { registerIpc } from './ipc';
import { PaneManager } from './panes/PaneManager';
import { getPaneConfigs } from './panes/config';
import { SECURE_WEB_PREFERENCES } from './security';
import { ProjectStore } from './storage/ProjectStore';
import { UI_URL, applyDevCsp, registerUiScheme, serveUi } from './uiProtocol';

// electron-vite sets this in dev; a packaged app must never load its UI from a URL.
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const uiUrl = devServerUrl ?? UI_URL;

let mainWindow: BrowserWindow | null = null;

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    backgroundColor: '#16171a',
    webPreferences: {
      ...SECURE_WEB_PREFERENCES,
      preload: path.join(__dirname, '../preload/index.cjs'),
    },
  });
  guardUi(window.webContents, uiUrl);

  const panes = new PaneManager(window, getPaneConfigs());
  const projects = new ProjectStore(path.join(app.getPath('userData'), 'projects'));
  registerIpc({ ui: window.webContents, uiUrl, panes, projects });

  window.once('ready-to-show', () => window.show());
  // Sign-in windows may still be open; the app ends with its main window on every platform.
  window.on('closed', () => {
    mainWindow = null;
    app.quit();
  });
  void window.loadURL(uiUrl);
  return window;
}

// A second instance would fight over the sign-in sessions on disk.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  registerUiScheme();

  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });

  void app.whenReady().then(() => {
    // macOS needs its menu for copy/paste shortcuts.
    if (app.isPackaged && process.platform !== 'darwin') Menu.setApplicationMenu(null);

    hardenSession(session.defaultSession);
    if (devServerUrl) applyDevCsp(session.defaultSession);
    else serveUi(session.defaultSession, path.join(__dirname, '../renderer'));

    mainWindow = createMainWindow();
  });
}
