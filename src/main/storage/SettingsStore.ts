import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { TemplateSettings } from '../../shared/ipc';
import {
  MAX_TEMPLATE_LENGTH,
  TEMPLATE_IDS,
  checkTemplate,
  type TemplateId,
  type Templates,
} from '../../shared/templates';
import { adPlanSkill } from '../skills/adPlan';
import { CLIP_TEMPLATE } from '../skills/clipPrompt';
import { editPlanSkill } from '../skills/editPlan';

const DEFAULTS: Templates = {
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

const fileSchema = z.object({ templates: templatesSchema.partial() });

export class SettingsStore {
  constructor(private readonly file: string) {}

  async getTemplates(): Promise<TemplateSettings> {
    return { templates: { ...DEFAULTS, ...(await this.read()) }, defaults: DEFAULTS };
  }

  /** Stores only what differs from the defaults, so untouched ones improve with app updates. */
  async saveTemplates(templates: Templates): Promise<TemplateSettings> {
    const changed = TEMPLATE_IDS.filter((id) => templates[id] !== DEFAULTS[id]);
    const data = { templates: Object.fromEntries(changed.map((id) => [id, templates[id]])) };
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(data, null, 2), 'utf8');
    return this.getTemplates();
  }

  private async read(): Promise<Partial<Templates>> {
    try {
      const { templates } = fileSchema.parse(JSON.parse(await readFile(this.file, 'utf8')));
      return Object.fromEntries(Object.entries(templates).filter(([, text]) => text !== undefined));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn('Ignoring unreadable settings:', error);
      }
      return {};
    }
  }
}
