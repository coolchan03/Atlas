/**
 * A coding change that adds a dependency is held until the user approves it. Fakes sit at the device boundary only:
 * the model call and the workspace file calls, backed by an in-memory file map.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { approveHeldChange, listHeldChanges } from '../../../src/coding/dependencyGate';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: jest.fn(),
  writeFile: jest.fn(),
}));

const files = new Map<string, string>();
const EXISTING = JSON.stringify({ dependencies: { react: '18.0.0' } });
const WITH_NEW_DEP = JSON.stringify({ dependencies: { react: '18.0.0', 'left-pad': '1.3.0' } });

beforeEach(() => {
  jest.clearAllMocks();
  files.clear();
  files.set('package.json', EXISTING);
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? 'File not found');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote');
  (completeSmallTask as jest.Mock).mockResolvedValue(
    JSON.stringify({ files: [{ path: 'package.json', content: WITH_NEW_DEP, summary: 'Adds left-pad.' }] }),
  );
});

it('holds a change that adds a dependency, then writes it once the user approves', async () => {
  const reply = await executeToolCall({ id: 'd1', name: 'coding_task', arguments: { task: 'Pad strings' } });

  expect(reply.content).toContain('Held for your approval');
  expect(reply.content).toContain('left-pad');
  expect(DT.writeFile).not.toHaveBeenCalled();

  const [held] = listHeldChanges();
  await approveHeldChange(held.id, (p, c) => DT.writeFile(p, c, false).then(() => undefined));

  expect(DT.writeFile).toHaveBeenCalledWith('package.json', WITH_NEW_DEP, false);
});
