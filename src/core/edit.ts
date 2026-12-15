import { z } from 'zod';

/**
 * The language Claude designs the final video in. The renderer only plays it: it adds no effect,
 * caption or sound level of its own. Out-of-range values are limited rather than refused, because
 * a slightly wrong number is not worth asking Claude again.
 */

const number = (min: number, max: number) =>
  z.number().transform((value) => Math.min(max, Math.max(min, value)));
const withDefault = (min: number, max: number, value: number) => number(min, max).catch(value);
const color = (value: string) =>
  z
    .string()
    .regex(/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i)
    .catch(value);
const optionalColor = z
  .string()
  .regex(/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i)
  .nullable()
  .catch(null);

export const EASES = ['linear', 'in', 'out', 'in-out', 'back', 'bounce'] as const;
export type Ease = (typeof EASES)[number];
export const TRANSITIONS = [
  'cut',
  'fade',
  'flash',
  'slide-left',
  'slide-right',
  'slide-up',
  'zoom',
  'wipe',
] as const;

const ease = z.enum(EASES).catch('in-out');
const optional = (min: number, max: number) => number(min, max).optional().catch(undefined);

const cameraKey = z.object({
  t: withDefault(0, 120, 0),
  zoom: optional(1, 4),
  x: optional(-1, 1),
  y: optional(-1, 1),
  rotate: optional(-20, 20),
  ease,
});
export type CameraKey = z.infer<typeof cameraKey>;

const layerKey = z.object({
  t: withDefault(0, 120, 0),
  x: optional(-1, 2),
  y: optional(-1, 2),
  scale: optional(0, 6),
  rotate: optional(-720, 720),
  opacity: optional(0, 1),
  ease,
});
export type LayerKey = z.infer<typeof layerKey>;

const sceneSchema = z
  .object({
    shot: z.int().positive(),
    start: z.number().min(0),
    end: z.number().positive(),
    speed: withDefault(0.25, 4, 1),
    volume: withDefault(0, 1, 1),
    camera: z.array(cameraKey).max(20).catch([]),
    color: z
      .object({
        brightness: withDefault(0.3, 2, 1),
        contrast: withDefault(0.3, 2, 1),
        saturation: withDefault(0, 3, 1),
      })
      .catch({ brightness: 1, contrast: 1, saturation: 1 }),
    transition: z
      .object({ type: z.enum(TRANSITIONS).catch('cut'), seconds: withDefault(0.05, 1.5, 0.3) })
      .catch({ type: 'cut', seconds: 0.3 }),
  })
  .refine((scene) => scene.end - scene.start >= 0.2, 'A scene must last at least 0.2 s');
export type Scene = z.infer<typeof sceneSchema>;

const placed = {
  from: z.number().min(0),
  to: z.number().positive(),
  x: withDefault(-1, 2, 0.5),
  y: withDefault(-1, 2, 0.5),
  keys: z.array(layerKey).max(30).catch([]),
};

const textLayer = z.object({
  ...placed,
  type: z.literal('text'),
  text: z
    .string()
    .trim()
    .min(1)
    .max(200)
    // "..." is the example in our own message.
    .refine((value) => value !== '...'),
  size: withDefault(24, 320, 84),
  weight: withDefault(100, 900, 800),
  font: z.enum(['sans', 'serif']).catch('sans'),
  color: color('#ffffff'),
  outline: optionalColor,
  background: optionalColor,
  width: withDefault(0.1, 1, 0.86),
  reveal: z.enum(['none', 'words']).catch('none'),
});
export type TextLayer = z.infer<typeof textLayer>;

const shapeLayer = z.object({
  ...placed,
  type: z.literal('shape'),
  shape: z.enum(['rectangle', 'circle']).catch('rectangle'),
  width: withDefault(0, 2, 0.5),
  height: withDefault(0, 2, 0.1),
  radius: withDefault(0, 500, 0),
  color: color('#000000'),
});

const photoLayer = z.object({
  ...placed,
  type: z.literal('photo'),
  photo: z.int().positive().catch(1),
  width: withDefault(0.05, 2, 0.6),
  radius: withDefault(0, 500, 0),
});

const layerSchema = z.discriminatedUnion('type', [textLayer, shapeLayer, photoLayer]);
export type Layer = z.infer<typeof layerSchema>;

