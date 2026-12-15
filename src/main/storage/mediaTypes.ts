import path from 'node:path';

const KIND_BY_EXTENSION: Readonly<Record<string, 'image' | 'video'>> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.mp4': 'video',
  '.mov': 'video',
  '.webm': 'video',
};

const EXTENSION_BY_MIME: Readonly<Record<string, string>> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};

export interface MediaType {
  extension: string;
  kind: 'image' | 'video';
}

/** Type from the file name, else from the MIME type; null if the app can't use the file. */
export function mediaTypeOf(name: string, mimeType = ''): MediaType | null {
  for (const extension of [path.extname(name).toLowerCase(), EXTENSION_BY_MIME[mimeType] ?? '']) {
    const kind = Object.hasOwn(KIND_BY_EXTENSION, extension)
      ? KIND_BY_EXTENSION[extension]
      : undefined;
    if (kind) return { extension, kind };
  }
  return null;
}
