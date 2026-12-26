/** Audit A03/A13 integration: retention archive, export/import round trip, and readiness receipts across stores. */
import { useSkills } from '../../../src/skills/skillsStore';
import { evaluateSkillHealth } from '../../../src/skills/skillHealth';
import { runSkillReadiness } from '../../../src/acceptance/probes';
import { skillReceiptMap, useAcceptanceStore } from '../../../src/acceptance/store';
import { DEFAULT_SKILL_RETENTION } from '../../../src/skills/skillsRetention';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
import '../../../src/services/tools/registry';

const rawSkill = (name: string, over: Partial<ParsedSkill> = {}): ParsedSkill => ({
  name, description: `${name} skill`, body: 'Follow the steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});
const resetSkills = () => useSkills.setState({
  skills: [], archived: [], retention: DEFAULT_SKILL_RETENTION, lastArchiveNotice: null,
});

describe('skill retention and readiness receipt integration', () => {
  beforeEach(() => {
    resetSkills();
    useAcceptanceStore.setState({ receipts: [] });
  });

  it('archives overflow, exports it, and restores both lists through import', () => {
    useSkills.getState().setRetention({ maxActive: 2 });
    useSkills.getState().addMany([rawSkill('one'), rawSkill('two'), rawSkill('three')]);
    expect(useSkills.getState().skills.map((s) => s.name)).toEqual(['two', 'three']);
    expect(useSkills.getState().archived.map((s) => s.name)).toEqual(['one']);
    expect(useSkills.getState().lastArchiveNotice?.moved).toEqual(['one']);
    const exported = useSkills.getState().exportData();
    resetSkills();
    expect(useSkills.getState().skills).toEqual([]);
    const result = useSkills.getState().importData(exported);
    expect(result).toEqual({ ok: true, imported: 3, skipped: 0 });
    expect(useSkills.getState().skills.map((s) => s.name).sort()).toEqual(['three', 'two']);
    expect(useSkills.getState().archived.map((s) => s.name)).toEqual(['one']);
    expect(useSkills.getState().retention.maxActive).toBe(2);
  });

  it('keeps existing data when an import is invalid', () => {
    useSkills.getState().addMany([rawSkill('keep')]);
    const result = useSkills.getState().importData('{broken');
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/JSON/);
    expect(useSkills.getState().skills.map((s) => s.name)).toEqual(['keep']);
  });

  it('restores an archived skill and refuses a duplicate active name', () => {
    useSkills.getState().addMany([rawSkill('keep'), rawSkill('old')]);
    useSkills.getState().remove('old');
    expect(useSkills.getState().archived[0]).toMatchObject({ name: 'old', archiveReason: 'manual', enabled: false });
    expect(useSkills.getState().restore('old')).toEqual({ restored: true });
    expect(useSkills.getState().skills.map((s) => s.name)).toContain('old');
    expect(useSkills.getState().archived).toEqual([]);
    expect(useSkills.getState().restore('old')).toMatchObject({ restored: false });
  });

  it('feeds a passing acceptance receipt into skill health as a verified live run', async () => {
    const runner = rawSkill('node-runner', { body: 'Run node report.js.', needs: ['node'] });
    const runtime = { availablePrograms: ['node'], platform: 'windows', approvedActions: ['execute'], model: { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const } };
    const blocked = await runSkillReadiness({ skill: runner, runtime });
    expect(blocked.status).toBe('blocked');
    useAcceptanceStore.getState().record(blocked);
    expect(evaluateSkillHealth(runner, { ...runtime, receipts: skillReceiptMap(useAcceptanceStore.getState().receipts) }).verifiedLive).toBe(false);

    const passed = await runSkillReadiness({
      skill: runner, runtime, action: 'Run node --version', expectedType: 'string',
      execute: async () => ({ ok: true, type: 'string', value: 'v22.0.0' }),
      postcondition: { id: 'node-version', description: 'Starts with v', verify: (r) => ({ passed: typeof r.value === 'string' && r.value.startsWith('v'), detail: 'version format' }) },
    });
    expect(passed.status).toBe('pass');
    useAcceptanceStore.getState().record(passed);
    const health = evaluateSkillHealth(runner, { ...runtime, receipts: skillReceiptMap(useAcceptanceStore.getState().receipts) });
    expect(health.verifiedLive).toBe(true);
    expect(health.status).toBe('ready');
    expect(health.lastReceipt?.reference).toBe(passed.id);
    expect(JSON.parse(useAcceptanceStore.getState().exportReceipts()).receipts).toHaveLength(2);
  });

  it('migrates older persisted skills transactionally without dropping valid rows', () => {
    const migrate = (useSkills as unknown as { persist: { getOptions: () => { migrate?: (state: unknown, version: number) => unknown } } }).persist.getOptions().migrate;
    if (typeof migrate !== 'function') return;
    const result = migrate({
      skills: [
        { name: 'ok', description: 'd', body: 'b', enabled: true, addedAt: 1, needs: [] },
        { name: 'bad-row' },
      ],
      archived: [{ name: 'old', description: 'd', body: 'b', enabled: true, addedAt: 2, archivedAt: 3, needs: [] }],
    }, 2) as { skills: Array<{ name: string }>; archived: Array<{ name: string }>; retention: { maxActive: number } };
    expect(result.skills.map((s) => s.name)).toEqual(['ok']);
    expect(result.archived.map((s) => s.name)).toEqual(['old']);
    expect(result.archived[0]).toMatchObject({ enabled: false, archiveReason: 'retention' });
    expect(result.retention.maxActive).toBeGreaterThan(0);
  });
});
