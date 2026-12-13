import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { useVacation } from '../../../src/vacation/store';

const actions: OvernightActions = {
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 2),
  miniapp: jest.fn(async () => 'The page passed the checks.'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
};

beforeEach(() => {
  resetOvernightForTests();
  useVacation.setState({ packs: {} });
});

test('a trip language is added to the plan, and its saved words open the matching and typing games', () => {
  useVacation.getState().addWords('Spanish', [{ en: 'Hello', t: 'Hola', emoji: '👋' }]);
  const onPlay = jest.fn();
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} onPlayVacation={onPlay} />);

  expect(getByText('Spanish: 1 word saved')).toBeTruthy();
  fireEvent.press(getByTestId('overnight-play-match-spanish'));
  fireEvent.press(getByTestId('overnight-play-type-spanish'));
  expect(onPlay).toHaveBeenNthCalledWith(1, 'Spanish', 'match');
  expect(onPlay).toHaveBeenNthCalledWith(2, 'Spanish', 'picture');

  fireEvent.changeText(getByTestId('overnight-language-input'), 'Japanese');
  fireEvent.press(getByTestId('overnight-language-add'));
  expect(getByText('1. Trip words: Japanese')).toBeTruthy();
});
