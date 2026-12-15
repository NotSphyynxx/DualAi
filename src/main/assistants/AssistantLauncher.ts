import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { ProviderId } from '../../shared/ipc';
import type { Bounds } from '../windowMode';
import type { Browser } from './browsers';

const URLS: Record<ProviderId, string> = {
  claude: 'https://claude.ai/new',
  gemini: 'https://gemini.google.com/app',
};

export function browserArgs(url: string, profile: string, { x, y, width, height }: Bounds) {
  return [
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    `--window-position=${x},${y}`,
    `--window-size=${width},${height}`,
    `--app=${url}`,
  ];
}

/**
 * Opens Claude and Gemini in the user's real browser. The app only opens these windows: it never
 * controls them or reads them.
 *
 * Each assistant has its own browser profile. The user signs in once per assistant, and because the
 * profile isn't already running, the browser respects the requested window position.
 */
export class AssistantLauncher {
  private last: ProviderId | null = null;

  constructor(
    private readonly options: {
      findBrowser: () => Browser | null;
      profilesFolder: string;
      area: () => Bounds;
      openExternal: (url: string) => Promise<void>;
    },
  ) {}

  async open(provider: ProviderId, auto: boolean): Promise<string | null> {
    const { findBrowser, profilesFolder, area, openExternal } = this.options;
    const browser = findBrowser();
    // Reopening when switching back brings the right assistant to the front.
    if (auto && this.last === provider) return browser?.name ?? null;
    this.last = provider;

    const url = URLS[provider];
    if (browser) {
      const profile = path.join(profilesFolder, provider);
      mkdirSync(profile, { recursive: true });
      try {
        await start(browser.path, browserArgs(url, profile, area()));
        return browser.name;
      } catch (error) {
        console.error(`Could not start ${browser.name}:`, error);
      }
    }
    await openExternal(url);
    return null;
  }
}

function start(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    // Detached: the assistants stay open if the app is closed.
    const child = spawn(file, args, { detached: true, stdio: 'ignore' });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve();
    });
  });
}
