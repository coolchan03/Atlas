/**
 * A tool that can change things or reach outside the phone needs a yes for each chat. The chat's approval switch allows or revokes those calls.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

let mockParams: any = {};
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: mockParams }),
}));

import { ToolsScreen } from '../../../src/screens/ToolsScreen';
import { ToolApprovalHost } from '../../../src/components/ToolApprovalHost';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { startTurn } from '../../../src/services/tools/fetchedText';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'plans';
const TOOL = 'manage_document';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
  mockParams = { conversationId: CHAT };
  startTurn(CHAT);
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} });
  useToolAudit.setState({ entries: [] });
  useProjectStore.setState({ projects: [
    { id: 'p-code', name: 'App', description: '', systemPrompt: '', kind: 'coding', createdAt: '', updatedAt: '' },
  ] as never });
  useChatStore.setState({ conversations: [
    { id: CHAT, title: 'Plans', modelId: 'm', kind: 'coding', agentId: 'coder', projectId: 'p-code', enabledTools: [TOOL], messages: [], createdAt: 'x', updatedAt: 'x' },
  ] as any });
});

it('lets a tool run in the chat once the chat approval switch is on, and refuses it again when it is turned off', async () => {
  const screen = render(<><ToolsScreen /><ToolApprovalHost /></>);
  const allow = screen.getByTestId('tool-approve-all');
  const call: ToolCall = { id: 'c1', name: TOOL, arguments: { action: 'save', path: 'notes.txt', content: 'new note' } };
  const run = jest.fn(async () => done(TOOL));

  fireEvent(allow, 'valueChange', true);
  expect(useToolApprovals.getState().allowedByChat[CHAT]).toContain(TOOL);
  const ran = await runGatedTool(call, CHAT, run);
  expect(run).toHaveBeenCalledTimes(1);
  expect(ran.content).toBe(`${TOOL} done`);

  fireEvent(screen.getByTestId('tool-approve-all'), 'valueChange', false);
  const refusedCall = runGatedTool(call, CHAT, run);
  fireEvent.press(await screen.findByTestId('tool-approval-deny'));
  const refused = await refusedCall;
  expect(run).toHaveBeenCalledTimes(1);
  expect(refused.error).toMatch(/did not allow the "manage_document" tool/);
});

it('shows the coding run switch for a coding chat and takes the permission back when it is turned off', async () => {
  const screen = render(<><ToolsScreen /><ToolApprovalHost /></>);
  expect(screen.getByText('Allow code runs in this chat')).toBeTruthy();
  fireEvent(screen.getByTestId('tool-run-approval'), 'valueChange', true);
  expect(useToolApprovals.getState().runGranted?.[CHAT]).toBe(true);

  const shell: ToolCall = { id: 's1', name: 'run_shell', arguments: { command: 'npm test' } };
  const run = jest.fn(async () => done('run_shell'));
  expect((await runGatedTool(shell, CHAT, run)).content).toBe('run_shell done');
  expect(run).toHaveBeenCalledTimes(1);

  fireEvent(screen.getByTestId('tool-run-approval'), 'valueChange', false);
  expect(useToolApprovals.getState().runGranted?.[CHAT]).toBeUndefined();
  startTurn(CHAT);
  const pending = runGatedTool({ ...shell, id: 's2' }, CHAT, run);
  fireEvent.press(await screen.findByTestId('tool-approval-deny'));
  expect((await pending).error).toMatch(/did not allow the "run_shell" tool/);
});
