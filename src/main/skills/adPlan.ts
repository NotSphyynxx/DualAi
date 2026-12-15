import { z } from 'zod';
import type { AdPlan } from '../../shared/ipc';
import type { Skill } from './Skill';

const text = z.string().trim().min(1).max(5000);

const outputSchema = z.object({
  hook: text,
  script: text,
  shots: z
    .array(
      z.object({
        durationSeconds: z.number().positive().max(60),
        description: text,
        geminiPrompt: text,
      }),
    )
    .min(1)
    .max(8),
});

/** Claude as director: turns the owner's brief into a script and a shot list. */
export const adPlanSkill: Skill<typeof outputSchema, AdPlan> = {
  id: 'ad-plan',
  promptTemplate: `You are the director of a short vertical (9:16) video ad for a Moroccan online shop.

Product: {{product}}
What the owner wants: {{description}}
The product photo is attached to this message, if there is one.

Plan an ad of 15 to 25 seconds made of 3 or 4 shots. Another AI (Gemini) will generate each shot
separately from the same product photo, so each geminiPrompt must stand on its own.

Rules:
- hook and script: Moroccan Darija in Arabic script
- description: one short sentence in simple French, for the shop owner
- geminiPrompt: in English. Describe the scene, light, camera move and ambient sound. Ask to keep the
  product identical to the photo, in vertical 9:16, with no text on screen and no speech
- durationSeconds: 8 at most
- Only make claims about the product that the owner gave you

Answer with this JSON only, in a code block:
{
  "hook": "...",
  "script": "...",
  "shots": [{ "durationSeconds": 6, "description": "...", "geminiPrompt": "..." }]
}`,
  outputSchema,
  postProcess: (plan) => ({
    ...plan,
    shots: plan.shots.map((shot, index) => ({ ...shot, id: `shot-${index + 1}` })),
  }),
};
