/** Analysis tools: science branches show in the list, search by branch, and a branch method runs. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalysisToolsScreen } from '../../../src/screens/AnalysisToolsScreen';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

it('shows the branches of science, finds methods by branch and runs one', () => {
  const view = render(<AnalysisToolsScreen />);
  expect(view.getAllByText('Astronomy').length).toBeGreaterThan(0);
  expect(view.getAllByText('Chemistry').length).toBeGreaterThan(0);
  expect(view.getAllByText('Meteorology').length).toBeGreaterThan(0);

  fireEvent.changeText(view.getByTestId('analysis-search'), 'astronomy');
  expect(view.getByTestId('analysis-method-escape-velocity')).toBeTruthy();
  expect(view.getByTestId('analysis-method-orbital-period')).toBeTruthy();
  expect(view.queryByTestId('analysis-method-eoq')).toBeNull();

  fireEvent.press(view.getByTestId('analysis-method-escape-velocity'));
  expect(view.getByTestId('analysis-branch')).toHaveTextContent('Astronomy');
  fireEvent.press(view.getByTestId('analysis-example'));
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getByTestId('analysis-headline')).toHaveTextContent('The escape velocity from Earth is 11.1862 km/s.');

  fireEvent.changeText(view.getByTestId('analysis-search'), 'physics');
  expect(view.getByTestId('analysis-method-ohms-law')).toBeTruthy();
  expect(view.getByTestId('analysis-method-kinematics')).toBeTruthy();
  expect(view.queryByTestId('analysis-method-eoq')).toBeNull();
});
