import { NotImplementedError } from '../errors';
import type { AIProvider, VideoProvider } from './types';

// TODO(session: "Ask both"): drive the Gemini pane using providers/selectors.ts.
// TODO(session: video pipeline): generate and download clips.
export class GeminiWebProvider implements AIProvider, VideoProvider {
  readonly id = 'gemini';

  async sendPrompt(): Promise<void> {
    throw new NotImplementedError('sending a prompt to Gemini');
  }

  async readLastAnswer(): Promise<string> {
    throw new NotImplementedError('reading an answer from Gemini');
  }

  async generateClip(): Promise<string> {
    throw new NotImplementedError('generating a clip with Gemini');
  }
}
