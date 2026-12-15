import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, PROJECT_CHANGED, type DualAiApi, type Project } from '../shared/ipc';

// Never expose ipcRenderer itself or a function that takes a channel name.
const api: DualAiApi = {
  setWindowMode: (mode) => ipcRenderer.invoke(IPC.setWindowMode, mode),
  openAssistant: (input) => ipcRenderer.invoke(IPC.openAssistant, input),
  listProjects: () => ipcRenderer.invoke(IPC.listProjects),
  createProject: (input) => ipcRenderer.invoke(IPC.createProject, input),
  updateBrief: (input) => ipcRenderer.invoke(IPC.updateBrief, input),
  deleteProject: (projectId) => ipcRenderer.invoke(IPC.deleteProject, projectId),
  addMedia: (input) => ipcRenderer.invoke(IPC.addMedia, input),
  removeMedia: (input) => ipcRenderer.invoke(IPC.removeMedia, input),
  readMedia: (input) => ipcRenderer.invoke(IPC.readMedia, input),
  startDrag: (input) => ipcRenderer.invoke(IPC.startDrag, input),
  showInFolder: (input) => ipcRenderer.invoke(IPC.showInFolder, input),
  clearClip: (input) => ipcRenderer.invoke(IPC.clearClip, input),
  setCapture: (projectId) => ipcRenderer.invoke(IPC.setCapture, projectId),
  getPrompt: (input) => ipcRenderer.invoke(IPC.getPrompt, input),
  getClipPrompt: (input) => ipcRenderer.invoke(IPC.getClipPrompt, input),
  submitAnswer: (input) => ipcRenderer.invoke(IPC.submitAnswer, input),
  renderVideo: (input) => ipcRenderer.invoke(IPC.renderVideo, input),
  getTemplates: () => ipcRenderer.invoke(IPC.getTemplates),
  saveTemplates: (templates) => ipcRenderer.invoke(IPC.saveTemplates, templates),
  onProjectChanged: (listener) => {
    const handler = (_event: IpcRendererEvent, project: Project): void => listener(project);
    ipcRenderer.on(PROJECT_CHANGED, handler);
    return () => void ipcRenderer.off(PROJECT_CHANGED, handler);
  },
};

contextBridge.exposeInMainWorld('api', api);
