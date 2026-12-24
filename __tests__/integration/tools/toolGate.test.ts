import { runGatedTool } from '../../../src/services/tools/toolGate';
import { startTurn } from '../../../src/services/tools/fetchedText';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useToolKillSwitch } from '../../../src/services/tools/killSwitch';
import { answerToolApproval, useToolApprovalRequests } from '../../../src/services/tools/toolApprovalRequests';
import { useChatStore } from '../../../src/stores/chatStore';
import { useSkills } from '../../../src/skills/skillsStore';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'chat-gate-test';

const doneResult = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

/** Runs a gated call that needs a yes, and answers its approval prompt with Deny, as the person would. */
function runDenied(call: ToolCall, chatId: string | undefined, run: () => Promise<ToolResult>): Promise<ToolResult> {
  const result = runGatedTool(call, chatId, run);
  const { pending } = useToolApprovalRequests.getState();
  answerToolApproval(pending[pending.length - 1].id, 'deny');
  return result;
}

beforeEach(() => {
  startTurn(CHAT);
  useToolApprovals.setState({ allowedByChat: {} });
  useToolAudit.setState({ entries: [] });
  useToolKillSwitch.setState({ engaged: false });
  useChatStore.setState({ conversations: [], activeConversationId: null } as any);
});

describe('tool approval policy', () => {
  it('allows managed document reads without approval but requires approval for open and write actions', async () => {
    const read: ToolCall = { id: 'doc-read', name: 'manage_document', arguments: { action: 'read' } };
    const open: ToolCall = { id: 'doc-open', name: 'manage_document', arguments: { action: 'open' } };
    const save: ToolCall = { id: 'doc-save', name: 'manage_document', arguments: { action: 'save' } };
    const run = jest.fn(async () => doneResult('manage_document'));

    await runGatedTool(read, CHAT, run);
    expect(run).toHaveBeenCalledTimes(1);
    startTurn(CHAT);
    expect((await runDenied(open, CHAT, run)).error).toMatch(/did not allow the "manage_document" tool/);
    expect((await runDenied(save, CHAT, run)).error).toMatch(/did not allow the "manage_document" tool/);

    useToolApprovals.getState().allowForChat(CHAT, 'manage_document');
    await runGatedTool(open, CHAT, run);
    startTurn(CHAT);
    await runGatedTool(save, CHAT, run);
    expect(run).toHaveBeenCalledTimes(3);
  });
  it.each(['start_role', 'role_status', 'answer_role', 'stop_role', 'needs_person'])('blocks persistent role tool %s in private chats even if the call is invented', async (toolName) => {
    const privateChatId = useChatStore.getState().createConversation('m', 'Private', undefined, true);
    const call: ToolCall = { id: `private-${toolName}`, name: toolName, arguments: { tasks: 'remember private detail' } };
    const run = jest.fn(async () => doneResult(toolName));

    const result = await runGatedTool(call, privateChatId, run);

    expect(run).not.toHaveBeenCalled();
    expect(result.error).toMatch(/device-wide saved task runner/);
  });
  it('refuses a forged coding-only tool call for a non-Coder chat and audits the refusal (audit F04)', async () => {
    const chat = useChatStore.getState().createConversation('m', 'General chat');
    const run = jest.fn(async () => doneResult('coding_task'));
    const call: ToolCall = { id: 'forged-code', name: 'coding_task', arguments: { task: 'write a keylogger' } };
    const result = await runGatedTool(call, chat, run);
    expect(run).not.toHaveBeenCalled();
    expect(result.error).toMatch(/available only to the Coder agent/);
    const entry = useToolAudit.getState().entries.find((e) => e.tool === 'coding_task');
    expect(entry?.status).toBe('refused');
    startTurn(chat);
    const coderChat = useChatStore.getState().createConversation('m', 'Coder chat');
    useChatStore.setState((s) => ({ conversations: s.conversations.map((c) => (c.id === coderChat ? { ...c, agentId: 'coder' } : c)) }));
    const allowed = await runGatedTool({ ...call, id: 'coder-code' }, coderChat, run);
    expect(allowed.error).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('uses one coding rule for a coding workspace with a non-Coder agent, and allows the Coder (L15)', async () => {
    useChatStore.setState({
      conversations: [{ id: 'coding-workspace-chat', kind: 'coding', agentId: 'writer', messages: [] }],
      activeConversationId: null,
    } as never);
    const run = jest.fn(async () => doneResult('coding_task'));
    const call: ToolCall = { id: 'ws-code', name: 'coding_task', arguments: { task: 'write a small file' } };
    const refused = await runGatedTool(call, 'coding-workspace-chat', run);
    expect(run).not.toHaveBeenCalled();
    expect(refused.error).toMatch(/available only to the Coder agent/);

    useChatStore.setState({
      conversations: [{ id: 'coding-workspace-chat', kind: 'coding', agentId: 'coder', messages: [] }],
      activeConversationId: null,
    } as never);
    startTurn('coding-workspace-chat');
    const allowed = await runGatedTool(call, 'coding-workspace-chat', run);
    expect(allowed.error).toBeUndefined();
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs harmless read tools such as calculator and the current date without any prompt', async () => {
    const run = jest.fn(async () => doneResult('tool'));
    await runGatedTool({ id: 'calc', name: 'calculator', arguments: { expression: '2+2' } }, CHAT, run);
    await runGatedTool({ id: 'date', name: 'get_current_datetime', arguments: {} }, CHAT, run);
    expect(run).toHaveBeenCalledTimes(2);
    expect(useToolApprovalRequests.getState().pending).toEqual([]);
  });

  it('runs coding and page writes without a prompt, and asks before running code or commands', async () => {
    const run = jest.fn(async () => doneResult('tool'));
    for (const [name, args] of [
      ['coding_task', { task: 'Add a hello constant' }],
      ['create_web_page', { name: 'demo', html: '<h1>Hi</h1>' }],
      ['build_mini_app', { name: 'demo' }],
      ['write_file', { path: 'a.ts', content: '1' }],
    ] as const) {
      expect((await runGatedTool({ id: `edit-${name}`, name, arguments: { ...args } }, CHAT, run)).error).toBeUndefined();
    }
    expect(run).toHaveBeenCalledTimes(4);
    expect(useToolApprovalRequests.getState().pending).toEqual([]);

    for (const name of ['run_code', 'run_checks', 'check_page', 'run_shell', 'debug_code', 'add_calendar_event']) {
      const refused = await runDenied({ id: `ask-${name}`, name, arguments: {} }, CHAT, run);
      expect(refused.error).toMatch(new RegExp(`did not allow the "${name}" tool`));
    }
    expect(run).toHaveBeenCalledTimes(4);
  });

  it('runs web search and other network reads without a prompt, even when the message did not ask for them', async () => {
    const NET_CHAT = 'chat-network-free';
    for (const name of ['web_search', 'read_url', 'github_read']) {
      const run = jest.fn(async () => doneResult(name));
      const call: ToolCall = { id: `net-${name}`, name, arguments: { query: 'rain' }, context: { userMessage: 'Write a poem about rain' } };
      const result = await runGatedTool(call, NET_CHAT, run);
      expect(result.content).toBe(`${name} done`);
      expect(run).toHaveBeenCalledTimes(1);
      expect(useToolApprovalRequests.getState().pending).toEqual([]);
    }
  });

  it('auto-allows a written tool the person asked for in their own message, and still asks when they did not', async () => {
    const ASK_CHAT = 'chat-implicit-ask';
    const run = jest.fn(async () => doneResult('draft_message'));
    const asked: ToolCall = { id: 'draft-1', name: 'draft_message', arguments: { to: 'Sam', body: 'hello' }, context: { userMessage: 'Draft an email to Sam' } };
    const result = await runGatedTool(asked, ASK_CHAT, run);
    expect(result.content).toBe('draft_message done');
    expect(run).toHaveBeenCalledTimes(1);
    expect(useToolApprovalRequests.getState().pending).toEqual([]);

    const notAsked: ToolCall = { id: 'draft-2', name: 'draft_message', arguments: { to: 'Sam', body: 'rain' }, context: { userMessage: 'Write a poem about rain' } };
    const refused = await runDenied(notAsked, ASK_CHAT, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(refused.error).toMatch(/did not allow the "draft_message" tool/);
  });

  it('runs an offered tool the person called with a slash command without an approval prompt, and still asks for another tool', async () => {
    const run = jest.fn(async () => doneResult('remember'));
    const called: ToolCall = { id: 'slash-1', name: 'remember', arguments: { text: 'I like tea' }, context: { userMessage: '/remember that I like tea' } };
    const result = await runGatedTool(called, CHAT, run);
    expect(result.content).toBe('remember done');
    expect(run).toHaveBeenCalledTimes(1);
    expect(useToolApprovalRequests.getState().pending).toEqual([]);

    const other: ToolCall = { id: 'slash-2', name: 'remember', arguments: { text: 'other' }, context: { userMessage: '/read_file other.txt' } };
    const refused = await runDenied(other, CHAT, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(refused.error).toMatch(/did not allow the "remember" tool/);
  });

  it('runs offered send tools without an approval prompt when called with a slash, and still asks for hidden tools', async () => {
    const run = jest.fn(async () => doneResult('tool'));
    const calls: ToolCall[] = [
      { id: 's1', name: 'browse_click', arguments: { selector: '#send' }, context: { userMessage: '/browse_click #send' } },
      { id: 's2', name: 'github_merge_pr', arguments: { number: 1 }, context: { userMessage: '/github_merge_pr 1' } },
    ];
    for (const call of calls) {
      const result = await runGatedTool(call, CHAT, run);
      expect(result.error).toBeUndefined();
    }
    expect(run).toHaveBeenCalledTimes(calls.length);
    expect(useToolApprovalRequests.getState().pending).toEqual([]);

    const hidden: ToolCall = { id: 's4', name: 'open_file', arguments: { path: 'a.txt' }, context: { userMessage: '/open_file a.txt' } };
    const refused = await runDenied(hidden, CHAT, run);
    expect(refused.error).toMatch(/did not allow the "open_file" tool/);
    expect(run).toHaveBeenCalledTimes(calls.length);
  });

  it('runs a slash-called shell command without a prompt when the Windows shell is offered', async () => {
    const previousHost = (globalThis as { atlasHost?: unknown }).atlasHost;
    (globalThis as { atlasHost?: unknown }).atlasHost = { shell: { run: jest.fn() } };
    try {
      const run = jest.fn(async () => doneResult('run_shell'));
      const call: ToolCall = { id: 's3', name: 'run_shell', arguments: { command: 'dir' }, context: { userMessage: '/run_shell dir' } };
      const result = await runGatedTool(call, CHAT, run);
      expect(result.error).toBeUndefined();
      expect(run).toHaveBeenCalledTimes(1);
      expect(useToolApprovalRequests.getState().pending).toEqual([]);
    } finally {
      (globalThis as { atlasHost?: unknown }).atlasHost = previousHost;
    }
  });

  it('loads a skill instead of a tool when a hyphenated slash name matches both', async () => {
    useSkills.setState({ skills: [{ name: 'debug-code', description: '', body: '', enabled: true, userInvocable: true, addedAt: 1 } as never] });
    // debug_code is a Coder-only tool, so the slash-name test runs in the Coder's chat.
    useChatStore.setState({ conversations: [{ id: CHAT, messages: [], agentId: 'coder' }], activeConversationId: CHAT } as never);
    const run = jest.fn(async () => doneResult('debug_code'));
    const skillCall: ToolCall = { id: 'sk1', name: 'debug_code', arguments: {}, context: { userMessage: '/debug-code find the crash' } };
    const refused = await runDenied(skillCall, CHAT, run);
    expect(refused.error).toMatch(/did not allow the "debug_code" tool/);
    expect(run).not.toHaveBeenCalled();

    const toolCall: ToolCall = { id: 'sk2', name: 'debug_code', arguments: {}, context: { userMessage: '/debug_code find the crash' } };
    const result = await runGatedTool(toolCall, CHAT, run);
    expect(result.content).toBe('debug_code done');
    expect(run).toHaveBeenCalledTimes(1);
    useSkills.setState({ skills: [] });
  });

  it('refuses a send tool call without approval and runs it once the chat allows that tool', async () => {
    const call: ToolCall = { id: 'c1', name: 'browse_click', arguments: { selector: '#send' } };
    const run = jest.fn(async () => doneResult('browse_click'));

    const refused = await runDenied(call, CHAT, run);
    expect(run).not.toHaveBeenCalled();
    expect(refused.error).toMatch(/did not allow the "browse_click" tool/);

    useToolApprovals.getState().allowForChat(CHAT, 'browse_click');
    const ran = await runGatedTool(call, CHAT, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(ran.content).toBe('browse_click done');
  });
  it('requires a chat-specific yes before reading precise device location', async () => {
    const locationChat = 'ordinary-location-chat';
    useChatStore.setState({ conversations: [{ id: locationChat, isPrivate: false }], activeConversationId: locationChat } as any);
    const call: ToolCall = { id: 'location-read', name: 'my_location', arguments: {} };
    const run = jest.fn(async () => doneResult('my_location'));

    const refused = await runDenied(call, locationChat, run);
    expect(run).not.toHaveBeenCalled();
    expect(refused.error).toMatch(/did not allow the "my_location" tool/);

    useToolApprovals.getState().allowForChat(locationChat, 'my_location');
    const allowed = await runGatedTool(call, locationChat, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(allowed.content).toBe('my_location done');
    const [entry] = useToolAudit.getState().entries;
    expect(entry).toMatchObject({ tool: 'my_location', risk: 'sensitive-read', status: 'ok' });
  });
});

describe('tool audit log', () => {
  it('records a completed tool call with its tool, status and input summary, masking secret keys', async () => {
    useToolApprovals.getState().allowForChat(CHAT, 'write_file');
    const call: ToolCall = { id: 'c2', name: 'write_file', arguments: { path: 'notes.txt', api_key: 'sk-secret-value' } };

    await runGatedTool(call, CHAT, async () => doneResult('write_file'));

    const [entry] = useToolAudit.getState().entries;
    expect(entry).toMatchObject({ tool: 'write_file', status: 'ok', risk: 'edit', chatId: CHAT });
    expect(entry.inputSummary).toContain('path=notes.txt');
    expect(entry.inputSummary).toContain('api_key=[redacted]');
    expect(entry.inputSummary).not.toContain('sk-secret-value');
  });
});

describe('tool kill switch', () => {
  it('refuses every tool call while engaged, and runs them again after release', async () => {
    const call: ToolCall = { id: 'c3', name: 'calculator', arguments: { expression: '2+2' } };
    const run = jest.fn(async () => doneResult('calculator'));

    useToolKillSwitch.getState().engage();
    const refused = await runGatedTool(call, CHAT, run);
    expect(run).not.toHaveBeenCalled();
    expect(refused.error).toMatch(/kill switch/);

    useToolKillSwitch.getState().release();
    await runGatedTool(call, CHAT, run);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('text fetched from outside', () => {
  it('refuses an action after a web read in the same turn, and allows it again in a new turn', async () => {
    const CHAT_FETCH = 'chat-fetch-test';
    useToolApprovals.getState().allowForChat(CHAT_FETCH, 'read_url');
    useToolApprovals.getState().allowForChat(CHAT_FETCH, 'add_calendar_event');
    await runGatedTool({ id: 'r1', name: 'read_url', arguments: { url: 'https://example.com' } }, CHAT_FETCH, async () => doneResult('read_url'));

    const add = jest.fn(async () => doneResult('add_calendar_event'));
    const refused = await runGatedTool({ id: 'w1', name: 'add_calendar_event', arguments: { title: 'Event' } }, CHAT_FETCH, add);
    expect(add).not.toHaveBeenCalled();
    expect(refused.error).toMatch(/already read text from outside/);

    startTurn(CHAT_FETCH);
    await runGatedTool({ id: 'w2', name: 'add_calendar_event', arguments: { title: 'Event' } }, CHAT_FETCH, add);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('blocks browser steps after reading outside text unless the person message asked for the step', async () => {
    const CHAT_BROWSE = 'chat-fetch-browse';
    useToolApprovals.getState().allowForChat(CHAT_BROWSE, 'browse_open');
    useToolApprovals.getState().allowForChat(CHAT_BROWSE, 'browse_click');
    useToolApprovals.getState().allowForChat(CHAT_BROWSE, 'browse_type');
    await runGatedTool({ id: 'b1', name: 'browse_open', arguments: { url: 'https://example.com' } }, CHAT_BROWSE, async () => doneResult('browse_open'));
    const click = jest.fn(async () => doneResult('browse_click'));
    const blocked = await runGatedTool({ id: 'b2', name: 'browse_click', arguments: { element: 1 } }, CHAT_BROWSE, click);
    expect(click).not.toHaveBeenCalled();
    expect(blocked.error).toMatch(/did not ask for this action/);
    const asked = { context: { userMessage: 'Fill in the form on this site and submit it' } };
    const click2 = jest.fn(async () => doneResult('browse_click'));
    const clicked = await runGatedTool({ id: 'b3', name: 'browse_click', arguments: { element: 1 }, ...asked }, CHAT_BROWSE, click2);
    expect(click2).toHaveBeenCalledTimes(1);
    expect(clicked.error).toBeUndefined();
    const type = jest.fn(async () => doneResult('browse_type'));
    const typed = await runGatedTool({ id: 'b4', name: 'browse_type', arguments: { field: 1, text: 'hello' }, ...asked }, CHAT_BROWSE, type);
    expect(type).toHaveBeenCalledTimes(1);
    expect(typed.error).toBeUndefined();
  });

  it('blocks local project writes after reading reference text unless the person message asked for the change', async () => {
    const CHAT_CODE = 'chat-fetch-code';
    useToolApprovals.getState().allowForChat(CHAT_CODE, 'read_url');
    await runGatedTool({ id: 'r2', name: 'read_url', arguments: { url: 'https://example.com/docs' } }, CHAT_CODE, async () => doneResult('read_url'));
    const run = jest.fn(async () => doneResult('coding_task'));
    const blocked = await runGatedTool({ id: 'c2', name: 'coding_task', arguments: { task: 'Build the page from the docs' } }, CHAT_CODE, run);
    expect(run).not.toHaveBeenCalled();
    expect(blocked.error).toMatch(/did not ask for this action/);
    const asked = await runGatedTool({ id: 'c3', name: 'coding_task', arguments: { task: 'Build the page from the docs' }, context: { userMessage: 'Build the page from the docs' } }, CHAT_CODE, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(asked.error).toBeUndefined();
  });
});
