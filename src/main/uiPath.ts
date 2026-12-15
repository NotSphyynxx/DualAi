import path from 'node:path';

/** Maps app://ui/<file> to a file inside root; null for another host or a path escaping root. */
export function resolveUiFile(root: string, requestUrl: string): string | null {
  try {
    const url = new URL(requestUrl);
    if (url.host !== 'ui') return null;
    const file = path.resolve(root, `.${decodeURIComponent(url.pathname)}`);
    return file.startsWith(path.resolve(root) + path.sep) ? file : null;
  } catch {
    return null;
  }
}
