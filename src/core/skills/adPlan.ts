import { z } from 'zod';
import type { AdPlan } from '../types';
import type { Skill } from './Skill';

/** "..." is the example in our own message, which the user may copy by mistake. */
const text = z
  .string()
  .trim()
  .min(1)
  .max(5000)
  .refine((value) => value !== '...');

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
  promptTemplate: `Tu es le réalisateur d'une courte publicité vidéo verticale (9:16) pour une boutique en ligne marocaine.

Produit : {{product}}
Ce que veut le propriétaire : {{description}}
La photo du produit est jointe à ce message.

Prépare une publicité de 15 à 25 secondes, en 3 ou 4 plans.
- L'accroche et le script sont en darija marocaine, en alphabet arabe.
- N'affirme rien sur le produit que le propriétaire n'a pas dit.`,
  answerFormat: `Another AI (Gemini) will generate each shot separately from the same product photo, so each
geminiPrompt must stand on its own.
- hook: the opening line. script: the full voice-over text
- description: one short sentence in simple French, for the shop owner
- geminiPrompt: in English. Describe the scene, light, camera move and ambient sound. Ask to keep the
  product identical to the photo, in vertical 9:16, with no text on screen and no speech
- durationSeconds: 8 at most, and 8 shots at most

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
