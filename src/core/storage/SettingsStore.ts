import { z } from 'zod';
import { adPlanSkill } from '../skills/adPlan';
import { CLIP_TEMPLATE } from '../skills/clipPrompt';
import { editPlanSkill } from '../skills/editPlan';
import {
  MAX_TEMPLATE_LENGTH,
  TEMPLATE_IDS,
  checkTemplate,
  type TemplateId,
  type Templates,
} from '../templates';

const KEY = 'templates';

export const DEFAULT_TEMPLATES: Templates = {
  plan: adPlanSkill.promptTemplate,
  clip: CLIP_TEMPLATE,
  edit: editPlanSkill.promptTemplate,
};

const template = (id: TemplateId) =>
  z
    .string()
    .trim()
    .max(MAX_TEMPLATE_LENGTH)
    .refine((text) => {
      const { missing, unknown } = checkTemplate(id, text);
      return missing.length === 0 && unknown.length === 0;
    }, 'Wrong variables');

export const templatesSchema = z.strictObject({
  plan: template('plan'),
  clip: template('clip'),
  edit: template('edit'),
}) satisfies z.ZodType<Templates>;

export class SettingsStore {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'>) {}

  getTemplates(): Templates {
    const saved = this.storage.getItem(KEY);
    if (!saved) return DEFAULT_TEMPLATES;
    try {
      const changed = templatesSchema.partial().parse(JSON.parse(saved));
      return { ...DEFAULT_TEMPLATES, ...(changed as Partial<Templates>) };
    } catch (error) {
      console.warn('Ignoring unreadable settings:', error);
      return DEFAULT_TEMPLATES;
    }
  }

  /** Stores only what differs from the defaults, so untouched ones improve with updates. */
  saveTemplates(templates: Templates): Templates {
    const valid = templatesSchema.parse(templates);
    const changed = TEMPLATE_IDS.filter((id) => valid[id] !== DEFAULT_TEMPLATES[id]);
    this.storage.setItem(
      KEY,
      JSON.stringify(Object.fromEntries(changed.map((id) => [id, valid[id]]))),
    );
    return this.getTemplates();
  }
}
