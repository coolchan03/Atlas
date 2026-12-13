import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { parsePlanText, planToText } from '../../../src/overnight/planText';

const actions: OvernightActions = {
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'The page passed the checks.\nSaved as tip.html'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
};

beforeEach(() => resetOvernightForTests());

test('a mini-app brief is added to the plan from the builder', () => {
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} />);
  expect(getByTestId('overnight-miniapp-add').props.accessibilityState?.disabled).toBeTruthy();
  fireEvent.changeText(getByTestId('overnight-miniapp-name'), 'Tip calculator');
  fireEvent.changeText(getByTestId('overnight-miniapp-brief'), 'Split a bill between friends and add a tip');
  fireEvent.press(getByTestId('overnight-miniapp-add'));
  expect(getByText('1. Mini-app: Tip calculator')).toBeTruthy();
});

test('the text form writes and reads a mini-app line, and names what is missing', () => {
  const items = [{ kind: 'miniapp' as const, name: 'Tip calculator', brief: 'Split a bill,\n3 minutes of fun' }];
  const text = planToText(items, () => '');
  expect(text).toBe('miniapp: Tip calculator | Split a bill, 3 minutes of fun');
  const back = parsePlanText(text, () => undefined);
  expect(back.problems).toEqual([]);
  expect(back.items).toEqual([{ kind: 'miniapp', name: 'Tip calculator', brief: 'Split a bill, 3 minutes of fun' }]);
  expect(parsePlanText('miniapp: only a name', () => undefined).problems[0]).toMatch(/name \| what it should do/);
});
