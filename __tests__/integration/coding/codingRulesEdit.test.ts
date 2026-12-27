/**
 * An edited CODING_RULES.md reaches the next coding_task prompt. Fakes sit at the device boundary only:
 * the model call and the workspace file calls, backed here by an in-memory file map.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { saveCodingRules } from '../../../src/coding/codingRules';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
}));

const files = new Map<string, string>();

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ activeModelId: 'test-model' });
  files.clear();
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? 'File not found');
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); return `Wrote ${p}`; });
  (completeSmallTask as jest.Mock).mockResolvedValue('{"files":[]}');
});

it('sends the edited rule, not the old one, on the next coding task', async () => {
  files.set('CODING_RULES.md', 'Use tabs.');
  await saveCodingRules('Use two-space indent.', (p, c) => DT.writeFile(p, c, false).then(() => undefined));

  await executeToolCall({ id: 'r1', name: 'coding_task', arguments: { task: 'Add a helper' } });

  const [[messages]] = (completeSmallTask as jest.Mock).mock.calls;
  expect(messages[0].content).toContain('Use two-space indent.');
  expect(messages[0].content).not.toContain('Use tabs.');
});
