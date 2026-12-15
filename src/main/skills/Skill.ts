import type { z } from 'zod';

/** A reusable AI task: a prompt, the shape of the expected answer, and a cleanup step. */
export interface Skill<TSchema extends z.ZodType = z.ZodType, TResult = z.infer<TSchema>> {
  readonly id: string;
  /** Text with {{placeholders}}, filled by renderPrompt. */
  readonly promptTemplate: string;
  readonly outputSchema: TSchema;
  postProcess(output: z.infer<TSchema>): TResult;
}

/** Throws on a missing variable, so a broken prompt is never sent. */
export function renderPrompt(
  skill: Pick<Skill, 'id' | 'promptTemplate'>,
  variables: Readonly<Record<string, string>>,
): string {
  return skill.promptTemplate.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => {
    const value = Object.hasOwn(variables, name) ? variables[name] : undefined;
    if (value === undefined) throw new Error(`Skill "${skill.id}": missing variable "${name}"`);
    return value;
  });
}

/** Finds the JSON object in a pasted answer, ignoring code fences and text around it. */
function extractJson(answer: string): unknown {
  const start = answer.indexOf('{');
  const end = answer.lastIndexOf('}');
  if (start === -1 || end < start) throw new SyntaxError('No JSON object in the answer');
  // Pages may turn the spaces of copied text into non-breaking ones, which JSON rejects.
  return JSON.parse(answer.slice(start, end + 1).replaceAll(' ', ' '));
}

/** Validates an AI's answer, then runs the skill's cleanup. */
export function parseSkillOutput<TSchema extends z.ZodType, TResult>(
  skill: Skill<TSchema, TResult>,
  answer: string,
): TResult {
  return skill.postProcess(skill.outputSchema.parse(extractJson(answer)));
}
