import { PANEL_WIDTH, TOP_BAR_HEIGHT, type PaneLayout, type ProviderId } from '../../shared/ipc';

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
  // The UI keeps its top bar and side panel visible, so files can be dragged from one to the other.
  const x = PANEL_WIDTH;
  const y = TOP_BAR_HEIGHT;
  const width = Math.max(0, window.width - x);
  const height = Math.max(0, window.height - y);
  const full: Bounds = { x, y, width, height };

  switch (layout) {
    case 'claude':
      return { claude: full, gemini: null };
    case 'gemini':
      return { claude: null, gemini: full };
    case 'split': {
      // TODO(i18n): move the panes to the other side when an RTL language is added.
      const left = Math.floor(width / 2);
      return {
        claude: { x, y, width: left, height },
        gemini: { x: x + left, y, width: width - left, height },
      };
    }
    case 'hidden':
      return { claude: null, gemini: null };
  }
}
