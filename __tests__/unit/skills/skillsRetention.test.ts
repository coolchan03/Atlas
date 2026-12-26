/** Audit A13: overflow is archived, never silently dropped; export/import and migrations keep data. */
import {
  DEFAULT_SKILL_RETENTION, enforceSkillRetention, normalizeRetention, parseSkillsExport, restoreArchivedSkill,
  serializeSkillsExport, type ArchivedSkill, type SkillRecord,
} from '../../../src/skills/skillsRetention';

const skill = (name: string, over: Partial<SkillRecord> = {}): SkillRecord => ({
  name, description: `${name} skill`, body: 'Do the steps.', userInvocable: true, needs: [], license: 'MIT',
  enabled: true, addedAt: 1, ...over,
});

describe('skill retention helpers', () => {
  it('archives the oldest overflow and keeps every skill', () => {
    const skills = [skill('a', { addedAt: 1 }), skill('b', { addedAt: 2 }), skill('c', { addedAt: 3 })];
    const out = enforceSkillRetention({ skills, archived: [], retention: { maxActive: 2, autoArchive: true }, now: 99 });
    expect(out.active.map((s) => s.name)).toEqual(['b', 'c']);
    expect(out.archived).toHaveLength(1);
    expect(out.archived[0]).toMatchObject({ name: 'a', enabled: false, archivedAt: 99, archiveReason: 'retention' });
    expect(out.moved).toEqual(['a']);
  });

  it('does not change a list within the limit and clamps bad retention values', () => {
    const skills = [skill('a'), skill('b')];
    const out = enforceSkillRetention({ skills, archived: [], retention: { maxActive: 5, autoArchive: true } });
    expect(out.active).toEqual(skills);
    expect(out.archived).toEqual([]);
    expect(out.moved).toEqual([]);
    expect(normalizeRetention({ maxActive: 0 })).toEqual({ maxActive: 1, autoArchive: true });
    expect(normalizeRetention({ maxActive: 999999 })).toEqual({ maxActive: 5000, autoArchive: true });
    expect(normalizeRetention('bad')).toEqual(DEFAULT_SKILL_RETENTION);
  });

  it('restores only when the active list has room and refuses duplicates', () => {
    const archived: ArchivedSkill[] = [{ ...skill('old', { enabled: false }), archivedAt: 5, archiveReason: 'manual' }];
    const full = restoreArchivedSkill({ skills: [skill('a'), skill('b')], archived, retention: { maxActive: 2, autoArchive: true }, name: 'old' });
    expect(full.restored).toBe(false);
    expect(full.reason).toMatch(/full/);
    const ok = restoreArchivedSkill({ skills: [skill('a')], archived, retention: { maxActive: 2, autoArchive: true }, name: 'old' });
    expect(ok.restored).toBe(true);
    expect(ok.active.map((s) => s.name)).toEqual(['a', 'old']);
    expect(ok.archived).toEqual([]);
    const missing = restoreArchivedSkill({ skills: [], archived, retention: { maxActive: 2, autoArchive: true }, name: 'nope' });
    expect(missing.restored).toBe(false);
  });

  it('round-trips active and archived skills and skips bad rows transactionally', () => {
    const skills = [skill('keep', { addedAt: 10 })];
    const archived: ArchivedSkill[] = [{ ...skill('old', { enabled: false }), archivedAt: 20, archiveReason: 'retention' }];
    const raw = serializeSkillsExport({ skills, archived, retention: { maxActive: 10, autoArchive: true } });
    const parsed = JSON.parse(raw);
    expect(parsed).toMatchObject({ schema: 'atlas-skills-export', version: 1 });
    // Add a malformed row: it is skipped, healthy rows are imported.
    parsed.skills.push({ name: 'broken' }, null);
    const out = parseSkillsExport(JSON.stringify(parsed), { skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION });
    expect(out.imported).toBe(2);
    expect(out.skipped).toBe(2);
    expect(out.skills.map((s) => s.name)).toEqual(['keep']);
    expect(out.archived.map((s) => s.name)).toEqual(['old']);
    expect(out.archived[0]).toMatchObject({ enabled: false, archiveReason: 'retention' });
    expect(() => parseSkillsExport('not-json', { skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION })).toThrow(/JSON/);
    expect(() => parseSkillsExport('{"schema":"other"}', { skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION })).toThrow(/Atlantis skills export/);
  });

  it('archives overflow during import instead of dropping it', () => {
    const raw = serializeSkillsExport({
      skills: [skill('a'), skill('b'), skill('c')], archived: [], retention: { maxActive: 2, autoArchive: true },
    });
    const out = parseSkillsExport(raw, { skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION });
    expect(out.skills.map((s) => s.name)).toEqual(['b', 'c']);
    expect(out.archived.map((s) => s.name)).toEqual(['a']);
    expect(out.imported).toBe(3);
  });
});
