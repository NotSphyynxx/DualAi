import { describe, expect, it } from 'vitest';
import type { Cut } from '../../src/shared/ipc';
import { mediaTypeOf } from '../../src/main/storage/mediaTypes';
import { buildRenderArgs, fitCut, parseProbe } from '../../src/main/studio/render';

const cut: Cut = {
  shotId: 'shot-1',
  start: 1,
  end: 3,
  motion: 'none',
  transition: 'cut',
  caption: '',
};
const clip = { path: '/a b/clip.mp4', durationSeconds: 8, hasAudio: true };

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

describe('buildRenderArgs', () => {
  it('numbers inputs correctly when only some cuts have captions', () => {
    const args = buildRenderArgs(
      [
        { clip, cut, captionPath: '/caption.png' },
        { clip: { ...clip, hasAudio: false }, cut, captionPath: null },
      ],
      '/out.mp4',
    );
    const graph = args[args.indexOf('-filter_complex') + 1];
    expect(args.filter((arg) => arg === '-i')).toHaveLength(3);
    expect(graph).toContain('[base0][1:v]overlay');
    expect(graph).toContain('[2:v]scale');
    expect(graph).toContain('[0:a:0]');
    expect(graph).not.toContain('[2:a');
    expect(graph).toContain('concat=n=2');
    expect(args.at(-1)).toBe('/out.mp4');
  });
});

describe('parseProbe', () => {
  it('reads duration and audio', () => {
    const log = 'Duration: 00:01:08.50, start\n Stream #0:0: Video: h264\n Stream #0:1: Audio: aac';
    expect(parseProbe(log)).toEqual({ durationSeconds: 68.5, hasAudio: true });
  });

  it('rejects something that is not a video', () => {
    expect(() => parseProbe('Invalid data found')).toThrow();
  });
});

describe('mediaTypeOf', () => {
  it('uses the extension, then the MIME type', () => {
    expect(mediaTypeOf('A.MP4')).toEqual({ extension: '.mp4', kind: 'video' });
    expect(mediaTypeOf('download', 'image/png')).toEqual({ extension: '.png', kind: 'image' });
    expect(mediaTypeOf('virus.exe', 'application/octet-stream')).toBeNull();
    expect(mediaTypeOf('x.constructor')).toBeNull();
  });
});
