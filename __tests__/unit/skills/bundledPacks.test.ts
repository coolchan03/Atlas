import { SKILL_LIBRARY } from '../../../src/skills/library';
import { SKILL_CATEGORIES, categoryOf } from '../../../src/skills/skillCategories';
import {
  EASEL_SKILLS, LEAD_FINDER_SKILLS, PACK_SKILLS, SELLBIRD_SKILLS, SOCIAL_SKILLS,
  SELLBIRD_RESOURCES,
} from '../../../src/skills/packs';
import { skillSlug } from '../../../src/skills/parseSkill';

describe('bundled full skill packs', () => {
  it('copies every skill from the four open libraries', () => {
    expect(LEAD_FINDER_SKILLS).toHaveLength(1);
    expect(SOCIAL_SKILLS).toHaveLength(106);
    expect(SELLBIRD_SKILLS).toHaveLength(22);
    expect(EASEL_SKILLS).toHaveLength(119);
    expect(PACK_SKILLS).toHaveLength(248);
    expect(SELLBIRD_RESOURCES).toHaveLength(22);
  });

  it('keeps unique valid names that each sit in exactly one Skills category', () => {
    const names = SKILL_LIBRARY.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(skillSlug(n)).toBe(n);
    const grouped = SKILL_CATEGORIES.flatMap((c) => c.names);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...names].sort());
    expect(categoryOf('lead-finder').id).toBe('channel');
    expect(categoryOf('brand-profile').id).toBe('channel');
    expect(categoryOf('audience-research').id).toBe('social');
    expect(categoryOf('sellbird-lead-qualification').id).toBe('sellbird');
    expect(categoryOf('easel-copywriting').id).toBe('easel');
  });

  it('keeps the full original instructions and reference files', () => {
    const lead = SKILL_LIBRARY.find((s) => s.name === 'lead-finder')!;
    expect(lead.body).toContain('Use Apify actors');
    expect(lead.body).toContain('Part 1: Learn who they sell to');
    expect(lead.resources?.some((r) => r.name === 'lead-finder-skill.md' && r.text.includes('Lead Finder'))).toBe(true);

    const brand = SKILL_LIBRARY.find((s) => s.name === 'brand-profile')!;
    expect(brand.body.length).toBeGreaterThan(2000);
    expect(brand.description).toMatch(/brand/i);

    const audience = SKILL_LIBRARY.find((s) => s.name === 'audience-research')!;
    expect(audience.resources?.some((r) => r.name === 'references/voice-of-customer.md')).toBe(true);

    const bant = SKILL_LIBRARY.find((s) => s.name === 'sellbird-lead-qualification')!;
    expect(bant.body).toContain('BANT Framework');
    expect(bant.description).toMatch(/Sellbird/);
    const scout = SKILL_LIBRARY.find((s) => s.name === 'sellbird-prompt-scout')!;
    expect(scout.body).toContain("Sellbird's prospect scoring engine");

    const copy = SKILL_LIBRARY.find((s) => s.name === 'easel-copywriting')!;
    expect(copy.body).toContain('营销文案写作');
    expect(copy.resources?.some((r) => r.name.startsWith('shared/'))).toBe(true);
    const toolkit = SKILL_LIBRARY.find((s) => s.name === 'easel-shared-toolkit')!;
    expect(toolkit.resources?.length).toBeGreaterThan(50);
    expect(toolkit.resources?.some((r) => r.name === 'shared/scripts/image_ops.py')).toBe(true);
  });

  it('gives the built-in sales-outreach skill every Sellbird playbook and prompt as references', () => {
    const outreach = SKILL_LIBRARY.find((s) => s.name === 'sales-outreach')!;
    expect(outreach.resources?.map((r) => r.name)).toContain('sellbird/skills/objection_handling.md');
    expect(outreach.resources?.map((r) => r.name)).toContain('sellbird/prompts/scout.md');
    expect(outreach.resources?.find((r) => r.name === 'sellbird/skills/sales_methodology.md')?.text.length).toBeGreaterThan(100);
  });
});
