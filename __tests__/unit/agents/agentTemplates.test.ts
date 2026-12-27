/** Agent templates: Accountant and the other ready-made skilled agents use real skills from the library. */
import { AGENT_TEMPLATES, agentTemplate, templateForm, templateSkillNames } from '../../../src/agents/agentTemplates';
import { SKILL_LIBRARY } from '../../../src/skills/library';

describe('agent templates', () => {
  it('has unique ids and names and every skill exists in the built-in skill library', () => {
    const ids = AGENT_TEMPLATES.map((template) => template.id);
    const names = AGENT_TEMPLATES.map((template) => template.name);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
    const library = new Set(SKILL_LIBRARY.map((skill) => skill.name));
    for (const skill of templateSkillNames()) {
      expect(library.has(skill)).toBe(true);
    }
  });

  it('gives the Accountant the bookkeeping, close and tax skills plus its tools', () => {
    const accountant = agentTemplate('accountant');
    expect(accountant).toBeTruthy();
    expect(accountant!.skills).toEqual(['bank-statement-to-csv', 'expense-categorization', 'monthly-close', 'tax-prep']);
    expect(accountant!.tools).toContain('calculator');
    expect(accountant!.systemPrompt).toMatch(/Never invent amounts/);
    expect(agentTemplate('nope')).toBeUndefined();
  });

  it('fills the form with a template and keeps current tools when the template has none', () => {
    const accountant = agentTemplate('accountant')!;
    const filled = templateForm(accountant, ['web_search']);
    expect(filled.formData.name).toBe('Accountant');
    expect(filled.skills).toEqual(accountant.skills);
    expect(filled.toolsCustom).toBe(true);
    expect(filled.tools).toEqual(accountant.tools);
    const marketer = agentTemplate('growth-marketer')!;
    const other = templateForm(marketer, ['web_search']);
    expect(other.formData.name).toBe('Growth marketer');
    expect(other.toolsCustom).toBe(false);
    expect(other.tools).toEqual(['web_search']);
    expect(other.skills).toContain('copywriting');
  });
});
