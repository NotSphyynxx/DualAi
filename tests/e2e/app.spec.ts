import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// Local pages stand in for claude.ai and gemini.google.com: tests need no account or network.
let server: Server;
let origin: string;
let app: ElectronApplication;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<title>fixture ${request.url}</title>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => server.close());

async function launch(): Promise<{ ui: Page; claude: Page; gemini: Page }> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await _electron.launch({
    args: ['.', `--user-data-dir=${test.info().outputPath('user-data')}`],
    env: {
      ...env,
      DUAL_AI_CLAUDE_URL: `${origin}/claude`,
      DUAL_AI_GEMINI_URL: `${origin}/gemini`,
    },
  });
  const find = async (part: string): Promise<Page> => {
    const match = () => app.windows().find((page) => page.url().includes(part));
    await expect.poll(() => match() !== undefined).toBe(true);
    const page = match() as Page;
    await page.waitForLoadState();
    return page;
  };
  return {
    ui: await find('app://ui'),
    claude: await find('/claude'),
    gemini: await find('/gemini'),
  };
}

test.afterEach(() => app.close());

/** Visibility of each pane as the main process sees it. */
function paneVisibility(): Promise<Record<string, boolean>> {
  return app.evaluate(({ BrowserWindow, WebContentsView }) => {
    const result: Record<string, boolean> = {};
    for (const view of BrowserWindow.getAllWindows()[0]?.contentView.children ?? []) {
      if (view instanceof WebContentsView) {
        result[new URL(view.webContents.getURL()).pathname] = view.getVisible();
      }
    }
    return result;
  });
}

test('switches layouts without reloading the panes', async () => {
  const { ui, claude, gemini } = await launch();
  for (const pane of [claude, gemini]) await pane.evaluate(() => (document.title = 'alive'));

  const cases = [
    ['Claude', { '/claude': true, '/gemini': false }],
    ['Gemini', { '/claude': false, '/gemini': true }],
    ['Masquer', { '/claude': false, '/gemini': false }],
    ['Les deux', { '/claude': true, '/gemini': true }],
  ] as const;
  for (const [label, visibility] of cases) {
    const button = ui.getByRole('button', { name: label, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(await paneVisibility()).toEqual(visibility);
  }

  for (const pane of [claude, gemini]) expect(await pane.title()).toBe('alive');
  await expect(ui.getByRole('heading', { name: 'Projets' })).toBeAttached();
  await expect(ui.getByText('Aucun projet pour le moment')).toBeAttached();
});

test('panes have no preload, no bridge and no IPC', async () => {
  const { ui, claude, gemini } = await launch();

  const contents = await app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().map((item) => {
      // Internal methods, but the only way to read what is really in effect.
      const internals = item as unknown as {
        _getPreloadScript(): unknown;
        getLastWebPreferences(): Electron.WebPreferences;
      };
      const { contextIsolation, sandbox, nodeIntegration } = internals.getLastWebPreferences();
      return {
        url: item.getURL(),
        hasPreload: internals._getPreloadScript() !== null,
        sessionPreloads: item.session.getPreloadScripts().length,
        flags: { contextIsolation, sandbox, nodeIntegration },
      };
    }),
  );
  expect(contents).toHaveLength(3);
  for (const { url, hasPreload, sessionPreloads, flags } of contents) {
    expect(flags).toEqual({ contextIsolation: true, sandbox: true, nodeIntegration: false });
    expect(sessionPreloads).toBe(0);
    // The UI is the positive control: it proves this check can see a preload.
    expect(hasPreload, `preload on ${url}`).toBe(url.startsWith('app://ui'));
  }

  const globals = () =>
    ['api', 'require', 'process', 'module', 'electron', 'ipcRenderer'].filter(
      (name) => name in window,
    );
  expect(await ui.evaluate(globals)).toEqual(['api']);
  expect(await claude.evaluate(globals)).toEqual([]);
  expect(await gemini.evaluate(globals)).toEqual([]);
});

test('panes look like Chrome and send unknown links to the system browser', async () => {
  const { claude } = await launch();
  const userAgent = await claude.evaluate(() => navigator.userAgent);
  expect(userAgent).toContain('Chrome/');
  expect(userAgent).not.toMatch(/electron|dual/i);

  await app.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    shell.openExternal = async (url) => void opened.push(url);
  });
  await claude.evaluate(() => {
    window.open('https://example.com/popup');
    window.open('file:///etc/passwd');
    location.href = 'https://example.com/navigate';
  });
  await expect
    .poll(() => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened))
    .toEqual(['https://example.com/popup', 'https://example.com/navigate']);
  expect(claude.url()).toBe(`${origin}/claude`);
  expect(app.windows()).toHaveLength(3);
});

test('the UI cannot be navigated away and rejects bad IPC payloads', async () => {
  const { ui } = await launch();
  await ui.evaluate(() => {
    location.href = 'https://example.com/';
  });
  const result = await ui.evaluate(() =>
    (window as unknown as { api: { setLayout(layout: string): Promise<unknown> } }).api
      .setLayout('fullscreen')
      .then(
        () => 'accepted',
        () => 'rejected',
      ),
  );
  expect(result).toBe('rejected');
  expect(ui.url()).toContain('app://ui');
});

test('sign-in cookies survive a restart and are not shared between panes', async () => {
  const first = await launch();
  await first.claude.evaluate(() => {
    document.cookie = 'session=claude; max-age=86400; path=/';
  });
  await app.close();

  const second = await launch();
  expect(await second.claude.evaluate(() => document.cookie)).toBe('session=claude');
  expect(await second.gemini.evaluate(() => document.cookie)).toBe('');
});
