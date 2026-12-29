import {
  BUNDLED_PACKS, bundledPackById, bundledPackGroups, bundledPackSummary, catalogEntry, catalogSkills, findCatalogSkill,
  isBundledPackSkill, isPackCatalogLoaded, packInfoForSkill, packTitleForLoadedSkill,
} from '../../../src/skills/catalog';
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { skillActivationCheck } from '../../../src/skills/skillGate';

describe('shared skill catalog (curated + bundled packs)', () => {
  it('does not load the pack data for a curated lookup', () => {
    expect(isPackCatalogLoaded()).toBe(false);
    expect(findCatalogSkill('lead-finder')?.source).toBe('Atlantis built-in skill library');
    expect(isPackCatalogLoaded()).toBe(false);
    expect(BUNDLED_PACKS).toHaveLength(14);
    expect(bundledPackById('bookkeeping')?.title).toBe('Bookkeeping');
  });

  it('loads the packs once, keeps curated names and keeps every pack skill reachable', () => {
    const summary = bundledPackSummary();
    expect(summary).toEqual({ packs: 14, total: 589, available: 589, hidden: 0 });
    expect(isPackCatalogLoaded()).toBe(true);

    // Curated names win an unqualified lookup; the pack versions stay reachable through qualified ids.
    expect(findCatalogSkill('lead-finder')?.source).toBe('Atlantis built-in skill library');
    expect(findCatalogSkill('bank-reconciliation')?.source).toBe('Atlantis built-in skill library');
    expect(findCatalogSkill('bookkeeping/bank-reconciliation')).toMatchObject({ name: 'bookkeeping/bank-reconciliation' });
    expect(catalogEntry('bookkeeping/bank-reconciliation')?.pack?.title).toBe('Bookkeeping');

    const packSkill = findCatalogSkill('break-even-calc');
    expect(packSkill).toBeDefined();
    expect(catalogEntry('break-even-calc')?.pack?.title).toBe('OpenAccountant');
    expect(packSkill?.license).toBe('MIT');
    expect(packSkill?.source).toMatch(/openaccountant\/skills/);
    expect(packTitleForLoadedSkill('break-even-calc')).toBe('OpenAccountant');

    const all = catalogSkills();
    expect(all).toHaveLength(SKILL_LIBRARY.length + 589);
    expect(new Set(all.map((s) => s.name)).size).toBe(all.length);

    const groups = bundledPackGroups();
    expect(groups).toHaveLength(14);
    expect(groups.flatMap((g) => g.skills)).toHaveLength(589);
    const bookkeeping = groups.find((g) => g.id === 'bookkeeping');
    expect(bookkeeping).toMatchObject({ hidden: 0, total: 14 });
    expect(bookkeeping?.skills).toHaveLength(14);
    expect(bookkeeping?.skills.map((s) => s.name)).not.toContain('bank-reconciliation');
    expect(bookkeeping?.skills.map((s) => s.name)).toContain('bookkeeping/bank-reconciliation');
  });

  it('identifies installed pack skills without loading the pack text, and keeps byte-identical curated names curated', () => {
    expect(isBundledPackSkill({ name: 'lead-finder', source: 'alexgodlewski/ai-skills' })).toBe(false);
    expect(isBundledPackSkill({ name: 'break-even-calc', source: 'openaccountant/skills (business/break-even-calc/SKILL.md)' })).toBe(true);
    expect(isBundledPackSkill({ name: 'break-even-calc', source: 'openaccountant/skills' })).toBe(true);
    expect(packInfoForSkill({ name: 'break-even-calc', source: 'openaccountant/skills' })?.id).toBe('openaccountant');
    expect(packInfoForSkill({ name: 'summarize', source: 'Atlantis built-in skill library' })).toBeUndefined();
  });

  it('keeps a pack skill that needs missing programs or scripts switched off', () => {
    const blocked = findCatalogSkill('socialcrawl');
    expect(blocked).toBeDefined();
    const gate = skillActivationCheck(blocked!);
    expect(gate.allowed).toBe(false);
    expect(gate.missing.join(' ')).toMatch(/program|script/);
  });
});
