/**
 * Vacation board: with a trip active, the language screen shows the trip board instead of the regular course.
 * The person says how much they know, reads the culture introduction from the board, and returns to the board.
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
import { useTripStore } from '../../../src/language/tripStore';
import { isoDateAfter } from '../../../src/language/tripPlanner';

beforeEach(() => {
  useLanguage.setState({ language: 'de-DE', content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 } });
  useTripStore.setState({
    trips: [{ id: 'trip-1', city: 'Frankfurt', country: 'Germany', mode: 'train', startDate: isoDateAfter(7), concerns: '', notes: [], createdAt: 0 }],
    activeId: 'trip-1',
    done: [],
  });
});

it('asks how much you know, then opens the culture introduction from the trip board', () => {
  const screen = render(<LanguageScreen />);
  expect(screen.getByTestId('trip-level-question')).toBeTruthy();

  fireEvent.press(screen.getByLabelText('A little'));
  expect(screen.getByTestId('trip-board')).toBeTruthy();
  expect(screen.getAllByText('Culture and language').length).toBeGreaterThan(0);

  fireEvent.press(screen.getByTestId('space-trip:trip-1:intro'));
  expect(screen.getByTestId('trip-intro')).toBeTruthy();

  while (!screen.queryByTestId('culture-finish')) fireEvent.press(screen.getByTestId('culture-next'));
  fireEvent.press(screen.getByTestId('culture-finish'));
  expect(screen.getByTestId('trip-board')).toBeTruthy();
  expect(useTripStore.getState().done).toContain('trip:trip-1:intro');
});

/** Every square before the trip check, so the check is open. Extra keys are harmless: the board only reads the ones it draws. */
const allSquaresBeforeCheck = (): string[] => ['trip:trip-1:intro', ...Array.from({ length: 20 }, (_, i) => `trip:trip-1:section-${i}`)];

describe('trip board squares', () => {
  beforeEach(() => {
    useLanguage.setState({ language: 'de-DE', content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 } });
    useTripStore.setState({
      trips: [{ id: 'trip-1', city: 'Frankfurt', country: 'Germany', mode: 'train', startDate: isoDateAfter(7), concerns: '', notes: [], createdAt: 0 }],
      activeId: 'trip-1',
      done: [],
    });
  });

  /** Opens the board at the "A little" level, the usual first path through the trip. */
  const openBoard = () => {
    const screen = render(<LanguageScreen />);
    fireEvent.press(screen.getByLabelText('A little'));
    return screen;
  };

  it('steps through the culture presentation one note at a time and finishes once', () => {
    const screen = openBoard();
    fireEvent.press(screen.getByTestId('space-trip:trip-1:intro'));
    expect(screen.getByTestId('culture-presentation')).toBeTruthy();
    expect(screen.getByTestId('culture-progress').props.children).toMatch(/^1 of \d+$/);

    fireEvent.press(screen.getByTestId('culture-next'));
    expect(screen.getByTestId('culture-progress').props.children).toMatch(/^2 of \d+$/);
    fireEvent.press(screen.getByTestId('culture-back'));
    expect(screen.getByTestId('culture-progress').props.children).toMatch(/^1 of \d+$/);

    let guard = 0;
    while (!screen.queryByTestId('culture-finish') && guard++ < 50) fireEvent.press(screen.getByTestId('culture-next'));
    expect(useTripStore.getState().done).not.toContain('trip:trip-1:intro');
    fireEvent.press(screen.getByTestId('culture-finish'));
    expect(useTripStore.getState().done).toContain('trip:trip-1:intro');
    expect(screen.getByTestId('trip-board')).toBeTruthy();
  });

  it('marks a phrase section done from its square', () => {
    useTripStore.setState({ done: ['trip:trip-1:intro'] });
    const screen = openBoard();
    fireEvent.press(screen.getByTestId('space-trip:trip-1:section-0'));
    expect(screen.getByTestId('trip-section')).toBeTruthy();
    fireEvent.press(screen.getByText('Done with this section'));
    expect(useTripStore.getState().done).toContain('trip:trip-1:section-0');
    expect(screen.getByTestId('trip-board')).toBeTruthy();
  });

  it('passes the trip check at 70% and records it on the board', () => {
    useTripStore.setState({ done: allSquaresBeforeCheck() });
    const planner = require('../../../src/language/tripPlanner');
    const quiz = [
      { prompt: 'Train?', options: ['Zug', 'Bus'], answer: 'Zug' },
      { prompt: 'Station?', options: ['Bahnhof', 'Hafen'], answer: 'Bahnhof' },
      { prompt: 'Snow?', options: ['Schnee', 'Regen'], answer: 'Schnee' },
    ];
    jest.spyOn(planner, 'buildTripQuiz').mockReturnValue(quiz);
    const screen = openBoard();
    fireEvent.press(screen.getByTestId('space-trip:trip-1:check'));
    expect(screen.getByTestId('trip-check')).toBeTruthy();
    for (let i = 0; i < quiz.length; i++) {
      fireEvent.press(screen.getByLabelText(quiz[i].answer));
      fireEvent.press(screen.getByText(i + 1 < quiz.length ? 'Next question' : 'See my score'));
    }
    expect(screen.getByTestId('trip-check-result')).toBeTruthy();
    expect(screen.getByText('Score 3 of 3')).toBeTruthy();
    expect(screen.getByText('Trip check passed.')).toBeTruthy();
    expect(useTripStore.getState().done).toContain('trip:trip-1:check');
    jest.restoreAllMocks();
  });

  it('does not pass the check below 70%, and leaves it open', () => {
    useTripStore.setState({ done: allSquaresBeforeCheck() });
    const planner = require('../../../src/language/tripPlanner');
    const quiz = [
      { prompt: 'Train?', options: ['Zug', 'Bus'], answer: 'Zug' },
      { prompt: 'Station?', options: ['Bahnhof', 'Hafen'], answer: 'Bahnhof' },
      { prompt: 'Snow?', options: ['Schnee', 'Regen'], answer: 'Schnee' },
    ];
    jest.spyOn(planner, 'buildTripQuiz').mockReturnValue(quiz);
    const screen = openBoard();
    fireEvent.press(screen.getByTestId('space-trip:trip-1:check'));
    for (let i = 0; i < quiz.length; i++) {
      fireEvent.press(screen.getByLabelText(i === 0 ? 'Bus' : quiz[i].options[1]));
      fireEvent.press(screen.getByText(i + 1 < quiz.length ? 'Next question' : 'See my score'));
    }
    expect(screen.getByText('Score 0 of 3')).toBeTruthy();
    expect(screen.getByText('Not yet. Practise the sections and try again.')).toBeTruthy();
    expect(useTripStore.getState().done).not.toContain('trip:trip-1:check');
    jest.restoreAllMocks();
  });
});
