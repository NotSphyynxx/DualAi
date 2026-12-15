import { describe, expect, it } from 'vitest';
import { isGeminiVideo } from '../../src/browser/downloads';
import { mediaTypeOf } from '../../src/core/storage/mediaTypes';
import type { Cut } from '../../src/core/types';
import { fitCut, visibleArea, volumes } from '../../src/core/video/timeline';

const cut: Cut = {
  shotId: 'shot-1',
  start: 1,
  end: 3,
  motion: 'none',
  transition: 'cut',
  caption: '',
};

describe('fitCut', () => {
  it.each([
    ['keeps a valid cut', cut, 8, { start: 1, duration: 2 }],
    ['stops at the end of the clip', cut, 2, { start: 1, duration: 1 }],
    [
      'restarts when the cut begins after the end',
      { ...cut, start: 9, end: 11 },
      5,
      { start: 0, duration: 2 },
    ],
  ])('%s', (_name, input, seconds, expected) => {
    expect(fitCut(input, seconds)).toEqual(expected);
  });
});

describe('visibleArea', () => {
  const tall = { width: 720, height: 1280 };
  const wide = { width: 1920, height: 1080 };

  it('shows a whole 9:16 clip, and the middle of a wide one', () => {
    expect(visibleArea(tall, 'none', 0.5)).toEqual({ x: 0, y: 0, width: 720, height: 1280 });
    const { x, y, width, height } = visibleArea(wide, 'none', 0);
    expect([x, y, width, height]).toEqual([656.25, 0, 607.5, 1080]);
  });

  it.each(['zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const)(
    '%s moves and never leaves the picture',
    (motion) => {
      const [first, last] = [visibleArea(tall, motion, 0), visibleArea(tall, motion, 1)];
      expect(first).not.toEqual(last);
      for (const { x, y, width, height } of [first, last]) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + width).toBeLessThanOrEqual(tall.width + 1e-6);
        expect(y + height).toBeLessThanOrEqual(tall.height + 1e-6);
        expect(width / height).toBeCloseTo(9 / 16);
      }
    },
  );
});

it('puts the voice in front of the clips and the music', () => {
  expect(volumes({ music: false, voice: false }).clips).toBe(1);
  expect(volumes({ music: true, voice: false })).toEqual({ clips: 0.7, music: 0.35 });
  expect(volumes({ music: true, voice: true })).toEqual({ clips: 0.25, music: 0.18 });
});

it('recognises files by extension', () => {
  expect(mediaTypeOf('A.MP4')).toEqual({ type: 'video/mp4', kind: 'video' });
  expect(mediaTypeOf('PTT-1.opus')).toEqual({ type: 'audio/ogg', kind: 'audio' });
  expect(mediaTypeOf('virus.exe')).toBeNull();
  expect(mediaTypeOf('x.constructor')).toBeNull();
});

describe('isGeminiVideo', () => {
  const from = (url: string, filename = '/d/clip.mp4', mime = 'video/mp4') =>
    isGeminiVideo({ url, finalUrl: url, referrer: '', filename, mime });

  it('takes videos from Gemini only', () => {
    expect(from('https://contribution.usercontent.google.com/download?c=1')).toBe(true);
    expect(from('blob:https://gemini.google.com/3f0e')).toBe(true);
    expect(from('https://example.com/clip.mp4')).toBe(false);
    expect(from('https://usercontent.google.com.evil.com/clip.mp4')).toBe(false);
    expect(from('https://gemini.google.com/a.pdf', '/d/a.pdf', 'application/pdf')).toBe(false);
  });
});
