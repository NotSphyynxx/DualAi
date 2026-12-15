import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectStore } from '../../src/main/storage/ProjectStore';

let root: string;
let store: ProjectStore;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'dual-ai-store-'));
  store = new ProjectStore(path.join(root, 'projects'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

describe('ProjectStore', () => {
  it('starts empty', async () => {
    expect(await store.list()).toEqual([]);
  });

  it('creates, reads, renames and removes', async () => {
    const project = await store.create('  Sac en cuir ');
    expect(project.name).toBe('Sac en cuir');
    expect(await store.get(project.id)).toEqual(project);

    expect((await store.rename(project.id, 'قفطان')).name).toBe('قفطان');
    expect(await store.list()).toMatchObject([{ id: project.id, name: 'قفطان' }]);
    expect(await readdir(path.join(root, 'projects', project.id))).toEqual(['project.json']);

    await store.remove(project.id);
    expect(await store.list()).toEqual([]);
  });

  it('skips a corrupted project without hiding the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = await store.create('ok');
    const bad = path.join(root, 'projects', '3f0e8a52-6f0b-4d0c-9a53-0f5f3c1b2a77');
    await mkdir(bad);
    await writeFile(path.join(bad, 'project.json'), '{"version":');
    expect(await store.list()).toEqual([good]);
  });

  it('rejects ids that are not UUIDs, so paths cannot escape', async () => {
    await expect(store.get('../../etc')).rejects.toThrow();
    await expect(store.remove('..')).rejects.toThrow();
  });

  it('rejects an empty name', async () => {
    await expect(store.create('  ')).rejects.toThrow();
  });
});
