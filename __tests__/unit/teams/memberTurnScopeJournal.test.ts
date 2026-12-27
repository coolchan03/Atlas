import { runMemberTurn, MAX_MEMBER_STEPS } from '../../../src/teams/memberTurn';
import { createRunJournal } from '../../../src/teams/journal';
import type { TeamMember } from '../../../src/teams/types';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const member = (over: Partial<TeamMember> = {}): TeamMember => ({ id: 'm1', name: 'Worker', rolePrompt: 'work', tools: ['read_file'], ...over });
const call = (name: string, args: Record<string, unknown>) => `<tool_call>${JSON.stringify({ name, arguments: args })}</tool_call>`;
const ok = (name: string, content: string): ToolResult => ({ name, content, durationMs: 0, status: 'ok' });

describe('AG18 and AG04: member turn scope and receipt replay', () => {
  it('refuses a network tool unless the member scope allows network', async () => {
    const run = jest.fn(async () => ok('web_search', 'results'));
    const prompts: string[] = [];
    let i = 0;
    const replies = [call('web_search', { query: 'tax rates' }), 'No web access.'];
    const reply = await runMemberTurn(member({ tools: ['web_search'] }), 'Look it up.', {
      system: 'system', chatId: 'chat-1',
      ask: async (_s, p) => { prompts.push(p); return replies[i++]; },
      run,
    });
    expect(reply).toBe('No web access.');
    expect(run).not.toHaveBeenCalled();
    expect(prompts[1]).toContain('Network access is not approved for Worker');
  });

  it('refuses files outside the approved files and runs approved files', async () => {
    const run = jest.fn(async (c: ToolCall) => ok(c.name, 'file text'));
    const prompts: string[] = [];
    let i = 0;
    const replies = [call('read_file', { path: 'other/secret.txt' }), call('read_file', { path: 'src/team/a.ts' }), 'Done.'];
    const scoped = member({ tools: ['read_file'], scope: { files: ['src/team'] } });
    const reply = await runMemberTurn(scoped, 'Read both.', {
      system: 'system', chatId: 'chat-1', stepKey: 'turn-1',
      ask: async (_s, p) => { prompts.push(p); return replies[i++]; },
      run,
    });
    expect(reply).toBe('Done.');
    expect(run).toHaveBeenCalledTimes(1);
    expect((run.mock.calls[0][0] as ToolCall).arguments.path).toBe('src/team/a.ts');
    expect(prompts[1]).toContain('"other/secret.txt" is not an approved file for this member');
  });

  it('turns every tool off for a protected project', async () => {
    const run = jest.fn(async () => ok('read_file', 'text'));
    let i = 0;
    const replies = [call('read_file', { path: 'a.md' }), 'No tools here.'];
    const reply = await runMemberTurn(member(), 'Read.', {
      system: 'system', chatId: 'chat-1', blockAll: true,
      ask: async () => replies[i++], run,
    });
    expect(reply).toBe('No tools here.');
    expect(run).not.toHaveBeenCalled();
  });

  it('reuses a saved receipt instead of running the same tool call again after a restart', async () => {
    const journal = createRunJournal();
    const firstRun = jest.fn(async (c: ToolCall) => ok(c.name, 'Saved the note.'));
    let i = 0;
    const replies = [call('read_file', { path: 'note.md' }), 'I read it.'];
    const scoped = member({ tools: ['read_file'], scope: { files: ['note.md'] } });
    await runMemberTurn(scoped, 'Read the note.', {
      system: 'system', chatId: 'chat-1', stepKey: 'same-turn', journal,
      ask: async () => replies[i++], run: firstRun,
    });
    expect(firstRun).toHaveBeenCalledTimes(1);
    const saved = journal.snapshot();
    expect(saved.receipts).toHaveLength(1);
    expect(saved.receipts[0]).toMatchObject({ memberId: 'm1', tool: 'read_file', status: 'ok', resultPreview: 'Saved the note.' });

    const resumed = createRunJournal({ steps: saved.steps, receipts: saved.receipts });
    const never = jest.fn(async () => ok('read_file', 'new call'));
    let j = 0;
    const resumedReply = await runMemberTurn(scoped, 'Read the note.', {
      system: 'system', chatId: 'chat-1', stepKey: 'same-turn', journal: resumed,
      ask: async () => replies[j++], run: never,
    });
    expect(resumedReply).toBe('I read it.');
    expect(never).not.toHaveBeenCalled();
  });

  it('uses the shared pipeline when the runner passes one and keeps a larger default budget', async () => {
    const ask = jest.fn(async () => 'legacy');
    const run = jest.fn(async () => ok('calculator', '1'));
    const pipeline = jest.fn(async () => '  native reply  ');
    const reply = await runMemberTurn(member({ tools: [] }), 'Hi.', { system: 'system', chatId: 'c', ask, run, pipeline });
    expect(reply).toBe('native reply');
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
    expect(MAX_MEMBER_STEPS).toBeGreaterThan(4);
  });
});
