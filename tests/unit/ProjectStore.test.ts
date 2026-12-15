import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StudioService } from '../../src/core/StudioService';
import { ProjectStore } from '../../src/core/storage/ProjectStore';
import { DEFAULT_TEMPLATES } from '../../src/core/storage/SettingsStore';
import { openDatabase, request, transaction } from '../../src/core/storage/database';

let database: Promise<IDBDatabase>;
let store: ProjectStore;
let studio: StudioService;

const countMedia = async () =>
  transaction(await database, 'readonly', ({ media }) => request(media.count()));
const file = (name: string) => ({ name, blob: new Blob([name]) });

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  database = openDatabase();
  store = new ProjectStore(database);
  studio = new StudioService(
    store,
    { probe: () => Promise.resolve(4), renderVideo: () => Promise.resolve(new Blob(['final'])) },
    () => DEFAULT_TEMPLATES,
  );
});

describe('ProjectStore', () => {
  it('creates, reads, updates and removes', async () => {
    expect(await store.list()).toEqual([]);
    const project = await store.create('  Sac en cuir ', 'Cuir');
    expect(project.name).toBe('Sac en cuir');
    expect(await store.get(project.id)).toEqual(project);
    await store.update(project.id, () => ({ name: 'قفطان' }));
    expect(await store.list()).toMatchObject([{ id: project.id, name: 'قفطان' }]);
    await store.remove(project.id);
    expect(await store.list()).toEqual([]);
  });

  it('skips a damaged project without hiding the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = await store.create('ok', '');
    await transaction(await database, 'readwrite', ({ projects }) =>
      request(projects.put({ version: 1 }, 'bad')),
    );
    expect(await store.list()).toEqual([good]);
  });

  it('applies simultaneous updates one after the other', async () => {
    const { id } = await store.create('Sac', '');
    const append = (text: string) =>
      store.update(id, (project) => ({ description: project.description + text }));
    await Promise.all([append('a'), append('b'), append('c')]);
    expect((await store.get(id)).description).toBe('abc');
  });

  it('saves nothing when a change is invalid', async () => {
    const { id } = await store.create('Sac', '');
    const added = { id: crypto.randomUUID(), blob: new Blob(['x']) };
    await expect(store.update(id, () => ({ name: ' ' }), added)).rejects.toThrow();
    expect((await store.get(id)).name).toBe('Sac');
    expect(await countMedia()).toBe(0);
  });
});

describe('StudioService', () => {
  const shot = { durationSeconds: 4, description: 'Sac', geminiPrompt: 'A bag' };
  const plan = JSON.stringify({ hook: 'شوف', script: 'نص', shots: [shot, shot] });

  it('goes from a brief to a video, and leaves no unused file', async () => {
    const { id } = await store.create('Sac', 'Cuir');
    await studio.addMedia(id, file('photo.png'), 'photo');
    expect((await studio.submitAnswer(id, 'plan', plan)).ok).toBe(true);

    await studio.addClipToNextShot(id, file('one.mp4'));
    let project = await studio.addClipToNextShot(id, file('two.mp4'));
    expect(Object.keys(project.clips)).toEqual(['shot-1', 'shot-2']);
    await expect(studio.addClipToNextShot(id, file('three.mp4'))).rejects.toThrow();

    project = await studio.clearClip(id, 'shot-1');
    expect(Object.keys(project.clips)).toEqual(['shot-2']);
    await studio.addClipToNextShot(id, file('one-again.mp4'));

    // 1 to 9 s in a 4 s clip
    const cut = { shot: 1, start: 1, end: 9, motion: 'spin', caption: 'سلام' };
    const result = await studio.submitAnswer(id, 'edit', JSON.stringify({ cuts: [cut] }));
    expect(result).toMatchObject({ project: { edit: [{ start: 1, end: 4, motion: 'none' }] } });

    await studio.addMedia(id, file('a.mp3'), 'music');
    await studio.addMedia(id, file('b.mp3'), 'music');
    await studio.render(id, () => undefined);
    project = await studio.render(id, () => undefined);
    expect(project.media.map(({ name }) => name).sort()).toEqual(
      ['Sac.mp4', 'b.mp3', 'one-again.mp4', 'photo.png', 'two.mp4'].sort(),
    );
    expect(await countMedia()).toBe(project.media.length);

    await store.remove(id);
    expect(await countMedia()).toBe(0);
  });

  it('refuses our own message copied by mistake, and files of the wrong type', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const project = await store.create('Sac', 'Cuir');
    const message = await studio.getPrompt(project, 'plan');
    expect(await studio.submitAnswer(project.id, 'plan', message)).toEqual({ ok: false });
    await expect(studio.addMedia(project.id, file('a.pdf'), 'photo')).rejects.toThrow();
  });
});
