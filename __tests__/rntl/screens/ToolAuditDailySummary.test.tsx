/**
 * The audit screen opens with a plain list of today's tool actions. An action logged today shows up there.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ToolAuditScreen } from '../../../src/screens/ToolAuditScreen';
import { useToolAudit } from '../../../src/services/tools/toolAudit';

beforeEach(() => {
  useToolAudit.setState({ entries: [] });
});

it("lists today's tool action in the daily summary", () => {
  useToolAudit.setState({
    entries: [{ id: 'today-1', tool: 'calculator', risk: 'read', inputSummary: 'expression=2+2', status: 'ok', at: Date.now(), durationMs: 1 }],
  } as never);

  const screen = render(<ToolAuditScreen />);
  expect(screen.getByText('Today: 1 action')).toBeTruthy();
  expect(screen.getByTestId('tool-audit-today-today-1')).toBeTruthy();
});
