import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PageState } from '../../src/browser/composer';
import { Autopilot, type Browser, type Pending } from '../../src/core/Autopilot';
import { StudioService } from '../../src/core/StudioService';
import { ProjectStore } from '../../src/core/storage/ProjectStore';
import { DEFAULT_TEMPLATES } from '../../src/core/storage/SettingsStore';
import { openDatabase } from '../../src/core/storage/database';
import type { AssistantId } from '../../src/core/types';

const shot = (prompt: string) => ({
  durationSeconds: 4,
  description: 'Le sac',
  geminiPrompt: prompt,
});
const PLAN = JSON.stringify({ hook: 'شوف', script: 'نص', shots: [shot('A bag'), shot('A souk')] });
const edit = (zoom: number) => ({
  scenes: [{ shot: 1, start: 0, end: 2, camera: [{ t: 0, zoom }] }],
});
const EDIT = JSON.stringify({ note: 'Monté', edit: edit(1.5) });
const GOOD_CLIPS = JSON.stringify({ note: 'Bons clips', clips: [{ shot: 1, ok: true }] });
const GOOD_VIDEO = JSON.stringify({ note: 'Parfait', ok: true });

type Reply = string | { video: string } | null;

/** Two chats that answer with whatever `reply` returns. Time passes only when the autopilot waits. */
class FakeBrowser implements Browser {
  time = 0;
  signedIn = true;
  pending: Pending | null = null;
  readonly sent: { to: AssistantId; text: string; files: string[] }[] = [];
  private readonly pages = new Map<number, PageState>();

  constructor(private readonly reply: (to: AssistantId, text: string) => Reply) {}

  showAssistant = (id: AssistantId, conversation?: string | null) => {
    const tab = id === 'claude' ? 1 : 2;
    if (!this.pages.has(tab) || conversation === null) {
      this.pages.set(tab, { answers: [], videos: [], busy: false, size: 0 });
    }
    return Promise.resolve(tab);
  };
  conversationUrl = (tab: number) =>
    Promise.resolve(tab === 1 ? 'https://claude.ai/chat/1' : 'https://gemini.google.com/app/1');
  sendMessage = (tab: number, text: string, files: readonly { name: string }[]) => {
    if (!this.signedIn) return Promise.resolve('signin' as const);
    const to = tab === 1 ? 'claude' : 'gemini';
    this.sent.push({ to, text, files: files.map(({ name }) => name) });
    const page = this.pages.get(tab);
    const reply = this.reply(to, text);
    if (page && reply) {
      const isText = typeof reply === 'string';
      const answers = isText ? [...page.answers, reply] : page.answers;
      const videos = isText ? page.videos : [...page.videos, reply.video];
      this.pages.set(tab, { ...page, answers, videos, size: page.size + 1 });
    }
    return Promise.resolve('sent' as const);
  };
  readAssistant = (tab: number) => Promise.resolve(this.pages.get(tab) ?? null);
  fetchClip = (address: string) => Promise.resolve(new Blob([address]));
  watchClips = () => () => undefined;
  loadPending = () => Promise.resolve(this.pending);
  savePending = (pending: Pending | null) => {
    this.pending = pending;
    return Promise.resolve();
  };
  sleep = (ms: number) => {
    this.time += ms;
    return new Promise<void>((resolve) => setImmediate(resolve));
  };
}

let store: ProjectStore;
let renders: number;

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  store = new ProjectStore(openDatabase());
  renders = 0;
});

async function setUp(reply: (to: AssistantId, text: string) => Reply) {
  const studio = new StudioService(
    store,
    {
      probe: () => Promise.resolve(4),
      audioSeconds: () => Promise.resolve(9),
      contactSheet: () => Promise.resolve(new Blob(['sheet'])),
      smallPhoto: (photo) => Promise.resolve(photo),
      renderVideo: () => Promise.resolve(new Blob([`video ${++renders}`])),
    },
    () => DEFAULT_TEMPLATES,
  );
  const browser = new FakeBrowser(reply);
  const autopilot = new Autopilot(store, studio, browser, () => browser.time);
  const { id } = await store.create('Sac', 'Cuir');
  await studio.addMedia(id, { name: 'a.png', blob: new Blob(['a']) }, 'photo');
  return { id, studio, browser, autopilot };
}

/** Claude's usual answers, recognised from what each message says. */
function claude(text: string): string {
  if (text.includes("Tu es le réalisateur d'une")) return PLAN;
  if (text.includes('Gemini a filmé les clips')) return GOOD_CLIPS;
  if (text.includes('Voici des images de la vidéo finale')) return GOOD_VIDEO;
  return EDIT;
}
let videos = 0;
const gemini = () => ({ video: `https://contribution.usercontent.google.com/${++videos}` });

