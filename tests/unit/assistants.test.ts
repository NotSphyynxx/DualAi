import { describe, expect, it } from 'vitest';
import { browserArgs } from '../../src/main/assistants/AssistantLauncher';
import { findBrowser } from '../../src/main/assistants/browsers';
import { appBounds, assistantBounds } from '../../src/main/windowMode';

describe('findBrowser', () => {
  const windows = {
    ProgramFiles: 'C:\\Program Files',
    'ProgramFiles(x86)': 'C:\\Program Files (x86)',
    LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local',
  };
  const chrome = 'C:\\Users\\a\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

  it('prefers Chrome, wherever it is installed, then Edge', () => {
    const find = (...installed: string[]) =>
      findBrowser('win32', windows, (file) => installed.includes(file));
    expect(find(edge, chrome)).toEqual({ name: 'Chrome', path: chrome });
    expect(find(edge)).toEqual({ name: 'Edge', path: edge });
    expect(find()).toBeNull();
  });

  it('searches PATH on Linux', () => {
    const exists = (file: string) => file === '/usr/bin/google-chrome';
    expect(findBrowser('linux', { PATH: '/bin:/usr/bin' }, exists)?.name).toBe('Chrome');
    expect(findBrowser('linux', {}, exists)).toBeNull();
  });
});

describe('window placement', () => {
  const area = { x: 1920, y: 25, width: 1440, height: 875 };

  it('puts the assistant right beside the docked app, on the same screen', () => {
    const app = appBounds('docked', area);
    const assistant = assistantBounds(area);
    expect(app).toMatchObject({ x: 1920, y: 25, height: 875 });
    expect(assistant.x).toBe(app.x + app.width);
    expect(assistant.x + assistant.width).toBe(area.x + area.width);
    expect(browserArgs('https://claude.ai/new', '/p', assistant)).toContain(
      `--window-position=${assistant.x},25`,
    );
  });

  it('fits the wide window on a small screen', () => {
    const small = { x: 0, y: 0, width: 1024, height: 700 };
    expect(appBounds('wide', small)).toEqual(small);
  });
});
