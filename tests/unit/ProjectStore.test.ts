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

  it('creates, reads, updates and removes', async () => {
    const project = await store.create('  Sac en cuir ');
    expect(project.name).toBe('Sac en cuir');
    expect(await store.get(project.id)).toEqual(project);

    expect((await store.update(project.id, () => ({ name: 'قفطان' }))).name).toBe('قفطان');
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

  it('applies simultaneous updates one after the other', async () => {
    const { id } = await store.create('Sac');
    const append = (text: string) =>
      store.update(id, (project) => ({ description: project.description + text }));
    await Promise.all([append('a'), append('b'), append('c')]);
    expect((await store.get(id)).description).toBe('abc');
  });

  it('opens files written before media existed, and refuses paths in media', async () => {
    const { id, name, createdAt, updatedAt } = await store.create('Sac');
    const file = path.join(store.folder(id), 'project.json');
    const old = { version: 1, id, name, createdAt, updatedAt };
    await writeFile(file, JSON.stringify(old));
    expect(await store.get(id)).toMatchObject({ media: [], plan: null, edit: null });

    const media = [{ id, kind: 'image', name: 'x', file: '../../secret.png' }];
    await writeFile(file, JSON.stringify({ ...old, media }));
    await expect(store.get(id)).rejects.toThrow();
  });

  it('rejects an empty name', async () => {
    await expect(store.create('  ')).rejects.toThrow();
  });
});
