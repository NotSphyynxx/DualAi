import type { Cut } from '../../../shared/ipc';
import { canvasBytes } from './media';

const WIDTH = 1080;
const HEIGHT = 1920;
const FONT_SIZE = 76;
const LINE_HEIGHT = 100;
const BOTTOM = 1480; // above the buttons TikTok and Instagram draw over the video

function wrap(context: CanvasRenderingContext2D, text: string): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > WIDTH - 160) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}

/** Drawn here rather than by ffmpeg because the browser shapes Arabic script correctly. */
async function captionImage(text: string): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No canvas');
  context.direction = /\p{Script=Arabic}/u.test(text) ? 'rtl' : 'ltr';
  context.font = `800 ${FONT_SIZE}px system-ui, sans-serif`;
  context.textAlign = 'center';
  context.lineJoin = 'round';
  context.lineWidth = 16;
  context.strokeStyle = '#000';
  context.fillStyle = '#fff';
  const lines = wrap(context, text);
  lines.forEach((line, index) => {
    const y = BOTTOM - (lines.length - 1 - index) * LINE_HEIGHT;
    context.strokeText(line, WIDTH / 2, y);
    context.fillText(line, WIDTH / 2, y);
  });
  return canvasBytes(canvas, 'image/png');
}

export function captionImages(cuts: readonly Cut[]): Promise<(Uint8Array | null)[]> {
  return Promise.all(cuts.map((cut) => (cut.caption ? captionImage(cut.caption) : null)));
}
