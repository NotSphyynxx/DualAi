import { z } from 'zod';
import { EDIT_EXAMPLE, EDIT_GUIDE, editSchema } from '../edit';
import type { Skill } from './Skill';

/** One sentence for the shop owner. "..." is the example in our own message. */
export const noteSchema = z
  .string()
  .trim()
  .max(600)
  .refine((value) => value !== '...');

const outputSchema = z.object({ note: noteSchema, edit: editSchema });

const ANSWER = `Answer in this chat (no file, no artifact) with this JSON only, in one code block. Write strict
JSON, without comments. "note": one short sentence in simple French telling the shop owner what you did.
{
  "note": "...",
  "edit": ${EDIT_EXAMPLE}
}`;

/** Claude as editor and motion designer. */
export const editPlanSkill: Skill<typeof outputSchema> = {
  id: 'edit-plan',
  promptTemplate: `Tu es maintenant le monteur et le motion designer de cette publicité vidéo verticale (9:16).

Produit : {{product}}
Ce que veut le propriétaire : {{description}}
Accroche : {{hook}}
Script : {{script}}

Les clips sont prêts. Pour chacun, une planche d'images est jointe, dans l'ordre, avec les temps :
{{clips}}
Son disponible : {{sound}}

Fais un montage professionnel, comme les meilleures pubs TikTok.
- Attire l'attention dans les 2 premières secondes, puis garde un rythme rapide.
- Choisis les mouvements de caméra d'après ce que montrent les images, pour mettre le produit en valeur.
- Anime les titres : entrée, sortie, mots importants. Varie les effets sans surcharger.
- Les textes sont en darija marocaine, en alphabet arabe, 7 mots maximum, sans emoji.
- Garde les mêmes couleurs et le même style du début à la fin.
- Termine par un appel à commander, bien visible.`,
  answerFormat: `${EDIT_GUIDE}\n\n${ANSWER}`,
  outputSchema,
  postProcess: (output) => output,
};

/** The user, or Claude itself, wants something changed. */
export const reviseSkill: Skill<typeof outputSchema> = {
  id: 'revise',
  promptTemplate: `Le propriétaire a regardé la vidéo de « {{product}} ». Il demande :
{{request}}

Clips : 
{{clips}}
Son disponible : {{sound}}
Montage actuel :
{{edit}}

Applique sa demande, et garde le reste du montage tel quel.`,
  answerFormat: `${EDIT_GUIDE}\n\nGive the complete edit, not only what changed.\n${ANSWER}`,
  outputSchema,
  postProcess: (output) => output,
};

const checkSchema = z
  .object({ note: noteSchema, ok: z.boolean(), edit: editSchema.nullish() })
  .refine(({ ok, edit }) => ok || edit, 'When "ok" is false, "edit" must hold the corrected edit');

/** Claude watches what was rendered from its edit, and corrects it once. */
export const checkSkill: Skill<typeof checkSchema> = {
  id: 'check',
  promptTemplate: `Voici des images de la vidéo finale de « {{product}} », rendue à partir de ton montage, avec les temps.

Regarde-les comme un monteur exigeant :
- les textes sont-ils lisibles, bien placés, sans cacher le produit ni sortir de l'écran ?
- le produit est-il bien cadré à chaque moment ?
- le rythme, les couleurs et l'appel à commander sont-ils bons ?

Ton montage :
{{edit}}

S'il y a un vrai défaut, corrige le montage. Sinon, valide-le.`,
  answerFormat: `${EDIT_GUIDE}

Answer in this chat (no file, no artifact) with strict JSON only, in one code block.
"note": one short sentence in simple French for the shop owner.
If the video is good: { "note": "...", "ok": true }
If not: { "note": "...", "ok": false, "edit": { the complete corrected edit, in the same format as yours above } }`,
  outputSchema: checkSchema,
  postProcess: (output) => output,
};
