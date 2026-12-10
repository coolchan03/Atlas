/**
 * The learn-a-language screen picks its language from a dropdown: the current language shows
 * in one field, and a list opens only when the field is tapped, so a stray tap cannot switch it.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
}));

import { LanguageScreen } from '../../../src/language/LanguageScreen';
import { useLanguage } from '../../../src/language/store';
import { LANGUAGES } from '../../../src/language/languageService';

beforeEach(() => useLanguage.setState({ language: 'es-ES', level: 1, content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 }, listening: {}, myWords: {}, tips: {}, memory: {} }));

it('shows the current language in a dropdown and switches only when a language is picked from the list', () => {
  const other = LANGUAGES.find((l) => l.code !== 'es-ES')!;
  const screen = render(<LanguageScreen />);

  // The list is closed until the field is tapped: the option is not reachable yet.
  expect(screen.queryByTestId(`language-select-${other.code}`)).toBeNull();
  expect(screen.getByLabelText(/^Language: /)).toBeTruthy();

  fireEvent.press(screen.getByTestId('language-select'));
  fireEvent.press(screen.getByTestId(`language-select-${other.code}`));

  expect(useLanguage.getState().language).toBe(other.code);
});