export const editSchema = z.object({
  scenes: z.array(sceneSchema).min(1).max(60),
  layers: z.array(layerSchema).max(80).default([]),
  sound: z
    .object({ music: withDefault(0, 1, 0.3), voice: withDefault(0, 1.5, 1) })
    .catch({ music: 0.3, voice: 1 }),
});
export type Edit = z.infer<typeof editSchema>;

/** Length of a scene in the final video. */
export const sceneSeconds = ({ start, end, speed }: Scene): number => (end - start) / speed;

export const editSeconds = ({ scenes }: Edit): number =>
  scenes.reduce((total, scene) => total + sceneSeconds(scene), 0);

/** Fits scenes inside the real clips: Claude may plan slightly past the end of one. */
export function fitEdit(edit: Edit, clipSeconds: ReadonlyMap<number, number>): Edit {
  const scenes = edit.scenes.map((scene) => {
    const length = clipSeconds.get(scene.shot);
    if (length === undefined) throw new Error(`Scene uses shot ${scene.shot}, which has no clip`);
    const start = scene.start < length - 0.2 ? scene.start : 0;
    return { ...scene, start, end: Math.min(scene.end, start + scene.end - scene.start, length) };
  });
  const seconds = editSeconds({ ...edit, scenes });
  if (seconds > 90) throw new Error('The video must last 90 seconds at most');
  const layers = edit.layers
    .filter((layer) => layer.from < seconds && layer.to > layer.from)
    .map((layer) => ({ ...layer, to: Math.min(layer.to, seconds) }));
  return { ...edit, scenes, layers };
}

/** Explains the language to Claude. Keep in step with the schema above. */
export const EDIT_GUIDE = `You are the only editor and motion designer. My app plays your design exactly as written and adds
nothing of its own, so every camera move, title, transition, colour and sound level must come from you.
The screen is 1080x1920 at 30 frames per second. All times are in seconds.

"scenes" play one after the other:
- shot, start, end: which clip, and the part of it to use. A clip can be used several times
- speed: 0.25 to 4 (1 = normal). volume: 0 to 1, the clip's own sound
- camera: keyframes { t, zoom, x, y, rotate, ease }. t is counted from the start of the scene in the
  final video. zoom 1 to 4. x and y from -1 to 1 move the view (0 = centre, 1 = right or bottom edge)
  and need zoom above 1. rotate in degrees, -20 to 20
- color: { brightness, contrast, saturation }, 1 = unchanged
- transition: how the scene begins. { type, seconds }, type: ${TRANSITIONS.join(' | ')}

"layers" are drawn over the scenes, the last one on top. from and to are times in the final video:
- type "text": text, size (pixels), weight (100-900), font (sans | serif), color, outline (color or null),
  background (color or null), width (share of the screen before wrapping), reveal (none | words: the
  words appear one by one)
- type "shape": shape (rectangle | circle), width, height (shares of the screen width and height; a circle
  uses width), radius, color
- type "photo": photo (1 = first product photo), width (share of the screen), radius
- x and y: centre, from 0 to 1 (0,0 = top left)
- keys: keyframes { t, x, y, scale, rotate, opacity, ease }. t is counted from the layer's "from".
  Give each value you animate at the start and at the end of its movement
- ease: ${EASES.join(' | ')}. Colors are "#rrggbb" or "#rrggbbaa"

"sound": { "music": 0 to 1, "voice": 0 to 1.5 }

Keep text inside x 0.08 to 0.92 and y 0.12 to 0.78: TikTok and Instagram cover the rest.`;

export const EDIT_EXAMPLE = `{
    "scenes": [
      { "shot": 1, "start": 0, "end": 2.2, "speed": 1, "volume": 0.6,
        "camera": [{ "t": 0, "zoom": 1.35, "x": 0, "y": 0.2, "rotate": -2 }, { "t": 2.2, "zoom": 1, "ease": "out" }],
        "color": { "brightness": 1.05, "contrast": 1.1, "saturation": 1.15 },
        "transition": { "type": "cut", "seconds": 0.2 } }
    ],
    "layers": [
      { "type": "text", "text": "...", "from": 0.1, "to": 2.1, "x": 0.5, "y": 0.3, "size": 110, "weight": 900,
        "font": "sans", "color": "#ffffff", "outline": "#000000", "background": null, "width": 0.86, "reveal": "none",
        "keys": [{ "t": 0, "scale": 0.4, "opacity": 0 }, { "t": 0.35, "scale": 1, "opacity": 1, "ease": "back" }] }
    ],
    "sound": { "music": 0.35, "voice": 1 }
  }`;
