import { describe, expect, it } from 'vitest';
import { parseSkillOutput, renderPrompt } from '../../src/main/skills/Skill';
import { productHooksSkill } from '../../src/main/skills/productHooks';

describe('renderPrompt', () => {
  it('fills every placeholder, literally', () => {
    const prompt = renderPrompt(productHooksSkill, { product: 'Sac $& cuir', audience: 'Casa' });
    expect(prompt).toContain('Product: Sac $& cuir');
    expect(prompt).not.toContain('{{');
  });

  it('refuses a missing variable', () => {
    expect(() => renderPrompt(productHooksSkill, { product: 'Sac' })).toThrow('"audience"');
  });
});

describe('parseSkillOutput', () => {
  it('validates, trims and removes duplicates', () => {
    expect(parseSkillOutput(productHooksSkill, '{"hooks":[" a ","a","b"]}')).toEqual(['a', 'b']);
  });

  it.each(['{"hooks":[]}', '{"hooks":[1]}', 'not json'])('rejects %s', (answer) => {
    expect(() => parseSkillOutput(productHooksSkill, answer)).toThrow();
  });
});
