import { z } from 'zod';
import { PROVIDER_IDS } from '../../shared/ipc';
import raw from './selectors.json';

/** null = not determined yet. */
const selector = z.string().min(1).nullable();

export const selectorsSchema = z.record(
  z.enum(PROVIDER_IDS),
  z.strictObject({ promptInput: selector, sendButton: selector, lastAnswer: selector }),
);
export type Selectors = z.infer<typeof selectorsSchema>;

// TODO(session: "Ask both"): fill selectors.json against the live pages.
export const selectors: Selectors = selectorsSchema.parse(raw);
