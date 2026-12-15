import { ipcMain, shell, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { IPC, type IpcChannel } from '../shared/ipc';
import { ipcPayloads, type IpcPayload } from './ipcSchemas';
import type { PaneManager } from './panes/PaneManager';
import { isSameOrigin } from './security';
import type { ProjectStore } from './storage/ProjectStore';
import type { DownloadCapture } from './studio/DownloadCapture';
import type { StudioService } from './studio/StudioService';
import { dragFiles } from './studio/dragFiles';

interface Dependencies {
  ui: WebContents;
  uiUrl: string;
  panes: PaneManager;
  projects: ProjectStore;
  studio: StudioService;
  capture: DownloadCapture;
}

export function registerIpc(dependencies: Dependencies): void {
  const { ui, uiUrl, panes, projects, studio, capture } = dependencies;

  const isTrusted = ({ sender, senderFrame }: IpcMainInvokeEvent): boolean =>
    sender === ui && senderFrame === ui.mainFrame && isSameOrigin(senderFrame.url, uiUrl);

  function handle<C extends IpcChannel>(
    channel: C,
    handler: (payload: IpcPayload<C>) => unknown,
  ): void {
    ipcMain.handle(channel, (event, payload: unknown) => {
      if (!isTrusted(event)) throw new Error(`Untrusted IPC sender on ${channel}`);
      return handler(ipcPayloads[channel].parse(payload) as IpcPayload<C>);
    });
  }

  handle(IPC.getLayout, () => panes.getLayout());
  handle(IPC.setLayout, (layout) => panes.setLayout(layout));

  handle(IPC.listProjects, () => projects.list());
  handle(IPC.createProject, ({ name, description }) => projects.create(name, description));

  handle(IPC.addMedia, (input) => studio.addMedia(input));
  handle(IPC.readMedia, ({ projectId, mediaId }) => studio.readMedia(projectId, mediaId));
  handle(IPC.startDrag, async ({ projectId, mediaIds }) => {
    const files = await Promise.all(mediaIds.map((id) => studio.mediaPath(projectId, id)));
    await dragFiles(ui, files);
  });
  handle(IPC.showInFolder, async ({ projectId, mediaId }) => {
    shell.showItemInFolder(await studio.mediaPath(projectId, mediaId));
  });

  handle(IPC.clearClip, ({ projectId, shotId }) => studio.clearClip(projectId, shotId));
  handle(IPC.setCapture, (projectId) => capture.setProject(projectId));
  handle(IPC.getPrompt, ({ projectId, step }) => studio.getPrompt(projectId, step));
  handle(IPC.submitAnswer, ({ projectId, step, answer }) =>
    studio.submitAnswer(projectId, step, answer),
  );
  handle(IPC.renderVideo, ({ projectId, captions }) => studio.render(projectId, captions));
}
