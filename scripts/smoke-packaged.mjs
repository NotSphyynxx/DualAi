// Runs a packaged app and makes a video with it: node scripts/smoke-packaged.mjs <executable>
// Catches what tests on the source can't: missing files, a broken UI bundle, the wrong ffmpeg.
import { chromium } from '@playwright/test';
import ffmpegPath from 'ffmpeg-static';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const PORT = 9555;
const [, , executable] = process.argv;
if (!executable) throw new Error('Usage: smoke-packaged.mjs <executable>');

const folder = mkdtempSync(path.join(tmpdir(), 'dual-ai-smoke-'));
const clipFile = path.join(folder, 'clip.mp4');
const lavfi = (source) => ['-f', 'lavfi', '-i', source];
execFileSync(ffmpegPath, [
  ...['-loglevel', 'error', ...lavfi('testsrc2=s=720x1280:r=24:d=3'), ...lavfi('sine=d=3')],
  ...['-pix_fmt', 'yuv420p', '-c:a', 'aac', clipFile],
]);

const child = spawn(
  executable,
  [`--remote-debugging-port=${PORT}`, `--user-data-dir=${path.join(folder, 'data')}`],
  { stdio: 'inherit' },
);
child.once('error', (error) => {
  console.error(error);
  process.exit(1);
});

async function connect() {
  const deadline = Date.now() + 60_000;
  for (;;) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser
        .contexts()
        .flatMap((context) => context.pages())
        .find((candidate) => candidate.url().startsWith('app://ui'));
      if (page) return page;
      await browser.close();
    } catch (error) {
      if (Date.now() > deadline) throw error;
    }
    if (Date.now() > deadline) throw new Error('The app window never opened');
    await wait(1000);
  }
}

let failed = false;
try {
  const page = await connect();
  await page.getByRole('dialog', { name: 'Tutoriel' }).waitFor();
  const kinds = await page.evaluate(async (clip) => {
    const { api } = window;
    const { id: projectId } = await api.createProject({ name: 'Test', description: 'Test' });
    const shot = { durationSeconds: 3, description: 'd', geminiPrompt: 'g' };
    const plan = JSON.stringify({ hook: 'h', script: 's', shots: [shot] });
    await api.submitAnswer({ projectId, step: 'plan', answer: plan });
    const bytes = Uint8Array.from(atob(clip), (character) => character.charCodeAt(0));
    const role = 'clip';
    await api.addMedia({ projectId, name: 'clip.mp4', bytes, role, shotId: 'shot-1' });
    const cuts = [{ shot: 1, start: 0, end: 2, motion: 'zoom-in' }];
    await api.submitAnswer({ projectId, step: 'edit', answer: JSON.stringify({ cuts }) });
    const { media } = await api.renderVideo({ projectId, captions: [null] });
    return media.map(({ kind }) => kind);
  }, readFileSync(clipFile).toString('base64'));
  if (!kinds.includes('final')) throw new Error(`No final video: ${kinds}`);
  console.log('OK: the packaged app opened and rendered a video');
} catch (error) {
  console.error(error);
  failed = true;
}
child.kill();
process.exit(failed ? 1 : 0);
