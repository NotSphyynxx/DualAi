import { describe, expect, it } from 'vitest';
import { fillTemplate, parseSkillOutput, renderPrompt } from '../../src/core/skills/Skill';
import { adPlanSkill } from '../../src/core/skills/adPlan';
import { clipReviewSkill, repromptSkill } from '../../src/core/skills/clipReview';
import { checkSkill, editPlanSkill, reviseSkill } from '../../src/core/skills/editPlan';

const shot = { durationSeconds: 6, description: 'Le sac', geminiPrompt: 'A bag' };
const plan = { hook: 'شوف', script: 'نص', shots: [shot, shot] };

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

it('never takes the example in our own message for an answer', () => {
  for (const { answerFormat } of [adPlanSkill, editPlanSkill, reviseSkill, checkSkill]) {
    expect(answerFormat).toContain('"..."');
  }
  expect(() => parseSkillOutput(adPlanSkill, adPlanSkill.answerFormat)).toThrow();
  expect(() => parseSkillOutput(editPlanSkill, editPlanSkill.answerFormat)).toThrow();
  expect(() => parseSkillOutput(clipReviewSkill, clipReviewSkill.answerFormat)).toThrow();
  expect(() => parseSkillOutput(repromptSkill, repromptSkill.answerFormat)).toThrow();
});

it('asks for a new prompt with a refused clip, and for an edit with a refused video', () => {
  const review = (clip: object) =>
    parseSkillOutput(clipReviewSkill, JSON.stringify({ note: 'ok', clips: [clip] }));
  expect(() => review({ shot: 1, ok: false })).toThrow();
  expect(review({ shot: 1, ok: true }).clips).toHaveLength(1);
  expect(() => parseSkillOutput(checkSkill, '{"note":"Non","ok":false}')).toThrow();
});
