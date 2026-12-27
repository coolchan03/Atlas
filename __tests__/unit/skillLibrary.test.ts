import { SKILL_LIBRARY } from '../../src/skills/library';
import { SKILL_CATEGORIES } from '../../src/skills/skillCategories';
import { parseSkill, skillSlug } from '../../src/skills/parseSkill';
import { pickSkill, skillBudgetChars } from '../../src/skills/selectSkills';
import { skillActivationCheck } from '../../src/skills/skillGate';
import type { Skill } from '../../src/skills/skillsStore';

const asSkills = (): Skill[] => SKILL_LIBRARY.map((s) => ({ ...s, enabled: true, addedAt: 0 }));
const NEW = ['simplified-technical-english', 'basic-english', 'plain-legal-language', 'special-english-voa', 'procedure-controlled-language',
  'first-principles', 'steelman-redteam', 'socratic-method', 'morphological-analysis', 'phenomenological-description',
  'pseudocode-to-prose', 'historical-era-voice', 'zero-adjective', 'grounded-answers'];

describe('skill library', () => {
  it('has unique names that are valid commands', () => {
    const names = SKILL_LIBRARY.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(skillSlug(n)).toBe(n);
  });
  it('includes all thirteen controlled-language, reasoning and style skills', () => {
    for (const n of NEW) expect(SKILL_LIBRARY.map((s) => s.name)).toContain(n);
  });
  it('round-trips through the SKILL.md parser', () => {
    for (const s of SKILL_LIBRARY) {
      const p = parseSkill(`---\nname: ${s.name}\ndescription: ${s.description}\n---\n${s.body}`);
      expect(p.name).toBe(s.name);
      expect(p.body).toBe(s.body);
    }
  });
  it('keeps every built-in skill as original text guidance under the small-phone budget', () => {
    const budget = skillBudgetChars(4096);
    for (const s of SKILL_LIBRARY) {
      expect(s.license).toBe('MIT');
      expect(s.source).toBe('Atlantis built-in skill library');
      expect(s.requiresSecrets).toBeUndefined();
      expect(s.keyUrl).toBeUndefined();
      // Only the built-in photo style guide is a kept reference file; no third-party pack files travel with a skill.
      for (const resource of s.resources ?? []) expect(resource.name).toBe('photo-styles.md');
      expect(s.body.length).toBeLessThan(budget);
    }
  });
  it('never offers third-party API, script or integration packs as skills', () => {
    const names = new Set(SKILL_LIBRARY.map((s) => s.name));
    for (const removed of ['brand-profile', 'easel-content-workflow', 'socialcrawl', 'b2b-outreach-suite', 'invoice-organizer', 'bookkeeping', 'audit-workpaper']) {
      expect(names.has(removed)).toBe(false);
    }
    for (const s of SKILL_LIBRARY) {
      expect(s.body).not.toMatch(/scripts\/[\w./-]+\.(py|sh|js|ts)\b/i);
      expect(s.body).not.toMatch(/Sellbird|SocialCrawl|Easel/i);
      expect(skillActivationCheck(s, { availableTools: [], availablePrograms: [] }).allowed).toBe(true);
    }
  });
  it('puts every built-in skill in exactly one group and keeps the groups in step with the library', () => {
    const grouped = SKILL_CATEGORIES.flatMap((c) => c.names);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual(SKILL_LIBRARY.map((s) => s.name).sort());
  });
  it('can be called by name', () => {
    expect(pickSkill('/socratic-method help me with fractions', asSkills())?.name).toBe('socratic-method');
    expect(pickSkill('/zero-adjective rewrite this', asSkills())?.name).toBe('zero-adjective');
  });
});
