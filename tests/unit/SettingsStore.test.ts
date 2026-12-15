import { beforeEach, expect, it, vi } from 'vitest';
import {
  DEFAULT_TEMPLATES,
  SettingsStore,
  templatesSchema,
} from '../../src/core/storage/SettingsStore';
import { TEMPLATE_IDS, checkTemplate } from '../../src/core/templates';

let saved: string | null;
let store: SettingsStore;

beforeEach(() => {
  saved = null;
  store = new SettingsStore({ getItem: () => saved, setItem: (_key, value) => (saved = value) });
});

it('starts with valid default templates', () => {
  expect(store.getTemplates()).toEqual(DEFAULT_TEMPLATES);
  for (const id of TEMPLATE_IDS) {
    expect(checkTemplate(id, DEFAULT_TEMPLATES[id])).toEqual({ missing: [], unknown: [] });
  }
});

it('saves only what was changed', () => {
  const clip = '{{prompt}} Style : luxe.';
  expect(store.saveTemplates({ ...DEFAULT_TEMPLATES, clip }).clip).toBe(clip);
  expect(JSON.parse(saved ?? '')).toEqual({ clip });
});

it('falls back to the defaults when the settings are damaged', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  saved = '{"clip":"no variable"}';
  expect(store.getTemplates()).toEqual(DEFAULT_TEMPLATES);
});

it('refuses a template that would lose the brief or use an unknown variable', () => {
  for (const plan of ['{{product}}', '{{product}} {{description}} {{prix}}']) {
    expect(templatesSchema.safeParse({ ...DEFAULT_TEMPLATES, plan }).success).toBe(false);
  }
});
