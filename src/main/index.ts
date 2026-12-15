import { BrowserWindow, Menu, app, screen, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_CHANGED, type WindowMode } from '../shared/ipc';
import { AssistantLauncher } from './assistants/AssistantLauncher';
import { findBrowser, type Browser } from './assistants/browsers';
import { guardUi, hardenSession } from './guards';
import { registerIpc } from './ipc';
import { SECURE_WEB_PREFERENCES } from './security';
import { ProjectStore } from './storage/ProjectStore';
import { SettingsStore } from './storage/SettingsStore';
import { DownloadsWatcher } from './studio/DownloadsWatcher';
import { StudioService } from './studio/StudioService';
import { ffmpeg, probe } from './studio/ffmpeg';
import { UI_URL, applyDevCsp, registerUiScheme, serveUi } from './uiProtocol';
import { MIN_SIZE, appBounds, assistantBounds, type Bounds } from './windowMode';

// electron-vite sets this in dev; a packaged app must never load its UI from a URL.
const devServerUrl = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
const uiUrl = devServerUrl ?? UI_URL;

let mainWindow: BrowserWindow | null = null;

/** e2e tests replace the browser with a script. Ignored in the packaged app. */
function installedBrowser(): Browser | null {
  const testBrowser = app.isPackaged ? undefined : process.env['DUAL_AI_BROWSER'];
  if (testBrowser) return { name: 'Chrome', path: testBrowser };
  return findBrowser(process.platform, process.env, existsSync);
}

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    ...appBounds('wide', screen.getPrimaryDisplay().workArea),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    backgroundColor: '#16171a',
    webPreferences: {
      ...SECURE_WEB_PREFERENCES,
      preload: path.join(__dirname, '../preload/index.cjs'),
    },
  });
  guardUi(window.webContents, uiUrl);

  const userData = app.getPath('userData');
  const projects = new ProjectStore(path.join(userData, 'projects'));
  const settings = new SettingsStore(path.join(userData, 'settings.json'));
  const studio = new StudioService(
    projects,
    { ffmpeg, probe },
    async () => (await settings.getTemplates()).templates,
  );
  const downloads = new DownloadsWatcher({
    folder: () => app.getPath('downloads'),
    importVideo: (projectId, file) => studio.importVideo(projectId, file),
    onImported: (project) => {
      if (!window.isDestroyed()) window.webContents.send(PROJECT_CHANGED, project);
    },
  });

  const workArea = (): Bounds => screen.getDisplayMatching(window.getBounds()).workArea;
  const assistants = new AssistantLauncher({
    findBrowser: installedBrowser,
    profilesFolder: path.join(userData, 'assistants'),
    area: () => assistantBounds(workArea()),
    openExternal: (url) => shell.openExternal(url),
  });

  let mode: WindowMode = 'wide';
  const setWindowMode = (next: WindowMode): void => {
    if (next === mode) return; // keep the size the user chose
    mode = next;
    if (window.isMaximized()) window.unmaximize();
    window.setBounds(appBounds(mode, workArea()));
    // Docked, the app must stay reachable when the assistant's window has focus.
    window.setAlwaysOnTop(mode === 'docked', 'floating');
  };

  registerIpc({
    ui: window.webContents,
    uiUrl,
    setWindowMode,
    assistants,
    projects,
    studio,
    downloads,
    settings,
  });

  window.once('ready-to-show', () => window.show());
  window.on('closed', () => {
    downloads.setProject(null);
    mainWindow = null;
    app.quit();
  });
  void window.loadURL(uiUrl);
  return window;
}

// Two instances would overwrite each other's project files.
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
