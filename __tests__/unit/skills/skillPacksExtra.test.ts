import { SKILL_LIBRARY } from '../../../src/skills/library';
import {
  ACCOUNTANT_PACK_SKILLS, ACCOUNTANT_SKILL_NAMES, B2BOUTREACH_SKILLS, BENAI_SKILLS, BOOKKEEPING_SKILLS, CPA_SKILLS,
  FINANCESKILLS, INVOICEORGANIZER_SKILLS, LEADRESEARCH_SKILLS, OPENACCOUNTANT_SKILLS, PACK_SKILLS,
  PROFILESPIDER_SKILLS, SOCIALCRAWL_SKILLS, TAXFILER_SKILLS, TIDYFLOW_SKILLS,
  B2BOUTREACH_SKILL_NAMES, LEADRESEARCH_SKILL_NAMES,
} from '../../../src/skills/packs';
import { SKILL_CATEGORIES } from '../../../src/skills/skillCategories';
import { skillSlug } from '../../../src/skills/parseSkill';

const extra = {
  socialcrawl: SOCIALCRAWL_SKILLS, benai: BENAI_SKILLS, profilespider: PROFILESPIDER_SKILLS, tidyflow: TIDYFLOW_SKILLS,
  cpa: CPA_SKILLS, bookkeeping: BOOKKEEPING_SKILLS, openaccountant: OPENACCOUNTANT_SKILLS, financeskills: FINANCESKILLS,
  taxfiler: TAXFILER_SKILLS, leadresearch: LEADRESEARCH_SKILLS, b2boutreach: B2BOUTREACH_SKILLS, invoiceorganizer: INVOICEORGANIZER_SKILLS,
};
const names = (list: { name: string }[]) => list.map((s) => s.name);
const has = (list: { name: string; description: string; body: string }[], wanted: string[]) => {
  const text = list.map((s) => `${s.name} ${s.description} ${s.body}`.toLowerCase()).join('\n');
  return wanted.every((word) => text.includes(word.toLowerCase()));
};

describe('extra bundled skill packs', () => {
  it('loads every new pack with valid skills', () => {
    for (const [pack, list] of Object.entries(extra)) {
      expect(list.length).toBeGreaterThan(0);
      for (const skill of list) {
        expect(skill.name).toBe(skillSlug(skill.name));
        expect(skill.description.trim().length).toBeGreaterThan(10);
        expect(skill.body.length).toBeGreaterThan(40);
        expect(typeof skill.userInvocable).toBe('boolean');
        expect(Array.isArray(skill.needs)).toBe(true);
        expect(pack).toBeTruthy();
      }
    }
  });

  it('has the expected skills from each repository', () => {
    expect(names(SOCIALCRAWL_SKILLS)).toEqual(['socialcrawl']);
    expect(has(SOCIALCRAWL_SKILLS, ['SocialCrawl API', 'references/api-overview.md'])).toBe(true);
    expect(BENAI_SKILLS.length).toBeGreaterThanOrEqual(150);
    expect(has(BENAI_SKILLS, ['paid advertising', 'seo'])).toBe(true);
    expect(names(PROFILESPIDER_SKILLS)).toEqual(expect.arrayContaining(['company-research', 'lead-list-analysis', 'account-prioritization']));
    expect(names(TIDYFLOW_SKILLS)).toEqual(expect.arrayContaining(['engagement-letter', 'month-end-close-checklist', 'client-status-update']));
    expect(names(CPA_SKILLS)).toEqual(expect.arrayContaining(['three-way-match', 'audit-workpaper', 'flux-narrative', 'cpa-month-end-close-checklist']));
    expect(names(BOOKKEEPING_SKILLS)).toEqual(expect.arrayContaining(['bookkeeping', 'bank-reconciliation', 'tax-prep', 'receipt-processing']));
    expect(names(OPENACCOUNTANT_SKILLS)).toEqual(expect.arrayContaining(['month-end-close', 'cash-flow-forecast', 'openaccountant-tax-prep']));
    expect(names(FINANCESKILLS)).toEqual(expect.arrayContaining(['revenue-recognition', 'lease-accounting', 'financeskills-debt-payoff']));
    expect(names(TAXFILER_SKILLS)).toEqual(['tax-filer']);
    expect(names(LEADRESEARCH_SKILLS)).toEqual(['leadresearch-lead-research-assistant']);
    expect(names(B2BOUTREACH_SKILLS)).toEqual(['b2b-outreach-suite']);
    expect(names(INVOICEORGANIZER_SKILLS)).toEqual(['invoice-organizer']);
  });

  it('keeps the original reference files with the skills that need them', () => {
    const socialcrawl = SOCIALCRAWL_SKILLS[0];
    expect(socialcrawl.resources?.some((r) => r.name === 'references/index.md')).toBe(true);
    expect(socialcrawl.resources?.length).toBeLessThanOrEqual(25);

    const bookkeeping = BOOKKEEPING_SKILLS.find((s) => s.name === 'bookkeeping')!;
    expect(bookkeeping.resources?.some((r) => r.name === 'jurisdictions/us.md')).toBe(true);

    const taxfiler = TAXFILER_SKILLS[0];
    expect(taxfiler.resources?.some((r) => r.name === 'references/federal/1040.md')).toBe(true);
    expect(taxfiler.resources?.some((r) => r.name === 'templates/intake-questionnaire.md')).toBe(true);

    const b2b = B2BOUTREACH_SKILLS[0];
    expect(b2b.resources?.some((r) => r.name === 'references/cold-email.md')).toBe(true);

    const bank = BOOKKEEPING_SKILLS.find((s) => s.name === 'bank-reconciliation')!;
    expect(bank.resources?.some((r) => r.name.endsWith('.md'))).toBe(true);
  });

  it('uses unique names across all packs and the library', () => {
    const all = names(SKILL_LIBRARY);
    expect(new Set(all).size).toBe(all.length);
    const packNames = names(PACK_SKILLS);
    expect(new Set(packNames).size).toBe(packNames.length);
    for (const list of Object.values(extra)) for (const n of names(list)) expect(all).toContain(n);
  });

  it('puts every bundled skill in one Skills category', () => {
    const grouped = SKILL_CATEGORIES.flatMap((c) => c.names);
    expect(new Set(grouped).size).toBe(grouped.length);
    for (const list of Object.values(extra)) for (const n of names(list)) expect(grouped).toContain(n);
    expect(grouped).toEqual(expect.arrayContaining([...B2BOUTREACH_SKILL_NAMES, ...LEADRESEARCH_SKILL_NAMES]));
  });

  it('exports the accounting and tax skills for the Accountant agent', () => {
    const expected = [
      ...names(CPA_SKILLS), ...names(BOOKKEEPING_SKILLS), ...names(TAXFILER_SKILLS),
      ...names(TIDYFLOW_SKILLS), ...names(OPENACCOUNTANT_SKILLS), ...names(FINANCESKILLS),
    ];
    expect(ACCOUNTANT_SKILL_NAMES).toEqual(expected);
    expect(ACCOUNTANT_PACK_SKILLS).toHaveLength(expected.length);
    for (const wanted of ['three-way-match', 'bookkeeping', 'tax-filer', 'month-end-close', 'revenue-recognition', 'engagement-letter']) {
      expect(ACCOUNTANT_SKILL_NAMES).toContain(wanted);
    }
  });
});
