/**
 * Big coding jobs are planned first. From the chat box the typed job is split into steps and each step is written; from the model's own
 * tool calls a big coding_task is refused until step_plan has run in that chat. Fakes sit at the device boundary: the model call and files.
 */
import { sendCodingTask } from '../../../src/screens/ChatScreen/codingModeSend';
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn() }));
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

const BIG = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
const addMessage = jest.fn();
const files = (n: number) => JSON.stringify({ files: [{ path: `src/step${n}.ts`, content: `export const s${n} = ${n};`, summary: `Step ${n}.` }] });

beforeEach(() => {
  jest.clearAllMocks();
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

it('refuses a big coding_task from the model until step_plan has run in that chat', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(files(1));
  const ctx = { conversationId: 'conv-3' };

  const refused = await executeToolCall({ id: 't1', name: 'coding_task', arguments: { task: BIG }, context: ctx });
  expect(refused.content).toMatch(/needs a plan first/);
  expect(DT.writeFile).not.toHaveBeenCalled();

  await executeToolCall({ id: 't2', name: 'step_plan', arguments: { titles: '["A","B"]' }, context: ctx });
  const allowed = await executeToolCall({ id: 't3', name: 'coding_task', arguments: { task: BIG }, context: ctx });
  expect(allowed.error).toBeUndefined();
  expect(DT.writeFile).toHaveBeenCalledTimes(1);
});

it('does not count a refused step_plan as a plan', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(files(1));
  const ctx = { conversationId: 'conv-4' };

  const bad = await executeToolCall({ id: 'p1', name: 'step_plan', arguments: { titles: 'not json' }, context: ctx });
  expect(bad.error).toBeTruthy();
  const refused = await executeToolCall({ id: 'p2', name: 'coding_task', arguments: { task: BIG }, context: ctx });
  expect(refused.content).toMatch(/needs a plan first/);
  expect(DT.writeFile).not.toHaveBeenCalled();
});
