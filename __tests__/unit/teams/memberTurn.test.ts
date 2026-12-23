import { executeToolCall } from '../../../src/services/tools/handlers';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { setToolAllowedForChat } from '../../../src/services/tools/toolApprovals';
import { runMemberTurn } from '../../../src/teams/memberTurn';
import { startTurn } from '../../../src/services/tools/fetchedText';
import { answerApprovalPrompt } from '../../helpers/answerApprovalPrompt';
import type { TeamMember } from '../../../src/teams/types';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

// The tool handlers are the device boundary (files, network). The gate, the policy and the approvals are the real code.
jest.mock('../../../src/services/tools/handlers', () => ({ executeToolCall: jest.fn() }));

const executed = jest.mocked(executeToolCall);
const CHAT = 'team-chat-1';

const member = (tools: string[]): TeamMember => ({ id: 'e', name: 'Editor', rolePrompt: 'review', tools });
const deps = (replies: string[]) => {
  const prompts: string[] = [];
  let i = 0;
  return {
    prompts,
    ask: async (_system: string, prompt: string) => { prompts.push(prompt); return replies[i++]; },
    run: (call: ToolCall, chatId: string | undefined) => runGatedTool(call, chatId, () => executeToolCall(call)),
  };
};
const call = (name: string, args: Record<string, unknown>) => `<tool_call>${JSON.stringify({ name, arguments: args })}</tool_call>`;
const ok = (name: string, content: string): ToolResult => ({ name, content, durationMs: 0, status: 'ok' });

beforeEach(() => { executed.mockReset(); startTurn(CHAT); });

it('a member runs its allowed read tool and answers with what the tool returned', async () => {
  executed.mockResolvedValue(ok('read_file', 'The pump runs at 40 psi.'));
  const d = deps([call('read_file', { path: 'manual.md' }), 'Looks right.']);

  const reply = await runMemberTurn(member(['read_file']), 'Review it.', { ...d, system: 'system', chatId: CHAT });

  expect(reply).toBe('Looks right.');
  expect(executed).toHaveBeenCalledWith(expect.objectContaining({ name: 'read_file', arguments: { path: 'manual.md' } }));
  expect(d.prompts[1]).toContain('read_file -> The pump runs at 40 psi.');
});

it('a member write tool waits for the person, and is not written when they deny it', async () => {
  const d = deps([call('manage_document', { action: 'save', path: 'out.md', content: 'x' }), 'Could not save it.']);

  const [reply] = await Promise.all([
    runMemberTurn(member(['read_file', 'manage_document']), 'Save it.', { ...d, system: 'system', chatId: CHAT }),
    answerApprovalPrompt('deny'),
  ]);

  expect(reply).toBe('Could not save it.');
  expect(executed).not.toHaveBeenCalled();
  expect(d.prompts[1]).toContain('did not allow the "manage_document" tool');
});

it('a write tool runs once the person has allowed it for the chat', async () => {
  setToolAllowedForChat(CHAT, 'manage_document', true);
  executed.mockResolvedValue(ok('manage_document', 'saved out.md'));
  const d = deps([call('manage_document', { action: 'save', path: 'out.md', content: 'x' }), 'Saved.']);

  await runMemberTurn(member(['manage_document']), 'Save it.', { ...d, system: 'system', chatId: CHAT });

  expect(executed).toHaveBeenCalledTimes(1);
  setToolAllowedForChat(CHAT, 'manage_document', false);
});

it('a tool the member was not given is refused even if the model asks for it', async () => {
  const d = deps([call('read_file', { path: 'manual.md' }), 'Done.']);

  await runMemberTurn(member([]), 'Review it.', { ...d, system: 'system', chatId: CHAT });

  expect(executed).not.toHaveBeenCalled();
  expect(d.prompts[1]).toContain('not one of this member\'s tools');
});
