import type { ProviderId } from '../../shared/ipc';

// Not implemented. Today the user carries messages between the assistants by hand. An automated
// version must use the official APIs, never the claude.ai or gemini.google.com pages.

/** A chat AI. */
export interface AIProvider {
  readonly id: ProviderId;
  /** Sends the prompt. */
  sendPrompt(text: string): Promise<void>;
  /** Waits for the current answer to finish and returns its text. */
  readLastAnswer(): Promise<string>;
}

export interface ClipRequest {
  prompt: string;
  aspectRatio: '9:16';
  durationSeconds: number;
}

/** Anything that can generate a video clip (Gemini now, Seedance later). */
export interface VideoProvider {
  readonly id: string;
  /** Resolves with the path of the downloaded clip. */
  generateClip(request: ClipRequest): Promise<string>;
}
