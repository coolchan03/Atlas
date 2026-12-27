/**
 * The coding action from a chat: the model's reply is written to disk, and the chat gets only the path and summary.
 * Fakes sit at the device boundary only: the model call and the workspace file calls.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
}));

const BIG_BODY = Array.from({ length: 2000 }, (_, i) => `export const line${i} = ${i};`).join('\n');

const modelReply = JSON.stringify({
  files: [{ path: 'src/generated/constants.ts', content: BIG_BODY, summary: 'Constants for the 2000 lines.' }],
});

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ activeModelId: 'test-model' });
  (DT.readFile as jest.Mock).mockResolvedValue('File not found: CODING_RULES.md');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote src/generated/constants.ts');
  (completeSmallTask as jest.Mock).mockResolvedValue(`Here you go:\n${modelReply}`);
});

it('is offered in the tool list', () => {
  expect(AVAILABLE_TOOLS.map((t) => t.id)).toContain('coding_task');
});

it('writes the generated file to disk and returns only its path and summary to the chat', async () => {
  const result = await executeToolCall({ id: 'k1', name: 'coding_task', arguments: { task: 'Generate the constants module' } });

  expect(DT.writeFile).toHaveBeenCalledWith('src/generated/constants.ts', BIG_BODY, false);
  expect(result.error).toBeUndefined();
  expect(result.content.split('\n')[0]).toBe('src/generated/constants.ts: Constants for the 2000 lines.');
  // The chat gets counts of changed lines, never the lines themselves.
  expect(result.content).toContain('src/generated/constants.ts: +2000 -0 (new file)');
  expect(result.content).not.toContain('line1999');
});

it('sends the project rules with the task to the model when a rules file exists', async () => {
  (DT.readFile as jest.Mock).mockResolvedValue('Use two-space indent.\n');
  await executeToolCall({ id: 'k2', name: 'coding_task', arguments: { task: 'Add a helper' } });

  const [[messages]] = (completeSmallTask as jest.Mock).mock.calls;
  expect(messages[0].content).toContain('Use two-space indent.');
  expect(messages[0].content).toContain('Add a helper');
});
