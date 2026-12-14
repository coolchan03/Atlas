import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { WatchersScreen } from '../../../src/watchers/WatchersScreen';
import { addWatch } from '../../../src/watchers/NewWatchBox';
import { useSchedule } from '../../../src/schedule/store';

const mockRunTask = jest.fn(async (_id: string) => null as string | null);
jest.mock('../../../src/schedule/runner', () => ({ runTask: (id: string) => mockRunTask(id) }));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }) }));

beforeEach(() => { useSchedule.setState({ tasks: [] }); mockRunTask.mockClear(); });

it('adds a page watch from the form and checks it now', async () => {
  const screen = render(<WatchersScreen />);
  expect(screen.getByTestId('watchers-empty')).toBeTruthy();
  fireEvent.changeText(screen.getByTestId('new-watch-target'), 'example.com/pricing');
  fireEvent.press(screen.getByTestId('new-watch-add'));
  expect(screen.getByTestId('new-watch-note').props.children).toBe('Watching https://example.com/pricing every day at 08:00. Only a change makes a chat.');
  const task = useSchedule.getState().tasks[0];
  expect(task).toMatchObject({ kind: 'watch', url: 'https://example.com/pricing', hour: 8 });
  await act(async () => { fireEvent.press(screen.getByTestId(`watcher-check-${task.id}`)); });
  expect(mockRunTask).toHaveBeenCalledWith(task.id);
});

it('adds the other kinds through their own tools and refuses an empty or bad target', () => {
  expect(addWatch('page', ' ')).toMatch(/Type what/);
  expect(addWatch('page', 'not a page')).toMatch(/address of the page/);
  expect(addWatch('earnings', 'msft')).toMatch(/^Watching MSFT's results/);
  expect(addWatch('news', 'Acme')).toMatch(/^Watching the news about Acme/);
  expect(addWatch('youtube', 'youtube.com/@acme')).toMatch(/^Saved/);
  expect(useSchedule.getState().tasks.map((t) => t.kind)).toEqual(['earnings', 'news', 'youtube']);
});
