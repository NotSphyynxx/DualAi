import { describe, expect, it } from 'vitest';
import { editSchema, editSeconds, fitEdit } from '../../src/core/edit';
import { HEIGHT, WIDTH, cameraView, eased, interpolate } from '../../src/core/video/timeline';

const scene = { shot: 1, start: 0, end: 2 };
const text = { type: 'text', text: 'سلام', from: 0, to: 1 };

describe('editSchema', () => {
  it('limits wrong numbers and ignores unknown effects instead of refusing the edit', () => {
    const edit = editSchema.parse({
      scenes: [
        {
          ...scene,
          speed: 99,
          camera: [{ t: 0, zoom: 0.2, ease: 'elastic' }],
          transition: { type: 'star' },
        },
      ],
      layers: [{ ...text, color: 'url(evil)', size: 9999 }],
    });
    expect(edit.scenes[0]).toMatchObject({
      speed: 4,
      camera: [{ zoom: 1, ease: 'in-out' }],
      transition: { type: 'cut' },
    });
    expect(edit.layers[0]).toMatchObject({ color: '#ffffff', size: 320, x: 0.5 });
    // Saved projects are parsed again
    expect(editSchema.parse(edit)).toEqual(edit);
  });

  it('refuses broken timing and our own example', () => {
    expect(editSchema.safeParse({ scenes: [{ ...scene, start: 3 }] }).success).toBe(false);
    const layers = [{ ...text, text: '...' }];
    expect(editSchema.safeParse({ scenes: [scene], layers }).success).toBe(false);
  });
});

it('fits the edit to the real clips', () => {
  const edit = editSchema.parse({
    scenes: [
      { ...scene, start: 1, end: 9, speed: 2 },
      { ...scene, start: 8, end: 10 },
    ],
    layers: [
      { ...text, from: 0, to: 60 },
      { ...text, from: 50, to: 60 },
    ],
  });
  const fitted = fitEdit(edit, new Map([[1, 5]]));
  expect(fitted.scenes).toMatchObject([
    { start: 1, end: 5 },
    { start: 0, end: 2 },
  ]);
  expect(editSeconds(fitted)).toBe(4);
  expect(fitted.layers).toMatchObject([{ from: 0, to: 4 }]);
  expect(() => fitEdit(edit, new Map([[2, 5]]))).toThrow('shot 1');
});

describe('motion', () => {
  it('every ease starts at 0 and ends at 1', () => {
    for (const ease of ['linear', 'in', 'out', 'in-out', 'back', 'bounce'] as const) {
      expect(eased(ease, 0)).toBeCloseTo(0);
      expect(eased(ease, 1)).toBeCloseTo(1);
    }
  });

  it('moves each value between its own keyframes', () => {
    const keys = [
      { t: 0, ease: 'linear' as const, x: 0, scale: 2 },
      { t: 1, ease: 'linear' as const, scale: 4 },
      { t: 2, ease: 'linear' as const, x: 10 },
    ];
    const base = { x: 5, scale: 1, opacity: 1 };
    expect(interpolate(keys, base, 1)).toEqual({ x: 5, scale: 4, opacity: 1 });
    expect(interpolate(keys, base, 9)).toEqual({ x: 10, scale: 4, opacity: 1 });
  });

  it('never shows outside the picture, even turned and pushed to a corner', () => {
    const picture = { width: 1200, height: HEIGHT };
    const keys = [{ t: 0, ease: 'linear' as const, zoom: 1.2, x: 1, y: -1, rotate: 12 }];
    const { zoom, x, y, radians } = cameraView(keys, 0, picture);
    for (const [cornerX, cornerY] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      const [sx, sy] = [(cornerX * WIDTH) / 2, (cornerY * HEIGHT) / 2];
      // The corner of the screen, seen from the picture
      const px = sx * Math.cos(radians) + sy * Math.sin(radians) - x;
      const py = -sx * Math.sin(radians) + sy * Math.cos(radians) - y;
      expect(Math.abs(px)).toBeLessThanOrEqual((picture.width * zoom) / 2 + 0.01);
      expect(Math.abs(py)).toBeLessThanOrEqual((picture.height * zoom) / 2 + 0.01);
    }
  });
});
