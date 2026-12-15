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

const silent = { musicPath: null, voicePath: null };

describe('buildRenderArgs', () => {
  it('numbers inputs correctly when only some cuts have captions', () => {
    const args = buildRenderArgs(
      [
        { clip, cut, captionPath: '/caption.png' },
        { clip: { ...clip, hasAudio: false }, cut, captionPath: null },
      ],
      silent,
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

describe('soundtrack', () => {
  const graph = (soundtrack: { musicPath: string | null; voicePath: string | null }) => {
    const args = buildRenderArgs([{ clip, cut, captionPath: null }], soundtrack, '/out.mp4');
    return args[args.indexOf('-filter_complex') + 1];
  };

  it('keeps the clips at full volume when there is nothing else', () => {
    expect(graph(silent)).toContain('[clips]volume=1[');
    expect(graph(silent)).toContain('amix=inputs=1');
  });

  it('puts the voice in front of the clips and the music', () => {
    const both = graph({ musicPath: '/m.mp3', voicePath: '/v.opus' });
    expect(both).toContain('[clips]volume=0.25[');
    expect(both).toContain('[1:a:0]');
    expect(both).toContain('volume=0.18');
    expect(both).toContain('[2:a:0]');
    expect(both).toContain('amix=inputs=3');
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
  it('recognises files by extension', () => {
    expect(mediaTypeOf('A.MP4')).toEqual({ extension: '.mp4', kind: 'video' });
    expect(mediaTypeOf('PTT-1.opus')).toEqual({ extension: '.opus', kind: 'audio' });
    expect(mediaTypeOf('clip.mp4.crdownload')).toBeNull();
    expect(mediaTypeOf('virus.exe')).toBeNull();
    expect(mediaTypeOf('x.constructor')).toBeNull();
  });
});
