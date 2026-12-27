/**
 * A tool that changes things, or reaches outside the phone, waits for the person's answer on the approval prompt before it runs.
 * Deny keeps it from running; Allow once runs this call; Allow for this chat runs it and skips the prompt after that.
 */
import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ToolApprovalHost } from '../../../src/components/ToolApprovalHost';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';
import { useMcpStore } from '../../../src/stores/mcpStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { startTurn } from '../../../src/services/tools/fetchedText';

const CHAT = 'approval-prompt-chat';
const TOOL = 'manage_document';
const save = (id: string): ToolCall => ({ id, name: TOOL, arguments: { action: 'save', path: 'notes.txt', content: 'new note' } });
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
  startTurn(CHAT);
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [] });
  useToolAudit.setState({ entries: [] });
});

it('asks before a write tool runs and does not run it when the person denies', async () => {
  render(<ToolApprovalHost />);
  const run = jest.fn(async () => done(TOOL));

  const pending = runGatedTool(save('deny-1'), CHAT, run);

  expect(await screen.findByText(`Allow the "${TOOL}" tool?`)).toBeTruthy();
  expect(screen.getByText('It can change files or saved data on this phone.')).toBeTruthy();
  expect(run).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('tool-approval-deny'));
  const result = await pending;

  expect(run).not.toHaveBeenCalled();
  expect(result.error).toMatch(/did not allow the "manage_document" tool, so it was not run/);
  await waitFor(() => expect(screen.queryByTestId('tool-approval')).toBeNull());
});

it('runs the call once the person allows it once, and asks again for the next call', async () => {
  render(<ToolApprovalHost />);
  const run = jest.fn(async () => done(TOOL));

  const first = runGatedTool(save('once-1'), CHAT, run);
  fireEvent.press(await screen.findByTestId('tool-approval-once'));

  expect((await first).content).toBe(`${TOOL} done`);
  expect(run).toHaveBeenCalledTimes(1);
  expect(useToolApprovals.getState().allowedByChat[CHAT]).toBeUndefined();

  const second = runGatedTool(save('once-2'), CHAT, run);
  fireEvent.press(await screen.findByTestId('tool-approval-deny'));
  await second;
  expect(run).toHaveBeenCalledTimes(1);
});

it('allows the tool for this chat when the person chooses so, and does not ask again there', async () => {
  render(<ToolApprovalHost />);
  const run = jest.fn(async () => done(TOOL));

  const first = runGatedTool(save('chat-1'), CHAT, run);
  fireEvent.press(await screen.findByTestId('tool-approval-chat'));
  await first;
  expect(useToolApprovals.getState().allowedByChat[CHAT]).toContain(TOOL);

  const later = await runGatedTool(save('chat-2'), CHAT, run);
  expect(later.content).toBe(`${TOOL} done`);
  expect(screen.queryByTestId('tool-approval')).toBeNull();
  expect(run).toHaveBeenCalledTimes(2);
});

it('Always allow runs this call and skips the prompt for that tool in any later chat', async () => {
  render(<ToolApprovalHost />);
  const first = jest.fn(async () => done(TOOL));
  const later = jest.fn(async () => done(TOOL));

  const pending = runGatedTool(save('always-1'), CHAT, first);
  expect(await screen.findByText(`Allow the "${TOOL}" tool?`)).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-approval-always'));
  expect((await pending).content).toBe(`${TOOL} done`);
  await waitFor(() => expect(screen.queryByTestId('tool-approval')).toBeNull());

  const second = await runGatedTool(save('always-2'), 'another-chat', later);
  expect(later).toHaveBeenCalledTimes(1);
  expect(second.content).toBe(`${TOOL} done`);
  expect(screen.queryByTestId('tool-approval')).toBeNull();
});

it('does not offer Always allow for a tool on an MCP server that has a token', async () => {
  useMcpStore.setState({
    servers: [{ id: 's1', name: 'Home notes', url: 'https://notes.example.com/mcp', token: 'secret', enabled: true, status: 'ok', tools: [{ name: 'list_notes' }] }],
  });
  useChatStore.setState({ conversations: [{ id: CHAT } as any] });
  render(<ToolApprovalHost />);
  const call = { id: 'mcp-1', name: 'mcp__home_notes__list_notes', arguments: { tag: 'work' } } as ToolCall;
  const pending = runGatedTool(call, CHAT, jest.fn(async () => done('mcp__home_notes__list_notes')));
  expect(await screen.findByTestId('tool-approval-once')).toBeTruthy();
  expect(screen.queryByTestId('tool-approval-always')).toBeNull();
  fireEvent.press(screen.getByTestId('tool-approval-once'));
  await pending;
  useMcpStore.setState({ servers: [] });
});

it('shows one prompt listing several tools from one reply, and runs all of them after Allow once', async () => {
  const { preApproveToolCalls } = require('../../../src/services/tools/toolBatchApproval');
  render(<ToolApprovalHost />);
  const calls: ToolCall[] = [
    { id: 'batch-1', name: 'manage_document', arguments: { action: 'save', path: 'a.txt', content: 'hi' }, context: { userMessage: 'Save these' } },
    { id: 'batch-2', name: 'add_calendar_event', arguments: { title: 'Dentist', start: '2026-12-11T09:00' }, context: { userMessage: 'Save these' } },
  ];
  const pre = preApproveToolCalls(calls, CHAT);
  expect(await screen.findByText('Allow these 2 tools?')).toBeTruthy();
  expect(screen.getByTestId('tool-approval-item-0')).toBeTruthy();
  expect(screen.getByTestId('tool-approval-item-1')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-approval-once'));
  await pre;
  const runA = jest.fn(async () => done('manage_document'));
  const runB = jest.fn(async () => done('add_calendar_event'));
  await runGatedTool(calls[0], CHAT, runA);
  await runGatedTool(calls[1], CHAT, runB);
  expect(runA).toHaveBeenCalledTimes(1);
  expect(runB).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('tool-approval')).toBeNull();
});

it('does not offer Always allow for a tool that sends outside the phone', async () => {
  render(<ToolApprovalHost />);
  const send = { id: 'send-1', name: 'browse_click', arguments: { element: 1 } } as ToolCall;
  const pending = runGatedTool(send, CHAT, jest.fn(async () => done('browse_click')));
  expect(await screen.findByTestId('tool-approval-once')).toBeTruthy();
  expect(screen.queryByTestId('tool-approval-always')).toBeNull();
  fireEvent.press(screen.getByTestId('tool-approval-once'));
  await pending;
});
