/** Several tool calls in one reply get one prompt; the answer runs or refuses all of them, or remembers the yes. */
import { preApproveToolCalls } from '../../../src/services/tools/toolBatchApproval';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { answerToolApproval, useToolApprovalRequests } from '../../../src/services/tools/toolApprovalRequests';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useToolKillSwitch } from '../../../src/services/tools/killSwitch';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'batch-chat';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

const calls = (): ToolCall[] => [
  { id: 'b1', name: 'manage_document', arguments: { action: 'save', path: 'notes.txt', content: 'hi' }, context: { userMessage: 'Save these notes' } },
  { id: 'b2', name: 'add_calendar_event', arguments: { title: 'Dentist', start: '2026-12-11T09:00' }, context: { userMessage: 'Save these notes' } },
];

beforeEach(() => {
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [] });
  useToolAudit.setState({ entries: [] });
  useToolApprovalRequests.setState({ pending: [] });
  useToolKillSwitch.setState({ engaged: false });
});

it('asks one prompt for both calls and runs both when the person allows once', async () => {
  const batch = calls();
  const pre = preApproveToolCalls(batch, CHAT);
  const request = useToolApprovalRequests.getState().pending[0];
  expect(request.items?.map((i) => i.tool)).toEqual(['manage_document', 'add_calendar_event']);
  expect(request.allowAlways).toBe(true);
  answerToolApproval(request.id, 'once');
  await pre;

  const runA = jest.fn(async () => done('manage_document'));
  const runB = jest.fn(async () => done('add_calendar_event'));
  expect((await runGatedTool(batch[0], CHAT, runA)).content).toBe('manage_document done');
  expect((await runGatedTool(batch[1], CHAT, runB)).content).toBe('add_calendar_event done');
  expect(runA).toHaveBeenCalledTimes(1);
  expect(runB).toHaveBeenCalledTimes(1);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);
});

it('refuses every call in the batch when the person denies it', async () => {
  const batch = calls();
  const pre = preApproveToolCalls(batch, CHAT);
  answerToolApproval(useToolApprovalRequests.getState().pending[0].id, 'deny');
  await pre;

  const runA = jest.fn(async () => done('manage_document'));
  const runB = jest.fn(async () => done('add_calendar_event'));
  expect((await runGatedTool(batch[0], CHAT, runA)).error).toMatch(/did not allow/);
  expect((await runGatedTool(batch[1], CHAT, runB)).error).toMatch(/did not allow/);
  expect(runA).not.toHaveBeenCalled();
  expect(runB).not.toHaveBeenCalled();
});

it('remembers the yes for the chat when the person chooses that', async () => {
  const batch = calls();
  const pre = preApproveToolCalls(batch, CHAT);
  answerToolApproval(useToolApprovalRequests.getState().pending[0].id, 'chat');
  await pre;

  expect(useToolApprovals.getState().allowedByChat[CHAT]).toEqual(expect.arrayContaining(['manage_document', 'add_calendar_event']));
  const later: ToolCall[] = [{ id: 'b3', name: 'manage_document', arguments: { action: 'save', path: 'more.txt', content: 'x' } }];
  const run = jest.fn(async () => done('manage_document'));
  await runGatedTool(later[0], CHAT, run);
  expect(run).toHaveBeenCalledTimes(1);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);
});

it('leaves a single call to the normal prompt', async () => {
  const batch = [calls()[0]];
  await preApproveToolCalls(batch, CHAT);
  expect(useToolApprovalRequests.getState().pending).toEqual([]);
  expect(batch[0].approvalGrant).toBeUndefined();
});

it('does not offer Always allow when one call in the batch is a send tool', async () => {
  const batch: ToolCall[] = [
    calls()[0],
    { id: 'b3', name: 'browse_click', arguments: { element: 1 } },
  ];
  const pre = preApproveToolCalls(batch, CHAT);
  const request = useToolApprovalRequests.getState().pending[0];
  expect(request.items).toHaveLength(2);
  expect(request.allowAlways).toBe(false);
  answerToolApproval(request.id, 'once');
  await pre;
});
