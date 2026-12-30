/** Anything search can open must open without being handed a lesson, project or file. */
import React from 'react';
import { render } from '@testing-library/react-native';
import { ScoreEditorScreen } from '../../../src/screens/ScoreEditorScreen';
import { CrosswordScreen } from '../../../src/language/CrosswordScreen';
import { WordSearchScreen } from '../../../src/language/WordSearchScreen';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn(), addListener: () => () => {} }),
  useFocusEffect: () => {},
  useRoute: () => ({}),
}));

it('opens the score editor with no tune, as search and Tools do', () => {
  expect(() => render(<ScoreEditorScreen route={{}} />)).not.toThrow();
});

it.each([['crossword', CrosswordScreen], ['word search', WordSearchScreen]] as const)('asks for a lesson when the %s is opened without one', (_name, Screen) => {
  const view = render(<Screen />);
  expect(view.getByTestId('needs-lesson-open')).toBeTruthy();
});
