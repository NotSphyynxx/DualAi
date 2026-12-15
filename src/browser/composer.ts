/**
 * Functions that run inside claude.ai or gemini.google.com, through chrome.scripting.
 * They are sent as source code: each must be self-contained, with no imports or outer variables.
 *
 * They only prepare a message. They never send it and never read the conversation: the user does both.
 */

export interface PageFile {
  name: string;
  type: string;
  base64: string;
}

/** signin: no message box, so the user is most likely signed out. noFiles: text only. */
export type PrepareResult = 'ready' | 'signin' | 'noFiles';

/** Puts a message and its files in the page's message box, like a paste. */
export async function prepareInPage(
  text: string,
  files: PageFile[],
  waitMs: number,
): Promise<PrepareResult> {
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const findBox = (): HTMLElement | null => {
    // Gemini has a message box for visitors too, but they can't make videos.
    if (document.querySelector('a[href*="accounts.google.com/ServiceLogin"]')) return null;
    const boxes = document.querySelectorAll<HTMLElement>(
      '.ProseMirror[contenteditable="true"], .ql-editor[contenteditable="true"], [role="textbox"][contenteditable="true"]',
    );
    return [...boxes].find((box) => box.offsetParent !== null) ?? null;
  };

  const deadline = Date.now() + waitMs;
  let box = findBox();
  while (!box && Date.now() < deadline) {
    await pause(250);
    box = findBox();
  }
  if (!box) return 'signin';

  const target = box;
  /** Returns whether the page accepted it. */
  const paste = (data: DataTransfer): boolean =>
    !target.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );

  target.focus();
  // Replaces a message prepared earlier instead of adding to it.
  getSelection()?.selectAllChildren(target);
  await pause(50);
  const message = new DataTransfer();
  message.setData('text/plain', text);
  if (!paste(message)) document.execCommand('insertText', false, text);
  if (files.length === 0) return 'ready';

  await pause(200);
  const attachments = new DataTransfer();
  for (const { name, type, base64 } of files) {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    attachments.items.add(new File([bytes], name, { type }));
  }
  // The page's own upload control is the surest way. Pasting is for pages without one.
  const input =
    document.querySelector<HTMLInputElement>('input[type="file"][accept*="image/"]') ??
    document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) return paste(attachments) ? 'ready' : 'noFiles';
  input.files = attachments.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'ready';
}

/** Whether the message box is there, which means the user is signed in. */
export function isSignedInPage(): boolean {
  return (
    !document.querySelector('a[href*="accounts.google.com/ServiceLogin"]') &&
    document.querySelector('[contenteditable="true"]') !== null
  );
}

/** Reads a video the page offered as a blob: link, which only the page itself can open. */
export async function readPageBlob(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Unreadable video'));
    reader.readAsDataURL(blob);
  });
}
