import { CRAFT_SKILLS } from '../../src/skills/craftSkills';
import { SKILL_LIBRARY } from '../../src/skills/library';
import { categoryOf, SKILL_CATEGORIES } from '../../src/skills/skillCategories';
import { skillBudgetChars } from '../../src/skills/selectSkills';

describe('craft skills', () => {
  it('are all in the library, each in one of the new groups, and none is orphaned', () => {
    const names = CRAFT_SKILLS.map((s) => s.name);
    expect(names.length).toBeGreaterThanOrEqual(45);
    for (const n of names) { expect(SKILL_LIBRARY.map((s) => s.name)).toContain(n); expect(['web', 'marketing', 'code', 'research', 'memory']).toContain(categoryOf(n).id); }
    for (const id of ['web', 'marketing', 'code', 'research', 'memory']) for (const n of SKILL_CATEGORIES.find((c) => c.id === id)!.names) expect(names).toContain(n);
  });
  it('fit a small phone model, say when to use them, and avoid hype punctuation', () => {
    for (const s of CRAFT_SKILLS) {
      expect(s.body.length).toBeLessThan(skillBudgetChars(4096));
      expect(s.description.length).toBeGreaterThan(30);
      expect(`${s.description}${s.body}`).not.toMatch(/—|\bleverage\b|\brobust\b|\bseamless/i);
    }
  });
  it('never let the model invent facts: marketing and research skills carry the rule', () => {
    const need = (names: string[], re: RegExp) => { for (const n of names) expect(CRAFT_SKILLS.find((s) => s.name === n)!.body).toMatch(re); };
    need(['website-single-page', 'landing-copy-sections', 'positioning-statement', 'ad-copy-variants', 'social-post-pack', 'seo-page-audit'], /Never invent statistics/);
    need(['literature-search-plan', 'research-question-sharpener', 'paper-section-writer', 'journal-fit-check'], /Never invent papers/);
    need(['seo-page-audit', 'keyword-topic-plan'], /no .*(rankings|search-volume|data)|cannot see rankings|no search-volume/i);
  });
});
