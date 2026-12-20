/**
 * Coding mode from the chat: the typed task runs as a coding_task on the chat's project, and the chat gets the request and
 * the reply. Fakes sit at the device boundary only: the model call, the file calls and the chat store write.
 */
import { sendCodingTask, usesDirectCodingSend } from '../../../src/screens/ChatScreen/codingModeSend';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ readFile: jest.fn(), writeFile: jest.fn(), writeApprovedFile: jest.fn() }));
jest.mock('../../../src/stores/chatStore', () => ({ useChatStore: { getState: jest.fn() } }));

const addMessage = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  (useChatStore.getState as jest.Mock).mockReturnValue({ addMessage });
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote src/hello.ts');
  (completeSmallTask as jest.Mock).mockResolvedValue(
    JSON.stringify({ files: [{ path: 'src/hello.ts', content: 'export const hello = 1;', summary: 'Greeting constant.' }] }),
  );
});

it('runs the typed task on the project and saves the request and the reply to the chat', async () => {
  await sendCodingTask('conv-1', 'proj-1', 'Add a hello constant');

  // The chat id is passed so the write is tied to this chat (a private chat keeps its files in memory only).
  expect(DT.writeFile).toHaveBeenCalledWith('src/hello.ts', 'export const hello = 1;', { conversationId: 'conv-1' });
  expect(addMessage).toHaveBeenNthCalledWith(1, 'conv-1', { role: 'user', content: 'Coding task: Add a hello constant' });
  expect(addMessage).toHaveBeenLastCalledWith('conv-1', { role: 'assistant', content: expect.stringMatching(/^src\/hello\.ts: Greeting constant\.\nLines changed:\nsrc\/hello\.ts: \+1 -0 \(new file\)/) });
});

it('joins the coding paths: a coding chat uses the normal tool loop when the model can call tools, and the direct runner only as fallback', () => {
  expect(usesDirectCodingSend(true, true, true)).toBe(false);
  expect(usesDirectCodingSend(true, false, true)).toBe(false);
  expect(usesDirectCodingSend(true, true, false)).toBe(true);
  expect(usesDirectCodingSend(true, false, false)).toBe(true);
  expect(usesDirectCodingSend(false, true, false)).toBe(false);
});

it('runs the direct coding runner in a coding chat that has no project yet', async () => {
  const { codingModeHandler } = require('../../../src/screens/ChatScreen/codingModeSend');
  const handler = codingModeHandler('conv-1', undefined);
  expect(handler).toBeDefined();
  handler!('Add a hello constant');
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(DT.writeFile).toHaveBeenCalledWith('src/hello.ts', 'export const hello = 1;', { conversationId: 'conv-1' });
});

it('writes files with no second prompt when the coding task itself was approved', async () => {
  const { approveCodingWrites, clearCodingWriteApprovals } = require('../../../src/coding/codingWriteApproval');
  clearCodingWriteApprovals();
  (DT.writeApprovedFile as jest.Mock).mockResolvedValue('Saved src/hello.ts');
  approveCodingWrites();
  await sendCodingTask('conv-1', 'proj-1', 'Add a hello constant');
  expect((DT.writeApprovedFile as jest.Mock).mock.calls[0].slice(0, 2)).toEqual(['src/hello.ts', 'export const hello = 1;']);
  expect(DT.writeFile).not.toHaveBeenCalled();
});

it('saves the failure to the chat when the model reply has no file list', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Sorry, no code today.');
  await sendCodingTask('conv-1', 'proj-1', 'Add a hello constant');

  expect(DT.writeFile).not.toHaveBeenCalled();
  expect(addMessage).toHaveBeenLastCalledWith('conv-1', { role: 'assistant', content: 'The model did not return a file list.' });
});
