export type FileKind = 'image' | 'video' | 'audio';

const TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mov: 'video/mp4', // Chrome plays most .mov files when told they are MP4
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  opus: 'audio/ogg', // WhatsApp voice notes
};

/** Type from the file name; null if the app can't use the file. */
export function mediaTypeOf(name: string): { kind: FileKind; type: string } | null {
  const extension = /\.(\w+)$/.exec(name)?.[1]?.toLowerCase() ?? '';
  const type = Object.hasOwn(TYPE_BY_EXTENSION, extension) ? TYPE_BY_EXTENSION[extension] : null;
  return type ? { type, kind: type.split('/')[0] as FileKind } : null;
}
