import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type DualAiApi } from '../shared/ipc';

// Attached to the UI window only. The AI panes never get a preload.
// Never expose ipcRenderer itself or a function that takes a channel name.
const api: DualAiApi = {
  getLayout: () => ipcRenderer.invoke(IPC.getLayout),
  setLayout: (layout) => ipcRenderer.invoke(IPC.setLayout, layout),
  listProjects: () => ipcRenderer.invoke(IPC.listProjects),
};

contextBridge.exposeInMainWorld('api', api);
