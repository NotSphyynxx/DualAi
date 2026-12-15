import type { CameraKey, Ease } from '../edit';

/** The arithmetic of motion. Pure, so it can be unit tested. */

export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;

export const frameCount = (seconds: number): number => Math.max(1, Math.round(seconds * FPS));

/** How far a movement has got at `p` (0 to 1) of its time. "back" goes slightly too far, then returns. */
export function eased(ease: Ease, p: number): number {
  switch (ease) {
    case 'linear':
      return p;
    case 'in':
      return p ** 3;
    case 'out':
      return 1 - (1 - p) ** 3;
    case 'in-out':
      return p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
    case 'back':
      return 1 + 2.70158 * (p - 1) ** 3 + 1.70158 * (p - 1) ** 2;
    case 'bounce': {
      const steps = [
        [1 / 2.75, 0, 0],
        [2 / 2.75, 1.5 / 2.75, 0.75],
        [2.5 / 2.75, 2.25 / 2.75, 0.9375],
      ] as const;
      const [, shift, height] = steps.find(([end]) => p < end) ?? [1, 2.625 / 2.75, 0.984375];
      return 7.5625 * (p - shift) ** 2 + height;
    }
  }
}

/** Values at time `t`. A value missing from a keyframe is left to the keyframes around it. */
export function interpolate<Values extends Record<string, number>>(
  keys: readonly ({ t: number; ease: Ease } & {
    [Name in keyof Values]?: number | undefined;
  })[],
  base: Values,
  t: number,
): Values {
  const result: Record<string, number> = { ...base };
  const sorted = [...keys].sort((a, b) => a.t - b.t);
  for (const name of Object.keys(base)) {
    const points = sorted.flatMap((key) => {
      const value = (key as Record<string, unknown>)[name];
      return typeof value !== 'number' ? [] : [{ t: key.t, ease: key.ease, value }];
    });
    const next = points.findIndex((point) => point.t > t);
    const after = points[next];
    const before = next === -1 ? points.at(-1) : points[next - 1];
    if (before && after) {
      const p = (t - before.t) / (after.t - before.t);
      result[name] = before.value + (after.value - before.value) * eased(after.ease, p);
    } else {
      result[name] = (before ?? after)?.value ?? base[name] ?? 0;
    }
  }
  return result as Values;
}

export interface View {
  zoom: number;
  /** Pixels the picture is moved by, once zoomed. */
  x: number;
  y: number;
  radians: number;
}

/** Where the camera is. It never shows anything outside the clip's picture. */
export function cameraView(
  keys: readonly CameraKey[],
  t: number,
  picture: { width: number; height: number },
): View {
  const { zoom, x, y, rotate } = interpolate(keys, { zoom: 1, x: 0, y: 0, rotate: 0 }, t);
  const radians = (rotate * Math.PI) / 180;
  const [sin, cos] = [Math.abs(Math.sin(radians)), Math.cos(radians)];
  // The size the picture needs so that its turned corners still cover the screen.
  const needed = { width: WIDTH * cos + HEIGHT * sin, height: HEIGHT * cos + WIDTH * sin };
  const real = Math.max(zoom, needed.width / picture.width, needed.height / picture.height);
  const room = {
    x: Math.max(0, (picture.width * real - needed.width) / 2),
    y: Math.max(0, (picture.height * real - needed.height) / 2),
  };
  return { zoom: real, x: -x * room.x || 0, y: -y * room.y || 0, radians };
}
