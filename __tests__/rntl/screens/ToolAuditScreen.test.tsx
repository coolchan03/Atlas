/**
 * The audit screen lists every tool call on this phone, newest first. A call the gate runs shows up with its tool name.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ToolAuditScreen } from '../../../src/screens/ToolAuditScreen';
import { useToolAudit } from '../../../src/services/tools/toolAudit';
import { useToolApprovals } from '../../../src/services/tools/toolApprovals';
import { runGatedTool } from '../../../src/services/tools/toolGate';

beforeEach(() => {
  useToolAudit.setState({ entries: [] });
  useToolApprovals.setState({ allowedByChat: {} });
});

it('shows a tool call in the audit list, newest first', async () => {
  const empty = render(<ToolAuditScreen />);
  expect(empty.getByText('No tool calls yet.')).toBeTruthy();

  useToolApprovals.getState().allowForChat('chat-audit', 'write_file');
  await runGatedTool({ id: 'a1', name: 'write_file', arguments: { path: 'notes.txt' } }, 'chat-audit',
    async () => ({ name: 'write_file', content: 'saved', durationMs: 1 }));
  await runGatedTool({ id: 'a2', name: 'calculator', arguments: { expression: '2+2' } }, 'chat-audit',
    async () => ({ name: 'calculator', content: '4', durationMs: 1 }));

  const screen = render(<ToolAuditScreen />);
  const names = screen.getAllByText(/^(write_file|calculator)$/).map((n) => n.props.children);
  expect(names).toEqual(['calculator', 'write_file']);
  expect(screen.getByText('path=notes.txt')).toBeTruthy();
});
