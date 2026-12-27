/** AG-023: the Models Performance panel shows only measured values and keeps unknown values unknown. */
import React from 'react';
import { act, render } from '@testing-library/react-native';

jest.mock('../../../src/theme', () => {
  const colors = {
    background: '#ffffff', surface: '#f7f7f7', border: '#dddddd', text: '#111111', textSecondary: '#555555', textMuted: '#777777', primary: '#0077aa', error: '#b00020',
  };
  return { useTheme: () => ({ colors }), useThemedStyles: (make: (c: typeof colors) => unknown) => make(colors) };
});

import { ModelPerformancePanel } from '../../../src/components/models/ModelPerformancePanel';
import { recordModelReply, recordModelTaskOutcome, resetModelPerformance } from '../../../src/services/modelPerformance';

beforeEach(() => { resetModelPerformance(); });

it('starts with explicit unknown values and updates from measured replies', () => {
  const view = render(<ModelPerformancePanel />);
  const initial = view.getAllByTestId('model-performance-line').map((node) => String(node.props.children)).join('\n');
  expect(initial).toContain('Time to first token: not reported by the runtime.');
  expect(initial).toContain('Backend actually reported by the runtime: unknown (no reply measured yet).');
  expect(initial).toContain('Task success: no measured task outcomes yet');

  act(() => {
    recordModelReply({ modelName: 'Local 3B', backend: 'htp', ttftMs: 750, tokensPerSecond: 22, ramMB: 1800, thermalLevel: 0 });
    recordModelTaskOutcome({ taskId: 't1', ok: true });
  });
  const updated = view.getAllByTestId('model-performance-line').map((node) => String(node.props.children)).join('\n');
  expect(updated).toContain('Time to first token: median 0.75 s (1 measured; latest 0.75 s).');
  expect(updated).toContain('Tokens per second: median 22.0 (1 measured; latest 22.0).');
  expect(updated).toContain('Memory reported by the runtime: RAM peak 1800 MB.');
  expect(updated).toContain('Backend actually reported by the runtime: NPU.');
  expect(updated).toContain('Task success: 1 of 1 succeeded (100%) in the latest 20-task window; 19 more real task outcomes needed for a full window.');
  expect(updated).not.toContain('VRAM');
});
