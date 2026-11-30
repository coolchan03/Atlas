/** The Today card on Home: a reminder due before midnight, cards due for review and a stopped job each get a row that opens the right screen; nothing shows when nothing is waiting. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate, goBack: jest.fn() }) }));

it('lists what is waiting today and opens each, and stays hidden when empty', () => {
  installNativeBoundary({ fs: true });
  const rtl = requireRTL();
  const React = require('react');
  const { TodayCard } = require('../../src/screens/HomeScreen/components/TodayCard');
  const { useSchedule } = require('../../src/schedule/store');
  const { useCards } = require('../../src/cards/store');
  const { useTasks } = require('../../src/tasks/taskRegistry');
  const nav = { navigate: mockNavigate };
  useSchedule.setState({ tasks: [] }); useCards.setState({ cards: [] }); useTasks.setState({ tasks: [] });
  const empty = rtl.render(React.createElement(TodayCard, { navigation: nav }));
  expect(empty.queryByTestId('home-today')).toBeNull();

  const now = new Date(); now.setHours(8, 0, 0, 0); // a morning, so a 23:30 reminder is still ahead today
  jest.useFakeTimers({ now: now.getTime() });
  useSchedule.setState({ tasks: [{ id: 't1', name: 'Send the budget', kind: 'prompt', prompt: 'x', repeat: 'daily', hour: 23, minute: 30, enabled: true, createdAt: now.getTime() - 1000 }] });
  useCards.setState({ cards: [{ id: 'c1', front: 'Q', back: 'A', deck: 'Trip', kind: 'own', memory: { box: 1, due: 0 } }, { id: 'c2', front: 'Q2', back: 'A2', deck: 'Trip', kind: 'own', memory: { box: 1, due: 0 } }] });
  useTasks.setState({ tasks: [{ id: 'j1', type: 'transcribe', title: 'Transcribing the board meeting', status: 'failed', startedAt: 1, updatedAt: 2, retryable: true }] });
  const view = rtl.render(React.createElement(TodayCard, { navigation: nav }));
  expect(view.getByText('Send the budget')).toBeTruthy();
  expect(view.getByText('Today at 23:30')).toBeTruthy();
  expect(view.getByText('2 review cards are due')).toBeTruthy();
  expect(view.getByText('1 job needs a look')).toBeTruthy();
  expect(view.getByText('Transcribing the board meeting')).toBeTruthy();
  rtl.fireEvent.press(view.getByTestId('home-today-cards'));
  expect(mockNavigate).toHaveBeenLastCalledWith('ReviewCards');
  rtl.fireEvent.press(view.getByTestId('home-today-jobs'));
  expect(mockNavigate).toHaveBeenLastCalledWith('TaskCenter');
  rtl.fireEvent.press(view.getByTestId('home-today-task-t1'));
  expect(mockNavigate).toHaveBeenLastCalledWith('Schedule');
  jest.useRealTimers();
});
