import { watch, type FSWatcher } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { Project } from '../../shared/ipc';
import { mediaTypeOf } from '../storage/mediaTypes';

/**
 * While a project is filming, copies each new video in the Downloads folder into it.
 * The original file stays where the browser put it.
 */
export class DownloadsWatcher {
  private watcher: FSWatcher | null = null;
  private readonly handled = new Set<string>();

  constructor(
    private readonly options: {
      folder: () => string;
      importVideo: (projectId: string, file: string) => Promise<Project>;
      onImported: (project: Project) => void;
      /** How long a file must stop growing to count as finished. */
      settleMs?: number;
    },
  ) {}

  setProject(projectId: string | null): void {
    this.watcher?.close();
    this.watcher = null;
    if (!projectId) return;

    const folder = this.options.folder();
    const since = Date.now();
    const busy = new Set<string>();
    try {
      const watcher = watch(folder, (_event, name) => {
        // Browsers download to a temporary name (.crdownload) and rename at the end.
        if (!name || busy.has(name) || mediaTypeOf(name)?.kind !== 'video') return;
        busy.add(name);
        this.take(projectId, path.join(folder, name), since, () => this.watcher === watcher)
          .catch((error: unknown) => console.error(`Could not import ${name}:`, error))
          .finally(() => busy.delete(name));
      });
      watcher.on('error', (error) => console.error('Stopped watching downloads:', error));
      this.watcher = watcher;
    } catch (error) {
      // No access to the folder: the user can still drop the video into the app.
      console.error('Cannot watch downloads:', error);
    }
  }

  private async take(
    projectId: string,
    file: string,
    since: number,
    isCurrent: () => boolean,
  ): Promise<void> {
    const info = await this.settled(file);
    // Deleted or renamed, or an old video that was only touched.
    if (!info || info.changed < since - 1000) return;
    const key = `${file}:${info.changed}:${info.size}`;
    if (this.handled.has(key) || !isCurrent()) return;
    this.handled.add(key);
    this.options.onImported(await this.options.importVideo(projectId, file));
  }

  private async settled(file: string): Promise<{ size: number; changed: number } | null> {
    let size = -1;
    for (;;) {
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) return null;
      if (info.size > 0 && info.size === size) {
        // Browsers may set mtime to the server's date; ctime is when it arrived here.
        return { size, changed: info.ctimeMs };
      }
      size = info.size;
      await wait(this.options.settleMs ?? 700);
    }
  }
}
