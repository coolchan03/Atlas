/**
 * A coding change that adds a dependency is held until the user approves it. Fakes sit at the device boundary only:
 * the model call and the workspace file calls, backed by an in-memory file map.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import * as DT from '../../../src/atlasTools/deviceTools';
import { completeSmallTask } from '../../../src/services/engines';
import { approveHeldChange, listHeldChanges } from '../../../src/coding/dependencyGate';
import { useAppStore } from '../../../src/stores/appStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/atlasTools/deviceTools', () => {
  const readFile = jest.fn();
  // The coding tool reads whole files through readWholeText; here it reads the same fake files as readFile.
  const readWholeText = async (path: string) => { const text = String(await readFile(path)); return text.startsWith('File not found') ? null : text; };
  return { readFile, readWholeText, writeFile: jest.fn(), writeApprovedFile: jest.fn() };
});

const files = new Map<string, string>();
const EXISTING = JSON.stringify({ dependencies: { react: '18.0.0' } });
const WITH_NEW_DEP = JSON.stringify({ dependencies: { react: '18.0.0', 'left-pad': '1.3.0' } });

beforeEach(() => {
  jest.clearAllMocks();
  useAppStore.setState({ activeModelId: 'test-model' });
  files.clear();
  files.set('package.json', EXISTING);
  (DT.readFile as jest.Mock).mockImplementation(async (p: string) => files.get(p) ?? 'File not found');
  (DT.writeFile as jest.Mock).mockResolvedValue('Wrote');
  (DT.writeApprovedFile as jest.Mock).mockResolvedValue('Wrote');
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

it('keeps a held change when saving it fails, instead of calling it written', async () => {
  const { approveStoredChange } = require('../../../src/coding/heldChangesStore');
  await executeToolCall({ id: 'd2', name: 'coding_task', arguments: { task: 'Pad strings' } });
  const held = listHeldChanges().at(-1)!;
  (DT.writeApprovedFile as jest.Mock).mockRejectedValueOnce(new Error('the disk is full.'));

  await expect(approveStoredChange(held.id)).rejects.toThrow('package.json was not written');
  expect(listHeldChanges().some((c) => c.id === held.id)).toBe(true);

  await expect(approveStoredChange(held.id)).resolves.toEqual(['package.json']);
  expect(listHeldChanges().some((c) => c.id === held.id)).toBe(false);
});

describe('in a Windows coding chat with a work folder', () => {
  const { useWorkFolder } = require('../../../src/coding/workFolder');
  const { useChatStore } = require('../../../src/stores/chatStore');
  const g = globalThis as { atlasHost?: unknown };
  beforeEach(() => {
    useWorkFolder.setState({ folder: 'C:\\code\\shop' });
    g.atlasHost = { pickFolder: async () => 'C:\\code\\shop', grantFolder: jest.fn().mockResolvedValue({ ok: true }) };
    useChatStore.setState({ conversations: [{ id: 'code', kind: 'coding', messages: [] } as never] });
    files.set('/C:/code/shop/package.json', EXISTING);
  });
  afterEach(() => { delete g.atlasHost; useWorkFolder.setState({ folder: '' }); });

  it('holds the change under its place in the work folder, so approving writes it there', async () => {
    await executeToolCall({ id: 'd3', name: 'coding_task', arguments: { task: 'Pad strings' }, context: { conversationId: 'code' } } as never);
    const held = listHeldChanges().at(-1)!;
    expect(held.files.map((f) => f.path)).toEqual(['/C:/code/shop/package.json']);
    await approveHeldChange(held.id, (p, c) => DT.writeFile(p, c, false).then(() => undefined));
    expect(DT.writeFile).toHaveBeenCalledWith('/C:/code/shop/package.json', WITH_NEW_DEP, false);
  });
});
