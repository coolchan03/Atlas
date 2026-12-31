/** Charts appear with an analysis result, and the model can be asked what the result means. Only the engine is faked. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { AnalysisToolsScreen } from '../../../src/screens/AnalysisToolsScreen';
import { METHODS, exampleValues, runMethod } from '../../../src/analysis';
import { llmService } from '../../../src/services/llm';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useFocusEffect: () => {},
}));

it('draws every chartable method from its own figures', () => {
  for (const method of METHODS) {
    const out = runMethod(method.id, exampleValues(method));
    for (const chart of out.charts ?? []) {
      expect(chart.labels.length).toBeGreaterThan(1);
      expect(chart.values.every(Number.isFinite)).toBe(true);
    }
    // Instrumental variables gives one estimate, and most science and maths answers are a single value: nothing to draw.
    if (method.group === 'Science' || method.group === 'Maths' || ['t-test', 'sample-size'].includes(method.id)) continue;
    expect([method.id, (out.charts ?? []).length > 0]).toEqual([method.id, method.id !== 'iv']);
  }
});

it('shows a chart and writes the model\'s explanation under the result', async () => {
  const reply = jest.spyOn(llmService, 'generateResponse').mockImplementation(async (messages: any, options: any) => {
    options?.onStream?.({ content: 'Order about 141 units each time.' });
    expect(messages[1].content).toContain('Order plan');
    return 'Order about 141 units each time.';
  });
  const view = render(<AnalysisToolsScreen />);
  fireEvent.press(view.getByTestId('analysis-method-eoq'));
  fireEvent.press(view.getByTestId('analysis-example'));
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getAllByTestId('chart-card').length).toBeGreaterThan(0);
  fireEvent.press(view.getByTestId('explain-ask'));
  await waitFor(() => expect(view.getByText(/Order about 141 units each time/)).toBeTruthy());
  reply.mockRestore();
});
