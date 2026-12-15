import { mediaTypeOf } from '../core/storage/mediaTypes';
import { readPageBlob } from './composer';

const CLIP_HOSTS = /^(gemini\.google\.com|.+\.(usercontent\.google|googleusercontent)\.com)$/;

type Download = Pick<
  chrome.downloads.DownloadItem,
  'url' | 'finalUrl' | 'referrer' | 'filename' | 'mime'
>;

/** Only videos that come from Gemini. Every other download is ignored. */
export function isGeminiVideo({ url, finalUrl, filename, mime }: Download): boolean {
  const isVideo = mime.startsWith('video/') || mediaTypeOf(filename)?.kind === 'video';
  return (
    isVideo &&
    [url, finalUrl].every((address) => {
      const inner = address.replace(/^blob:/, '');
      return URL.canParse(inner) && CLIP_HOSTS.test(new URL(inner).hostname);
    })
  );
}

async function readClip(item: Download): Promise<Blob> {
  if (!item.finalUrl.startsWith('blob:')) {
    const response = await fetch(item.finalUrl, { credentials: 'include' });
    if (!response.ok) throw new Error(`Gemini answered ${response.status}`);
    return response.blob();
  }
  const { origin } = new URL(item.finalUrl.slice('blob:'.length));
  for (const { id: tabId } of await chrome.tabs.query({ url: `${origin}/*` })) {
    if (tabId === undefined) continue;
    const [frame] = await chrome.scripting
      .executeScript({ target: { tabId }, func: readPageBlob, args: [item.finalUrl] })
      .catch(() => []);
    if (!frame?.result) continue;
    const base64 = frame.result.slice(frame.result.indexOf(',') + 1);
    return new Blob([Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))]);
  }
  throw new Error('The page that made this video is closed');
}

/** Hands over each video the user downloads from Gemini. Returns a function that stops it. */
export function watchClips(handlers: {
  onClip: (file: { name: string; blob: Blob }) => void;
  /** The video is on the disk, but the panel could not get its own copy. */
  onMissed: () => void;
}): () => void {
  const listener = ({ id, state }: chrome.downloads.DownloadDelta) => {
    if (state?.current !== 'complete') return;
    const take = async () => {
      const [item] = await chrome.downloads.search({ id });
      if (!item || !isGeminiVideo(item)) return;
      const name = item.filename.split(/[\\/]/).at(-1) ?? '';
      const blob = await readClip(item);
      handlers.onClip({ name: mediaTypeOf(name)?.kind === 'video' ? name : 'clip.mp4', blob });
    };
    take().catch((error: unknown) => {
      console.error('Could not read the clip:', error);
      handlers.onMissed();
    });
  };
  chrome.downloads.onChanged.addListener(listener);
  return () => chrome.downloads.onChanged.removeListener(listener);
}
