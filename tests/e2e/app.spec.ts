import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const FFMPEG = path.resolve(
  'node_modules/ffmpeg-static',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);

// Local pages stand in for claude.ai and gemini.google.com: tests need no account or network.
let server: Server;
let origin: string;
let app: ElectronApplication;

test.beforeAll(async () => {
  let clip: Buffer | undefined;
  server = createServer((request, response) => {
    if (request.url === '/clip') {
      clip ??= makeClip();
      response.setHeader('Content-Type', 'video/mp4');
      response.setHeader('Content-Disposition', 'attachment; filename="gemini.mp4"');
      response.end(clip);
      return;
    }
    response.setHeader('Content-Type', 'text/html');
    response.end(`<title>fixture ${request.url}</title>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(() => server.close());

/** A real 3 s video with sound, like the ones Gemini makes. */
function makeClip(): Buffer {
  const file = test.info().outputPath('clip.mp4');
  const inputs = ['testsrc2=s=720x1280:r=24:d=3', 'sine=d=3'].flatMap((i) => [
    '-f',
    'lavfi',
    '-i',
    i,
  ]);
  execFileSync(FFMPEG, [...inputs, '-pix_fmt', 'yuv420p', '-c:a', 'aac', file], {
    stdio: 'ignore',
  });
  return readFileSync(file);
}

async function launch({ skipTutorial = true } = {}): Promise<{
  ui: Page;
  claude: Page;
  gemini: Page;
}> {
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
  const ui = await find('app://ui');
  const skip = ui.getByRole('button', { name: 'Passer' });
  if (skipTutorial) {
    await skip.click();
    await expect(ui.getByRole('button', { name: 'Les deux' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  }
  return {
    ui,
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

  const second = await launch({ skipTutorial: false }); // already seen
  expect(await second.claude.evaluate(() => document.cookie)).toBe('session=claude');
  expect(await second.gemini.evaluate(() => document.cookie)).toBe('');
  await expect(second.ui.getByRole('dialog')).toHaveCount(0);
});

test('the tutorial plays on first launch with the panes out of the way', async () => {
  const { ui } = await launch({ skipTutorial: false });
  const dialog = ui.getByRole('dialog', { name: 'Tutoriel' });
  await expect(dialog).toBeVisible();
  await expect.poll(paneVisibility).toEqual({ '/claude': false, '/gemini': false });

  const titles = new Set<string>();
  const heading = dialog.getByRole('heading');
  const next = dialog.getByRole('button', { name: 'Suivant' });
  while (await next.isVisible()) {
    titles.add(await heading.innerText());
    await next.click();
  }
  expect(titles.size).toBe(7);
  await dialog.getByRole('button', { name: 'C’est parti !' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(paneVisibility).toEqual({ '/claude': true, '/gemini': true });

  await ui.getByRole('button', { name: 'Comment ça marche ?' }).click();
  await expect(dialog).toBeVisible();
});

test('makes a video from a brief, through Claude and Gemini', async () => {
  test.setTimeout(120_000);
  const { ui, gemini } = await launch();
  const photo = test.info().outputPath('photo.png');
  execFileSync(FFMPEG, ['-f', 'lavfi', '-i', 'color=orange:s=300x300', '-frames:v', '1', photo], {
    stdio: 'ignore',
  });

  // Brief
  await ui.getByRole('button', { name: 'Nouvelle vidéo' }).click();
  await ui.getByLabel('Nom du produit').fill('Sac en cuir');
  await ui.getByLabel('Que voulez-vous montrer ?').fill('Fait main à Fès, 450 DH');
  await ui.locator('input[type=file]').setInputFiles(photo);
  await ui.getByRole('button', { name: 'Commencer' }).click();

  // Claude's plan: the message is draggable text, the photo a draggable file
  await expect.poll(paneVisibility).toEqual({ '/claude': true, '/gemini': false });
  const message = ui.locator('.drag-card', { hasText: 'écris ma pub' });
  await expect(message).toHaveAttribute('draggable', 'true');
  const dragged = await message.evaluate((card) => {
    const dataTransfer = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    return dataTransfer.getData('text/plain');
  });
  expect(dragged).toContain('Fait main à Fès, 450 DH');

  await app.evaluate(({ BrowserWindow }) => {
    const ui = BrowserWindow.getAllWindows()[0]?.webContents;
    if (ui) ui.startDrag = (item) => Object.assign(globalThis, { draggedFiles: item.files });
  });
  await ui.locator('.drag-card', { hasText: 'Photo du produit' }).dispatchEvent('dragstart', {
    dataTransfer: await ui.evaluateHandle(() => new DataTransfer()),
  });
  await expect
    .poll(() =>
      app.evaluate(() => (globalThis as unknown as { draggedFiles?: string[] }).draggedFiles),
    )
    .toEqual([expect.stringMatching(/projects.+\.png$/)]);

  const answer = ui.getByPlaceholder('Collez la réponse ici');
  const submit = ui.getByRole('button', { name: 'Valider la réponse' });
  await answer.fill('Voici votre plan');
  await submit.click();
  await expect(ui.getByRole('alert')).toContainText('incomplète');
  const shot = { durationSeconds: 3, description: 'Gros plan', geminiPrompt: 'A leather bag' };
  await answer.fill(JSON.stringify({ hook: 'شوف', script: 'نص', shots: [shot, shot] }));
  await submit.click();

  // Gemini's clips: downloads made in its pane fill the shots in order
  await expect.poll(paneVisibility).toEqual({ '/claude': false, '/gemini': true });
  for (const number of [1, 2]) {
    await expect(ui.locator('.shots > li[data-done=true]')).toHaveCount(number - 1);
    await gemini.evaluate(() => {
      const link = document.createElement('a');
      link.href = '/clip';
      link.click();
    });
  }

  // Claude's edit: one still per clip is attached
  await expect.poll(paneVisibility).toEqual({ '/claude': true, '/gemini': false });
  await expect(ui.locator('.thumbnails img')).toHaveCount(2);
  const cuts = [
    { shot: 1, start: 0, end: 1, motion: 'zoom-in', transition: 'cut', caption: 'شوف هاد الصاك' },
    { shot: 2, start: 1, end: 2, motion: 'pan-left', transition: 'fade', caption: '' },
    { shot: 1, start: 2, end: 9, motion: 'none', transition: 'cut', caption: 'Commandez' },
  ];
  await answer.fill(`\`\`\`json\n${JSON.stringify({ cuts })}\n\`\`\``);
  await submit.click();

  // The app's render
  await ui.getByRole('button', { name: 'Créer la vidéo' }).click();
  const player = ui.locator('.final video');
  await expect(player).toBeVisible({ timeout: 90_000 });
  const video = () =>
    player.evaluate((element: HTMLVideoElement) => ({
      width: element.videoWidth,
      height: element.videoHeight,
      seconds: Math.round(element.duration * 5) / 5,
    }));
  // 1 s + 1 s + the 1 s left in the 3 s clip
  await expect.poll(video).toEqual({ width: 1080, height: 1920, seconds: 3 });

  const projects = test.info().outputPath('user-data', 'projects');
  const files = readdirSync(path.join(projects, readdirSync(projects)[0] ?? ''));
  expect(files.filter((file) => file.startsWith('render-'))).toEqual([]);
});
