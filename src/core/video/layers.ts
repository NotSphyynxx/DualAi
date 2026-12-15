import type { Layer, TextLayer } from '../edit';
import { HEIGHT, WIDTH, interpolate } from './timeline';

type Context = OffscreenCanvasRenderingContext2D;

const FONTS = { sans: 'system-ui, sans-serif', serif: 'Georgia, serif' } as const;

interface Word {
  text: string;
  /** Centre of the word, from the centre of the layer. */
  x: number;
  y: number;
}
interface TextLayout {
  words: Word[];
  width: number;
  height: number;
}

const layouts = new WeakMap<TextLayer, TextLayout>();

function setFont(context: Context, { size, weight, font }: TextLayer): void {
  context.font = `${weight} ${size}px ${FONTS[font]}`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
}

/** Words are placed one by one so they can appear one by one. Arabic letters join only inside a word. */
function layOut(context: Context, layer: TextLayer): TextLayout {
  const known = layouts.get(layer);
  if (known) return known;
  setFont(context, layer);
  const rtl = /\p{Script=Arabic}/u.test(layer.text);
  const space = context.measureText(' ').width;
  const limit = layer.width * WIDTH;
  const lines: { words: { text: string; width: number }[]; width: number }[] = [];
  for (const paragraph of layer.text.split('\n')) {
    let line = { words: [] as { text: string; width: number }[], width: 0 };
    lines.push(line);
    for (const text of paragraph.split(/\s+/).filter(Boolean)) {
      const { width } = context.measureText(text);
      if (line.words.length > 0 && line.width + space + width > limit) {
        line = { words: [], width: 0 };
        lines.push(line);
      }
      line.width += (line.words.length > 0 ? space : 0) + width;
      line.words.push({ text, width });
    }
  }
  const lineHeight = layer.size * 1.3;
  const words = lines.flatMap((line, index) => {
    const y = (index - (lines.length - 1) / 2) * lineHeight;
    let passed = -line.width / 2;
    return line.words.map(({ text, width }) => {
      const x = passed + width / 2;
      passed += width + space;
      return { text, x: rtl ? -x : x, y };
    });
  });
  const layout = {
    words,
    width: Math.max(...lines.map((line) => line.width)),
    height: lines.length * lineHeight,
  };
  layouts.set(layer, layout);
  return layout;
}

function drawText(context: Context, layer: TextLayer, t: number): void {
  const { words, width, height } = layOut(context, layer);
  setFont(context, layer);
  if (layer.background) {
    const padding = layer.size * 0.35;
    context.fillStyle = layer.background;
    context.beginPath();
    const [boxWidth, boxHeight] = [width + padding * 2, height + padding];
    context.roundRect(-boxWidth / 2, -boxHeight / 2, boxWidth, boxHeight, layer.size * 0.25);
    context.fill();
  }
  context.lineJoin = 'round';
  context.lineWidth = layer.size * 0.2;
  // Every word is out by 60% of the layer's time, so the sentence can be read.
  const perWord = Math.min(0.25, ((layer.to - layer.from) * 0.6) / words.length);
  const shown = layer.reveal === 'words' ? Math.floor(t / perWord) + 1 : words.length;
  const visible = words.slice(0, shown);
  if (layer.outline) {
    context.strokeStyle = layer.outline;
    for (const { text, x, y } of visible) context.strokeText(text, x, y);
  }
  context.fillStyle = layer.color;
  for (const { text, x, y } of visible) context.fillText(text, x, y);
}

/** Draws every layer visible at `time`. photos: the product photos, in order. */
export function drawLayers(
  context: Context,
  layers: readonly Layer[],
  time: number,
  photos: readonly ImageBitmap[],
): void {
  for (const layer of layers) {
    if (time < layer.from || time >= layer.to) continue;
    const t = time - layer.from;
    const base = { x: layer.x, y: layer.y, scale: 1, rotate: 0, opacity: 1 };
    const { x, y, scale, rotate, opacity } = interpolate(layer.keys, base, t);
    // "back" and "bounce" can pass their target.
    if (opacity <= 0 || scale <= 0) continue;
    context.save();
    context.globalAlpha = Math.min(1, opacity);
    context.translate(x * WIDTH, y * HEIGHT);
    context.rotate((rotate * Math.PI) / 180);
    context.scale(scale, scale);
    if (layer.type === 'text') drawText(context, layer, t);
    else {
      const photo = layer.type === 'photo' ? photos[layer.photo - 1] : undefined;
      const width = layer.width * WIDTH;
      const isCircle = layer.type === 'shape' && layer.shape === 'circle';
      const height = photo
        ? (width * photo.height) / photo.width
        : layer.type === 'shape' && !isCircle
          ? layer.height * HEIGHT
          : width;
      context.beginPath();
      context.roundRect(
        -width / 2,
        -height / 2,
        width,
        height,
        isCircle ? width / 2 : Math.min(layer.radius, width / 2, height / 2),
      );
      if (layer.type === 'shape') {
        context.fillStyle = layer.color;
        context.fill();
      } else if (photo) {
        context.clip();
        context.drawImage(photo, -width / 2, -height / 2, width, height);
      }
    }
    context.restore();
  }
}
