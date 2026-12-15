import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { IPC, type IpcChannel } from '../shared/ipc';
import { ipcPayloads, type IpcPayload } from './ipcSchemas';
import type { PaneManager } from './panes/PaneManager';
import { isSameOrigin } from './security';
import type { ProjectStore } from './storage/ProjectStore';

interface Dependencies {
  ui: WebContents;
  uiUrl: string;
  panes: PaneManager;
  projects: ProjectStore;
}

export function registerIpc({ ui, uiUrl, panes, projects }: Dependencies): void {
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
}
