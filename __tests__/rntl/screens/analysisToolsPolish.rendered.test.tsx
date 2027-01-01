/** Analysis tools: a search hides the recent list when it does not match, and errors are announced. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalysisToolsScreen } from '../../../src/screens/AnalysisToolsScreen';
import { useKept } from '../../../src/drafts/keptText';

jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));

beforeEach(() => {
  useKept.setState({ drafts: {}, recents: {} });
});

it('hides recent methods that do not match the search and shows a polite empty message', () => {
  useKept.setState({ recents: { 'analysis-methods': ['eoq'] } });
  const view = render(<AnalysisToolsScreen />);
  expect(view.getByTestId('analysis-recent-eoq')).toBeTruthy();

  fireEvent.changeText(view.getByTestId('analysis-search'), 'zzzz no method');
  expect(view.queryByTestId('analysis-recent-eoq')).toBeNull();
  expect(view.getByTestId('analysis-no-match').props.accessibilityLiveRegion).toBe('polite');
  expect(view.getByTestId('analysis-search').props.returnKeyType).toBe('search');

  fireEvent.changeText(view.getByTestId('analysis-search'), 'eoq');
  expect(view.getByTestId('analysis-method-eoq')).toBeTruthy();
});

it('marks a bad figure error as an alert', () => {
  const view = render(<AnalysisToolsScreen />);
  fireEvent.press(view.getByTestId('analysis-method-eoq'));
  fireEvent.press(view.getByTestId('analysis-example'));
  fireEvent.changeText(view.getByTestId('analysis-field-demand'), 'lots');
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getByTestId('analysis-error').props.accessibilityRole).toBe('alert');
});
