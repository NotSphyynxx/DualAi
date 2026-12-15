import type { Session } from 'electron';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { Project } from '../../shared/ipc';
import { mediaTypeOf } from '../storage/mediaTypes';
import type { StudioService } from './StudioService';

/**
 * Sends images and videos the user downloads in a pane straight to the open project.
 * Other files, or any file while no project is open, use the normal save dialog.
 */
export class DownloadCapture {
  private projectId: string | null = null;

  constructor(
    private readonly studio: StudioService,
    private readonly incoming: string,
    private readonly onImported: (project: Project) => void,
  ) {}

  setProject(projectId: string | null): void {
    this.projectId = projectId;
  }

  watch(session: Session): void {
    session.on('will-download', (_event, item) => {
      const projectId = this.projectId;
      const name = item.getFilename();
      const mimeType = item.getMimeType();
      if (!projectId || !mediaTypeOf(name, mimeType)) return;

      // Electron needs the path before this handler returns, hence the sync mkdir.
      mkdirSync(this.incoming, { recursive: true });
      const file = path.join(this.incoming, randomUUID());
      item.setSavePath(file);
      item.once('done', (_done, state) => {
        if (state !== 'completed') return;
        this.studio
          .importDownload(projectId, file, name, mimeType)
          .then(this.onImported, (error: unknown) =>
            console.error(`Could not import ${name}:`, error),
          );
      });
    });
  }
}
