/**
 * Audit 10 (workflow side): disabled or blocked skills are not resolvable or resumable; the activation gate is
 * checked on launch and again on approval/resume. Audit 11: skill steps that name app tools run them through the
 * real executor and verify a fixture file was opened and an output created; text-only steps stay labelled honestly.
 */
import { advance, approve, newRun } from '../../../src/workflows/engine';
import { toWorkflow, type CustomHelper } from '../../../src/workflows/customHelpers';
import { skillHelper } from '../../../src/skills/skillSteps';
import { classifyTool, extractPath, findRequiredTools, runStepTools, type SkillToolCall, type SkillToolExecutor } from '../../../src/workflows/skillStepTools';
import { installNativeBoundary } from '../../harness/nativeBoundary';
import '../../../src/services/tools/registry';

const mockAskModel = jest.fn();
const mockAskShaped = jest.fn();
jest.mock('../../../src/study/engine', () => ({
  askModel: (...args: unknown[]) => mockAskModel(...args),
  askShaped: (...args: unknown[]) => mockAskShaped(...args),
}));

const skill = (over: Record<string, unknown> & { name: string; body: string }) => ({
  description: 'A test skill.', userInvocable: true, needs: [], enabled: true, addedAt: 1, license: 'MIT', ...over,
});

describe('audit 11: required tools route through the real executor', () => {
  it('opens a fixture file and creates and verifies an output file for a skill written in steps', async () => {
    const files: Record<string, string> = { 'fixture.txt': 'FIXTURE-CONTENT: the key fact is 42.' };
    const calls: SkillToolCall[] = [];
    const execute: SkillToolExecutor = async (call) => {
      calls.push(call);
      const path = String(call.arguments.path ?? '');
      if (call.name === 'read_file') return files[path] !== undefined ? { content: files[path] } : { error: `missing ${path}` };
      if (call.name === 'write_file') { files[path] = String(call.arguments.content ?? ''); return { content: `Wrote ${path}` }; }
      return { error: `unknown tool ${call.name}` };
    };
    const helper = skillHelper(skill({
      name: 'file-summary',
      body: '1. Use `read_file` to open `fixture.txt` and note the key fact.\n2. Write a summary with `write_file` to `out.md`.',
    }) as any)!;
    expect(helper).not.toBeNull();
    expect(helper.tools).toEqual(expect.arrayContaining(['read_file', 'write_file']));
    expect(helper.textOnly).toBe(false);
    const wf = toWorkflow(helper, { executeTool: execute });
    expect(wf.preview?.tools).toEqual(expect.arrayContaining(['read_file', 'write_file']));
    expect(wf.preview?.steps[0]).toMatchObject({ tools: ['read_file'], textOnly: false });
    expect(wf.preview?.steps[1]).toMatchObject({ tools: ['write_file'], textOnly: false });

    const prompts: string[] = [];
    const ask = async (_system: string, user: string) => { prompts.push(user); return prompts.length === 1 ? 'RESULT-1' : 'SUMMARY-MARKER'; };
    const waiting = await advance(wf, newRun(wf, 'tool-1', wf.input.make('summarize the fixture', {})), { ask });
    expect(waiting.status).toBe('waiting');
    expect(calls.map((c) => `${c.name}:${String(c.arguments.path ?? '')}`)).toEqual(['read_file:fixture.txt', 'write_file:out.md', 'read_file:out.md']);
    expect(prompts[0]).toContain('FIXTURE-CONTENT: the key fact is 42.');
    expect(files['out.md']).toBe('SUMMARY-MARKER');
    expect(waiting.ctx.toolEvidence).toEqual([
      expect.objectContaining({ step: 1, tool: 'read_file', detail: expect.stringMatching(/opened fixture\.txt/) }),
      expect.objectContaining({ step: 2, tool: 'write_file', detail: expect.stringMatching(/created and verified out\.md/) }),
    ]);
    expect(waiting.waiting?.summary).toContain('Step 1: read_file: opened fixture.txt');
    expect(waiting.waiting?.summary).toContain('Step 2: write_file: created and verified out.md');
    const done = await approve(wf, waiting, { ask });
    expect(done.ctx.note).toContain('SUMMARY-MARKER');
    expect(done.ctx.note).toContain('created and verified out.md');
  });

  it('fails the step honestly when the output file was not really created or a required path is missing', async () => {
    const helper = skillHelper(skill({
      name: 'broken-write',
      body: '1. Use `read_file` to open `fixture.txt`.\n2. Write the answer with `write_file` to `out.md`.',
    }) as any)!;
    const files: Record<string, string> = { 'fixture.txt': 'fixture' };
    const lying: SkillToolExecutor = async (call) => {
      if (call.name === 'read_file') {
        const path = String(call.arguments.path ?? '');
        return files[path] !== undefined ? { content: files[path] } : { error: `missing ${path}` };
      }
      return { content: 'pretend success' }; // never stores out.md
    };
    const wf = toWorkflow(helper, { executeTool: lying });
    const failed = await advance(wf, newRun(wf, 'tool-2', wf.input.make('summarize', {})), { ask: async () => 'ANSWER' });
    expect(failed.status).toBe('failed');
    expect(failed.error).toMatch(/did not create a readable output at out\.md/);
    expect(failed.ctx.note).toBeUndefined();

    const noPath = skillHelper(skill({
      name: 'missing-path',
      body: '1. Use `read_file` on the file first.\n2. Summarize what it says.',
    }) as any)!;
    const calls: SkillToolCall[] = [];
    const wf2 = toWorkflow(noPath, { executeTool: async (call) => { calls.push(call); return { content: 'x' }; } });
    const missing = await advance(wf2, newRun(wf2, 'tool-3', wf2.input.make('go', {})), { ask: async () => 'ANSWER' });
    expect(missing.status).toBe('failed');
    expect(missing.error).toMatch(/needs a file path in backticks/);
    expect(calls).toHaveLength(0);
  });

  it('labels text-only instructions honestly and never calls a tool for them', async () => {
    const helper = skillHelper(skill({ name: 'plain-work', body: '1. Draft a short note.\n2. Polish it.' }) as any)!;
    expect(helper.textOnly).toBe(true);
    expect(helper.tools).toEqual([]);
    const wf = toWorkflow(helper);
    expect(wf.preview?.textOnly).toBe(true);
    expect(wf.preview?.note).toMatch(/Text-only instructions/);
    expect(wf.preview?.steps.every((step) => step.textOnly === true && (step.tools ?? []).length === 0)).toBe(true);
    const userHelper: CustomHelper = { id: 'plain-user', title: 'Plain user', summary: '', help: '', steps: '1. Draft.\n2. Check.', createdAt: 1 };
    expect(toWorkflow(userHelper).preview?.textOnly).toBe(true);

    const execute = jest.fn(async () => ({ content: 'never' }));
    const run = await advance(toWorkflow(helper, { executeTool: execute }), newRun(wf, 'plain-1', wf.input.make('hello', {})), { ask: async () => 'TEXT-ONLY' });
    expect(run.status).toBe('waiting');
    expect(execute).not.toHaveBeenCalled();
  });

  it('reads tool names and paths from steps, quotes and fields', async () => {
    expect(findRequiredTools('Use `read_file` and write_file on `a.txt`.', ['read_file', 'write_file', 'web_search'])).toEqual(['read_file', 'write_file']);
    expect(findRequiredTools('No tools here.', ['read_file'])).toEqual([]);
    expect(classifyTool('read_file')).toBe('read');
    expect(classifyTool('write_file')).toBe('write');
    expect(classifyTool('web_search')).toBe('other');
    expect(extractPath('Open `reports/source.txt` now.')).toBe('reports/source.txt');
    expect(extractPath('Save to "summary.md".')).toBe('summary.md');
    expect(extractPath('Read notes.csv and summarize.', {}, ['read_file'])).toBe('notes.csv');
    expect(extractPath('No file named here.', { Source: 'input/data.json' })).toBe('input/data.json');
  });

  it('records tool evidence without private content in the short arguments', async () => {
    const secret = `SECRET-${'z'.repeat(300)}`;
    let stored = '';
    const execute: SkillToolExecutor = async (call) => {
      if (call.name === 'read_file') return { content: stored || 'opened content' };
      stored = String(call.arguments.content ?? '');
      return { content: 'written' };
    };
    const result = await runStepTools({ step: 2, tools: ['write_file'], phase: 'after', instruction: 'Write `out.md`.', request: 'req', content: secret, execute, budget: 5000 });
    expect(stored).toBe(secret);
    expect(JSON.stringify(result.evidence)).not.toContain(secret);
    expect(result.evidence[0].detail).toMatch(/verified out\.md/);
  });
});

