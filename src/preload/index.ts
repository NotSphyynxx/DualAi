import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, PROJECT_CHANGED, type DualAiApi, type Project } from '../shared/ipc';

// Attached to the UI window only. The AI panes never get a preload.
// Never expose ipcRenderer itself or a function that takes a channel name.
const api: DualAiApi = {
  getLayout: () => ipcRenderer.invoke(IPC.getLayout),
  setLayout: (layout) => ipcRenderer.invoke(IPC.setLayout, layout),
  listProjects: () => ipcRenderer.invoke(IPC.listProjects),
  createProject: (input) => ipcRenderer.invoke(IPC.createProject, input),
  addMedia: (input) => ipcRenderer.invoke(IPC.addMedia, input),
  readMedia: (input) => ipcRenderer.invoke(IPC.readMedia, input),
  startDrag: (input) => ipcRenderer.invoke(IPC.startDrag, input),
  showInFolder: (input) => ipcRenderer.invoke(IPC.showInFolder, input),
  clearClip: (input) => ipcRenderer.invoke(IPC.clearClip, input),
  setCapture: (projectId) => ipcRenderer.invoke(IPC.setCapture, projectId),
  getPrompt: (input) => ipcRenderer.invoke(IPC.getPrompt, input),
  submitAnswer: (input) => ipcRenderer.invoke(IPC.submitAnswer, input),
  renderVideo: (input) => ipcRenderer.invoke(IPC.renderVideo, input),
  onProjectChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, project: Project): void => listener(project);
    ipcRenderer.on(PROJECT_CHANGED, handler);
    return () => void ipcRenderer.off(PROJECT_CHANGED, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
