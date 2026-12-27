/** The built-in Skills library is curated instruction guidance, not a mirror of third-party pack files. */
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { SKILL_CATEGORIES, categoryOf } from '../../../src/skills/skillCategories';

describe('built-in Skills library', () => {
  it('keeps the accounting, business and coding guidance used by agents and project kinds', () => {
    const names = SKILL_LIBRARY.map((s) => s.name);
    for (const needed of ['bank-statement-to-csv', 'bank-reconciliation', 'expense-categorization', 'monthly-close', 'tax-prep',
      'lead-finder', 'sales-outreach', 'debug-code', 'review', 'test', 'git-playbook', 'contract-reader']) {
      expect(names).toContain(needed);
    }
    expect(categoryOf('sales-outreach').id).toBe('business');
    expect(categoryOf('tax-prep').id).toBe('jobs');
    expect(SKILL_CATEGORIES.flatMap((c) => c.names)).toEqual(expect.arrayContaining(['sales-outreach', 'lead-finder', 'tax-prep']));
  });

  it('has no API-only, script-backed or third-party service category', () => {
    const ids = SKILL_CATEGORIES.map((c) => c.id);
    for (const old of ['channel', 'social', 'sellbird', 'easel', 'accountant', 'cpa', 'openaccountant', 'tidyflow', 'profilespider', 'socialcrawl', 'benai']) {
      expect(ids).not.toContain(old);
    }
    const texts = SKILL_LIBRARY.map((s) => `${s.description}\n${s.body}`).join('\n');
    expect(texts).not.toMatch(/API key|api_key|Sellbird|SocialCrawl|scripts\/fetch\.py/i);
  });
});
