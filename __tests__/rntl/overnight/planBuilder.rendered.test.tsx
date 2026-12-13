import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { useProjectStore } from '../../../src/stores/projectStore';

const actions: OvernightActions = {
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'The page passed the checks.'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
};

beforeEach(() => {
  resetOvernightForTests();
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Court cases' } as never] });
});

test('steps can be moved up and down, and a time or minute limit is set on the step it belongs to', () => {
  const { getByTestId, getByText, queryByText } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.press(getByTestId('overnight-add-summaries-p1'));
  expect(getByText("1. Today's briefing")).toBeTruthy();

  fireEvent.press(getByTestId('plan-down-0'));
  expect(getByText('1. Summaries of Court cases')).toBeTruthy();
  expect(queryByText("2. Today's briefing")).toBeTruthy();

  fireEvent.changeText(getByTestId('plan-minutes-0'), '30');
  expect(getByText('1. Summaries of Court cases, up to 30 min')).toBeTruthy();
});
