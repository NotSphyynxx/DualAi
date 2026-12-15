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

/**
 * Stands in for claude.ai and gemini.google.com: a message box, and a chat that asks the test for
 * each answer. Claude takes files by pasting; Gemini through an upload control, like the real one.
 */
const assistantPage = (name: 'claude' | 'gemini') => `<!doctype html><body>
  <main id="chat"></main>
  <div class="${name === 'claude' ? 'ProseMirror' : 'ql-editor'}" contenteditable="true" style="min-height:40px"></div>
  ${name === 'gemini' ? '<input type="file" accept="image/*" multiple hidden onchange="attach(this.files)">' : ''}
  <button aria-label="Envoyer le message" onclick="send()">➤</button>
  <script>
    const box = document.querySelector('[contenteditable]');
    const chat = document.querySelector('#chat');
    let files = [];
    const attach = (list) => files.push(...[...list].map((file) => file.name + ' ' + (file.size > 100)));
    box.addEventListener('paste', (event) => {
      event.preventDefault();
      const text = event.clipboardData.getData('text/plain');
      if (text) box.innerText = text;
      attach(event.clipboardData.files);
    });
    async function send() {
      const body = JSON.stringify({ to: '${name}', text: box.innerText, files });
      const mine = chat.appendChild(document.createElement('p'));
      mine.innerText = box.innerText;
      box.innerText = '';
      files = [];
      const { text, video } = await (await fetch('/answer', { method: 'POST', body })).json();
      if (video) chat.appendChild(document.createElement('video')).src = video;
      if (text) chat.appendChild(document.createElement('pre')).innerText = text;
    }
  </script></body>`;

interface Sent {
  to: 'claude' | 'gemini';
  text: string;
  files: string[];
}

let context: BrowserContext;
let signedIn: boolean;
let sent: Sent[];
/** What each assistant says to a message. */
let answer: (message: Sent) => object;
let sites: Server;

/** Every address the browser asks for leads here, so the tests never reach the real sites. */
async function startSites(): Promise<number> {
  const [key, cert] = [output('key.pem'), output('cert.pem')];
  const request = ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test'];
  execFileSync('openssl', [...request, '-keyout', key, '-out', cert], { stdio: 'ignore' });
  sites = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    if (req.headers.host === 'contribution.usercontent.google.com') {
      res.setHeader('content-type', 'video/mp4');
      res.end(readFileSync(output('clip.mp4')));
      return;
    }
    if (req.url === '/answer') {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const message = JSON.parse(Buffer.concat(chunks).toString()) as Sent;
        sent.push(message);
        res.end(JSON.stringify(answer(message)));
      });
      return;
    }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    const name = req.headers.host === 'gemini.google.com' ? 'gemini' : 'claude';
    res.end(signedIn ? assistantPage(name) : '<body>Sign in</body>');
  });
  await new Promise<void>((resolve) => sites.listen(0, '127.0.0.1', resolve));
  return (sites.address() as AddressInfo).port;
}

async function launch({ skipIntro = true } = {}): Promise<Page> {
  signedIn = true;
  sent = [];
  answer = () => ({});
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
    await panel.getByRole('button', { name: 'J’ai compris, continuer' }).click();
  }
  return panel;
}

const tab = (host: string) => context.pages().find((page) => page.url().includes(host));

async function createProject(panel: Page, name: string): Promise<void> {
  const photo = output('photo.png');
  ffmpeg(...source('testsrc=s=300x300'), '-frames:v', '1', photo);
  await panel.getByRole('button', { name: 'Nouvelle vidéo' }).click();
  await panel.getByLabel('Nom du produit').fill(name);
  await panel.getByLabel('Que voulez-vous montrer ?').fill('Fait main à Fès, 450 DH');
  await panel.locator('input[type=file]').setInputFiles(photo);
  await panel.getByRole('button', { name: 'Créer ma vidéo' }).click();
  await expect(panel.getByRole('heading', { name })).toBeVisible();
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
  await panel.getByRole('button', { name: 'J’ai compris, continuer' }).click();

  await panel.reload();
  await expect(panel.getByRole('button', { name: 'Nouvelle vidéo' })).toBeVisible();
  await expect(panel.getByRole('dialog')).toHaveCount(0);
});

test('waits for the sign-in, then goes on by itself', async () => {
  const panel = await launch();
  signedIn = false;
  await createProject(panel, 'Sac');
  await expect(panel.getByText('Claude attend quelque chose de vous')).toBeVisible({
    timeout: 20_000,
  });
  signedIn = true;
  await tab('claude.ai')?.reload();
  await expect.poll(() => sent.length, { timeout: 20_000 }).toBe(1);
  await expect(panel.getByText('Claude attend quelque chose de vous')).toHaveCount(0);
  await panel.getByRole('button', { name: 'Mettre en pause' }).click();
  await expect(panel.getByText('En pause. Ensuite : Claude écrit la pub')).toBeVisible();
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
  await expect.poll(() => sent[0]?.text, { timeout: 15_000 }).toContain('Sois drôle. Sac : Fait');
  await panel.getByRole('button', { name: 'Mettre en pause' }).click();
  await panel.getByRole('button', { name: 'Modifier la demande' }).click();
  await panel.getByLabel('Nom du produit').fill('Babouches');
  await save.click();
  await expect(panel.getByRole('heading', { name: 'Babouches' })).toBeVisible();

  await panel.getByRole('button', { name: 'Mes vidéos' }).click();
  await panel.getByRole('button', { name: 'Supprimer Babouches' }).click();
  await panel.getByRole('button', { name: 'Oui, supprimer' }).click();
  await expect(panel.getByText('Aucun projet pour le moment')).toBeVisible();
});

