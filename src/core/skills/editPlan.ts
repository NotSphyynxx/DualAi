import { z } from 'zod';
import { MOTIONS, TRANSITIONS, type Cut } from '../types';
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
          // "..." is the example in our own message, which the user may copy by mistake.
          caption: z
            .string()
            .trim()
            .max(200)
            .refine((value) => value !== '...')
            .default(''),
        })
        .refine((cut) => cut.end - cut.start >= 0.2, 'A cut must last at least 0.2 s'),
    )
    .min(1)
    .max(40),
});

/** Claude as editor: cuts, camera motion, transitions and captions. The app renders them. */
export const editPlanSkill: Skill<typeof outputSchema, Cut[]> = {
  id: 'edit-plan',
  promptTemplate: `Tu es maintenant le monteur de cette publicité vidéo verticale (9:16).

Produit : {{product}}
Ce que veut le propriétaire : {{description}}
Accroche : {{hook}}
Script : {{script}}

Les clips sont prêts. Une image du milieu de chaque clip est jointe, dans l'ordre :
{{clips}}

Prépare le montage.
- Attire l'attention dans les 2 premières secondes, puis garde un rythme rapide.
- Les sous-titres sont en darija marocaine, en alphabet arabe, 7 mots maximum, sans emoji.
- Termine par un appel à commander.`,
  answerFormat: `My app will render the edit exactly as you write it.
- A clip can be used several times. start and end are seconds inside that clip, within its length
- motion: ${MOTIONS.join(' | ')}
- transition (how the cut begins): ${TRANSITIONS.join(' | ')}
- caption: text on screen during the cut, or "" for none

Answer with this JSON only, in a code block:
{
  "cuts": [
    { "shot": 1, "start": 0, "end": 2.5, "motion": "zoom-in", "transition": "cut", "caption": "..." }
  ]
}`,
  outputSchema,
  postProcess: ({ cuts }) => cuts.map(({ shot, ...cut }) => ({ ...cut, shotId: `shot-${shot}` })),
};
