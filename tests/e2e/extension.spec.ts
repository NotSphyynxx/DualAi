import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const FFMPEG = path.resolve(
  'node_modules/ffmpeg-static',
  process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg',
);
const ffmpeg = (...args: string[]) => execFileSync(FFMPEG, ['-y', '-loglevel', 'error', ...args]);
const source = (filter: string) => ['-f', 'lavfi', '-i', filter];
const output = (...parts: string[]) => test.info().outputPath(...parts);

/** Stands in for claude.ai and gemini.google.com: a message box that takes pasted text and files. */
const assistantPage = (box: string, extra = '') => `<!doctype html><body>
  <div class="${box}" contenteditable="true" style="min-height:40px"></div>
  <ul id="files"></ul><p id="sent"></p>
  <button onclick="document.querySelector('#sent').textContent = 'sent'">Envoyer</button>${extra}
  <script>
    const box = document.querySelector('[contenteditable]');
    box.addEventListener('paste', (event) => {
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain');
      if (text) box.innerText = text;
      attach(event.clipboardData.files);
    });
    function attach(files) {
      for (const file of files) {
        const item = document.createElement('li');
        item.textContent = file.name + ' ' + file.type + ' ' + (file.size > 100);
        document.querySelector('#files').append(item);
      }
    }
  </script></body>`;

/** This one takes files through an upload control, like the real Gemini; the other by pasting. */
const GEMINI = `<input type="file" accept="image/*" multiple hidden onchange="attach(this.files)">
  <a id="video" href="https://contribution.usercontent.google.com/v">Télécharger</a>`;

let context: BrowserContext;
let signedIn: boolean;
let sites: Server;

/** Every address the browser asks for leads here, so the tests never reach the real sites. */
async function startSites(): Promise<number> {
  const [key, cert] = [output('key.pem'), output('cert.pem')];
  const request = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test'];
  execFileSync('openssl', [...request, '-keyout', key, '-out', cert], { stdio: 'ignore' });
  sites = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (req.headers.host === 'contribution.usercontent.google.com') {
      res.setHeader('content-type', 'video/mp4');
      res.setHeader('content-disposition', 'attachment; filename="clip.mp4"');
      res.end(readFileSync(output('clip.mp4')));
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    if (req.headers.host === 'gemini.google.com') res.end(assistantPage('ql-editor', GEMINI));
    else res.end(signedIn ? assistantPage('ProseMirror') : '<body>Sign in</body>');
  });
  await new Promise<void>((resolve) => sites.listen(0, '127.0.0.1', resolve));
  return (sites.address() as AddressInfo).port;
}

