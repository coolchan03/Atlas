/**
 * Phase 2.1 integrated contract checks: every curated skill and every advertised tool resolves a contract with a
 * stable id, status, remedy and recovery path; all five skill entry points share one saved execution path; tool
 * contract status agrees with the real availability resolver on the Android target.
 */
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { resolveSkillContract, buildSkillContracts } from '../../../src/skills/skillContract';
import { executeSkillFromEntry, useSkillRuns, getSkillRun, type SkillEntryPoint } from '../../../src/skills/skillExecutor';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { listToolContracts, resolveToolContract, validateToolInput } from '../../../src/services/tools/toolContracts';
import { toolUnavailableReason, toolManifest } from '../../../src/platform/toolAvailability';

const STATUSES = ['Ready', 'Setup required', 'Permission required', 'Offline unavailable', 'Limited', 'Unsupported', 'Failed'];
const large = { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const };

beforeEach(() => {
  useSkillRuns.setState({ runs: [] });
});

describe('Phase 2.1 executable contract coverage', () => {
  it('resolves a contract for every curated skill and for every parsed bundled library skill shape', () => {
    expect(SKILL_LIBRARY.length).toBeGreaterThan(5);
    const contracts = buildSkillContracts(SKILL_LIBRARY, { availableTools: [], availablePrograms: [], model: large });
    expect(contracts.length).toBe(SKILL_LIBRARY.length);
    for (const contract of contracts) {
      expect(contract.skillId).toBeTruthy();
      expect(STATUSES).toContain(contract.status);
      expect(contract.executor).toEqual({ kind: 'shared-skill-executor', entry: 'executeSkillContract', instructions: 'activate_skill' });
      expect(contract.outputValidator.length).toBeGreaterThan(20);
      expect(contract.recoveryPath.length).toBeGreaterThan(20);
      expect(contract.inputTypes.length).toBeGreaterThan(0);
      expect(contract.modelRequirement.contextTokens).toBe(8192);
      expect(Object.keys(contract.platformSupport).sort()).toEqual(['android', 'web', 'windows']);
      if (contract.status !== 'Ready') expect(contract.remedy.length).toBeGreaterThan(0);
    }
    // Missing tools change the contract status and give a specific remedy instead of offering the skill as ready.
    const toolSkill = SKILL_LIBRARY.find((skill) => resolveSkillContract(skill, { availableTools: [], availablePrograms: [], model: large }).requiredTools.length > 0)
      ?? { name: 'web-lookup', description: 'Look up sources on the web.', body: 'Use `web_search` to check each source.', userInvocable: true, needs: [], license: 'MIT' };
    const missing = resolveSkillContract(toolSkill, { availableTools: [], availablePrograms: [], model: large });
    const withTools = resolveSkillContract(toolSkill, { availableTools: ['web_search', 'read_url'], availablePrograms: ['python3', 'node', 'curl', 'bash', 'git'], model: large, approvedActions: ['execute', 'network', 'filesystem', 'send'], platform: 'windows', hasMcp: true, secretStates: {} });
    expect(missing.status).not.toBe('Failed');
    expect(missing.remedy.length).toBeGreaterThan(0);
    expect(STATUSES).toContain(withTools.status);
    expect(withTools.requiredTools).toEqual(expect.arrayContaining(missing.requiredTools));
  });

  it('uses one shared execution path from chat, agent mode, direct launch, scheduled tasks and project shortcuts', async () => {
    const skill = { name: 'weekly-summary', description: 'Summarize the week when asked.', body: 'Make a short weekly summary.', userInvocable: true, needs: [], license: 'MIT' };
    const entries: SkillEntryPoint[] = ['chat', 'agent-mode', 'direct-launch', 'scheduled-task', 'project-shortcut'];
    const runs = [];
    for (const [index, entry] of entries.entries()) {
      const run = await executeSkillFromEntry(entry, skill, { request: `Summarize week ${index + 1}`, projectId: 'proj-1' }, {
        runtime: { availableTools: [], availablePrograms: [], model: large },
        execute: async ({ input, run: current }) => ({
          value: { entry: current.entry, request: input.request, step: 1 },
          checkpoint: { request: input.request, savedAt: 'now' }, done: true, detail: 'Summary written.',
        }),
      });
      expect(run.phase).toBe('verified-complete');
      expect(run.entry).toBe(entry);
      expect(run.projectId).toBe('proj-1');
      expect(run.outputs[0].validated).toBe(true);
      expect(run.outputs[0].value).toEqual({ entry, request: `Summarize week ${index + 1}`, step: 1 });
      expect(getSkillRun(run.runId)?.entry).toBe(entry);
      runs.push(run);
    }
    expect(new Set(runs.map((r) => r.runId)).size).toBe(entries.length);
    expect(useSkillRuns.getState().runs).toHaveLength(entries.length);
    // Input and checkpoint are kept the same way for every entry point when input or setup is missing.
    for (const entry of entries) {
      const waiting = await executeSkillFromEntry(entry, skill, { request: '  ' }, { runtime: { model: large } });
      expect(waiting.phase).toBe('waiting-for-input');
      expect(waiting.entry).toBe(entry);
      const paused = await executeSkillFromEntry(entry, { ...skill, requiresSecrets: ['OPENAI_API_KEY'] }, { request: 'Keep this text', entry: undefined }, { runtime: { model: large } });
      expect(paused.phase).toBe('paused');
      expect(paused.input.request).toBe('Keep this text');
    }
  });

  it('covers every advertised tool on all three targets and agrees with the availability resolver', () => {
    for (const target of ['android', 'windows', 'web'] as const) {
      const list = listToolContracts(target, {});
      expect(list).toHaveLength(AVAILABLE_TOOLS.length);
      expect(new Set(list.map((c) => c.id)).size).toBe(AVAILABLE_TOOLS.length);
      for (const contract of list) {
        const tool = AVAILABLE_TOOLS.find((t) => t.id === contract.id)!;
        expect(contract.name).toBe(tool.name);
        expect(contract.description).toBe(tool.description);
        expect(contract.manifestDeclared).toBe(!!toolManifest(contract.id));
        expect(contract.status).toMatch(/^(Ready|Setup required|Permission required|Offline unavailable|Limited|Unsupported|Failed)$/);
        expect(contract.projectScope).toMatch(/^(workspace|chat|local|none)$/);
        expect(contract.recoveryPath.length).toBeGreaterThan(10);
        // Every required input blocks before the tool runs when it is the one left out.
        for (const missing of contract.inputs.filter((i) => i.required)) {
          const input: Record<string, unknown> = {};
          for (const field of contract.inputs.filter((i) => i.required && i.name !== missing.name)) input[field.name] = 'x';
          expect(validateToolInput(contract, input)).toContain(missing.name);
        }
        if (contract.inputs.some((i) => i.required)) expect(validateToolInput(contract, {})).not.toBeNull();
        else expect(validateToolInput(contract, {})).toBeNull();
        if (target === 'android') {
          const reason = toolUnavailableReason(contract.id, 'android', {});
          if (reason === undefined) expect(contract.status).toBe('Ready');
          else expect(contract.status).not.toBe('Ready');
        }
      }
    }
    // Missing permission, offline and missing key show their own status with a remedy.
    const withPermission = (['android', 'windows', 'web'] as const).flatMap((target) => listToolContracts(target, { permissions: { 'screen-control': false } })).filter((c) => c.status === 'Permission required');
    expect(withPermission.length).toBeGreaterThan(0);
    expect(withPermission.every((c) => /screen control|permission|allow/i.test(c.remedy))).toBe(true);
    const offline = listToolContracts('android', { network: false }).filter((c) => c.status === 'Offline unavailable');
    expect(offline.length).toBeGreaterThan(0);
    expect(offline.every((c) => /offline|internet|network/i.test(c.remedy))).toBe(true);
    const keyed = listToolContracts('android', {}).filter((c) => c.status === 'Setup required' && c.apiKeys.length > 0);
    expect(keyed.length).toBeGreaterThan(0);
    expect(keyed.every((c) => c.remedy.length > 0)).toBe(true);
    const windowsOnly = resolveToolContract('run_terminal', 'android', {});
    if (windowsOnly) expect(['Unsupported', 'Setup required']).toContain(windowsOnly.status);
    expect(resolveToolContract('no_such_tool', 'android')).toBeNull();
  });
});
