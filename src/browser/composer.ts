/**
 * Functions that run inside claude.ai or gemini.google.com, through chrome.scripting.
 * They are sent as source code: each must be self-contained, with no imports or outer variables.
 */

export interface PageFile {
  name: string;
  type: string;
  base64: string;
}

/**
 * signin: there is no message box. The user is signed out, or the site wants something from them.
 * byHand: the message is there, but the user has to add the files or press send.
 */
export type SendResult = 'sent' | 'signin' | 'byHand';

/** Writes a message with its files in the page's message box, and sends it. */
export async function sendInPage(
  text: string,
  files: PageFile[],
  wait: { box: number; upload: number },
): Promise<SendResult> {
  const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async <T>(find: () => T | null, ms: number): Promise<T | null> => {
    for (const end = Date.now() + ms; ; await pause(200)) {
      const found = find();
      if (found !== null || Date.now() > end) return found;
    }
  };
  const isVisible = (element: HTMLElement) => element.offsetParent !== null;

  const box = await until(() => {
    // Gemini has a message box for visitors too, but they can't make videos.
    if (document.querySelector('a[href*="accounts.google.com/ServiceLogin"]')) return null;
    const boxes = document.querySelectorAll<HTMLElement>(
      '.ProseMirror[contenteditable="true"], .ql-editor[contenteditable="true"], [role="textbox"][contenteditable="true"]',
    );
    return [...boxes].find(isVisible) ?? null;
  }, wait.box);
  if (!box) return 'signin';

  /** Returns whether the page accepted it. */
  const paste = (data: DataTransfer): boolean =>
    !box.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );

  box.focus();
  // Replaces a message left there instead of adding to it.
  getSelection()?.selectAllChildren(box);
  await pause(50);
  const message = new DataTransfer();
  message.setData('text/plain', text);
  if (!paste(message)) document.execCommand('insertText', false, text);
  await pause(200);

  if (files.length > 0) {
    const attachments = new DataTransfer();
    for (const { name, type, base64 } of files) {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      attachments.items.add(new File([bytes], name, { type }));
    }
    // The page's own upload control is the surest way. Pasting is for pages without one.
    const input =
      document.querySelector<HTMLInputElement>('input[type="file"][accept*="image/"]') ??
      document.querySelector<HTMLInputElement>('input[type="file"]');
    if (input) {
      input.files = attachments.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (!paste(attachments)) return 'byHand';
    await pause(1500);
  }

  // Usable once the files are uploaded.
  const button = await until(() => {
    const ready = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (item) =>
        isVisible(item) &&
        !item.disabled &&
        item.getAttribute('aria-disabled') !== 'true' &&
        (/^(send|envoyer|إرسال)/i.test(item.getAttribute('aria-label') ?? item.innerText) ||
          /send/i.test(item.dataset['testid'] ?? '')),
    );
    return ready && !document.querySelector('[role="progressbar"]') ? ready : null;
  }, wait.upload);
  button?.click();

  // The box empties itself, or the page moves to the new conversation.
  const isSent = () => (!box.isConnected || box.innerText.trim() === '' ? true : null);
  if (button && (await until(isSent, 5000))) return 'sent';
  return 'byHand';
}

export interface PageState {
  /** Text of every code block and answer, oldest first. */
  answers: string[];
  /** Addresses of the videos on the page. */
  videos: string[];
  /** The site is still writing or filming. */
  busy: boolean;
  /** Changes whenever something moves on the page. */
  size: number;
}

/** Reads the conversation in this project's own tab. */
export function readInPage(): PageState {
  const texts = (selector: string) =>
    [...document.querySelectorAll<HTMLElement>(selector)].map((element) => element.innerText);
  const videos = [...document.querySelectorAll('video')].map(
    (video) => video.currentSrc || video.src || (video.querySelector('source')?.src ?? ''),
  );
  return {
    answers: [
      ...texts('message-content, model-response, [data-is-streaming], .font-claude-response'),
      ...texts('pre'),
    ],
    videos: [...new Set(videos.filter(Boolean))],
    busy: [...document.querySelectorAll<HTMLElement>('button')].some(
      (button) =>
        button.offsetParent !== null &&
        /^(stop|arrêter|إيقاف)/i.test(button.getAttribute('aria-label') ?? ''),
    ),
    size: document.body.innerText.length,
  };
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
