import type { WindowMode } from '../shared/ipc';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const DOCK_WIDTH = 420;
export const MIN_SIZE = { width: 400, height: 480 } as const;

/** Where the app's window goes inside the screen's usable area. */
export function appBounds(mode: WindowMode, area: Bounds): Bounds {
  if (mode === 'docked') return { ...area, width: DOCK_WIDTH };
  const width = Math.min(1080, area.width);
  const height = Math.min(820, area.height);
  return {
    x: area.x + Math.round((area.width - width) / 2),
    y: area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
}

/** The space left for Claude or Gemini beside the docked app. */
export function assistantBounds(area: Bounds): Bounds {
  return { ...area, x: area.x + DOCK_WIDTH, width: Math.max(500, area.width - DOCK_WIDTH) };
}
