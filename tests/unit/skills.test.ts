import { describe, expect, it } from 'vitest';
import { fillTemplate, parseSkillOutput, renderPrompt } from '../../src/main/skills/Skill';
import { adPlanSkill } from '../../src/main/skills/adPlan';
import { editPlanSkill } from '../../src/main/skills/editPlan';

const shot = { durationSeconds: 6, description: 'Le sac', geminiPrompt: 'A bag' };
const plan = { hook: 'شوف', script: 'نص', shots: [shot, shot] };
const cut = { shot: 2, start: 0, end: 2, motion: 'zoom-in', transition: 'fade', caption: ' سلام ' };

describe('prompts', () => {
  it('fills every placeholder, literally', () => {
    const variables = { product: 'Sac $& cuir', description: '{{x}}' };
    const prompt = renderPrompt(adPlanSkill, adPlanSkill.promptTemplate, variables);
    expect(prompt).toContain('Produit : Sac $& cuir');
    expect(prompt).toContain('Ce que veut le propriétaire : {{x}}');
  });

  it('always adds the answer format, even to a custom template', () => {
    const prompt = renderPrompt(adPlanSkill, 'Sois drôle : {{product}}', { product: 'Sac' });
    expect(prompt).toMatch(/^Sois drôle : Sac\n/);
    expect(prompt).toContain('"geminiPrompt"');
  });

  it('refuses a missing variable', () => {
    expect(() => fillTemplate('{{product}} {{price}}', { product: 'Sac' })).toThrow('"price"');
  });
});

describe('ad plan', () => {
  it('numbers the shots', () => {
    const { shots } = parseSkillOutput(adPlanSkill, JSON.stringify(plan));
    expect(shots.map(({ id }) => id)).toEqual(['shot-1', 'shot-2']);
  });

  it.each([
    [
      'a code block with text around it',
      (json: string) => `Voici :\n\`\`\`json\n${json}\n\`\`\`\nOK`,
    ],
    ['non-breaking spaces', (json: string) => json.replaceAll('\n', '\n ')],
  ])('accepts %s', (_name, wrap) => {
    const answer = wrap(JSON.stringify(plan, null, 1));
    expect(parseSkillOutput(adPlanSkill, answer).hook).toBe('شوف');
  });

  it.each(['', 'no json', '{"hook": "a"', JSON.stringify({ ...plan, shots: [] })])(
    'rejects %j',
    (answer) => {
      expect(() => parseSkillOutput(adPlanSkill, answer)).toThrow();
    },
  );
});

describe('edit plan', () => {
  const parse = (...cuts: object[]) => parseSkillOutput(editPlanSkill, JSON.stringify({ cuts }));

  it('points cuts at shots and trims captions', () => {
    expect(parse(cut)).toEqual([
      {
        shotId: 'shot-2',
        start: 0,
        end: 2,
        motion: 'zoom-in',
        transition: 'fade',
        caption: 'سلام',
      },
    ]);
  });

  it('falls back on unknown effects but not on broken timing', () => {
    expect(parse({ ...cut, motion: 'spin', transition: 'star' })).toMatchObject([
      { motion: 'none', transition: 'cut' },
    ]);
    expect(() => parse({ ...cut, start: 3 })).toThrow();
  });
});
