/**
 * Big coding jobs are planned first. From the chat box the typed job is split into steps and each step is written. From the
 * model's own tool calls, coding_task never refuses a call: a small model that skips the plan still gets the work done.
 * Fakes sit at the device boundary: the model call and files.
 */
import { sendCodingTask } from '../../../src/screens/ChatScreen/codingModeSend';
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { useChatStore } from '../../../src/stores/chatStore';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn() }));
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

const BIG = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
const addMessage = jest.fn();
const files = (n: number) => JSON.stringify({ files: [{ path: `src/step${n}.ts`, content: `export const s${n} = ${n};`, summary: `Step ${n}.` }] });

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ activeModelId: 'test-model' });
  (useChatStore.getState as jest.Mock).mockReturnValue({ addMessage });
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.writeFile as jest.Mock).mockResolvedValue('ok');
});

it('plans a big job, posts the plan, then writes each step in order', async () => {
  (completeSmallTask as jest.Mock)
    .mockResolvedValueOnce('["Page structure","Styling","Search"]')
    .mockResolvedValueOnce(files(1)).mockResolvedValueOnce(files(2)).mockResolvedValueOnce(files(3));

  await sendCodingTask('conv-1', 'proj-1', BIG);

  const posted = addMessage.mock.calls.map((c) => c[1].content as string);
  expect(posted.some((t) => /Plan \(made with the step_plan tool\)/.test(t) && /Page structure/.test(t))).toBe(true);
  expect(posted.some((t) => /Step 3 of 3 done: Search/.test(t))).toBe(true);
  expect(DT.writeFile).toHaveBeenCalledTimes(3);
});

it('runs a big job as one task when the model gives no plan', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce('I cannot plan that.').mockResolvedValueOnce(files(1));

  await sendCodingTask('conv-2', 'proj-1', BIG);

  const posted = addMessage.mock.calls.map((c) => c[1].content as string);
  expect(posted.some((t) => /No plan came back/.test(t))).toBe(true);
  expect(DT.writeFile).toHaveBeenCalledTimes(1);
});

it('runs a small test website as one task with no plan', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValueOnce(files(1));

  await sendCodingTask('conv-small', 'proj-1', 'create a test news website');

  const posted = addMessage.mock.calls.map((c) => c[1].content as string);
  expect(posted.some((t) => /Task size:/.test(t))).toBe(false);
  expect(posted.some((t) => /Plan \(made with/.test(t))).toBe(false);
  expect(DT.writeFile).toHaveBeenCalledTimes(1);
});

it('runs a big coding_task from the model even when the chat has no plan yet', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(files(1));
  const ctx = { conversationId: 'conv-3' };

  const result = await executeToolCall({ id: 't1', name: 'coding_task', arguments: { task: BIG }, context: ctx });
  expect(result.error).toBeUndefined();
  expect(result.content).not.toMatch(/needs a plan first/);
  expect(DT.writeFile).toHaveBeenCalledTimes(1);
});

it('still saves a step_plan for the chat', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(files(1));
  const ctx = { conversationId: 'conv-4' };

  const plan = await executeToolCall({ id: 'p1', name: 'step_plan', arguments: { titles: '["Structure","Styling"]' }, context: ctx });
  expect(plan.error).toBeUndefined();
  expect(plan.content).toMatch(/Structure/);
});