test('one click makes the whole video: Claude and Gemini work together', async () => {
  test.setTimeout(240_000);
  ffmpeg(
    ...source('testsrc2=s=720x1280:r=24:d=3'),
    ...source('sine=d=3'),
    ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', output('clip.mp4')],
  );
  const shot = (prompt: string) => ({
    durationSeconds: 3,
    description: 'Gros plan',
    geminiPrompt: prompt,
  });
  const title = {
    ...{ type: 'text', text: 'شوف هاد الصاك', from: 0, to: 1.4, x: 0.5, y: 0.3, size: 130 },
    ...{ weight: 900, color: '#ffffff', outline: '#000000' },
    keys: [
      { t: 0, scale: 0.3, opacity: 0, rotate: -8 },
      { t: 0.4, scale: 1, opacity: 1, rotate: 0, ease: 'back' },
    ],
  };
  const edit = {
    scenes: [
      {
        ...{ shot: 1, start: 0, end: 1.5, volume: 0.5 },
        camera: [
          { t: 0, zoom: 1.6, x: 0.5, rotate: -5 },
          { t: 1.5, zoom: 1, rotate: 0, ease: 'out' },
        ],
      },
      { shot: 2, start: 0, end: 3, speed: 2, transition: { type: 'fade', seconds: 0.5 } },
    ],
    layers: [
      title,
      {
        type: 'shape',
        from: 1.6,
        to: 3,
        x: 0.5,
        y: 0.7,
        width: 0.8,
        height: 0.1,
        color: '#ff5500',
      },
      { type: 'text', text: 'اطلب دابا', from: 1.6, to: 3, x: 0.5, y: 0.7, size: 110 },
      { type: 'photo', photo: 1, from: 2, to: 3, x: 0.5, y: 0.35, width: 0.5, radius: 40 },
    ],
  };
  const panel = await launch();
  let videos = 0;
  answer = ({ to, text }) => {
    if (to === 'gemini') {
      videos += 1;
      return { video: `https://contribution.usercontent.google.com/${videos}` };
    }
    if (text.includes("Tu es le réalisateur d'une")) {
      const shots = [shot('A leather bag'), shot('A busy souk')];
      return { text: JSON.stringify({ hook: 'شوف', script: 'نص الإعلان', shots }) };
    }
    if (text.includes('Gemini a filmé les clips')) {
      const clips = [
        { shot: 1, ok: true },
        { shot: 2, ok: false, prompt: 'A souk at night' },
      ];
      return { text: JSON.stringify({ note: 'Le clip 2 est à refaire', clips }) };
    }
    if (text.includes('Voici des images de la vidéo finale')) {
      return { text: JSON.stringify({ note: 'La vidéo est prête', ok: true }) };
    }
    const note = text.includes('Plus rapide') ? 'C’est plus rapide' : 'Montage dynamique';
    return { text: JSON.stringify({ note, edit }) };
  };

  await createProject(panel, 'Sac en cuir'); // The only click
  const save = panel.getByRole('link', { name: 'Enregistrer la vidéo' });
  await expect(save).toBeVisible({ timeout: 120_000 });

  expect(sent.map(({ to, files }) => `${to}: ${files.join()}`)).toEqual([
    'claude: photo-1.jpg true',
    'gemini: photo-1.jpg true',
    'gemini: photo-1.jpg true',
    'claude: shot-1.jpg true,shot-2.jpg true,photo-1.jpg true',
    'gemini: photo-1.jpg true',
    'claude: shot-1.jpg true,shot-2.jpg true',
    'claude: video.jpg true',
  ]);
  expect(sent[4]?.text).toContain('A souk at night');
  for (const note of ['Le clip 2 est à refaire', 'Montage dynamique', 'La vidéo est prête']) {
    await expect(panel.getByText(note)).toBeVisible();
  }

  await panel.bringToFront();
  const [download] = await Promise.all([panel.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toBe('Sac en cuir.mp4');
  const file = output('final.mp4');
  await download.saveAs(file);

  // Checked with ffmpeg, so the file is known to work outside Chrome
  const raw = execFileSync(FFMPEG, [
    ...['-loglevel', 'error', '-i', file],
    ...['-vf', 'scale=9:16', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'],
  ]);
  expect(raw.length / (9 * 16 * 3)).toBe(90); // 1.5 s, then 3 s at double speed
  // The orange button of Claude's design, at 70% of the height
  const [red = 0, green = 0, blue = 0] = raw.subarray((80 * 144 + 11 * 9 + 1) * 3);
  expect(red).toBeGreaterThan(200);
  expect(green).toBeLessThan(130);
  expect(blue).toBeLessThan(60);

  // A change in the user's words, with a voice added
  ffmpeg(...source('sine=f=880:d=2'), '-c:a', 'libopus', output('voice.opus'));
  await panel.getByLabel('Déposez votre voix ici').setInputFiles(output('voice.opus'));
  await expect(panel.locator('.track')).toHaveCount(1);
  await panel.getByLabel('Que faut-il changer ?').fill('Plus rapide');
  await panel.getByRole('button', { name: 'Demander à Claude' }).click();
  await expect(panel.getByText('C’est plus rapide')).toBeVisible({ timeout: 60_000 });
  await expect(save).toBeVisible({ timeout: 60_000 });
  expect(sent.at(-1)?.text).toContain('une voix off, dès le début, 2.0 s');
});
