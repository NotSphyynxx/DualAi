/**
 * Rules for the prompt templates users can edit in the settings.
 * Shared so the UI and the main process agree; keep it free of imports.
 */
export const TEMPLATE_IDS = ['plan', 'clip', 'edit'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];
export type Templates = Record<TemplateId, string>;

export const MAX_TEMPLATE_LENGTH = 10_000;

export const TEMPLATE_VARIABLES: Record<
  TemplateId,
  { required: readonly string[]; optional: readonly string[] }
> = {
  plan: { required: ['product', 'description'], optional: [] },
  clip: { required: ['prompt'], optional: ['product', 'description'] },
  edit: { required: ['clips'], optional: ['product', 'description', 'hook', 'script'] },
};

/** Variables that must be added, and ones the app doesn't know. Both empty means valid. */
export function checkTemplate(
  id: TemplateId,
  template: string,
): { missing: string[]; unknown: string[] } {
  const { required, optional } = TEMPLATE_VARIABLES[id];
  const used = new Set([...template.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1] ?? ''));
  return {
    missing: required.filter((name) => !used.has(name)),
    unknown: [...used].filter((name) => !required.includes(name) && !optional.includes(name)),
  };
}
