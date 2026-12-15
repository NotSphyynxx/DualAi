import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectStore } from '../../src/core/storage/ProjectStore';
import { openDatabase, request, transaction } from '../../src/core/storage/database';

let database: Promise<IDBDatabase>;
let store: ProjectStore;

const countMedia = async () =>
  transaction(await database, 'readonly', ({ media }) => request(media.count()));

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  database = openDatabase();
  store = new ProjectStore(database);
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
