/** Vacation pause as the person sees it: type the dates, pause, see the range listed; a reversed range is refused and the days are really paused. */
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { VacationPauseSection } from '../../../src/schedule/VacationPauseSection';
import { useVacationPauses } from '../../../src/schedule/vacationStore';
import { isPaused } from '../../../src/schedule/vacation';

beforeEach(() => useVacationPauses.setState({ pauses: [] }));

test('a typed vacation pauses the scheduled days; a reversed range is refused', () => {
  const screen = render(<VacationPauseSection />);

  fireEvent.changeText(screen.getByTestId('vacation-from'), '2026-12-20');
  fireEvent.changeText(screen.getByTestId('vacation-to'), '2026-12-27');
  fireEvent.press(screen.getByTestId('vacation-add'));

  const [saved] = useVacationPauses.getState().pauses;
  expect(screen.getByText('2026-12-20 to 2026-12-27')).toBeTruthy();
  expect(isPaused(new Date(2026, 11, 24, 9).getTime(), useVacationPauses.getState().pauses)).toBe(true);
  expect(isPaused(new Date(2027, 0, 2, 9).getTime(), useVacationPauses.getState().pauses)).toBe(false);

  fireEvent.changeText(screen.getByTestId('vacation-from'), '2026-12-30');
  fireEvent.changeText(screen.getByTestId('vacation-to'), '2026-12-01');
  fireEvent.press(screen.getByTestId('vacation-add'));
  expect(screen.getByTestId('vacation-error').props.children).toBe('The vacation ends before it starts.');
  expect(useVacationPauses.getState().pauses).toHaveLength(1);

  fireEvent.press(screen.getByTestId(`vacation-remove-${saved.id}`));
  expect(useVacationPauses.getState().pauses).toHaveLength(0);
});
