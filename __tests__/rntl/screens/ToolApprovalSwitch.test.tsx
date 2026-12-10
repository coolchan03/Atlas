/**
 * A tool that can change things or reach outside the phone needs a yes for each chat. The chat's tool list shows
 * "Allow in this chat" for it: switching it on lets the gate run the tool in that chat, switching it off refuses it again.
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
import { useChatStore } from '../../../src/stores/chatStore';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'plans';
const TOOL = 'write_file';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });

beforeEach(() => {
  mockParams = { conversationId: CHAT };
  useToolApprovals.setState({ allowedByChat: {} });
  useToolAudit.setState({ entries: [] });
  useChatStore.setState({ conversations: [
    { id: CHAT, title: 'Plans', modelId: 'm', messages: [], createdAt: 'x', updatedAt: 'x' },
  ] as any });
});

it('lets a tool run in the chat once its "Allow in this chat" switch is on, and refuses it again when it is turned off', async () => {
  const screen = render(<ToolsScreen />);
  const allow = screen.getByTestId(`tool-approve-${TOOL}`);
  const call: ToolCall = { id: 'c1', name: TOOL, arguments: { path: 'notes.txt' } };
  const run = jest.fn(async () => done(TOOL));

  fireEvent(allow, 'valueChange', true);
  expect(useToolApprovals.getState().allowedByChat[CHAT]).toEqual([TOOL]);
  const ran = await runGatedTool(call, CHAT, run);
  expect(run).toHaveBeenCalledTimes(1);
  expect(ran.content).toBe(`${TOOL} done`);

  fireEvent(screen.getByTestId(`tool-approve-${TOOL}`), 'valueChange', false);
  const refused = await runGatedTool(call, CHAT, run);
  expect(run).toHaveBeenCalledTimes(1);
  expect(refused.error).toMatch(/needs the person's yes/);
});
