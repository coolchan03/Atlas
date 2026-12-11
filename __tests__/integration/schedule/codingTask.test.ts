/**
 * A coding scheduled task runs the coding agent with the saved task, and keeps its reply as a chat. Real schedule and chat
 * stores; only the coding agent is replaced, since it needs a loaded model.
 */
import { installNativeBoundary } from '../../harness/nativeBoundary';

beforeEach(() => { installNativeBoundary({ fs: true }); });

const mockRunCodingTask = jest.fn(async (_task: string) => 'Wrote notes/plan.md');
jest.mock('../../../src/coding/codingTool', () => ({
  ...jest.requireActual('../../../src/coding/codingTool'),
  runCodingTask: (task: string) => mockRunCodingTask(task),
}));

it('runs the coding agent with the saved task and keeps its reply as a chat', async () => {
  const { useSchedule } = require('../../../src/schedule/store');
  const { runTask } = require('../../../src/schedule/runner');
  const { useChatStore } = require('../../../src/stores');

  const id = useSchedule.getState().add({
    name: 'Nightly notes', kind: 'coding', prompt: 'Write a plan for tomorrow in notes/plan.md',
    repeat: 'daily', hour: 3, minute: 0,
  });
  const before = useChatStore.getState().conversations.length;

  expect(await runTask(id)).toBeNull();

  expect(mockRunCodingTask).toHaveBeenCalledWith('Write a plan for tomorrow in notes/plan.md');
  expect(useChatStore.getState().conversations.length).toBe(before + 1);
  const latest = useChatStore.getState().conversations.at(-1);
  expect(latest.messages.at(-1).content).toContain('Wrote notes/plan.md');
});
