import type { ParsedSkill } from '../../../src/skills/parseSkill';
import { resolveSkillContract, buildSkillContracts } from '../../../src/skills/skillContract';
import { executeSkillContract, getSkillRun, useSkillRuns, type SkillStepExecutor } from '../../../src/skills/skillExecutor';
import '../../../src/services/tools/registry';

const skill = (over: Partial<ParsedSkill> & { name: string }): ParsedSkill => ({
  description: 'Run the workflow when asked.', body: 'Follow these steps.', userInvocable: true, needs: [], license: 'MIT', ...over,
});

const large = { parameterBillions: 7, contextTokens: 8192, tier: 'medium' as const };

beforeEach(() => {
  useSkillRuns.setState({ runs: [] });
});

describe('skill executable contracts', () => {
  it('gives every skill an exact contract: inputs, tools, permissions, scope, network, model, executor, validator, recovery and status', () => {
    const ready = skill({ name: 'plain-steps', body: 'Explain the plan in short steps.' });
    const contract = resolveSkillContract(ready, { availableTools: [], availablePrograms: [], model: large }, { projectId: 'p1' });
    expect(contract.skillId).toBe('plain-steps');
    expect(contract.status).toBe('Limited');
    expect(contract.executor).toEqual({ kind: 'shared-skill-executor', entry: 'executeSkillContract', instructions: 'activate_skill' });
    expect(contract.inputTypes).toEqual(expect.arrayContaining(['text-request', 'selected-files', 'project-context']));
    expect(contract.projectScope).toBe('selected-project');
    expect(contract.platformSupport.android).toBe('supported');
    expect(contract.outputValidator).toMatch(/non-empty/);
    expect(contract.recoveryPath).toBeTruthy();
    expect(contract.remedy).toMatch(/instruction-only/);
    expect(contract.modelRequirement.contextTokens).toBe(8192);
    expect(contract.missing).toEqual([]);
    expect(contract.health.status).toBe('recipe-only');
  });

  it('maps setup, permission, offline, unsupported and failed states to one of the seven contract statuses', () => {
    const keyed = skill({ name: 'openai-helper', requiresSecrets: ['OPENAI_API_KEY'], body: 'Draft a reply.' });
    const setup = resolveSkillContract(keyed, { model: large });
    expect(setup.status).toBe('Setup required');
    expect(setup.remedy.length).toBeGreaterThan(0);
    expect(setup.recoveryPath).toMatch(/Keep the input/);

    const nodeSkill = skill({ name: 'node-report', needs: ['node'], body: 'Run node to build the report.' });
    const needsSetup = resolveSkillContract(nodeSkill, { availablePrograms: [], platform: 'windows', model: large });
    expect(needsSetup.status).toBe('Setup required');
    const needsApproval = resolveSkillContract(nodeSkill, { availablePrograms: ['node'], platform: 'windows', model: large });
    expect(needsApproval.status).toBe('Permission required');
    expect(needsApproval.permissions).toContain('execute');
    const ready = resolveSkillContract(nodeSkill, { availablePrograms: ['node'], platform: 'windows', model: large, approvedActions: ['execute'] });
    expect(['Ready', 'Limited']).toContain(ready.status);

    const web = skill({ name: 'web-lookup', body: 'Search the web with `web_search` for sources.' });
    const offline = resolveSkillContract(web, { availableTools: ['web_search'], model: large }, { offline: true });
    expect(offline.status).toBe('Offline unavailable');
    expect(offline.network).toBe('required');
    expect(offline.platformSupport.android).toBe('limited');

    const androidOnly = skill({ name: 'android-only', platforms: ['android'], body: 'Use the phone.' });
    expect(resolveSkillContract(androidOnly, { model: large }).platformSupport.windows).toBe('unsupported');

    const failed = resolveSkillContract(web, {
      availableTools: ['web_search'], model: large,
      receipts: { 'web-lookup': { status: 'fail', at: '2026-12-27T00:00:00Z', detail: 'The site refused the request.' } } as never,
    });
    expect(failed.status).toBe('Failed');
    expect(failed.remedy).toMatch(/last run failed|site refused/i);

    const list = buildSkillContracts([skill({ name: 'plain-steps', body: 'Explain the plan in short steps.' }), keyed], { availableTools: [], model: large });
    expect(list.map((c) => c.skillId)).toEqual(['plain-steps', 'openai-helper']);
    expect(new Set(list.map((c) => c.status)).size).toBe(2);
  });

  it('maps a runtime platform mismatch to Unsupported and reads permissions from the same runtime', () => {
    const winOnly = skill({ name: 'win-helper', platforms: ['windows'], body: 'Explain the plan.' });
    const wrongPlatform = resolveSkillContract(winOnly, { platform: 'android', model: large });
    expect(wrongPlatform.status).toBe('Unsupported');
    expect(wrongPlatform.remedy).toMatch(/windows|this build/i);
    expect(resolveSkillContract(winOnly, { platform: 'windows', model: large }).status).not.toBe('Unsupported');

    const nodeOnly = skill({ name: 'node-helper', needs: ['node'], body: 'Run node to build the report.' });
    expect(resolveSkillContract(nodeOnly, { platform: 'android', availablePrograms: [], model: large }).status).toBe('Unsupported');

    const webTool = skill({ name: 'web-tool', body: 'Use `web_search` to check the claim.' });
    const webContract = resolveSkillContract(webTool, { availableTools: ['web_search'], model: large });
    expect(webContract.permissions).toContain('network');
  });
});

