/**
 * Audit D05: the audit screen shows who allowed a call, whether it ran, what came out, what it named and whether
 * anything was checked.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ToolAuditScreen } from '../../../src/screens/ToolAuditScreen';
import { auditDetails, useToolAudit } from '../../../src/services/tools/toolAudit';

beforeEach(() => { useToolAudit.setState({ entries: [] }); });

it('shows approval, execution, resources, output and verification separately', () => {
  useToolAudit.getState().record({
    tool: 'write_file', risk: 'write', inputSummary: 'path=notes.txt', status: 'ok', at: 10, durationMs: 5,
    ...auditDetails({
      tool: 'write_file', args: { path: 'notes.txt' }, status: 'ok', content: 'Saved notes.txt',
      approval: 'person-approved', executed: true,
    }),
  });
  const screen = render(<ToolAuditScreen />);
  expect(screen.getByText('Approval: approved by you · Ran: yes · Check: not checked')).toBeTruthy();
  expect(screen.getByText('Proposed: write_file(path=notes.txt)')).toBeTruthy();
  expect(screen.getByText('path=notes.txt')).toBeTruthy();
  expect(screen.getByText('Output: Saved notes.txt')).toBeTruthy();
  expect(screen.getByText('Resources named: notes.txt')).toBeTruthy();
  expect(screen.getByText(/Verification: The tool returned a result; no separate postcondition check/)).toBeTruthy();
});

it('shows a denied call as not run with nothing checked', () => {
  useToolAudit.getState().record({
    tool: 'run_shell', risk: 'execute', inputSummary: 'command=shutdown /s', status: 'refused', at: 11, durationMs: 1,
    ...auditDetails({
      tool: 'run_shell', args: { command: 'shutdown /s' }, status: 'refused', error: 'The person did not allow the "run_shell" tool.',
      approval: 'person-denied', executed: true,
    }),
  });
  const screen = render(<ToolAuditScreen />);
  expect(screen.getByText('Approval: you declined · Ran: no · Check: nothing to check')).toBeTruthy();
  expect(screen.queryByText(/Resources named:/)).toBeNull();
  expect(screen.getByText(/did not allow/)).toBeTruthy();
});
