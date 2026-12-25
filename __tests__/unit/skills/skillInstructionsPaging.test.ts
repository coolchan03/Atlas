import { criticalSkillRules, finalSkillStep, skillInstructions, skillPage, skillPages, skillSummary, skillsNote, skillCatalog } from '../../../src/skills/selectSkills';
import type { Skill } from '../../../src/skills/skillsStore';
// The app loads the tool registry at startup, which registers the tool ids that skill analysis reads.
import '../../../src/services/tools/registry';

const base = (over: Partial<Skill> & { name: string; description: string }): Skill => ({
  body: 'Do the thing.', userInvocable: true, needs: [], enabled: true, addedAt: 1, ...over,
});

const longBody = [
  '# Refund policy',
  'Never promise a refund without checking the order date. This rule must always be followed.',
  'You must ask the person to confirm the bank details before sending money.',
  ...Array.from({ length: 40 }, (_, i) => `Background paragraph ${i + 1} about how the team handles routine paperwork.`).join('\n\n').split('\n\n'),
  '## Final check',
  'Required: send the confirmation note after the refund is approved.',
].join('\n\n');

describe('long skill instructions keep critical rules and the final step', () => {
  it('extracts mandatory rules and the final step from a long skill', () => {
    const rules = criticalSkillRules(longBody);
    expect(rules.join(' ')).toContain('Never promise a refund');
    expect(rules.join(' ')).toContain('confirm the bank details');
    expect(finalSkillStep(longBody)).toContain('send the confirmation note');
  });

  it('cuts a long skill to the budget but keeps mandatory rules, the final step and a clear omission note', () => {
    const long = base({ name: 'refund-long', description: 'Handle refunds step by step for customers.', body: longBody });
    const note = skillsNote('/refund-long my parcel arrived damaged', [long], 4096);
    expect(note).toContain('SKILL "refund-long"');
    expect(note).toMatch(/left out to fit the model's memory/);
    expect(note).toContain('MANDATORY RULES');
    expect(note).toContain('Never promise a refund without checking the order date.');
    expect(note).toContain('FINAL STEP');
    expect(note).toContain('send the confirmation note');
    expect(note).toMatch(/page 1 of \d+/);
    expect(note.length).toBeLessThan(1800 + 320);
  });

  it('loads a long skill on demand page by page', () => {
    const long = base({ name: 'refund-long', description: 'Handle refunds step by step for customers.', body: longBody });
    const pages = skillPages(long, 500);
    expect(pages.length).toBeGreaterThan(1);
    expect(skillPage(long, 2, 500)).toContain('page 2 of');
    expect(skillPage(long, 999, 500)).toContain(`page ${pages.length} of ${pages.length}`);
    expect(skillPage(long, 0, 500)).toContain('page 1 of');
  });

  it('builds a structured summary with capability, steps and mandatory rules', () => {
    const long = base({ name: 'refund-long', description: 'Handle refunds step by step for customers.', body: '1. Check the date.\n2. Never pay without approval.\n3. Send the confirmation.' });
    const summary = skillSummary(long);
    expect(summary).toContain('/refund-long:');
    expect(summary).toContain('Capability: instructions only.');
    expect(summary).toContain('Steps (3):');
    expect(summary).toContain('Mandatory rules:');
    expect(summary).toContain('Never pay without approval.');
  });
});

describe('skill prompts label capabilities truthfully', () => {
  it('says when a skill is instructions only', () => {
    const plain = base({ name: 'poet', description: 'Write short poems about any subject.' });
    expect(skillInstructions(plain, 'write a poem', 4096)).toContain('[CAPABILITY: instructions only');
  });

  it('blocks a skill whose required program is missing instead of promising it can run', () => {
    const curl = base({ name: 'weather', description: 'Fetch the forecast for a city.', body: 'Run curl to fetch the forecast.', needs: ['curl'] });
    const text = skillInstructions(curl, 'weather in London', 4096);
    expect(text).toContain('BLOCKED');
    expect(text).toContain('"curl"');
    expect(text).toMatch(/Do not claim this skill ran/);
    const catalog = skillCatalog([curl]);
    expect(catalog).toContain('(blocked:');
  });

  it('lists app tools when the skill uses a tool that exists in this session', () => {
    const web = base({ name: 'fact-check', description: 'Check a claim against current sources.', body: 'Use `web_search` to check the claim.' });
    const text = skillInstructions(web, 'check this claim', 4096);
    expect(text).toContain('instructions plus app tools (web_search)');
  });
});
