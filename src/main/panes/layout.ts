import { TOP_BAR_HEIGHT, type PaneLayout, type ProviderId } from '../../shared/ipc';

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where each pane goes for a layout; null means hidden (but still running). */
export function computePaneBounds(
  layout: PaneLayout,
  window: { width: number; height: number },
): Record<ProviderId, Bounds | null> {
  const y = TOP_BAR_HEIGHT;
  const height = Math.max(0, window.height - y);
  const full: Bounds = { x: 0, y, width: window.width, height };

  switch (layout) {
    case 'claude':
      return { claude: full, gemini: null };
    case 'gemini':
      return { claude: null, gemini: full };
    case 'split': {
      // TODO(i18n): swap sides when an RTL language is added.
      const left = Math.floor(window.width / 2);
      return {
        claude: { x: 0, y, width: left, height },
        gemini: { x: left, y, width: window.width - left, height },
      };
    }
    case 'hidden':
      return { claude: null, gemini: null };
  }
}
