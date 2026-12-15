/**
 * Contract between the React UI and the main process.
 * Types and constants only: the sandboxed preload bundles this file, so keep it free of imports.
 * Runtime validation lives in src/main/ipc.ts.
 */
export const PROVIDER_IDS = ['claude', 'gemini'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const PANE_LAYOUTS = ['claude', 'split', 'gemini', 'hidden'] as const;
export type PaneLayout = (typeof PANE_LAYOUTS)[number];

export interface Project {
  version: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

/** The complete allowlist of IPC channels. */
export const IPC = {
  getLayout: 'panes:get-layout',
  setLayout: 'panes:set-layout',
  listProjects: 'projects:list',
} as const;
export type IpcChannel = (typeof IPC)[keyof typeof IPC];

/** What the UI sees as `window.api`. */
export interface DualAiApi {
  getLayout(): Promise<PaneLayout>;
  setLayout(layout: PaneLayout): Promise<PaneLayout>;
  listProjects(): Promise<Project[]>;
}

/** Height in px reserved for the UI's top bar; the AI panes are placed below it. */
export const TOP_BAR_HEIGHT = 56;
