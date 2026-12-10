/**
 * Pause and resume the background AI from the Task center: while paused, a queued job does not start; resuming starts it.
 * Uses the real queue and the real screen; only the navigation is stubbed.
 */
import { requireRTL } from '../../harness/nativeBoundary';

jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }), useRoute: () => ({ params: {} }) }));

it('holds a queued background job while paused and runs it after resume', async () => {
  const rtl = requireRTL();
  const React = require('react');
  const { TaskCenterScreen } = require('../../../src/tasks/TaskCenterScreen');
  const { runBackgroundJob } = require('../../../src/services/llmJobQueue');
  const view = rtl.render(React.createElement(TaskCenterScreen));

  rtl.fireEvent.press(view.getByTestId('background-queue-toggle'));
  expect(view.getByText('Background AI is paused')).toBeTruthy();

  const job = jest.fn(async () => 'done');
  const pending = runBackgroundJob(job, { label: 'Writing a briefing' });
  await new Promise((r) => setTimeout(r, 20));
  expect(job).not.toHaveBeenCalled();

  rtl.fireEvent.press(view.getByTestId('background-queue-toggle'));
  expect(view.getByText('Background AI is running')).toBeTruthy();
  await expect(pending).resolves.toBe('done');
  expect(job).toHaveBeenCalledTimes(1);
});