describe('audit 10 (workflow side): activation gate on launch and resume', () => {
  async function gateSetup() {
    installNativeBoundary({ fs: true });
    const AsyncStorage = require('@react-native-async-storage/async-storage');
    await AsyncStorage.clear();
    mockAskModel.mockReset(); mockAskShaped.mockReset();
    const service = require('../../../src/workflows/service');
    const skills = require('../../../src/skills/skillsStore');
    service.useWorkflowRuns.setState({ runs: [], rules: {} });
    skills.useSkills.setState({ skills: [], archived: [], lastArchiveNotice: null });
    await service.useWorkflowRuns.persist.rehydrate().catch(() => undefined);
    return { ...service, ...skills };
  }

  it('blocks launch for disabled, program-blocked and key-blocked skills, and rechecks on approve/resume', async () => {
    const ctx = await gateSetup();
    const gated = skill({ name: 'gated-skill', body: '1. First step.\n2. Second step.' });
    ctx.useSkills.setState({ skills: [{ ...gated, enabled: false }] });
    expect(ctx.workflowById('custom-skill-gated-skill')).toBeUndefined();
    const off = ctx.beginWorkflow('custom-skill-gated-skill', 'input');
    expect(off.runId).toBe('');
    await expect(off.done).rejects.toThrow(/switched off/);
    expect(ctx.useWorkflowRuns.getState().runs).toHaveLength(0);

    ctx.useSkills.setState({ skills: [{ ...gated, enabled: true }] });
    expect(ctx.workflowById('custom-skill-gated-skill')).toBeTruthy();
    mockAskModel.mockImplementation(async () => 'SKILL-RESULT');
    const run = await ctx.beginWorkflow('custom-skill-gated-skill', 'input').done;
    expect(run.status).toBe('waiting');
    expect(mockAskModel).toHaveBeenCalledTimes(2);

    ctx.useSkills.setState({ skills: [{ ...gated, enabled: false }] });
    await expect(ctx.approveRun(run)).rejects.toThrow(/switched off/);
    expect(ctx.useWorkflowRuns.getState().runs.find((r: { id: string }) => r.id === run.id).status).toBe('waiting');
    await expect(ctx.resumeRun(run)).rejects.toThrow(/switched off/);
    expect(mockAskModel).toHaveBeenCalledTimes(2);

    ctx.useSkills.setState({ skills: [{ ...gated, enabled: true }] });
    const done = await ctx.approveRun(run);
    expect(done.status).toBe('done');
    expect(done.ctx.note).toContain('SKILL-RESULT');

    const blocked = skill({ name: 'needs-curl', body: '1. Fetch it.\n2. Save it.', needs: ['curl'] });
    ctx.useSkills.setState({ skills: [{ ...blocked, enabled: true }] });
    expect(ctx.workflowById('custom-skill-needs-curl')).toBeUndefined();
    await expect(ctx.beginWorkflow('custom-skill-needs-curl', 'input').done).rejects.toThrow(/curl|program/i);

    const keyed = skill({ name: 'needs-key', body: '1. Draft it.\n2. Check it.', requiresSecrets: ['OPENAI_API_KEY'] });
    ctx.useSkills.setState({ skills: [{ ...keyed, enabled: true }] });
    expect(ctx.workflowById('custom-skill-needs-key')).toBeUndefined();
    await expect(ctx.beginWorkflow('custom-skill-needs-key', 'input').done).rejects.toThrow(/API key/);
  });

  it('fails a tool step plainly when the helper was built without a tool executor', async () => {
    const helper = skillHelper(skill({
      name: 'bare-tools',
      body: '1. Use `read_file` to open `fixture.txt`.\n2. Write the answer with `write_file` to `out.md`.',
    }) as any);
    expect(helper).not.toBeNull();
    const wf = toWorkflow(helper!);
    const result = await advance(wf, newRun(wf, 'bare-1', wf.input.make('read it', {})), { ask: async () => 'X' });
    expect(result.status).toBe('failed');
    expect(result.error).toMatch(/tool runner is not configured/i);
  });
});
