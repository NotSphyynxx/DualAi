import { _electron, expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FFMPEG = path.resolve(
  'node_modules/ffmpeg-static',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);
const ffmpeg = (...args: string[]) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args]);
const source = (filter: string) => ['-f', 'lavfi', '-i', filter];

let app: ElectronApplication;
const output = (...parts: string[]) => test.info().outputPath(...parts);

/** Starts the app with a script in place of Chrome, which records how it was called. */
async function launch({ skipTutorial = true } = {}): Promise<Page> {
  const browser = output('browser.sh');
  writeFileSync(browser, `#!/bin/sh\necho "$@" >> "${output('browser.log')}"\n`, { mode: 0o755 });
  const env = { ...process.env, DUAL_AI_BROWSER: browser } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await _electron.launch({ args: ['.', `--user-data-dir=${output('user-data')}`], env });
  const downloads = output('downloads');
  mkdirSync(downloads, { recursive: true });
  await app.evaluate(
    ({ app: electron }, folder) => electron.setPath('downloads', folder),
    downloads,
  );

  const ui = await app.firstWindow();
  if (skipTutorial) await ui.getByRole('button', { name: 'Passer' }).click();
  return ui;
}

/** The assistants opened so far, in order. */
function opened(): string[] {
  try {
    const log = readFileSync(output('browser.log'), 'utf8');
    return [...log.matchAll(/--app=https:\/\/([\w.]+)/g)].map((match) => match[1] ?? '');
  } catch {
    return [];
  }
}

function appWindow() {
  return app.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows()[0];
    return { width: window?.getBounds().width, onTop: window?.isAlwaysOnTop() };
  });
}

async function createProject(ui: Page, name: string): Promise<void> {
  const photo = output('photo.png');
  ffmpeg(...source('color=orange:s=300x300'), '-frames:v', '1', photo);
  await ui.getByRole('button', { name: 'Nouvelle vidéo' }).click();
  await ui.getByLabel('Nom du produit').fill(name);
  await ui.getByLabel('Que voulez-vous montrer ?').fill('Fait main à Fès, 450 DH');
  await ui.locator('input[type=file]').setInputFiles(photo);
  await ui.getByRole('button', { name: 'Commencer' }).click();
  await expect(ui.getByRole('heading', { name })).toBeVisible();
}

/** What a card gives when it is dragged into another window. */
function draggedText(ui: Page, label: string): Promise<string> {
  return ui.locator('.drag-card', { hasText: label }).evaluate((card) => {
    const dataTransfer = new DataTransfer();
    card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer }));
    return dataTransfer.getData('text/plain');
  });
}

test.afterEach(() => app.close());

test('the UI is isolated, cannot be navigated away and rejects bad IPC payloads', async () => {
  const ui = await launch();
  const contents = await app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().map((item) => {
      // Internal, but the only way to read what is really in effect.
      const { contextIsolation, sandbox, nodeIntegration } = (
        item as unknown as { getLastWebPreferences(): Electron.WebPreferences }
      ).getLastWebPreferences();
      return { contextIsolation, sandbox, nodeIntegration };
    }),
  );
  // Exactly one: third-party sites never run inside the app.
  expect(contents).toEqual([{ contextIsolation: true, sandbox: true, nodeIntegration: false }]);
  const leaked = () => ['require', 'process', 'module', 'ipcRenderer'].filter((n) => n in window);
  expect(await ui.evaluate(leaked)).toEqual([]);

  await ui.evaluate(() => {
    location.href = 'https://example.com/';
  });
  const result = await ui.evaluate(() =>
    (window as unknown as { api: { setWindowMode(mode: string): Promise<unknown> } }).api
      .setWindowMode('fullscreen')
      .then(
        () => 'accepted',
        () => 'rejected',
      ),
  );
  expect(result).toBe('rejected');
  expect(ui.url()).toContain('app://ui');
});

test('the tutorial plays on first launch only, and can be replayed', async () => {
  const ui = await launch({ skipTutorial: false });
  const dialog = ui.getByRole('dialog', { name: 'Tutoriel' });
  const titles = new Set<string>();
  const next = dialog.getByRole('button', { name: 'Suivant' });
  await expect(next).toBeVisible();
  while (await next.isVisible()) {
    titles.add(await dialog.getByRole('heading').innerText());
    await next.click();
  }
  expect(titles.size).toBe(7);
  await dialog.getByRole('button', { name: 'C’est parti !' }).click();
  await expect(dialog).toHaveCount(0);
  await app.close();

  const again = await launch({ skipTutorial: false });
  await expect(again.getByRole('button', { name: 'Nouvelle vidéo' })).toBeVisible();
  await expect(again.getByRole('dialog')).toHaveCount(0);
  await again.getByRole('button', { name: 'Aide' }).click();
  await expect(again.getByRole('dialog')).toBeVisible();
});

