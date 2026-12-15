import { ipcMain, shell, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { IPC, type IpcChannel, type WindowMode } from '../shared/ipc';
import { ipcPayloads, type IpcPayload } from './ipcSchemas';
import type { AssistantLauncher } from './assistants/AssistantLauncher';
import { isSameOrigin } from './security';
import type { ProjectStore } from './storage/ProjectStore';
import type { SettingsStore } from './storage/SettingsStore';
import type { DownloadsWatcher } from './studio/DownloadsWatcher';
import type { StudioService } from './studio/StudioService';
import { dragFiles } from './studio/dragFiles';

interface Dependencies {
  ui: WebContents;
  uiUrl: string;
  setWindowMode: (mode: WindowMode) => void;
  assistants: AssistantLauncher;
  projects: ProjectStore;
  studio: StudioService;
  downloads: DownloadsWatcher;
  settings: SettingsStore;
}

export function registerIpc(dependencies: Dependencies): void {
  const { ui, uiUrl, assistants, projects, studio, downloads, settings } = dependencies;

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

  handle(IPC.setWindowMode, (mode) => dependencies.setWindowMode(mode));
  handle(IPC.openAssistant, ({ provider, auto }) => assistants.open(provider, auto));

  handle(IPC.listProjects, () => projects.list());
  handle(IPC.createProject, ({ name, description }) => projects.create(name, description));
  handle(IPC.updateBrief, ({ projectId, ...brief }) => projects.update(projectId, () => brief));
  handle(IPC.deleteProject, async (projectId) => {
    // The bin gives the user a second chance. Some Linux systems have none.
    await shell.trashItem(projects.folder(projectId)).catch(() => projects.remove(projectId));
  });

  handle(IPC.addMedia, (input) => studio.addMedia(input));
  handle(IPC.removeMedia, ({ projectId, mediaId }) => studio.removeMedia(projectId, mediaId));
  handle(IPC.readMedia, ({ projectId, mediaId }) => studio.readMedia(projectId, mediaId));
  handle(IPC.startDrag, async ({ projectId, mediaIds }) => {
    const files = await Promise.all(mediaIds.map((id) => studio.mediaPath(projectId, id)));
    await dragFiles(ui, files);
  });
  handle(IPC.showInFolder, async ({ projectId, mediaId }) => {
    shell.showItemInFolder(await studio.mediaPath(projectId, mediaId));
  });

  handle(IPC.clearClip, ({ projectId, shotId }) => studio.clearClip(projectId, shotId));
  handle(IPC.setCapture, (projectId) => downloads.setProject(projectId));
  handle(IPC.getPrompt, ({ projectId, step }) => studio.getPrompt(projectId, step));
  handle(IPC.getClipPrompt, ({ projectId, shotId }) => studio.getClipPrompt(projectId, shotId));
  handle(IPC.submitAnswer, ({ projectId, step, answer }) =>
    studio.submitAnswer(projectId, step, answer),
  );
  handle(IPC.renderVideo, ({ projectId, captions }) => studio.render(projectId, captions));

  handle(IPC.getTemplates, () => settings.getTemplates());
  handle(IPC.saveTemplates, (templates) => settings.saveTemplates(templates));
}
