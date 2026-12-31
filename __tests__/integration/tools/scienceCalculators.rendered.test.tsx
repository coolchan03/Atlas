/** The science and maths tools are used by hand: from the Tools library to a tapped element and a worked answer. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalysisToolsScreen } from '../../../src/screens/AnalysisToolsScreen';
import { ToolsLibraryScreen } from '../../../src/toolsLibrary/ToolsLibraryScreen';

const mockNavigate = jest.fn();
let mockParams: object | undefined;
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn(), canGoBack: () => false }),
  useRoute: () => ({ params: mockParams }),
  useFocusEffect: () => {},
}));
jest.mock('../../../src/shell/destinations', () => ({ ...jest.requireActual('../../../src/shell/destinations'), go: (...args: unknown[]) => mockNavigate(...args) }));

it('opens the periodic table from the Science data tool and works out a molar mass', () => {
  const library = render(<ToolsLibraryScreen />);
  fireEvent.changeText(library.getByTestId('tools-search'), 'Science data');
  fireEvent.press(library.getByTestId('tools-item-tool:science_data'));
  expect(mockNavigate).toHaveBeenLastCalledWith('AnalysisTools', { method: 'element' });
  fireEvent.press(library.getByTestId('tools-chat-tool:science_data'));
  expect(mockNavigate).toHaveBeenLastCalledWith('Chat', { starter: 'Use the Science data tool: ', scopedTools: ['science_data'] });
  library.unmount();

  mockParams = { method: 'element' };
  const view = render(<AnalysisToolsScreen />);
  fireEvent.press(view.getByTestId('element-Fe'));
  expect(view.getByTestId('analysis-headline')).toHaveTextContent('Iron (Fe), atomic mass 55.845.');

  // A narrow screen shows the list again behind a button; a wide one keeps it beside the form.
  if (view.queryByTestId('analysis-back')) fireEvent.press(view.getByTestId('analysis-back'));
  fireEvent.press(view.getByTestId('analysis-method-molar-mass'));
  fireEvent.changeText(view.getByTestId('analysis-field-formula'), 'H2O');
  fireEvent.changeText(view.getByTestId('analysis-field-grams'), '36');
  fireEvent.press(view.getByTestId('analysis-run'));
  expect(view.getByTestId('analysis-headline')).toHaveTextContent('H2O: 18.015 g/mol. 36 g is 1.9983 mol.');
});
