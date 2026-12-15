import type { Cut, Motion } from '../types';

/** The arithmetic of the final video. Pure, so it can be unit tested. */

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const FADE_SECONDS = 0.3;
const ZOOM = 0.12;

/** Fits a cut inside its clip: Claude may plan slightly past the real end. */
export function fitCut(cut: Cut, clipSeconds: number): { start: number; duration: number } {
  const start = cut.start < clipSeconds - 0.2 ? cut.start : 0;
  return { start, duration: Math.min(cut.end, start + (cut.end - cut.start), clipSeconds) - start };
}

export const frameCount = (seconds: number): number => Math.max(1, Math.round(seconds * FPS));

export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The part of the clip's picture that fills the screen, at `progress` (0 to 1) through a cut. */
export function visibleArea(
  source: { width: number; height: number },
  motion: Motion,
  progress: number,
): Rectangle {
  const scale = Math.max(WIDTH / source.width, HEIGHT / source.height);
  const zoom = {
    none: 1,
    'zoom-in': 1 + ZOOM * progress,
    'zoom-out': 1 + ZOOM * (1 - progress),
    'pan-left': 1 + ZOOM,
    'pan-right': 1 + ZOOM,
  }[motion];
  const width = WIDTH / scale / zoom;
  const height = HEIGHT / scale / zoom;
  // Panning moves inside the 9:16 picture, not across the parts cropped from a wide clip.
  const room = WIDTH / scale - width;
  const shift = { 'pan-left': 0.5 - progress, 'pan-right': progress - 0.5 }[motion as string] ?? 0;
  return {
    x: (source.width - width) / 2 + room * shift,
    y: (source.height - height) / 2,
    width,
    height,
  };
}

/** Loudness of each track. The voice leads; without one, the clips' own sound stays in front. */
export function volumes(has: { music: boolean; voice: boolean }): { clips: number; music: number } {
  if (has.voice) return { clips: 0.25, music: 0.18 };
  return { clips: has.music ? 0.7 : 1, music: 0.35 };
}
