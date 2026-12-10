/**
 * A note saved for one project appears in the next coding prompt for that project only.
 * Fakes sit at the device boundary only: the model call and the workspace file calls, backed by an in-memory file map.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
}));

const files = new Map<string, string>();

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? 'File not found');
  (DT.writeFile as jest.Mock).mockImplementation(async (p: string, c: string, append: boolean) => {
    files.set(p, append ? (files.get(p) ?? '') + c : c);
    return `Wrote ${p}`;
  });
  (completeSmallTask as jest.Mock).mockResolvedValue('{"files":[]}');
});

it('loads a saved note into the next task for that project and not for another project', async () => {
  await executeToolCall({
    id: 'm1',
    name: 'coding_task',
    arguments: { task: 'Add a helper', remember: 'Decision: keep the parser in src/parse.ts.' },
    context: { projectId: 'proj-a' },
  });
  await executeToolCall({ id: 'm2', name: 'coding_task', arguments: { task: 'Add a totals helper' }, context: { projectId: 'proj-a' } });
  await executeToolCall({ id: 'm3', name: 'coding_task', arguments: { task: 'Add a totals helper' }, context: { projectId: 'proj-b' } });

  const prompts = (completeSmallTask as jest.Mock).mock.calls.map(([messages]) => messages[0].content as string);
  const [, sameProject, otherProject] = prompts;
  expect(sameProject).toContain('Decision: keep the parser in src/parse.ts.');
  expect(otherProject).not.toContain('Decision: keep the parser in src/parse.ts.');
});
