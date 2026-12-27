/**
 * Staged coding from the chat composer: a medium task is built, then reviewed; a large task posts its size, plan and
 * improvement stages. Fakes sit at the device boundary only (model call, file calls, chat store write).
 */
import { sendCodingTask } from '../../../src/screens/ChatScreen/codingModeSend';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), readWholeText: jest.fn(), writeFile: jest.fn() }));
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

const addMessage = jest.fn();
const files = (n: number) => JSON.stringify({ files: [{ path: `src/step${n}.ts`, content: `export const s${n} = ${n};`, summary: `Step ${n}.` }] });

beforeEach(() => {
  jest.clearAllMocks();
  (useChatStore.getState as jest.Mock).mockReturnValue({ addMessage });
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.readWholeText as jest.Mock).mockResolvedValue(null);
  (DT.writeFile as jest.Mock).mockResolvedValue('ok');
});

it('runs a medium task, then one review pass that finds no problems', async () => {
  (completeSmallTask as jest.Mock)
    .mockResolvedValueOnce(files(1))
    .mockResolvedValueOnce(files(2)) // debug pass draft
    .mockResolvedValueOnce('{"findings":[]}'); // review finds nothing
  await sendCodingTask('conv-m', 'proj-1', 'Add a new feature for saving drafts');
  const posted = addMessage.mock.calls.map((c) => c[1].content as string);
  expect(posted.some((t) => /Task size: medium/.test(t))).toBe(true);
  expect(posted.join('\n---\n')).toContain('Review: no problems found');
  expect(DT.writeFile).toHaveBeenCalledTimes(2);
});

it('plans, builds, debug-checks and improves a large task', async () => {
  (completeSmallTask as jest.Mock)
    .mockResolvedValueOnce('["Page structure","Styling"]')
    .mockResolvedValueOnce(files(1))
    .mockResolvedValueOnce(files(2))
    .mockResolvedValueOnce(files(3)) // debug pass draft
    .mockResolvedValueOnce('{"findings":[]}') // debug review finds nothing
    .mockResolvedValueOnce(files(4)) // code improvement
    .mockResolvedValueOnce(files(5)) // UI improvement
    .mockResolvedValueOnce(files(6)); // UX improvement
  const task = 'Build a satirical news website with several pages, a search box, a dark mode and a contact form';
  await sendCodingTask('conv-l', 'proj-1', task);
  const posted = addMessage.mock.calls.map((c) => c[1].content as string);
  expect(posted.some((t) => /Task size: large/.test(t))).toBe(true);
  expect(posted.some((t) => /Plan \(made with the step_plan tool\)/.test(t))).toBe(true);
  expect(posted.some((t) => /Step 2 of 2 done: Styling/.test(t))).toBe(true);
  expect(posted.join('\n---\n')).toContain('Code improvement:');
  expect(posted.some((t) => /UI improvement:/.test(t))).toBe(true);
  expect(posted.some((t) => /UX improvement:/.test(t))).toBe(true);
  expect(DT.writeFile).toHaveBeenCalledTimes(6);
});
