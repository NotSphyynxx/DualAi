import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DownloadsWatcher } from '../../src/main/studio/DownloadsWatcher';
import type { Project } from '../../src/shared/ipc';

let folder: string;
let watcher: DownloadsWatcher;
const importVideo = vi.fn<(projectId: string, file: string) => Promise<Project>>();

beforeEach(async () => {
  importVideo.mockReset().mockResolvedValue({} as Project);
  folder = await mkdtemp(path.join(tmpdir(), 'dual-ai-downloads-'));
  watcher = new DownloadsWatcher({
    folder: () => folder,
    importVideo,
    onImported: () => undefined,
    settleMs: 50,
  });
});
afterEach(async () => {
  watcher.setProject(null);
  await rm(folder, { recursive: true, force: true });
});

it('imports a finished download once, and ignores other files', async () => {
  watcher.setProject('p1');
  await wait(100);
  await writeFile(path.join(folder, 'facture.pdf'), 'x');
  await writeFile(path.join(folder, 'a.mp4.crdownload'), 'video');
  await rename(path.join(folder, 'a.mp4.crdownload'), path.join(folder, 'a.mp4'));
  await vi.waitFor(() => expect(importVideo).toHaveBeenCalled(), 5000);
  await wait(300);
  expect(importVideo.mock.calls).toEqual([['p1', path.join(folder, 'a.mp4')]]);
});

it('imports nothing once stopped', async () => {
  watcher.setProject('p1');
  watcher.setProject(null);
  await writeFile(path.join(folder, 'a.mp4'), 'video');
  await wait(300);
  expect(importVideo).not.toHaveBeenCalled();
});

it('survives a folder that does not exist', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const missing = new DownloadsWatcher({
    folder: () => path.join(folder, 'nope'),
    importVideo,
    onImported: () => undefined,
  });
  expect(() => missing.setProject('p1')).not.toThrow();
});
