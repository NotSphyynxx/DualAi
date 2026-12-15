import { app } from 'electron';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { parseProbe, type Clip } from './render';

/** Packaged: copied to resources by scripts/fetch-ffmpeg.cjs. Otherwise: from ffmpeg-static. */
function ffmpegPath(): string {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  return app.isPackaged
    ? path.join(process.resourcesPath, 'ffmpeg', name)
    : path.join(app.getAppPath(), 'node_modules', 'ffmpeg-static', name);
}

function run(args: readonly string[]): Promise<{ code: number | null; log: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const stop = () => child.kill('SIGKILL');
    app.once('will-quit', stop);
    let log = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => (log = (log + chunk).slice(-20_000)));
    child.once('error', reject);
    child.once('close', (code) => {
      app.off('will-quit', stop);
      resolve({ code, log });
    });
  });
}

export async function probe(file: string): Promise<Clip> {
  // ffmpeg exits with an error here because there is no output; the log is what matters.
  const { log } = await run(['-hide_banner', '-i', file]);
  return { path: file, ...parseProbe(log) };
}

export async function ffmpeg(args: readonly string[]): Promise<void> {
  const { code, log } = await run(args);
  if (code !== 0) throw new Error(`ffmpeg failed (${code}):\n${log.slice(-2000)}`);
}
