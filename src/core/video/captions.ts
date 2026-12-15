import { HEIGHT, WIDTH } from './timeline';

const FONT_SIZE = 76;
const LINE_HEIGHT = 100;
const BOTTOM = 1480; // above the buttons TikTok and Instagram draw over the video

function wrap(context: OffscreenCanvasRenderingContext2D, text: string): string[] {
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

/** A transparent layer holding the caption. The browser shapes Arabic script correctly. */
export function captionLayer(text: string): OffscreenCanvas {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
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
  return canvas;
}
