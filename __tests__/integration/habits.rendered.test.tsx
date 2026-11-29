/** Habits: add one from a preset and a yes or no habit of your own, log today (number, +1, check), see the streak and week update, get a daily reminder, and see a bad amount refused. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

it('adds habits, logs today, shows streaks and the week, and sets a reminder', async () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { HabitsScreen } = require('../../src/habits/HabitsScreen');
  const { useHabits } = require('../../src/habits/store');
  const { useSchedule } = require('../../src/schedule/store');
  const { dateKey } = require('../../src/habits/habits');
  useHabits.setState({ habits: [], log: {} }); useSchedule.setState({ tasks: [] });
  const view = rtl.render(React.createElement(HabitsScreen));
  expect(view.getByTestId('habit-none')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('habit-preset-Water'));
  rtl.fireEvent.changeText(view.getByTestId('habit-custom'), 'Stretch');
  rtl.fireEvent.press(view.getByTestId('habit-add-custom'));
  const [water, stretch] = useHabits.getState().habits;
  expect(water).toMatchObject({ name: 'Water', goal: 8 });
  expect(view.queryByTestId('habit-preset-Water')).toBeNull(); // already added

  // Yesterday was done for both, so logging today makes streaks of 2.
  const yesterday = dateKey(Date.now() - 864e5);
  useHabits.getState().set(water.id, yesterday, 9); useHabits.getState().set(stretch.id, yesterday, 1);
  rtl.fireEvent.changeText(view.getByTestId(`habit-value-${water.id}`), '7');
  expect(view.getByTestId(`habit-streak-${water.id}`).props.children.join('')).toMatch(/Streak: 1 day · this week 1 of 7/);
  rtl.fireEvent.press(view.getByTestId(`habit-plus-${water.id}`)); // 7 + 1 = 8: the goal
  expect(view.getByTestId(`habit-streak-${water.id}`).props.children.join('')).toMatch(/Streak: 2 days · this week 2 of 7/);
  rtl.fireEvent.press(view.getByTestId(`habit-toggle-${stretch.id}`));
  expect(view.getByText('Done today (tap to undo)')).toBeTruthy();
  expect(view.getByTestId(`habit-streak-${stretch.id}`).props.children.join('')).toMatch(/Streak: 2 days/);
  rtl.fireEvent.press(view.getByTestId(`habit-toggle-${stretch.id}`)); // undo
  expect(view.getByText('Mark done today')).toBeTruthy();

  // A negative amount is refused and nothing is saved.
  const alert = jest.spyOn(require('react-native').Alert, 'alert').mockImplementation(() => undefined);
  rtl.fireEvent.changeText(view.getByTestId(`habit-value-${water.id}`), '-3');
  expect(alert).toHaveBeenCalledWith('Cannot save', expect.stringMatching(/0 to 1,000,000/));
  expect(useHabits.getState().log[water.id][dateKey(Date.now())]).toBe(8);

  rtl.fireEvent.press(view.getByTestId(`habit-remind-${water.id}`));
  expect(useSchedule.getState().tasks[0]).toMatchObject({ name: 'Log Water', repeat: 'daily', hour: 20 });
  expect(view.getByTestId('habit-note')).toBeTruthy();
});
