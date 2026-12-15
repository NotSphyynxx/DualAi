export const ASSISTANT_IDS = ['claude', 'gemini'] as const;
export type AssistantId = (typeof ASSISTANT_IDS)[number];

export const MEDIA_KINDS = ['image', 'video', 'final', 'music', 'voice'] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** What the user is adding a file as. */
export type MediaRole = 'photo' | 'clip' | 'music' | 'voice';

export interface MediaItem {
  id: string;
  kind: MediaKind;
  /** Name shown to the user. */
  name: string;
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

/** The two moments when Claude's answer is brought back into the app. */
export type ClaudeStep = 'plan' | 'edit';

export type SubmitResult = { ok: true; project: Project } | { ok: false };