it('goes from the brief to the checked video alone, in one conversation per AI', async () => {
  const { id, browser, autopilot } = await setUp((to, text) =>
    to === 'claude' ? claude(text) : gemini(),
  );
  await autopilot.start(id);
  expect(autopilot.getState()).toEqual({ status: 'idle' });
  expect(browser.sent.map(({ to, files }) => [to, files])).toEqual([
    ['claude', ['photo-1.jpg']],
    ['gemini', ['photo-1.jpg']],
    ['gemini', ['photo-1.jpg']],
    ['claude', ['shot-1.jpg', 'shot-2.jpg', 'photo-1.jpg']],
    ['claude', ['shot-1.jpg', 'shot-2.jpg']],
    ['claude', ['video.jpg']],
  ]);
  const project = await store.get(id);
  expect(project.notes.map(({ text }) => text)).toEqual(['Bons clips', 'Monté', 'Parfait']);
  expect(project.chats.claude).toBe('https://claude.ai/chat/1');
  expect(renders).toBe(1);
});

it('films refused clips again, and renders the edit Claude corrected', async () => {
  const { id, browser, autopilot } = await setUp((to, text) => {
    if (to === 'gemini') return gemini();
    if (text.includes('Gemini a filmé les clips')) {
      const clips = [{ shot: 2, ok: false, prompt: 'A souk at night' }];
      return JSON.stringify({ note: 'Clip 2 raté', clips });
    }
    if (text.includes('Voici des images de la vidéo finale')) {
      return JSON.stringify({ note: 'Corrigé', ok: false, edit: edit(2) });
    }
    return claude(text);
  });
  await autopilot.start(id);
  const filmed = browser.sent.filter(({ to }) => to === 'gemini').map(({ text }) => text);
  expect(filmed).toHaveLength(3);
  expect(filmed[2]).toContain('A souk at night');
  expect(renders).toBe(2);
  const project = await store.get(id);
  expect(project.edit?.scenes[0]?.camera[0]?.zoom).toBe(2);
  expect(project.media.map(({ kind }) => kind).sort()).toEqual([
    'final',
    'image',
    'video',
    'video',
  ]);
});

it('asks once more after an unusable answer, then stops', async () => {
  let plans = 0;
  const { id, browser, autopilot } = await setUp((to, text) => {
    if (to === 'gemini') return null;
    return plans++ === 0 ? 'Voici {"hook": "a"}' : claude(text) && `{"hook": ${plans}}`;
  });
  await autopilot.start(id);
  expect(browser.sent).toHaveLength(2);
  expect(browser.sent[1]?.text).toContain('could not read your answer');
  expect(autopilot.getState()).toMatchObject({ status: 'stopped', problem: 'badAnswer' });
});

it('has Claude reword a message Gemini refuses, and stops when nothing can help', async () => {
  let canHelp = true;
  const { id, studio, browser, autopilot } = await setUp((to, text) => {
    if (to === 'gemini') {
      return text.includes('A bag') ? `Je ne peux pas (${browser.sent.length})` : gemini();
    }
    if (text.includes("Gemini n'a pas fait de vidéo")) {
      const prompt = canHelp ? 'A leather object' : null;
      return JSON.stringify({ note: `Aide ${browser.sent.length}`, prompt });
    }
    return claude(text);
  });
  await autopilot.start(id);
  expect(autopilot.getState()).toEqual({ status: 'idle' });

  canHelp = false;
  await studio.restart(id);
  await autopilot.start(id);
  expect(autopilot.getState()).toMatchObject({
    status: 'stopped',
    problem: 'noVideo',
    detail: expect.stringContaining('Je ne peux pas'),
  });
});

it('waits for the sign-in, and does not send twice after the panel was closed', async () => {
  const { id, browser, studio, autopilot } = await setUp((to, text) =>
    to === 'claude' ? claude(text) : gemini(),
  );
  browser.signedIn = false;
  const running = autopilot.start(id);
  await vi.waitFor(() => expect(autopilot.getState()).toMatchObject({ phase: 'signin' }));
  // Closes the panel right after the first message leaves
  browser.savePending = (pending) => {
    browser.pending = pending;
    autopilot.stop();
    return Promise.resolve();
  };
  browser.signedIn = true;
  await running;
  expect(browser.sent).toHaveLength(1);

  browser.savePending = (pending) => Promise.resolve(void (browser.pending = pending));
  const reopened = new Autopilot(store, studio, browser, () => browser.time);
  await reopened.start(id);
  expect(reopened.getState()).toEqual({ status: 'idle' });
  expect(
    browser.sent.filter(({ text }) => text.includes("Tu es le réalisateur d'une")),
  ).toHaveLength(1);
});

it("makes the user's changes and fits a new sound without checking again", async () => {
  const { id, studio, browser, autopilot } = await setUp((to, text) =>
    to === 'claude'
      ? claude(text).replace('1.5', text.includes('plus vite') ? '3' : '1.5')
      : gemini(),
  );
  await autopilot.start(id);
  await studio.addMedia(id, { name: 'v.opus', blob: new Blob(['v']) }, 'voice');
  await studio.askChange(id, 'Un début plus vite');
  const sentBefore = browser.sent.length;
  await autopilot.start(id);
  expect(browser.sent.length).toBe(sentBefore + 1);
  expect(browser.sent.at(-1)?.text).toContain('une voix off, dès le début, 9.0 s');
  expect((await store.get(id)).edit?.scenes[0]?.camera[0]?.zoom).toBe(3);
  expect(renders).toBe(2);
});
