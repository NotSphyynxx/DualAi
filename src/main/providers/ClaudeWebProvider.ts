import { NotImplementedError } from '../errors';
import type { AIProvider } from './types';

// TODO(session: "Ask both"): drive the Claude pane using providers/selectors.ts.
export class ClaudeWebProvider implements AIProvider {
  readonly id = 'claude';

  async sendPrompt(): Promise<void> {
    throw new NotImplementedError('sending a prompt to Claude');
  }

  async readLastAnswer(): Promise<string> {
    throw new NotImplementedError('reading an answer from Claude');
  }
}
