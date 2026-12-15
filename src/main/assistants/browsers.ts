import path from 'node:path';

export interface Browser {
  name: string;
  path: string;
}

/**
 * Finds Chrome, else Edge (on every Windows PC) or Chromium: they share the same flags.
 * Claude and Gemini refuse sign-in inside an embedded view, so a real browser is required.
 */
export function findBrowser(
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>,
  exists: (file: string) => boolean,
): Browser | null {
  return candidates(platform, env).find((browser) => exists(browser.path)) ?? null;
}

function candidates(
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>,
): Browser[] {
  const inFolders = (
    folders: (string | undefined)[],
    files: readonly (readonly [name: string, file: string])[],
    join: (...parts: string[]) => string,
  ): Browser[] =>
    files.flatMap(([name, file]) =>
      folders
        .filter((folder) => folder !== undefined && folder !== '')
        .map((folder) => ({ name, path: join(folder as string, file) })),
    );

  switch (platform) {
    case 'win32':
      return inFolders(
        [env['ProgramFiles'], env['ProgramFiles(x86)'], env['LOCALAPPDATA']],
        [
          ['Chrome', 'Google\\Chrome\\Application\\chrome.exe'],
          ['Edge', 'Microsoft\\Edge\\Application\\msedge.exe'],
        ],
        path.win32.join,
      );
    case 'darwin':
      return inFolders(
        ['/Applications', env['HOME'] && `${env['HOME']}/Applications`],
        [
          ['Chrome', 'Google Chrome.app/Contents/MacOS/Google Chrome'],
          ['Edge', 'Microsoft Edge.app/Contents/MacOS/Microsoft Edge'],
        ],
        path.posix.join,
      );
    default:
      return inFolders(
        [...(env['PATH'] ?? '').split(':'), '/snap/bin'],
        [
          ['Chrome', 'google-chrome-stable'],
          ['Chrome', 'google-chrome'],
          ['Chromium', 'chromium'],
          ['Chromium', 'chromium-browser'],
          ['Edge', 'microsoft-edge'],
        ],
        path.posix.join,
      );
  }
}
