/**
 * Contract between the React UI and the main process.
 * Types and constants only: the sandboxed preload bundles this file, so keep it free of runtime imports.
 * Runtime validation lives in src/main/ipcSchemas.ts.
 */
import type { Templates } from './templates';

export const PROVIDER_IDS = ['claude', 'gemini'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

/** wide: the app alone. docked: a narrow column beside Claude's or Gemini's Chrome window. */
export const WINDOW_MODES = ['wide', 'docked'] as const;
export type WindowMode = (typeof WINDOW_MODES)[number];

export const MEDIA_KINDS = ['image', 'video', 'still', 'final', 'music', 'voice'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** What the user is adding a file as. */
export const MEDIA_ROLES = ['photo', 'clip', 'still', 'music', 'voice'] as const;
export type MediaRole = (typeof MEDIA_ROLES)[number];

export interface MediaItem {
  id: string;
  kind: MediaKind;
  /** Name shown to the user. */
  name: string;
  /** File name inside the project's folder. */
  file: string;
}

export interface Shot {
  id: string;
  durationSeconds: number;
  description: string;
  geminiPrompt: string;
}

export interface AdPlan {
  hook: string;
  script: string;
  shots: Shot[];
}

export const MOTIONS = ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const;
export type Motion = (typeof MOTIONS)[number];
export const TRANSITIONS = ['cut', 'fade'] as const;
export type Transition = (typeof TRANSITIONS)[number];

export interface Cut {
  shotId: string;
  /** Seconds inside the shot's clip. */
  start: number;
  end: number;
  motion: Motion;
  transition: Transition;
  caption: string;
}

export interface Project {
  version: 1;
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  media: MediaItem[];
  plan: AdPlan | null;
  /** Shot id -> media id of its clip. */
  clips: Record<string, string>;
  edit: Cut[] | null;
  /** Media ids. */
  sound: { music: string | null; voice: string | null };
}

export interface TemplateSettings {
  templates: Templates;
  defaults: Templates;
}

/** The two moments when Claude's answer is brought back into the app. */
export const CLAUDE_STEPS = ['plan', 'edit'] as const;
export type ClaudeStep = (typeof CLAUDE_STEPS)[number];

export type SubmitResult = { ok: true; project: Project } | { ok: false };

/** The complete allowlist of UI -> main channels. */
export const IPC = {
  setWindowMode: 'window:set-mode',
  openAssistant: 'assistants:open',
  listProjects: 'projects:list',
  createProject: 'projects:create',
  updateBrief: 'projects:update-brief',
  deleteProject: 'projects:delete',
  addMedia: 'media:add',
  removeMedia: 'media:remove',
  readMedia: 'media:read',
  startDrag: 'media:start-drag',
  showInFolder: 'media:show-in-folder',
  clearClip: 'clips:clear',
  setCapture: 'capture:set',
  getPrompt: 'studio:get-prompt',
  getClipPrompt: 'studio:get-clip-prompt',
  submitAnswer: 'studio:submit-answer',
  renderVideo: 'studio:render',
  getTemplates: 'settings:get-templates',
  saveTemplates: 'settings:save-templates',
} as const;
export type IpcChannel = (typeof IPC)[keyof typeof IPC];

/** The only main -> UI event: a project changed outside a UI request (a captured download). */
export const PROJECT_CHANGED = 'projects:changed';

/** What the UI sees as `window.api`. */
export interface DualAiApi {
  setWindowMode(mode: WindowMode): Promise<void>;
  /**
   * Opens the assistant beside the app. auto: skip it if it was the last one opened.
   * Returns the browser's name, or null if the system's default browser was used.
   */
  openAssistant(input: { provider: ProviderId; auto: boolean }): Promise<string | null>;
  listProjects(): Promise<Project[]>;
  createProject(input: { name: string; description: string }): Promise<Project>;
  updateBrief(input: { projectId: string; name: string; description: string }): Promise<Project>;
  deleteProject(projectId: string): Promise<void>;
  /** shotId: the shot a clip belongs to; null for any other role. */
  addMedia(input: {
    projectId: string;
    name: string;
    bytes: Uint8Array;
    role: MediaRole;
    shotId: string | null;
  }): Promise<Project>;
  removeMedia(input: { projectId: string; mediaId: string }): Promise<Project>;
  readMedia(input: { projectId: string; mediaId: string }): Promise<Uint8Array>;
  /** Call from a dragstart handler to drag real files, e.g. into Claude. */
  startDrag(input: { projectId: string; mediaIds: string[] }): Promise<void>;
  showInFolder(input: { projectId: string; mediaId: string }): Promise<void>;
  clearClip(input: { projectId: string; shotId: string }): Promise<Project>;
  /** The project that receives videos arriving in the Downloads folder; null for none. */
  setCapture(projectId: string | null): Promise<void>;
  getPrompt(input: { projectId: string; step: ClaudeStep }): Promise<string>;
  getClipPrompt(input: { projectId: string; shotId: string }): Promise<string>;
  submitAnswer(input: {
    projectId: string;
    step: ClaudeStep;
    answer: string;
  }): Promise<SubmitResult>;
  /** captions: one transparent 1080x1920 PNG per cut, or null for no caption. */
  renderVideo(input: { projectId: string; captions: (Uint8Array | null)[] }): Promise<Project>;
  getTemplates(): Promise<TemplateSettings>;
  saveTemplates(templates: Templates): Promise<TemplateSettings>;
  onProjectChanged(listener: (project: Project) => void): () => void;
}
