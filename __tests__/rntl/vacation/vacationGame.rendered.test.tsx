/** The trip games as the person sees them: a pair is matched by tapping a picture and then its word; a typed word is checked against the picture. */
import React from 'react';
import { fireEvent, render, within } from '@testing-library/react-native';
import { VacationGameScreen } from '../../../src/vacation/VacationGameScreen';
import { useVacation } from '../../../src/vacation/store';

let mockMode: 'match' | 'picture' = 'match';
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ params: { language: 'Spanish', mode: mockMode } }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setOptions: jest.fn() }),
}));

const WORDS = [
  { en: 'Hello', t: 'Hola', emoji: '👋' },
  { en: 'Water', t: 'Agua', emoji: '💧' },
  { en: 'Bread', t: 'Pan', emoji: '🍞' },
  { en: 'Thank you', t: 'Gracias', emoji: '🙏' },
];

beforeEach(() => {
  useVacation.setState({ packs: {} });
  useVacation.getState().addWords('Spanish', WORDS);
});

/** The tile id of the picture or word with this label. */
const idOf = (screen: ReturnType<typeof render>, side: 'emoji' | 'word', label: string) => {
  const tile = [0, 1, 2, 3].find((id) => screen.queryByTestId(`match-${side}-${id}`)?.props.accessibilityLabel === label);
  if (tile === undefined) throw new Error(`no ${side} tile for ${label}`);
  return tile;
};

test('matching: tapping a picture and then its word makes a pair; a wrong pair is refused', () => {
  mockMode = 'match';
  const screen = render(<VacationGameScreen />);

  fireEvent.press(screen.getByTestId(`match-emoji-${idOf(screen, 'emoji', '🍞')}`));
  fireEvent.press(screen.getByTestId(`match-word-${idOf(screen, 'word', 'Pan')}`));
  expect(screen.getByTestId('match-status').props.children).toBe('Matched 1 of 4.');

  fireEvent.press(screen.getByTestId(`match-emoji-${idOf(screen, 'emoji', '💧')}`));
  fireEvent.press(screen.getByTestId(`match-word-${idOf(screen, 'word', 'Hola')}`));
  expect(screen.getByTestId('match-status').props.children).toBe('Not a pair. Try again.');
});

test('typing: the word for the picture is checked, ignoring accents and capitals; a wrong word shows the right one', () => {
  mockMode = 'picture';
  const screen = render(<VacationGameScreen />);
  const shown = screen.getByTestId('picture-emoji').props.children;
  const word = WORDS.find((w) => w.emoji === shown)!;

  fireEvent.changeText(screen.getByTestId('picture-answer'), word.t.toUpperCase());
  fireEvent.press(screen.getByTestId('picture-check'));
  expect(screen.getByTestId('picture-result').props.children).toBe('Right.');

  fireEvent.press(screen.getByTestId('picture-next'));
  const next = WORDS.find((w) => w.emoji === screen.getByTestId('picture-emoji').props.children)!;
  fireEvent.changeText(screen.getByTestId('picture-answer'), next.en === 'Hello' ? 'adios' : 'hola');
  fireEvent.press(screen.getByTestId('picture-check'));
  expect(within(screen.getByTestId('picture-result')).getByText(new RegExp(`The word is ${next.t}\\.`))).toBeTruthy();
});
