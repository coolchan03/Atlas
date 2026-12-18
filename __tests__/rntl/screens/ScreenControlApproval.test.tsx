/**
 * Screen control on Windows: looking at the screen asks first, and so does each click, typed text or key press. A click
 * is refused outright when the same turn already read text from a web page, so a page cannot drive the mouse.
 */
import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ToolApprovalHost } from '../../../src/components/ToolApprovalHost';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { markFetchedText, startTurn } from '../../../src/services/tools/fetchedText';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'screen-control-chat';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
  useToolApprovals.setState({ allowedByChat: {} });
  useToolAudit.setState({ entries: [] });
  startTurn(CHAT);
});

it('asks before the screen is looked at, and says it reads what is on the screen', async () => {
  render(<ToolApprovalHost />);
  const look: ToolCall = { id: 'look-1', name: 'screen_look', arguments: {} };
  const run = jest.fn(async () => done('screen_look'));

  const pending = runGatedTool(look, CHAT, run);

  expect(await screen.findByText('Allow the "screen_look" tool?')).toBeTruthy();
  expect(screen.getByText(/what is on the screen/)).toBeTruthy();
  expect(run).not.toHaveBeenCalled();

  fireEvent.press(screen.getByTestId('tool-approval-once'));
  expect((await pending).content).toBe('screen_look done');
  expect(run).toHaveBeenCalledTimes(1);
});

it('asks before a click runs, shows the point it will click, and does not click when denied', async () => {
  render(<ToolApprovalHost />);
  const click: ToolCall = { id: 'click-1', name: 'screen_click', arguments: { element: 3 } };
  const run = jest.fn(async () => done('screen_click'));

  const pending = runGatedTool(click, CHAT, run);

  expect(await screen.findByText(/It controls this computer/)).toBeTruthy();
  expect(screen.getByText('element=3')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-approval-deny'));

  expect((await pending).error).toMatch(/did not allow the "screen_click" tool/);
  expect(run).not.toHaveBeenCalled();
});

it('refuses a click without asking once the turn has read text from a web page', async () => {
  render(<ToolApprovalHost />);
  markFetchedText(CHAT);
  const click: ToolCall = { id: 'click-2', name: 'screen_key', arguments: { keys: 'enter' } };
  const run = jest.fn(async () => done('screen_key'));

  const refused = await runGatedTool(click, CHAT, run);

  expect(refused.error).toMatch(/already read text from outside/);
  expect(run).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByTestId('tool-approval')).toBeNull());
});
