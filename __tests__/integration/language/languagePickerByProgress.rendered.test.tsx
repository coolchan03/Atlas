/**
 * The language choice is a dropdown, and the languages are listed with the one you have got furthest in first.
 * Opening the dropdown and reading the options shows that order; picking one switches the language.
 */
import React from 'react';
import { render, fireEvent, within } from '@testing-library/react-native';

const mockNav = { navigate: jest.fn(), goBack: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => mockNav,
  useRoute: () => ({ params: {} }),
}));

import { LanguageScreen } from '../../../src/language/LanguageScreen';
import { useLanguage } from '../../../src/language/store';

beforeEach(() => useLanguage.setState({
  language: 'es-ES', content: {}, xp: 0, streak: { day: '', count: 0 },
  progress: { 'fr-FR': { a: { stars: 3, lessons: 4 }, b: { stars: 1, lessons: 2 } }, 'de-DE': { a: { stars: 1, lessons: 1 } } },
}));

it('lists the languages furthest along first, in a dropdown', () => {
  const screen = render(<LanguageScreen />);
  fireEvent.press(screen.getByTestId('language-select'));
  const options = screen.getAllByRole('radio');
  const names = options.map((o) => within(o).getAllByText(/.+/)[0].props.children);
  expect(names.slice(0, 3)).toEqual(['French', 'German', 'Spanish']);
});
