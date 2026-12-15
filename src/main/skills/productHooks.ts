import { z } from 'zod';
import type { Skill } from './Skill';

const outputSchema = z.object({ hooks: z.array(z.string().trim().min(1)).min(1) });

/** Example skill. TODO(session: "Ask both"): send it to Claude and use the answer. */
export const productHooksSkill: Skill<typeof outputSchema, string[]> = {
  id: 'product-hooks',
  promptTemplate: [
    'You write short video ads for Moroccan online shops.',
    'Product: {{product}}',
    'Audience: {{audience}}',
    'Write 5 opening hooks in Moroccan Darija, each under 12 words.',
    'Answer with JSON only: {"hooks": ["..."]}',
  ].join('\n'),
  outputSchema,
  postProcess: ({ hooks }) => [...new Set(hooks)],
};
