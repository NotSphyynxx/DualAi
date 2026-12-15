import { z } from 'zod';
import type { Skill } from './Skill';
import { noteSchema } from './editPlan';

const prompt = z
  .string()
  .trim()
  .min(1)
  .max(5000)
  .refine((value) => value !== '...');

const reviewSchema = z.object({
  note: noteSchema,
  clips: z
    .array(
      z
        .object({ shot: z.int().positive(), ok: z.boolean(), prompt: prompt.nullish().catch(null) })
        .refine(({ ok, prompt: text }) => ok || text, 'A refused clip needs a new "prompt"'),
    )
    .max(8),
});

/** Claude as director again: checks what Gemini filmed, and has the bad clips filmed once more. */
export const clipReviewSkill: Skill<typeof reviewSchema> = {
  id: 'clip-review',
  promptTemplate: `Gemini a filmé les clips de « {{product}} ». Une planche d'images par clip est jointe, dans l'ordre,
avec les temps, puis les photos du produit.

Ce que chaque clip devait montrer :
{{clips}}

Compare chaque clip aux photos et à la demande. Refuse un clip seulement s'il a un vrai défaut :
produit déformé ou différent, objet impossible, texte illisible, scène hors sujet.`,
  answerFormat: `For each refused clip, write a new "prompt" in English for Gemini that fixes the problem. It must stand
on its own: scene, light, camera move, sound, product identical to the photo, vertical 9:16, no text.

Answer in this chat (no file, no artifact) with strict JSON only, in one code block.
"note": one short sentence in simple French telling the shop owner what you decided.
{
  "note": "...",
  "clips": [{ "shot": 1, "ok": true }, { "shot": 2, "ok": false, "prompt": "..." }]
}`,
  outputSchema: reviewSchema,
  postProcess: (output) => output,
};

const repromptSchema = z.object({ note: noteSchema, prompt: prompt.nullable() });

/** Gemini answered without a video: Claude reads why, and writes a message that can work. */
export const repromptSkill: Skill<typeof repromptSchema> = {
  id: 'reprompt',
  promptTemplate: `Gemini n'a pas fait de vidéo pour un plan de « {{product}} ».

Le message envoyé :
{{prompt}}

Sa réponse :
{{reply}}`,
  answerFormat: `If another wording can work, write a new message for Gemini in English, with the same idea.
If the account has reached a limit or can't make videos, no wording will help: "prompt" is null.

Answer in this chat (no file, no artifact) with strict JSON only, in one code block.
"note": one short sentence in simple French telling the shop owner what is happening.
{ "note": "...", "prompt": "..." }`,
  outputSchema: repromptSchema,
  postProcess: (output) => output,
};
