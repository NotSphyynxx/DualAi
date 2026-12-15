import type { ProviderId } from '../../shared/ipc';

/** A chat AI reached through its web app. */
export interface AIProvider {
  readonly id: ProviderId;
  /** Types the prompt into the page and submits it. */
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