describe('shared skill execution path', () => {
  it('validates input, keeps the typed request through waiting-for-input, and does not call the executor', async () => {
    const s = skill({ name: 'draft-helper', body: 'Write a short draft.' });
    const executor = jest.fn(async () => ({ value: 'never', done: true }));
    const invalid = await executeSkillContract(s, { request: '   ' }, { runtime: { model: large }, execute: executor });
    expect(invalid.phase).toBe('waiting-for-input');
    expect(invalid.remedy).toMatch(/Type what you want/);
    expect(executor).not.toHaveBeenCalled();
    expect(getSkillRun(invalid.runId)).toBeTruthy();
    const noFile = await executeSkillContract(s, { request: 'Summarize this', files: [{ name: '', text: '' }] }, { execute: executor });
    expect(noFile.phase).toBe('waiting-for-input');
    expect(executor).not.toHaveBeenCalled();
    const wait = await executeSkillContract(s, { request: 'Draft a note' }, {
      runtime: { model: large },
      execute: async () => ({ waitingForInput: true, detail: 'Choose a tone.' }),
    });
    expect(wait.phase).toBe('waiting-for-input');
    expect(wait.input.request).toBe('Draft a note');
    expect(wait.remedy).toBe('Choose a tone.');
  });

  it('pauses on a missing prerequisite and keeps the request and checkpoint so setup does not erase input', async () => {
    const s = skill({ name: 'openai-helper', requiresSecrets: ['OPENAI_API_KEY'], body: 'Draft a reply.' });
    const executor = jest.fn(async () => ({ value: 'done', done: true }));
    const paused = await executeSkillContract(s, { request: 'Write the reply', projectId: 'p2' }, { runtime: { model: large }, execute: executor });
    expect(paused.phase).toBe('paused');
    expect(paused.remedy).toMatch(/API key|OPENAI_API_KEY/i);
    expect(paused.input.request).toBe('Write the reply');
    expect(paused.projectId).toBe('p2');
    expect(executor).not.toHaveBeenCalled();
    expect(getSkillRun(paused.runId)).toMatchObject({ phase: 'paused', input: { request: 'Write the reply' } });
  });

  it('persists run id, step, checkpoint and validated outputs, and validates real results', async () => {
    const s = skill({ name: 'two-step', body: 'Step one then step two.' });
    const executor: SkillStepExecutor = async ({ step, run, checkpoint }) => {
      if (step === 1) return { value: { outline: ['a', 'b'] }, checkpoint: { outline: ['a', 'b'] }, detail: 'Outline drafted.' };
      expect(checkpoint).toMatchObject({ outline: ['a', 'b'] });
      return { value: { text: `Draft for ${run.input.request}` }, done: true, detail: 'Draft written.' };
    };
    const run = await executeSkillContract(s, { request: 'Explain tides', projectId: 'p9' }, { runtime: { model: large }, execute: executor });
    expect(run.phase).toBe('verified-complete');
    expect(run.runId).toMatch(/^skill-/);
    expect(run.step).toBe(2);
    expect(run.checkpoint).toMatchObject({ outline: ['a', 'b'], lastStep: 2 });
    expect(run.outputs.map((o) => o.validated)).toEqual([true, true]);
    expect(run.outputs[1].value).toEqual({ text: 'Draft for Explain tides' });
    expect(run.attempts).toBe(2);
    expect(getSkillRun(run.runId)?.phase).toBe('verified-complete');
    const defaultRecipe = await executeSkillContract(skill({ name: 'recipe', body: 'Recipe text here.' }), { request: 'Use recipe' }, { runtime: { model: large } });
    expect(defaultRecipe.phase).toBe('verified-complete');
    expect(defaultRecipe.outputs[0].value).toBe('Recipe text here.');
  });

  it('stops at invalid output, detects repeated steps without progress, and bounds retries', async () => {
    const s = skill({ name: 'checked', body: 'Send a verified reply.' });
    let calls = 0;
    const repeated = await executeSkillContract(s, { request: 'Send it' }, {
      runtime: { model: large }, retries: 2,
      execute: async () => { calls += 1; return { value: { bad: true }, done: true }; },
      validate: () => ({ ok: false, detail: 'The reply is empty.' }),
    });
    expect(repeated.phase).toBe('failed');
    expect(repeated.error).toBe('The same step repeated without progress.');
    expect(calls).toBe(2);
    expect(repeated.step).toBe(0);
    expect(repeated.outputs).toEqual([]);
    const throws = await executeSkillContract(s, { request: 'Send it' }, {
      runtime: { model: large }, retries: 2,
      execute: async ({ attempt }) => { calls += 1; if (attempt < 3) throw new Error('Try again later.'); return { value: 'ok', done: true }; },
    });
    expect(throws.phase).toBe('verified-complete');
    expect(throws.attempts).toBe(3);
    expect(throws.outputs[0].value).toBe('ok');
    const capped = await executeSkillContract(s, { request: 'Loop' }, {
      runtime: { model: large }, maxSteps: 2,
      execute: async ({ step }) => step === 99 ? { done: true, value: 'x' } : { value: `part ${step}`, done: false },
    });
    expect(capped.phase).toBe('failed');
    expect(capped.error).toMatch(/did not finish in 2 steps/);
    expect(capped.outputs.map((o) => o.value)).toEqual(['part 1', 'part 2']);
    expect(capped.checkpoint.lastStep).toBe(2);
  });

  it('cancels with input and checkpoint kept, then resumes on the same run after restart', async () => {
    const s = skill({ name: 'resumable', body: 'Two steps.' });
    const abort = new AbortController();
    const first = await executeSkillContract(s, { request: 'Keep going', projectId: 'p3' }, {
      runtime: { model: large }, signal: abort.signal,
      execute: async ({ step }) => {
        if (step === 1) return { value: 'first', checkpoint: { draft: 'first' }, detail: 'First step.' };
        abort.abort();
        return { value: 'never', done: true };
      },
    });
    expect(first.phase).toBe('canceled');
    expect(first.input.request).toBe('Keep going');
    expect(first.outputs).toHaveLength(1);
    expect(first.checkpoint).toMatchObject({ draft: 'first', lastStep: 1 });
    // Simulate a restart: memory store is reloaded from persisted state, then the saved run is resumed.
    const saved = getSkillRun(first.runId)!;
    useSkillRuns.setState({ runs: [saved] });
    const resumed = await executeSkillContract(s, saved.input, {
      runtime: { model: large }, resumeRunId: saved.runId,
      execute: async ({ step, checkpoint }) => ({ value: `${checkpoint.draft}+${step}`, done: true, detail: 'Second step.' }),
    });
    expect(resumed.runId).toBe(first.runId);
    expect(resumed.phase).toBe('verified-complete');
    expect(resumed.step).toBe(2);
    expect(resumed.outputs.map((o) => o.step)).toEqual([1, 2]);
    expect(resumed.outputs[1].value).toBe('first+2');
    const again = await executeSkillContract(s, resumed.input, { runtime: { model: large }, resumeRunId: resumed.runId, execute: async () => { throw new Error('must not run'); } });
    expect(again.phase).toBe('verified-complete');
  });
});
