import { describe, expect, it } from 'vitest';
import { computePaneBounds } from '../../src/main/panes/layout';
import { TOP_BAR_HEIGHT } from '../../src/shared/ipc';

const window = { width: 1001, height: 700 };
const height = 700 - TOP_BAR_HEIGHT;
const full = { x: 0, y: TOP_BAR_HEIGHT, width: 1001, height };

describe('computePaneBounds', () => {
  it('gives a single pane the whole area under the top bar', () => {
    expect(computePaneBounds('claude', window)).toEqual({ claude: full, gemini: null });
    expect(computePaneBounds('gemini', window)).toEqual({ claude: null, gemini: full });
  });

  it('splits an odd width without a gap or overlap', () => {
    expect(computePaneBounds('split', window)).toEqual({
      claude: { ...full, width: 500 },
      gemini: { ...full, x: 500, width: 501 },
    });
  });

  it('hides both', () => {
    expect(computePaneBounds('hidden', window)).toEqual({ claude: null, gemini: null });
  });

  it('never returns a negative height', () => {
    expect(computePaneBounds('claude', { width: 100, height: 10 }).claude?.height).toBe(0);
  });
});
