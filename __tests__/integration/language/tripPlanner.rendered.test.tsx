/**
 * Trip planner: from the language board, open the planner, say where and when you travel by
 * train, and see the phrases for that trip (German, train words, winter words) on screen.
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
import { VacationBasicsScreen } from '../../../src/language/VacationBasicsScreen';
import { useLanguage } from '../../../src/language/store';

beforeEach(() => useLanguage.setState({ language: 'de-DE', content: {}, progress: {}, xp: 0, streak: { day: '', count: 0 } }));

it('opens the trip planner, plans a December train trip, and shows its phrases', () => {
  const board = render(<LanguageScreen />);
  fireEvent.press(board.getByTestId('language-vacation'));
  expect(mockNav.navigate).toHaveBeenCalledWith('VacationBasics');

  const planner = render(<VacationBasicsScreen />);
  fireEvent.changeText(planner.getByTestId('trip-city'), 'Frankfurt');
  fireEvent.changeText(planner.getByTestId('trip-country'), 'Germany');
  fireEvent.changeText(planner.getByTestId('trip-date'), '2026-12-17');
  fireEvent.changeText(planner.getByTestId('trip-concerns'), 'Is the station far from the hotel?');
  fireEvent.press(planner.getByTestId('trip-plan-button'));

  expect(planner.getByText('Frankfurt, Germany')).toBeTruthy();
  expect(planner.getByText('Wann fährt der Zug ab?')).toBeTruthy();
  expect(planner.getByText('Es ist sehr kalt.')).toBeTruthy();
  expect(planner.getByText('Your question: Is the station far from the hotel?')).toBeTruthy();
  expect(planner.getByTestId('culture-Christmas market')).toBeTruthy();
  expect(planner.getByText(/Christkindlesmarkt/)).toBeTruthy();
});

it('labels the phrases and the culture notes as needing a native check, since none is checked yet', () => {
  const planner = render(<VacationBasicsScreen />);
  fireEvent.changeText(planner.getByTestId('trip-city'), 'Frankfurt');
  fireEvent.changeText(planner.getByTestId('trip-country'), 'Germany');
  fireEvent.changeText(planner.getByTestId('trip-date'), '2026-12-17');
  fireEvent.press(planner.getByTestId('trip-plan-button'));

  // Each phrase section says so under its title, and the phrases are on screen with it.
  expect(planner.getAllByTestId('trip-needs-check').length).toBeGreaterThan(1);
  expect(planner.getByText('Wann fährt der Zug ab?')).toBeTruthy();
  // Every culture note on the trip carries the label too.
  expect(within(planner.getByTestId('culture-Christmas market')).getByText('Needs a native check')).toBeTruthy();
  expect(within(planner.getByTestId('culture-Tipping')).getByText('Needs a native check')).toBeTruthy();
});
