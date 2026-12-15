import { describe, expect, it } from 'vitest';
import { NotImplementedError } from '../../src/main/errors';
import { ClaudeWebProvider } from '../../src/main/providers/ClaudeWebProvider';
import { GeminiWebProvider } from '../../src/main/providers/GeminiWebProvider';
import { selectors, selectorsSchema } from '../../src/main/providers/selectors';
import {
  StubMessageRouter,
  resolveDestinations,
  routedMessageSchema,
} from '../../src/main/router/MessageRouter';

const message = {
  target: 'both',
  projectId: '3f0e8a52-6f0b-4d0c-9a53-0f5f3c1b2a77',
  text: 'Salam',
} as const;

describe('MessageRouter', () => {
  it('sends "both" to Claude and Gemini', () => {
    expect(resolveDestinations('both')).toEqual(['claude', 'gemini']);
    expect(resolveDestinations('local')).toEqual(['local']);
  });

  it.each([
    { ...message, target: 'openai' },
    { ...message, projectId: '../x' },
    { ...message, text: '   ' },
    { ...message, extra: true },
  ])('rejects invalid message %#', (invalid) => {
    expect(routedMessageSchema.safeParse(invalid).success).toBe(false);
  });

  it('is a stub that says so', async () => {
    await expect(new StubMessageRouter().route(message)).rejects.toThrow(NotImplementedError);
  });
});

describe('providers', () => {
  it('ships a valid selectors.json and requires every provider', () => {
    expect(Object.keys(selectors).sort()).toEqual(['claude', 'gemini']);
    expect(selectorsSchema.safeParse({ claude: selectors.claude }).success).toBe(false);
  });

  it('are stubs that say so', async () => {
    await expect(new ClaudeWebProvider().sendPrompt()).rejects.toThrow(NotImplementedError);
    await expect(new GeminiWebProvider().generateClip()).rejects.toThrow(NotImplementedError);
  });
});
