/** Audit 12: curated names do not mask pack versions; qualified pack ids resolve both ways. */
import {
  catalogEntry, catalogSkills, bundledPackGroups, bundledPackSummary, findCatalogSkill, isBundledPackSkill,
  packInfoForSkill, packSkillId, parsePackSkillId,
} from '../../../src/skills/catalog';
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { calledSkill, pickSkill, skillSuggestions } from '../../../src/skills/selectSkills';
import type { Skill } from '../../../src/skills/skillsStore';

const COLLIDING: Array<{ packId: string; name: string; title: string; curatedSource: string }> = [
  { packId: 'bookkeeping', name: 'bank-reconciliation', title: 'Bookkeeping', curatedSource: 'Atlantis built-in skill library' },
  { packId: 'bookkeeping', name: 'expense-categorization', title: 'Bookkeeping', curatedSource: 'Atlantis built-in skill library' },
  { packId: 'bookkeeping', name: 'monthly-close', title: 'Bookkeeping', curatedSource: 'Atlantis built-in skill library' },
  { packId: 'bookkeeping', name: 'tax-prep', title: 'Bookkeeping', curatedSource: 'Atlantis built-in skill library' },
  { packId: 'lead-finder', name: 'lead-finder', title: 'Lead Finder', curatedSource: 'Atlantis built-in skill library' },
];

describe('qualified skill ids keep pack versions reachable', () => {
  it('parses pack-qualified ids and rejects unknown packs', () => {
    expect(packSkillId('bookkeeping', 'bank-reconciliation')).toBe('bookkeeping/bank-reconciliation');
    expect(parsePackSkillId('bookkeeping/bank-reconciliation')).toEqual({ packId: 'bookkeeping', name: 'bank-reconciliation' });
    expect(parsePackSkillId('bookkeeping:bank-reconciliation')).toEqual({ packId: 'bookkeeping', name: 'bank-reconciliation' });
    expect(parsePackSkillId('not-a-pack/lead-finder')).toBeNull();
    expect(parsePackSkillId('lead-finder')).toBeNull();
  });

  it('keeps every curated lookup and makes each colliding pack version available under its pack id', () => {
    const summary = bundledPackSummary();
    expect(summary).toEqual({ packs: 15, total: 590, available: 590, hidden: 0 });
    for (const item of COLLIDING) {
      const curated = findCatalogSkill(item.name);
      expect(curated?.source).toBe(item.curatedSource);
      expect(catalogEntry(item.name)?.curated).toBe(true);

      const qualified = packSkillId(item.packId, item.name);
      const packSkill = findCatalogSkill(qualified);
      expect(packSkill).toBeDefined();
      expect(packSkill?.name).toBe(qualified);
      expect(packSkill?.body).not.toBe(curated?.body);
      expect(catalogEntry(qualified)).toMatchObject({ id: qualified, curated: false, pack: { id: item.packId, title: item.title } });
      expect(findCatalogSkill(packSkillId(item.packId, item.name).replace('/', ':'))?.name).toBe(qualified);
      expect(packInfoForSkill(packSkill!)).toMatchObject({ id: item.packId, title: item.title });
      expect(isBundledPackSkill(packSkill!)).toBe(true);
    }
  });

  it('accepts a qualified id for a pack skill without a name clash and keeps its plain name', () => {
    const plain = findCatalogSkill('break-even-calc');
    const qualified = findCatalogSkill('openaccountant/break-even-calc');
    expect(qualified).toBe(plain);
    expect(catalogEntry('openaccountant/break-even-calc')?.pack?.id).toBe('openaccountant');
    expect(catalogEntry('openaccountant/break-even-calc')?.id).toBe('break-even-calc');
    expect(findCatalogSkill('openaccountant/not-a-skill')).toBeUndefined();
  });

  it('lists all 590 pack skills once and exposes colliding pack versions in their pack group', () => {
    const all = catalogSkills();
    expect(all).toHaveLength(SKILL_LIBRARY.length + 590);
    expect(new Set(all.map((skill) => skill.name)).size).toBe(all.length);
    for (const item of COLLIDING) expect(all.map((skill) => skill.name)).toContain(packSkillId(item.packId, item.name));

    const groups = bundledPackGroups();
    expect(groups.flatMap((group) => group.skills)).toHaveLength(590);
    const bookkeeping = groups.find((group) => group.id === 'bookkeeping')!;
    expect(bookkeeping.hidden).toBe(0);
    expect(bookkeeping.skills).toHaveLength(14);
    expect(bookkeeping.skills.map((s) => s.name)).toEqual(expect.arrayContaining([
      'bookkeeping/bank-reconciliation', 'bookkeeping/expense-categorization', 'bookkeeping/monthly-close', 'bookkeeping/tax-prep',
    ]));
    const lead = groups.find((group) => group.id === 'lead-finder')!;
    expect(lead.skills.map((s) => s.name)).toEqual(['lead-finder/lead-finder']);
  });

  it('keeps the slash aliases and calls a qualified pack skill by name', () => {
    const plain = { name: 'plain-helper', description: 'Help with plain tasks.', body: 'Do it.', userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 1 } as Skill;
    const bank = { name: 'bank-statement-to-csv', description: 'Turn a bank statement into a CSV.', body: 'Do it.', userInvocable: true, needs: [], license: 'MIT', enabled: true, addedAt: 2 } as Skill;
    expect(calledSkill('/convert bank statements to csv', [bank, plain])?.name).toBe('bank-statement-to-csv');
    const pack = findCatalogSkill('lead-finder/lead-finder')!;
    const packSkill = { ...pack, enabled: true, addedAt: 3 } as Skill;
    expect(calledSkill('/lead-finder/lead-finder find clients', [plain, packSkill])?.name).toBe('lead-finder/lead-finder');
    expect(pickSkill('/lead-finder/lead-finder find clients', [plain, packSkill])?.name).toBe('lead-finder/lead-finder');
    expect(skillSuggestions('/lead-finder/', [plain, packSkill]).map((s) => s.name)).toEqual(['lead-finder/lead-finder']);
    expect(skillSuggestions('/', [packSkill]).map((s) => s.name)).toEqual(['lead-finder/lead-finder']);
  });
});