test('settings change the prepared messages, and bad ones cannot be saved', async () => {
  const ui = await launch();
  await ui.getByRole('button', { name: 'Réglages' }).click();
  const plan = ui.getByLabel('Message à Claude : écrire la pub');
  const save = ui.getByRole('button', { name: 'Enregistrer' });
  await plan.fill('Sois drôle. {{product}}, {{prix}}');
  await expect(ui.getByText('Il manque {{description}}')).toBeVisible();
  await expect(ui.getByText('Mot inconnu : {{prix}}')).toBeVisible();
  await expect(save).toBeDisabled();
  await plan.fill('Sois drôle. {{product}} : {{description}}');
  await save.click();
  await expect(ui.getByText('Réglages enregistrés')).toBeVisible();

  await ui.getByRole('button', { name: 'Mes vidéos' }).click();
  await createProject(ui, 'Sac');
  await expect(ui.getByText('Voir ou modifier le message')).toBeVisible();
  const message = await draggedText(ui, 'écris ma pub');
  expect(message).toMatch(/^Sois drôle\. Sac : Fait main à Fès, 450 DH\n/);
  expect(message).toContain('"geminiPrompt"');

  // One message can also be adjusted without touching the settings.
  await ui.getByText('Voir ou modifier le message').click();
  await ui.getByLabel('Message : écris ma pub').fill('Autre chose');
  expect(await draggedText(ui, 'écris ma pub')).toBe('Autre chose');
});

test('a brief can be edited and a project deleted', async () => {
  const ui = await launch();
  await createProject(ui, 'Sac');
  await ui.getByRole('button', { name: 'Modifier la demande' }).click();
  await ui.getByLabel('Nom du produit').fill('Babouches');
  await ui.locator('input[type=file]').setInputFiles(output('photo.png'));
  await expect(ui.locator('.photos img')).toHaveCount(2);
  await ui.getByRole('button', { name: 'Retirer photo.png' }).first().click();
  await ui.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(ui.getByRole('heading', { name: 'Babouches' })).toBeVisible();
  await expect(ui.locator('.thumbnails img')).toHaveCount(1);

  await ui.getByRole('button', { name: 'Mes vidéos' }).click();
  await ui.getByRole('button', { name: 'Supprimer Babouches' }).click();
  await ui.getByRole('button', { name: 'Non, garder' }).click();
  await ui.getByRole('button', { name: 'Supprimer Babouches' }).click();
  await ui.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(ui.getByText('Aucun projet pour le moment')).toBeVisible();
  expect(readdirSync(output('user-data', 'projects'))).toEqual([]);
});

test('makes a video from a brief, through Claude and Gemini', async () => {
  test.setTimeout(120_000);
  const ui = await launch();
  expect((await appWindow()).onTop).toBe(false);
  await createProject(ui, 'Sac en cuir');

  // Claude opens beside the app, which docks itself on top
  await expect.poll(opened).toEqual(['claude.ai']);
  await expect.poll(appWindow).toEqual({ width: 420, onTop: true });
  await expect(ui.getByText('Claude s’ouvre dans Chrome')).toBeVisible();

  // Dragging the photo drags the real file
  await app.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents;
    if (contents) {
      contents.startDrag = (item) => Object.assign(globalThis, { draggedFiles: item.files });
    }
  });
  await ui.locator('.drag-card', { hasText: 'Photos du produit' }).dispatchEvent('dragstart', {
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
  await answer.fill(JSON.stringify({ hook: 'شوف', script: 'نص الإعلان', shots: [shot, shot] }));
  await submit.click();

  // Gemini's clips: videos arriving in Downloads fill the shots in order
  await expect.poll(opened).toEqual(['claude.ai', 'gemini.google.com']);
  expect(await draggedText(ui, 'filme ce clip')).toBe('A leather bag');
  const clip = output('clip.mp4');
  ffmpeg(
    ...source('testsrc2=s=720x1280:r=24:d=3'),
    ...source('sine=d=3'),
    ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', clip],
  );
  for (const number of [1, 2]) {
    await expect(ui.locator('.shots > li[data-done=true]')).toHaveCount(number - 1);
    copyFileSync(clip, output('downloads', `gemini-${number}.mp4`));
  }

  // Claude's edit: one still per clip is attached
  await expect.poll(opened, { timeout: 15_000 }).toHaveLength(3);
  await expect(ui.locator('.thumbnails img')).toHaveCount(2);
  const cuts = [
    { shot: 1, start: 0, end: 1, motion: 'zoom-in', transition: 'cut', caption: 'شوف هاد الصاك' },
    { shot: 2, start: 1, end: 2, motion: 'pan-left', transition: 'fade', caption: '' },
    { shot: 1, start: 2, end: 9, motion: 'none', transition: 'cut', caption: 'Commandez' },
  ];
  await answer.fill(`\`\`\`json\n${JSON.stringify({ cuts })}\n\`\`\``);
  await submit.click();

  // Sound: a short looped music and a voice-over longer than the video
  await expect.poll(appWindow).toMatchObject({ onTop: false });
  await expect(ui.getByText('نص الإعلان')).toBeVisible();
  ffmpeg(...source('sine=f=220:d=1'), output('music.mp3'));
  ffmpeg(...source('sine=f=880:d=12'), '-c:a', 'libopus', output('voice.opus'));
  await ui.getByLabel('Déposez votre voix ici').setInputFiles(output('voice.opus'));
  await expect(ui.getByText(/Votre voix dure 12 s, mais la vidéo 3 s/)).toBeVisible();
  await ui.getByLabel('Déposez une musique ici').setInputFiles(output('music.mp3'));
  await expect(ui.locator('.track')).toHaveCount(2);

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

  const projects = output('user-data', 'projects');
  const files = readdirSync(path.join(projects, readdirSync(projects)[0] ?? ''));
  expect(files.filter((file) => file.startsWith('render-'))).toEqual([]);
});
