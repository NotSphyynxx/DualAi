import path from 'node:path';

const KIND_BY_EXTENSION: Readonly<Record<string, 'image' | 'video' | 'audio'>> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.mp4': 'video',
  '.mov': 'video',
  '.webm': 'video',
  '.mp3': 'audio',
  '.m4a': 'audio',
  '.aac': 'audio',
  '.wav': 'audio',
  '.ogg': 'audio',
  '.opus': 'audio', // WhatsApp voice notes
};

export interface MediaType {
  extension: string;
  kind: 'image' | 'video' | 'audio';
}

/** Type from the file name; null if the app can't use the file. */
export function mediaTypeOf(name: string): MediaType | null {
  const extension = path.extname(name).toLowerCase();
  const kind = Object.hasOwn(KIND_BY_EXTENSION, extension) ? KIND_BY_EXTENSION[extension] : null;
  return kind ? { extension, kind } : null;
}
