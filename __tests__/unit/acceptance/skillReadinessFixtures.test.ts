/** Audit 09: skill readiness supplies harmless fixtures by capability and fails closed on a broken one. */
import { runSkillReadinessCheck } from '../../../src/acceptance/probes';
import type { ParsedSkill } from '../../../src/skills/parseSkill';
import type { SkillRuntime } from '../../../src/skills/skillCapabilities';
import '../../../src/services/tools/registry';

const skill = (over: Partial<ParsedSkill> & { name: string }): ParsedSkill => ({
  description: 'A harmless test skill.', body: 'Follow the steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});

const FIT_MODEL = { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const };
const windowsRuntime = (over: Partial<SkillRuntime> = {}): SkillRuntime => ({
  availableTools: [], availablePrograms: ['node'], hasMcp: false, platform: 'windows', approvedActions: ['execute'], model: FIT_MODEL, ...over,
});

describe('skill readiness fixtures by capability', () => {
  it('passes a valid tool skill by running the registered calculator fixture', async () => {
    const executeTool = jest.fn(async () => ({ ok: true, type: 'string', value: '2 + 2 = 4' }));
    const receipt = await runSkillReadinessCheck({
      skill: skill({ name: 'calc-helper', body: 'Use `calculator` to add the numbers.' }),
      runtime: windowsRuntime({ availableTools: ['calculator'], availablePrograms: [] }),
      executeTool,
    });
    expect(executeTool).toHaveBeenCalledWith({ toolId: 'calculator', args: { expression: '2 + 2' }, signal: undefined });
    expect(receipt).toMatchObject({ status: 'pass', resultType: 'string', evidence: { executed: true } });
    expect(receipt.action).toBe('Evaluate 2 + 2 (skill tool calculator)');
    expect(receipt.postcondition.passed).toBe(true);
  });

  it('fails a broken tool skill for the correct reason and never passes', async () => {
    const wrongValue = await runSkillReadinessCheck({
      skill: skill({ name: 'calc-helper', body: 'Use `calculator` to add the numbers.' }),
      runtime: windowsRuntime({ availableTools: ['calculator'], availablePrograms: [] }),
      executeTool: async () => ({ ok: true, type: 'string', value: '2 + 2 = 5' }),
    });
    expect(wrongValue.status).toBe('fail');
    expect(wrongValue.postcondition.detail).toMatch(/does not end with = 4/);

    const wrongType = await runSkillReadinessCheck({
      skill: skill({ name: 'calc-helper', body: 'Use `calculator` to add the numbers.' }),
      runtime: windowsRuntime({ availableTools: ['calculator'], availablePrograms: [] }),
      executeTool: async () => ({ ok: true, type: 'number', value: 4 }),
    });
    expect(wrongType.status).toBe('fail');
    expect(wrongType.error).toMatch(/Expected result type string, got number/);

    const thrown = await runSkillReadinessCheck({
      skill: skill({ name: 'calc-helper', body: 'Use `calculator` to add the numbers.' }),
      runtime: windowsRuntime({ availableTools: ['calculator'], availablePrograms: [] }),
      executeTool: async () => { throw new Error('calculator backend failed'); },
    });
    expect(thrown.status).toBe('fail');
    expect(thrown.error).toBe('calculator backend failed');

    const reported = await runSkillReadinessCheck({
      skill: skill({ name: 'calc-helper', body: 'Use `calculator` to add the numbers.' }),
      runtime: windowsRuntime({ availableTools: ['calculator'], availablePrograms: [] }),
      executeTool: async () => ({ ok: false, type: 'string', error: 'blocked by approval' }),
    });
    expect(reported.status).toBe('fail');
    expect(reported.error).toBe('blocked by approval');
  });

  it('blocks a ready skill whose tool has no registered harmless fixture, and a skill whose tool is unavailable', async () => {
    const unregistered = await runSkillReadinessCheck({
      skill: skill({ name: 'claim-checker', description: 'Check a claim with web search.', body: 'Use `web_search` to check the claim.' }),
      runtime: windowsRuntime({ availableTools: ['web_search'], availablePrograms: [] }),
    });
    expect(unregistered.status).toBe('blocked');
    expect(unregistered.evidence.executed).toBe(false);
    expect(unregistered.error).toMatch(/No harmless representative action is registered for tool web_search/);

    const unavailable = await runSkillReadinessCheck({
      skill: skill({ name: 'claim-checker', description: 'Check a claim with web search.', body: 'Use `web_search` to check the claim.' }),
      runtime: windowsRuntime({ availableTools: [], availablePrograms: [] }),
    });
    expect(unavailable.status).toBe('blocked');
    expect(unavailable.error).toMatch(/tool web_search/);
    expect(unavailable.postcondition.passed).toBe(false);
  });

  it('passes a valid program skill with a harmless version check and fails a broken one', async () => {
    const programSkill = skill({ name: 'node-runner', description: 'Run a node script to check a report.', body: 'Run node report.js and show the output.', needs: ['node'] });
    const executeProgram = jest.fn(async () => ({ ok: true, type: 'string', value: 'Exit code 0.\nv22.0.0' }));
    const passed = await runSkillReadinessCheck({ skill: programSkill, runtime: windowsRuntime(), executeProgram });
    expect(executeProgram).toHaveBeenCalledWith({ program: 'node', command: 'node --version', signal: undefined });
    expect(passed).toMatchObject({ status: 'pass', resultType: 'string', evidence: { executed: true } });
    expect(passed.action).toBe('Run node --version');

    const failedExit = await runSkillReadinessCheck({
      skill: programSkill, runtime: windowsRuntime(),
      executeProgram: async () => ({ ok: true, type: 'string', value: 'Exit code 1.\nnode: not found' }),
    });
    expect(failedExit.status).toBe('fail');
    expect(failedExit.postcondition.detail).toMatch(/exited with code 1/);

    const noVersion = await runSkillReadinessCheck({
      skill: programSkill, runtime: windowsRuntime(),
      executeProgram: async () => ({ ok: true, type: 'string', value: 'Exit code 0.\n' }),
    });
    expect(noVersion.status).toBe('fail');
    expect(noVersion.postcondition.detail).toMatch(/printed no version number/);

    const missing = await runSkillReadinessCheck({
      skill: programSkill, runtime: windowsRuntime({ availablePrograms: [] }),
      executeProgram: async () => ({ ok: true, type: 'string', value: 'Exit code 0.\nv22.0.0' }),
    });
    expect(missing.status).toBe('blocked');
    expect(missing.error).toMatch(/program node/);
  });

  it('checks a connected MCP skill with a read-only tool list and reports missing tools', async () => {
    const mcpSkill = skill({
      name: 'crm-reader', description: 'Read records from the connected CRM server.', body: 'Use the CRM connection to read the records.',
      mcpRequirements: [{ server: 'crm', tool: 'records_list' }],
    });
    const runtime = windowsRuntime({
      availableTools: [], availablePrograms: [],
      mcpConnections: { crm: { connected: true, tools: { records_list: { requiredParams: [] } } } },
    });
    const executeMcp = jest.fn(async () => ({ ok: true, type: 'mcp-tool-list', value: ['records_list', 'records_get'] }));
    const passed = await runSkillReadinessCheck({ skill: mcpSkill, runtime, executeMcp });
    expect(executeMcp).toHaveBeenCalledWith({ server: 'crm', tool: 'records_list', signal: undefined });
    expect(passed.status).toBe('pass');
    expect(passed.postcondition.detail).toMatch(/records_list/);

    const missingTool = await runSkillReadinessCheck({
      skill: mcpSkill, runtime,
      executeMcp: async () => ({ ok: true, type: 'mcp-tool-list', value: ['records_get'] }),
    });
    expect(missingTool.status).toBe('fail');
    expect(missingTool.postcondition.detail).toMatch(/did not list required tool\(s\): records_list/);
  });

  it('keeps a text recipe not applicable and a script skill blocked, never pass', async () => {
    const recipe = await runSkillReadinessCheck({ skill: skill({ name: 'recipe', body: 'Write a short poem.' }) });
    expect(recipe.status).toBe('not-applicable');
    expect(recipe.evidence.executed).toBe(false);

    const scripted = await runSkillReadinessCheck({ skill: skill({ name: 'scripted', body: 'Run scripts/fetch.py.' }) });
    expect(scripted.status).toBe('blocked');
    expect(scripted.error).toMatch(/script/i);
  });
});
