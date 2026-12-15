import { expect, it } from 'vitest';
import { isGeminiVideo } from '../../src/browser/downloads';
import { mediaTypeOf } from '../../src/core/storage/mediaTypes';

it('recognises files by extension', () => {
  expect(mediaTypeOf('A.MP4')).toEqual({ type: 'video/mp4', kind: 'video' });
  expect(mediaTypeOf('PTT-1.opus')).toEqual({ type: 'audio/ogg', kind: 'audio' });
  expect(mediaTypeOf('virus.exe')).toBeNull();
  expect(mediaTypeOf('x.constructor')).toBeNull();
});

it('takes videos from Gemini only', () => {
  const from = (url: string, filename = '/d/clip.mp4', mime = 'video/mp4') =>
    isGeminiVideo({ url, finalUrl: url, referrer: '', filename, mime });
  expect(from('https://contribution.usercontent.google.com/download?c=1')).toBe(true);
  expect(from('blob:https://gemini.google.com/3f0e')).toBe(true);
  expect(from('https://example.com/clip.mp4')).toBe(false);
  expect(from('http://gemini.google.com/clip.mp4')).toBe(false);
  expect(from('https://usercontent.google.com.evil.com/clip.mp4')).toBe(false);
  expect(from('https://gemini.google.com/a.pdf', '/d/a.pdf', 'application/pdf')).toBe(false);
});
