/**
 * Contract between the React UI and the main process.
 * Types and constants only: the sandboxed preload bundles this file, so keep it free of imports.
 * Runtime validation lives in src/main/ipcSchemas.ts.
 */
export const PROVIDER_IDS = ['claude', 'gemini'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PANE_LAYOUTS = ['claude', 'split', 'gemini', 'hidden'] as const;
export type PaneLayout = (typeof PANE_LAYOUTS)[number];

/** Height in px of the UI's top bar, and width of its side panel. Panes fill the rest. */
export const TOP_BAR_HEIGHT = 56;
export const PANEL_WIDTH = 380;

export const MEDIA_KINDS = ['image', 'video', 'still', 'final'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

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
}

/** The two moments when Claude's answer is brought back into the app. */
export const CLAUDE_STEPS = ['plan', 'edit'] as const;
export type ClaudeStep = (typeof CLAUDE_STEPS)[number];

export type SubmitResult = { ok: true; project: Project } | { ok: false };

/** The complete allowlist of UI -> main channels. */
export const IPC = {
  getLayout: 'panes:get-layout',
  setLayout: 'panes:set-layout',
  listProjects: 'projects:list',
  createProject: 'projects:create',
  addMedia: 'media:add',
  readMedia: 'media:read',
  startDrag: 'media:start-drag',
  showInFolder: 'media:show-in-folder',
  clearClip: 'clips:clear',
  setCapture: 'capture:set',
  getPrompt: 'studio:get-prompt',
  submitAnswer: 'studio:submit-answer',
  renderVideo: 'studio:render',
} as const;
export type IpcChannel = (typeof IPC)[keyof typeof IPC];

/** The only main -> UI event: a project changed outside a UI request (a captured download). */
export const PROJECT_CHANGED = 'projects:changed';

/** What the UI sees as `window.api`. */
export interface DualAiApi {
  getLayout(): Promise<PaneLayout>;
  setLayout(layout: PaneLayout): Promise<PaneLayout>;
  listProjects(): Promise<Project[]>;
  createProject(input: { name: string; description: string }): Promise<Project>;
  /** shotId: also use this video as the shot's clip. */
  addMedia(input: {
    projectId: string;
    name: string;
    bytes: Uint8Array;
    still: boolean;
    shotId: string | null;
  }): Promise<Project>;
  readMedia(input: { projectId: string; mediaId: string }): Promise<Uint8Array>;
  /** Call from a dragstart handler to drag real files, e.g. into an AI pane. */
  startDrag(input: { projectId: string; mediaIds: string[] }): Promise<void>;
  showInFolder(input: { projectId: string; mediaId: string }): Promise<void>;
  clearClip(input: { projectId: string; shotId: string }): Promise<Project>;
  /** The project that receives files downloaded in the panes; null for none. */
  setCapture(projectId: string | null): Promise<void>;
  getPrompt(input: { projectId: string; step: ClaudeStep }): Promise<string>;
  submitAnswer(input: {
    projectId: string;
    step: ClaudeStep;
    answer: string;
  }): Promise<SubmitResult>;
  /** captions: one transparent 1080x1920 PNG per cut, or null for no caption. */
  renderVideo(input: { projectId: string; captions: (Uint8Array | null)[] }): Promise<Project>;
  onProjectChanged(listener: (project: Project) => void): () => void;
}