async function launch({ skipIntro = true } = {}): Promise<Page> {
  signedIn = true;
  const port = await startSites();
  const extension = path.resolve('dist');
  context = await chromium.launchPersistentContext(output('profile'), {
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extension}`,
      `--load-extension=${extension}`,
      `--host-resolver-rules=MAP * 127.0.0.1:${port}`,
      '--ignore-certificate-errors',
    ],
  });

  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const panel = await context.newPage();
  panel.on('pageerror', (error) => console.log('panel error:', error));
  await panel.goto(`chrome-extension://${new URL(worker.url()).host}/panel.html`);
  if (skipIntro) {
    await panel.getByRole('button', { name: 'Passer' }).click();
    await panel.getByRole('button', { name: 'Plus tard' }).click();
  }
  return panel;
}

const tab = (host: string) => context.pages().find((page) => page.url().includes(host));

/** The assistant's tab, once it holds a message containing `text`. */
async function prepared(host: string, text: string): Promise<Page> {
  await expect
    .poll(() => tab(host)?.locator('[contenteditable]').innerText(), { timeout: 15_000 })
    .toContain(text);
  return tab(host) as Page;
}

async function createProject(panel: Page, name: string): Promise<void> {
  const photo = output('photo.png');
  ffmpeg(...source('testsrc=s=300x300'), '-frames:v', '1', photo);
  await panel.getByRole('button', { name: 'Nouvelle vidéo' }).click();
  await panel.getByLabel('Nom du produit').fill(name);
  await panel.getByLabel('Que voulez-vous montrer ?').fill('Fait main à Fès, 450 DH');
  await panel.locator('input[type=file]').setInputFiles(photo);
  await panel.getByRole('button', { name: 'Commencer' }).click();
  await expect(panel.getByRole('heading', { name })).toBeVisible();
}

async function giveAnswer(panel: Page, answer: string): Promise<void> {
  await panel.bringToFront();
  await panel.evaluate((text) => navigator.clipboard.writeText(text), answer);
  await panel.getByRole('button', { name: 'Récupérer la réponse' }).click();
}

test.afterEach(async () => {
  await context.close();
  sites.closeAllConnections();
  sites.close();
});

test('first launch: tutorial, then connecting both accounts', async () => {
  const panel = await launch({ skipIntro: false });
  const next = panel.getByRole('button', { name: 'Suivant' });
  await expect(next).toBeVisible();
  while (await next.isVisible()) await next.click();
  await panel.getByRole('button', { name: 'C’est parti !' }).click();

  await panel.getByRole('button', { name: 'Ouvrir Claude' }).click();
  await expect(panel.getByText('✓ Connecté')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Ouvrir Gemini' }).click();
  await expect(panel.getByText('✓ Connecté')).toHaveCount(2);
  await panel.getByRole('button', { name: 'Continuer' }).click();

  await panel.reload();
  await expect(panel.getByRole('button', { name: 'Nouvelle vidéo' })).toBeVisible();
  await expect(panel.getByRole('dialog')).toHaveCount(0);
});

test('waits for the sign-in, then prepares the message by itself', async () => {
  const panel = await launch();
  signedIn = false;
  await createProject(panel, 'Sac');
  await expect(panel.getByText('Connectez-vous à Claude')).toBeVisible({ timeout: 15_000 });
  signedIn = true;
  await tab('claude.ai')?.reload();
  await prepared('claude.ai', 'Produit : Sac');
  await expect(panel.getByText('Le message est prêt dans Claude')).toBeVisible();
});

test('settings, editing a brief and deleting a project', async () => {
  const panel = await launch();
  await panel.getByRole('button', { name: 'Réglages' }).click();
  const plan = panel.getByLabel('Message à Claude : écrire la pub');
  const save = panel.getByRole('button', { name: 'Enregistrer' });
  await plan.fill('Sois drôle. {{product}}, {{prix}}');
  await expect(panel.getByText('Mot inconnu : {{prix}}')).toBeVisible();
  await expect(save).toBeDisabled();
  await plan.fill('Sois drôle. {{product}} : {{description}}');
  await save.click();

  await panel.getByRole('button', { name: 'Mes vidéos' }).click();
  await createProject(panel, 'Sac');
  await prepared('claude.ai', 'Sois drôle. Sac : Fait main');
  await panel.getByRole('button', { name: 'Modifier la demande' }).click();
  await panel.getByLabel('Nom du produit').fill('Babouches');
  await panel.getByRole('button', { name: 'Enregistrer' }).click();
  await prepared('claude.ai', 'Sois drôle. Babouches : Fait main');

  await panel.getByRole('button', { name: 'Mes vidéos' }).click();
  await panel.getByRole('button', { name: 'Supprimer Babouches' }).click();
  await panel.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(panel.getByText('Aucun projet pour le moment')).toBeVisible();
});

test('makes a video from a brief, through Claude and Gemini', async () => {
  test.setTimeout(180_000);
  ffmpeg(
    ...source('testsrc2=s=720x1280:r=24:d=3'),
    ...source('sine=d=3'),
    ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', output('clip.mp4')],
  );
  const panel = await launch();
  await createProject(panel, 'Sac en cuir');

  // Claude's message is ready, photo included, and it is the user who sends it
  const claude = await prepared('claude.ai', 'Produit : Sac en cuir');
  await expect(claude.locator('#files li')).toHaveText(['photo-1.jpg image/jpeg true']);
  await expect(panel.getByText('Le message est prêt dans Claude')).toBeVisible();
  await expect(claude.locator('#sent')).toBeEmpty();

  await giveAnswer(panel, 'Voici votre plan');
  await expect(panel.getByRole('alert')).toContainText('incomplète');
  const shot = (text: string) => ({
    durationSeconds: 3,
    description: 'Gros plan',
    geminiPrompt: text,
  });
  const shots = [shot('A leather bag'), shot('A busy souk')];
  await giveAnswer(panel, JSON.stringify({ hook: 'شوف', script: 'نص الإعلان', shots }));

  // Gemini films each shot; downloading the video brings it into the panel
  for (const text of ['A leather bag', 'A busy souk']) {
    const gemini = await prepared('gemini.google.com', text);
    await expect(gemini.locator('#files li').last()).toContainText('photo-1.jpg');
    await expect(panel.getByText('Le message est prêt dans Gemini')).toBeVisible();
    await gemini.locator('#video').click();
  }

  // Claude's edit, with one picture per clip
  await prepared('claude.ai', 'Shot 2 (3.0 s): Gros plan');
  await expect(claude.locator('#files li')).toHaveText([
    /^photo-1/,
    'shot-1.jpg image/jpeg true',
    'shot-2.jpg image/jpeg true',
  ]);
  const cuts = [
    { shot: 1, start: 0, end: 1, motion: 'zoom-in', transition: 'cut', caption: 'شوف هاد الصاك' },
    { shot: 2, start: 1, end: 2, motion: 'pan-left', transition: 'fade', caption: '' },
    { shot: 1, start: 2, end: 9, motion: 'none', transition: 'cut', caption: 'Commandez' },
  ];
  await giveAnswer(panel, `\`\`\`json\n${JSON.stringify({ cuts })}\n\`\`\``);

  // Sound: a short looped music and a voice-over longer than the video
  ffmpeg(...source('sine=f=220:d=1'), output('music.mp3'));
  ffmpeg(...source('sine=f=880:d=12'), '-c:a', 'libopus', output('voice.opus'));
  await panel.getByLabel('Déposez votre voix ici').setInputFiles(output('voice.opus'));
  await expect(panel.getByText(/Votre voix dure 12 s, mais la vidéo 3 s/)).toBeVisible();
  await panel.getByLabel('Déposez une musique ici').setInputFiles(output('music.mp3'));
  await expect(panel.locator('.track')).toHaveCount(2);

  await panel.getByRole('button', { name: 'Créer la vidéo' }).click();
  const save = panel.getByRole('link', { name: 'Enregistrer la vidéo' });
  await expect(save).toBeVisible({ timeout: 120_000 });
  const [download] = await Promise.all([panel.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toBe('Sac en cuir.mp4');
  const file = output('final.mp4');
  await download.saveAs(file);
  expect(readFileSync(file).length).toBeGreaterThan(50_000);

  // Checked with ffmpeg, so the file is known to work outside Chrome
  ffmpeg('-i', file, '-f', 'null', '-');
  const raw = execFileSync(FFMPEG, [
    ...['-loglevel', 'error', '-i', file],
    ...['-vf', 'scale=9:16', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
  ]);
  expect(raw.length / (9 * 16 * 3)).toBe(90); // 1 s + 1 s + the 1 s left in the 3 s clip
  // The second cut fades in from black
  const brightness = (frame: number) =>
    raw.subarray(frame * 432, (frame + 1) * 432).reduce((sum, value) => sum + value, 0) / 432;
  expect(brightness(30)).toBeLessThan(10);
  expect(brightness(45)).toBeGreaterThan(60);
});
