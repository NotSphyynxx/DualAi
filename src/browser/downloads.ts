import { mediaTypeOf } from '../core/storage/mediaTypes';
import { readPageBlob } from './composer';

const CLIP_HOSTS = /^(gemini\.google\.com|.+\.(usercontent\.google|googleusercontent)\.com)$/;

type Download = Pick<
  chrome.downloads.DownloadItem,
  'url' | 'finalUrl' | 'referrer' | 'filename' | 'mime'
>;

function isClipAddress(address: string): boolean {
  const inner = address.replace(/^blob:/, '');
  return (
    URL.canParse(inner) &&
    new URL(inner).protocol === 'https:' &&
    CLIP_HOSTS.test(new URL(inner).hostname)
  );
}

/** Only videos that come from Gemini. Every other download is ignored. */
export function isGeminiVideo({ url, finalUrl, filename, mime }: Download): boolean {
  const isVideo = mime.startsWith('video/') || mediaTypeOf(filename)?.kind === 'video';
  return isVideo && [url, finalUrl].every(isClipAddress);
}

/** Gets a video from its address on a Gemini page. */
export async function fetchClip(address: string): Promise<Blob> {
  if (!isClipAddress(address)) throw new Error('Not a video from Gemini');
  if (!address.startsWith('blob:')) {
    const response = await fetch(address, { credentials: 'include' });
    if (!response.ok) throw new Error(`Gemini answered ${response.status}`);
    return response.blob();
  }
  const { origin } = new URL(address.slice('blob:'.length));
  for (const { id: tabId } of await chrome.tabs.query({ url: `${origin}/*` })) {
    if (tabId === undefined) continue;
    const [frame] = await chrome.scripting
      .executeScript({ target: { tabId }, func: readPageBlob, args: [address] })
      .catch(() => []);
    if (!frame?.result) continue;
    const base64 = frame.result.slice(frame.result.indexOf(',') + 1);
    return new Blob([Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))]);
  }
  throw new Error('The page that made this video is closed');
}

/** Hands over videos the user downloads from Gemini themselves. Returns a function that stops it. */
export function watchClips(onClip: (clip: Blob) => void): () => void {
  const listener = ({ id, state }: chrome.downloads.DownloadDelta) => {
    if (state?.current !== 'complete') return;
    const take = async () => {
      const [item] = await chrome.downloads.search({ id });
      if (item && isGeminiVideo(item)) onClip(await fetchClip(item.finalUrl));
    };
    take().catch((error: unknown) => console.error('Could not read the clip:', error));
  };
  chrome.downloads.onChanged.addListener(listener);
  return () => chrome.downloads.onChanged.removeListener(listener);
}
