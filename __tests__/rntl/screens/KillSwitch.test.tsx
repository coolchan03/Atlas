/**
 * Kill switch: pressing Stop all on the tools screen aborts a tool call that is already running,
 * and a tool call made after that is refused until the person releases the switch.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: undefined }),
}));

import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { useToolKillSwitch, trackToolAbort } from '../../../src/services/tools/killSwitch';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

beforeEach(() => {
  useToolKillSwitch.setState({ engaged: false });
  useToolApprovals.setState({ allowedByChat: {} });
});

it('refuses a running tool call after Stop all is pressed, and allows tools again after release', async () => {
  const screen = render(<ToolsScreen />);

  // A tool call that is running when the button is pressed.
  const controller = new AbortController();
  const untrack = trackToolAbort(controller);
  const running: ToolCall = { id: 'r1', name: 'calculator', arguments: { expression: '1+1' } };
  const runningRun = jest.fn(() => new Promise<ToolResult>((resolve) => {
    controller.signal.addEventListener('abort', () => resolve({ name: 'calculator', content: '', error: 'aborted', durationMs: 1 }));
  }));
  const inFlight = runGatedTool(running, 'chat-kill', runningRun);

  fireEvent.press(screen.getByTestId('tool-kill-switch'));
  expect(controller.signal.aborted).toBe(true);
  expect(useToolKillSwitch.getState().engaged).toBe(true);
  await inFlight;
  untrack();

  // A new call is refused while engaged.
  const next: ToolCall = { id: 'r2', name: 'calculator', arguments: { expression: '2+2' } };
  const nextRun = jest.fn(async () => ({ name: 'calculator', content: '4', durationMs: 1 }));
  const refused = await runGatedTool(next, 'chat-kill', nextRun);
  expect(nextRun).not.toHaveBeenCalled();
  expect(refused.error).toMatch(/kill switch/);

  // Release brings tool use back.
  fireEvent.press(screen.getByTestId('tool-kill-switch'));
  expect(useToolKillSwitch.getState().engaged).toBe(false);
  await runGatedTool(next, 'chat-kill', nextRun);
  expect(nextRun).toHaveBeenCalledTimes(1);
});

it('clears the per-chat tool yes answers when Stop all is pressed', () => {
  useToolApprovals.getState().allowForChat('chat-kill', 'write_file');
  const screen = render(<ToolsScreen />);
  fireEvent.press(screen.getByTestId('tool-kill-switch'));
  expect(useToolApprovals.getState().allowedByChat).toEqual({});
});
