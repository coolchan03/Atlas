/** Results from the tools can be copied in one tap, and the button says it worked. */
import { installNativeBoundary, requireRTL } from '../harness/nativeBoundary';

installNativeBoundary({ fs: true });
const React = require('react');
const { Clipboard } = require('react-native');
const { NavigationContainer } = require('@react-navigation/native');
const { render, fireEvent, cleanup } = requireRTL();

afterEach(cleanup);

const mount = (Screen: any) => render(React.createElement(NavigationContainer, null, React.createElement(Screen)));

it('copies a field calculator result and says so', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { FieldCalcScreen } = require('../../src/screens/FieldCalcScreen');
  const ui = mount(FieldCalcScreen);
  fireEvent.press(ui.getByTestId('solar-copy'));
  expect(copied).toHaveBeenLastCalledWith('334 W panel');
  expect(ui.getByTestId('solar-copy')).toHaveTextContent('Copied');
  copied.mockRestore();
});

it('copies a converted amount', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const { useCurrency } = require('../../src/currency/store');
  useCurrency.getState().set({ from: 'USD', to: 'EUR', amount: '10' });
  useCurrency.getState().setOwn('USD>EUR', 0.5);
  const { CurrencyScreen } = require('../../src/currency/CurrencyScreen');
  const ui = mount(CurrencyScreen);
  fireEvent.press(ui.getByTestId('currency-copy'));
  expect(copied.mock.calls[0][0]).toContain('5');
  expect(copied.mock.calls[0][0]).toContain('EUR');
  copied.mockRestore();
});

it('clears finished tasks in one tap and keeps the failed one', () => {
  const { useTasks } = require('../../src/tasks/taskRegistry');
  const add = (title: string) => useTasks.getState().start({ type: 'download', title });
  const first = add('First file');
  const second = add('Second file');
  const broken = add('Broken file');
  useTasks.getState().finish(first);
  useTasks.getState().finish(second);
  useTasks.getState().fail(broken, 'No space left');
  const { TaskCenterScreen } = require('../../src/tasks/TaskCenterScreen');
  const ui = mount(TaskCenterScreen);
  expect(ui.getByTestId(`task-time-${first}`)).toHaveTextContent(/^Took /);
  fireEvent.press(ui.getByTestId('tasks-clear-finished'));
  expect(ui.queryByTestId(`task-${first}`)).toBeNull();
  expect(ui.queryByTestId(`task-${second}`)).toBeNull();
  expect(ui.getByTestId(`task-${broken}`)).toBeTruthy();
});

it('counts the words on a journal page as they are typed', () => {
  const { JournalScreen } = require('../../src/journal/JournalScreen');
  const ui = mount(JournalScreen);
  expect(ui.queryByTestId('journal-words')).toBeNull();
  fireEvent.changeText(ui.getByTestId('journal-text'), 'Called two new clients today');
  expect(ui.getByTestId('journal-words')).toHaveTextContent('5 words');
});
