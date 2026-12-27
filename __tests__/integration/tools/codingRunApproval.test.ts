/**
 * One approval for a coding run: the first prompt offers "Allow all in this chat". After that, the Coder's own tools
 * (edits, documents, checks, shell) run without a prompt in that chat. Send tools, GitHub changes and MCP tools still ask.
 */
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useToolKillSwitch } from '../../../src/services/tools/killSwitch';
import { answerToolApproval, useToolApprovalRequests } from '../../../src/services/tools/toolApprovalRequests';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { startTurn } from '../../../src/services/tools/fetchedText';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CODING_CHAT = 'coding-run-chat';
const PLAIN_CHAT = 'plain-chat';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
  startTurn(CODING_CHAT);
  startTurn(PLAIN_CHAT);
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} });
  useToolAudit.setState({ entries: [] });
  useToolKillSwitch.setState({ engaged: false });
  useProjectStore.setState({ projects: [
    { id: 'p-code', name: 'App', description: '', systemPrompt: '', kind: 'coding', createdAt: '', updatedAt: '' },
    { id: 'p-biz', name: 'Business', description: '', systemPrompt: '', kind: 'business', createdAt: '', updatedAt: '' },
  ] as never });
  useChatStore.setState({ conversations: [
    { id: CODING_CHAT, agentId: 'coder', kind: 'coding', projectId: 'p-code', messages: [] },
    { id: PLAIN_CHAT, agentId: null, projectId: 'p-biz', messages: [] },
  ] as never, activeConversationId: null });
});

it('asks once with Allow all in this chat, then lets coding tools run without prompts', async () => {
  const edit: ToolCall = { id: 'e1', name: 'manage_document', arguments: { action: 'save', path: 'app.ts', content: 'x' } };
  const runEdit = jest.fn(async () => done('manage_document'));
  const first = runGatedTool(edit, CODING_CHAT, runEdit);
  const request = useToolApprovalRequests.getState().pending[0];
  expect(request.allowRun).toBe(true);
  expect(request.chatId).toBe(CODING_CHAT);
  answerToolApproval(request.id, 'run');
  expect((await first).content).toBe('manage_document done');
  expect(useToolApprovals.getState().runGranted?.[CODING_CHAT]).toBe(true);

  const shell: ToolCall = { id: 's1', name: 'run_shell', arguments: { command: 'npm test' } };
  const runShell = jest.fn(async () => done('run_shell'));
  expect((await runGatedTool(shell, CODING_CHAT, runShell)).content).toBe('run_shell done');
  expect(runShell).toHaveBeenCalledTimes(1);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);

  const web: ToolCall = { id: 'w1', name: 'create_web_page', arguments: { name: 'demo', html: '<h1>Hi</h1>' } };
  const runWeb = jest.fn(async () => done('create_web_page'));
  expect((await runGatedTool(web, CODING_CHAT, runWeb)).content).toBe('create_web_page done');
  expect(useToolApprovalRequests.getState().pending).toEqual([]);
});

it('still asks for GitHub changes and MCP tools after a run approval, and never offers the chat-wide allow there', async () => {
  useToolApprovals.getState().grantRun(CODING_CHAT);
  const gh: ToolCall = { id: 'g1', name: 'github_create_pull_request', arguments: { title: 'x' } };
  const runGh = jest.fn(async () => done('github_create_pull_request'));
  const pending = runGatedTool(gh, CODING_CHAT, runGh);
  const req = useToolApprovalRequests.getState().pending[0];
  expect(req.allowRun).toBe(false);
  answerToolApproval(req.id, 'deny');
  expect((await pending).error).toMatch(/did not allow/);
  expect(runGh).not.toHaveBeenCalled();
});

it('does not offer or apply a run approval in a normal chat', async () => {
  useToolApprovals.getState().grantRun(PLAIN_CHAT);
  const edit: ToolCall = { id: 'p1', name: 'manage_document', arguments: { action: 'save', path: 'notes.txt', content: 'x' } };
  const run = jest.fn(async () => done('manage_document'));
  const pending = runGatedTool(edit, PLAIN_CHAT, run);
  const req = useToolApprovalRequests.getState().pending[0];
  expect(req.allowRun).toBe(false);
  answerToolApproval(req.id, 'deny');
  await pending;
  expect(run).not.toHaveBeenCalled();
});

