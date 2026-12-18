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

const CHAT = 'approval-prompt-chat';
const TOOL = 'manage_document';
const save = (id: string): ToolCall => ({ id, name: TOOL, arguments: { action: 'save', path: 'notes.txt', content: 'new note' } });
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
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

it('does not offer Always allow for a tool that sends outside the phone', async () => {
  render(<ToolApprovalHost />);
  const send = { id: 'send-1', name: 'browse_click', arguments: { element: 1 } } as ToolCall;
  const pending = runGatedTool(send, CHAT, jest.fn(async () => done('browse_click')));
  expect(await screen.findByTestId('tool-approval-once')).toBeTruthy();
  expect(screen.queryByTestId('tool-approval-always')).toBeNull();
  fireEvent.press(screen.getByTestId('tool-approval-once'));
  await pending;
});
