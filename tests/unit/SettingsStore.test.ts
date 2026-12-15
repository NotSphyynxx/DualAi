import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SettingsStore, templatesSchema } from '../../src/main/storage/SettingsStore';
import { TEMPLATE_IDS, checkTemplate } from '../../src/shared/templates';

let folder: string;
let file: string;
let store: SettingsStore;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'dual-ai-settings-'));
  file = path.join(folder, 'settings.json');
  store = new SettingsStore(file);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

it('starts with valid default templates', async () => {
  const { templates, defaults } = await store.getTemplates();
  expect(templates).toEqual(defaults);
  for (const id of TEMPLATE_IDS) {
    expect(checkTemplate(id, defaults[id])).toEqual({ missing: [], unknown: [] });
  }
});

it('saves only what was changed', async () => {
  const { defaults } = await store.getTemplates();
  const clip = '{{prompt}} Style : luxe.';
  expect((await store.saveTemplates({ ...defaults, clip })).templates.clip).toBe(clip);
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({ templates: { clip } });
});

it('falls back to the defaults when the file is damaged', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  await writeFile(file, '{"templates":{"clip":"no variable"}}');
  const { templates, defaults } = await store.getTemplates();
  expect(templates).toEqual(defaults);
});

it('refuses a template that would lose the brief or use an unknown variable', async () => {
  const { defaults } = await store.getTemplates();
  expect(templatesSchema.safeParse(defaults).success).toBe(true);
  for (const plan of ['{{product}}', '{{product}} {{description}} {{prix}}']) {
    expect(templatesSchema.safeParse({ ...defaults, plan }).success).toBe(false);
  }
});
