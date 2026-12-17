/** open_file follows the same path rule as the other file tools, so a coding chat cannot open a file outside its work folder. */
jest.mock('../../../../src/coding/workFolder', () => ({ pathForChat: jest.fn() }));
jest.mock('../../../../src/atlasTools/deviceTools', () => ({ openFile: jest.fn(async (p: string) => `Opened ${p}.`) }));
import { executeToolCall } from '../../../../src/services/tools/handlers';
import { pathForChat } from '../../../../src/coding/workFolder';
import { openFile } from '../../../../src/atlasTools/deviceTools';

beforeEach(() => jest.clearAllMocks());

it('opens the path the chat resolves, not the raw one', async () => {
  (pathForChat as jest.Mock).mockResolvedValue('/C:/code/shop/a.js');
  const r = await executeToolCall({ id: 'o1', name: 'open_file', arguments: { path: 'a.js' }, context: { conversationId: 'code-chat' } } as never);
  expect(pathForChat).toHaveBeenCalledWith('a.js', 'code-chat');
  expect(openFile).toHaveBeenCalledWith('/C:/code/shop/a.js');
  expect(r.content).toBe('Opened /C:/code/shop/a.js.');
});

it('does not open anything when the path leaves the work folder', async () => {
  (pathForChat as jest.Mock).mockRejectedValue(new Error('A coding chat works inside C:/code/shop. That path is outside it.'));
  const r = await executeToolCall({ id: 'o2', name: 'open_file', arguments: { path: 'C:/Users/me/secret.txt' }, context: { conversationId: 'code-chat' } } as never);
  expect(openFile).not.toHaveBeenCalled();
  expect(r.error).toMatch(/outside it/);
});
