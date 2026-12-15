import { z } from 'zod';
import { MOTIONS, TRANSITIONS, type Cut } from '../../shared/ipc';
import type { Skill } from './Skill';

const outputSchema = z.object({
  cuts: z
    .array(
      z
        .object({
          shot: z.int().positive(),
          start: z.number().min(0),
          end: z.number().positive(),
          // An unknown effect is not worth asking the user to start over.
          motion: z.enum(MOTIONS).catch('none'),
          transition: z.enum(TRANSITIONS).catch('cut'),
          caption: z.string().trim().max(200).default(''),
        })
        .refine((cut) => cut.end - cut.start >= 0.2, 'A cut must last at least 0.2 s'),
    )
    .min(1)
    .max(40),
});

/** Claude as editor: cuts, camera motion, transitions and captions. The app renders them. */
export const editPlanSkill: Skill<typeof outputSchema, Cut[]> = {
  id: 'edit-plan',
  promptTemplate: `You are now the editor of this vertical (9:16) video ad.

Product: {{product}}
What the owner wants: {{description}}
Hook: {{hook}}
Script: {{script}}

The clips are ready. A still from the middle of each one is attached, in order:
{{clips}}

Write the edit plan. My app will render it exactly as you write it.

Rules:
- Grab attention in the first 2 seconds, then keep a fast rhythm
- A clip can be used several times. start and end are seconds inside that clip, within its length
- motion: ${MOTIONS.join(' | ')}
- transition (how the cut begins): ${TRANSITIONS.join(' | ')}
- caption: Moroccan Darija in Arabic script, 7 words at most, no emoji, or "" for none. The captions
  in order tell the script. Finish with a call to action

Answer with this JSON only, in a code block:
{
  "cuts": [
    { "shot": 1, "start": 0, "end": 2.5, "motion": "zoom-in", "transition": "cut", "caption": "..." }
  ]
}`,
  outputSchema,
  postProcess: ({ cuts }) => cuts.map(({ shot, ...cut }) => ({ ...cut, shotId: `shot-${shot}` })),
};
