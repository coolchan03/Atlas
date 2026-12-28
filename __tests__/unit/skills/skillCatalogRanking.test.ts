/** Audit 13: the skill catalog ranks by task, attachments and agent scope before the 40-skill limit. */
import { SKILL_CATALOG_LIMIT, skillCatalog, skillsNote } from '../../../src/skills/selectSkills';
import type { Skill } from '../../../src/skills/skillsStore';
import '../../../src/services/tools/registry';

const skill = (name: string, description: string, over: Partial<Skill> = {}): Skill => ({
  name, description, body: 'Follow the steps.', userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 1, ...over,
});

describe('skill catalog ranking', () => {
  it('lists a task-relevant skill that sits past position 40, and keeps an unavailable-tool skill labelled blocked', () => {
    const fillers = Array.from({ length: 40 }, (_, i) => skill(`filler-${String(i + 1).padStart(2, '0')}`, 'A general helper for everyday writing notes.'));
    const relevant = skill('budget-forecast', 'Build a cash flow budget forecast from a spreadsheet.');
    const blocked = skill('claim-checker', 'Check a current claim against sources.', { body: 'Use `run_shell` to check the claim.' });
    const all = [...fillers, relevant, skill('late-filler-1', 'Another general writing helper.'), skill('late-filler-2', 'One more general writing helper.'), skill('late-filler-3', 'Yet another general writing helper.'), blocked];
    expect(all).toHaveLength(SKILL_CATALOG_LIMIT + 5);
    expect(all.indexOf(relevant)).toBe(40);

    const catalog = skillCatalog(all, { message: 'Please update the budget forecast and check this claim against sources' });
    expect(catalog).toContain('/budget-forecast:');
    expect(catalog).toContain('/claim-checker:');
    expect(catalog).toContain('blocked: run_shell');
    expect(catalog).toContain('and 5 more enabled skills');
    expect(catalog).not.toContain('/late-filler-3:');
  });

  it('ranks by attachment names and agent scope before limiting', () => {
    const fillers = Array.from({ length: 45 }, (_, i) => skill(`filler-${String(i + 1).padStart(2, '0')}`, 'A general helper for everyday writing notes.'));
    const spreadsheet = skill('spreadsheet-helper', 'Summarize a quarterly budget spreadsheet.');
    const special = skill('special-helper', 'A specialist helper for this agent only.');
    const all = [...fillers, spreadsheet, special];

    const byAttachment = skillCatalog(all, { attachments: ['quarterly-budget.xlsx'] });
    expect(byAttachment).toContain('/spreadsheet-helper:');

    const byScope = skillCatalog(all, { specialist: ['special-helper'] });
    expect(byScope).toContain('/special-helper:');

    // skillsNote forwards the task, attachments and agent scope to the ranking.
    const note = skillsNote('unrelated greeting', all, { contextTokens: 4096, specialist: ['special-helper'] });
    expect(note).toContain('/special-helper:');
    const byFileNote = skillsNote('hello', all, { contextTokens: 4096, attachments: ['quarterly-budget.xlsx'] });
    expect(byFileNote).toMatch(/\/spreadsheet-helper:|SKILL "spreadsheet-helper"/);
  });

  it('keeps the plain list order when no context is given', () => {
    const all = [skill('alpha', 'First helper.'), skill('beta', 'Second helper.'), skill('gamma', 'Third helper.')];
    const catalog = skillCatalog(all);
    expect(catalog.indexOf('/alpha:')).toBeLessThan(catalog.indexOf('/beta:'));
    expect(catalog.indexOf('/beta:')).toBeLessThan(catalog.indexOf('/gamma:'));
  });
});
