/** Analysis tools: pick a method, fill in the example, run it, and see a plain error when a figure is wrong. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalysisToolsScreen } from '../../../src/screens/AnalysisToolsScreen';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('works out an order quantity and explains a bad figure', () => {
  const view = render(<AnalysisToolsScreen />);
  fireEvent.press(view.getByTestId('analysis-method-eoq'));
  fireEvent.press(view.getByTestId('analysis-example'));
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getByTestId('analysis-headline').props.children).toContain('Order 141.4214 units');

  fireEvent.changeText(view.getByTestId('analysis-field-demand'), 'lots');
  expect(view.queryByTestId('analysis-headline')).toBeNull();
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getByTestId('analysis-error').props.children).toBe('Demand must be a number (got "lots").');
});
