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

  fireEvent.press(screen.getByText('I have read this'));
  expect(screen.getByTestId('trip-board')).toBeTruthy();
  expect(useTripStore.getState().done).toContain('trip:trip-1:intro');
});
