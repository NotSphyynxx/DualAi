import type { AssistantId } from '../core/types';
import {
  isSignedInPage,
  readInPage,
  sendInPage,
  type PageFile,
  type PageState,
  type SendResult,
} from './composer';

const SITES: Record<AssistantId, string> = {
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/app',
};

const key = (id: AssistantId) => `tab:${id}`;

/** The tab this panel opened for the assistant. The user's other tabs are never touched. */
async function ownTab(id: AssistantId): Promise<chrome.tabs.Tab | null> {
  const saved = (await chrome.storage.session.get(key(id)))[key(id)];
  return typeof saved === 'number' ? chrome.tabs.get(saved).catch(() => null) : null;
}

/** The address of a conversation that can be opened again later, or null. */
export async function conversationUrl(tabId: number): Promise<string | null> {
  const { url } = await chrome.tabs.get(tabId);
  return url && /^https:\/\/(claude\.ai\/chat|gemini\.google\.com\/app)\/[\w-]+/.test(url)
    ? url
    : null;
}

/** Shows the assistant's tab, opening it if needed. conversation: the one to go back to. */
export async function showAssistant(
  id: AssistantId,
  conversation?: string | null,
): Promise<number> {
  const url = conversation ?? SITES[id];
  const existing = await ownTab(id);
  if (existing?.id !== undefined) {
    // null asks for a new conversation; undefined stays where the tab is.
    const move = conversation !== undefined && !existing.url?.startsWith(url);
    const restart = conversation === null;
    await chrome.tabs.update(existing.id, { active: true, ...((move || restart) && { url }) });
    await loaded(existing.id);
    return existing.id;
  }
  const { id: tabId } = await chrome.tabs.create({ url, active: true });
  if (tabId === undefined) throw new Error('Could not open a tab');
  await chrome.storage.session.set({ [key(id)]: tabId });
  await loaded(tabId);
  return tabId;
}

async function loaded(tabId: number): Promise<void> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const { status, pendingUrl } = await chrome.tabs.get(tabId);
    if (status === 'complete' && !pendingUrl) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** Runs a function in the tab. null when the tab is on another site, such as a sign-in page. */
async function run<Args extends unknown[], Result>(
  tabId: number,
  func: (...args: Args) => Result,
  args: Args,
): Promise<Awaited<Result> | null> {
  try {
    const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
    return (frame?.result as Awaited<Result> | undefined) ?? null;
  } catch (error) {
    console.warn('The assistant page is not available:', error);
    return null;
  }
}

export async function isSignedIn(id: AssistantId): Promise<boolean> {
  const tab = await ownTab(id);
  return tab?.id !== undefined && (await run(tab.id, isSignedInPage, [])) === true;
}

async function toPageFile({ name, blob }: { name: string; blob: Blob }): Promise<PageFile> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 32_768));
  }
  return { name, type: blob.type, base64: btoa(binary) };
}

export async function sendMessage(
  tabId: number,
  text: string,
  files: readonly { name: string; blob: Blob }[],
): Promise<SendResult> {
  const pageFiles = await Promise.all(files.map(toPageFile));
  const wait = { box: 8000, upload: 60_000 };
  return (await run(tabId, sendInPage, [text, pageFiles, wait])) ?? 'signin';
}

/** null when the tab is closed or on another site. */
export const readAssistant = (tabId: number): Promise<PageState | null> =>
  run(tabId, readInPage, []);
