import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { useSchedule } from '../../../src/schedule/store';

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
  useSchedule.setState({ tasks: [] });
});

test('a plan can be scheduled for a time of day, and the schedule shows it and can remove it', () => {
  const { getByTestId, getByText, queryByTestId } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.changeText(getByTestId('overnight-schedule-time'), '07:30');
  fireEvent.press(getByTestId('overnight-schedule-repeat-weekdays'));
  fireEvent.press(getByTestId('overnight-schedule-save'));

  const [task] = useSchedule.getState().tasks;
  expect(task).toMatchObject({ kind: 'overnight', hour: 7, minute: 30, repeat: 'weekdays', plan: [{ kind: 'briefing' }] });
  expect(getByText(/Scheduled: .*7:30/)).toBeTruthy();

  fireEvent.press(getByTestId(`overnight-scheduled-remove-${task.id}`));
  expect(useSchedule.getState().tasks).toEqual([]);
  expect(queryByTestId(`overnight-scheduled-${task.id}`)).toBeNull();
});

test('a time that is not clear is not saved, and the card says what to type', () => {
  const { getByTestId } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.changeText(getByTestId('overnight-schedule-time'), 'soon');
  fireEvent.press(getByTestId('overnight-schedule-save'));

  expect(useSchedule.getState().tasks).toEqual([]);
  expect(getByTestId('overnight-schedule-error').props.children).toBe('Type a time like 07:30.');
});
