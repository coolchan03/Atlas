import React from 'react';
import { render, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { ToolApprovalHost } from '../../../src/components/ToolApprovalHost';
import { runGatedTool } from '../../../src/services/tools/toolGate';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import type { ToolCall, ToolResult } from '../../../src/services/tools/types';

const CHAT = 'rntl-coding-run';
const done = (name: string): ToolResult => ({ name, content: `${name} done`, durationMs: 1 });
const edit = (id: string): ToolCall => ({ id, name: 'manage_document', arguments: { action: 'save', path: 'a.ts', content: '1' } });

beforeEach(() => {
  useToolApprovals.setState({ allowedByChat: {}, alwaysAllowed: [], runGranted: {} });
  useToolAudit.setState({ entries: [] });
  useProjectStore.setState({ projects: [
    { id: 'p-code', name: 'App', description: '', systemPrompt: '', kind: 'coding', createdAt: '', updatedAt: '' },
  ] as never });
  useChatStore.setState({ conversations: [
    { id: CHAT, agentId: 'coder', kind: 'coding', projectId: 'p-code', messages: [] },
  ] as never });
});

it('offers Allow all in this chat in a coding chat and then runs later coding tools without a prompt', async () => {
  render(<ToolApprovalHost />);
  const run = jest.fn(async () => done('manage_document'));
  const first = runGatedTool(edit('r1'), CHAT, run);
  expect(await screen.findByText(/One tap lets the Coder build/)).toBeTruthy();
  expect(screen.getByText('Allow all in this chat')).toBeTruthy();
  fireEvent.press(screen.getByTestId('tool-approval-run'));
  expect((await first).content).toBe('manage_document done');
  await waitFor(() => expect(screen.queryByTestId('tool-approval')).toBeNull());
  expect(useToolApprovals.getState().runGranted?.[CHAT]).toBe(true);

  const later = jest.fn(async () => done('manage_document'));
  await runGatedTool(edit('r2'), CHAT, later);
  expect(later).toHaveBeenCalledTimes(1);
  expect(screen.queryByTestId('tool-approval')).toBeNull();
});