it('runs coding_task and its file writes without a prompt, in a coding chat and in a plain chat', async () => {
  const { takeCodingWriteApproval, clearCodingWriteApprovals } = require('../../../src/coding/codingWriteApproval');
  clearCodingWriteApprovals();
  const task: ToolCall = { id: 't1', name: 'coding_task', arguments: { task: 'write a small file' } };
  let approved = false;
  const run = jest.fn(async () => { approved = takeCodingWriteApproval(); return done('coding_task'); });
  const result = await runGatedTool(task, CODING_CHAT, run);
  expect(result.content).toBe('coding_task done');
  expect(approved).toBe(true);
  expect(takeCodingWriteApproval()).toBe(false);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);

  // F04: a plain (non-Coder) chat cannot run coding_task even when a model asks for it directly.
  const plainRun = jest.fn(async () => done('coding_task'));
  const plain = await runGatedTool({ ...task, id: 't2' }, PLAIN_CHAT, plainRun);
  expect(plainRun).not.toHaveBeenCalled();
  expect(plain.error).toMatch(/available only to the Coder agent/);
  expect(useToolAudit.getState().entries.some((e) => e.tool === 'coding_task' && e.status === 'refused')).toBe(true);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);
});

it('drops the write approval when a coding_task stops before it takes the mark', async () => {
  const { takeCodingWriteApproval, clearCodingWriteApprovals } = require('../../../src/coding/codingWriteApproval');
  clearCodingWriteApprovals();
  const task: ToolCall = { id: 't2', name: 'coding_task', arguments: { task: 'write a small file' } };
  await runGatedTool(task, CODING_CHAT, async () => done('coding_task'));
  expect(takeCodingWriteApproval()).toBe(false);
});

it('one approval for debug_code covers the fixes it writes', async () => {
  const { takeCodingWriteApproval, clearCodingWriteApprovals } = require('../../../src/coding/codingWriteApproval');
  clearCodingWriteApprovals();
  const call: ToolCall = { id: 'd1', name: 'debug_code', arguments: { error: 'TypeError' } };
  let approved = false;
  const run = jest.fn(async () => { approved = takeCodingWriteApproval(); return done('debug_code'); });
  const pending = runGatedTool(call, CODING_CHAT, run);
  const req = useToolApprovalRequests.getState().pending[0];
  answerToolApproval(req.id, 'once');
  expect((await pending).content).toBe('debug_code done');
  expect(approved).toBe(true);
  expect(takeCodingWriteApproval()).toBe(false);
});

it('does not cover GitHub writes or machine controls with a run approval', async () => {
  useToolApprovals.getState().grantRun(CODING_CHAT);
  for (const name of ['github_write', 'github_open_pr', 'screen_click', 'browse_autofill']) {
    const call: ToolCall = { id: `x-${name}`, name, arguments: {} };
    const run = jest.fn(async () => done(name));
    const pending = runGatedTool(call, CODING_CHAT, run);
    const req = useToolApprovalRequests.getState().pending[0];
    expect(req.allowRun).toBe(false);
    answerToolApproval(req.id, 'deny');
    await pending;
    expect(run).not.toHaveBeenCalled();
  }
});

it('runs every call in a batch after Allow all in this chat is chosen once', async () => {
  const { preApproveToolCalls } = require('../../../src/services/tools/toolBatchApproval');
  const batch: ToolCall[] = [
    { id: 'b1', name: 'manage_document', arguments: { action: 'save', path: 'a.ts', content: '1' } },
    { id: 'b2', name: 'run_shell', arguments: { command: 'npm test' } },
  ];
  const pre = preApproveToolCalls(batch, CODING_CHAT);
  const req = useToolApprovalRequests.getState().pending[0];
  expect(req.allowRun).toBe(true);
  answerToolApproval(req.id, 'run');
  await pre;
  expect(useToolApprovals.getState().runGranted?.[CODING_CHAT]).toBe(true);
  const later: ToolCall = { id: 'b3', name: 'run_shell', arguments: { command: 'npm test' } };
  const run = jest.fn(async () => done('run_shell'));
  await runGatedTool(later, CODING_CHAT, run);
  expect(run).toHaveBeenCalledTimes(1);
});
