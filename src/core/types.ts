import type { Edit } from './edit';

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

export interface Note {
  from: AssistantId;
  text: string;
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
  /** Claude has looked at the clips. */
  reviewed: boolean;
  edit: Edit | null;
  /** Claude has watched the rendered video. */
  checked: boolean;
  /** A change the user asked for and Claude hasn't made yet. */
  request: string;
  /** What each side did, in plain words for the user. */
  notes: Note[];
  /** The conversation this project uses on each site. */
  chats: Partial<Record<AssistantId, string | undefined>>;
  /** Media ids. */
  sound: { music: string | null; voice: string | null };
}
