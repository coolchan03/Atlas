/** File checkpoints end to end: a real write takes a copy, tools list, diff and restore it. */
import { installNativeBoundary } from '../../harness/nativeBoundary';

type Tools = typeof import('../../../src/atlasTools/deviceTools');
type CheckpointMod = typeof import('../../../src/services/checkpoints/fileCheckpoints');
type CheckpointTools = typeof import('../../../src/services/tools/checkpointTool');

function load(): { tools: Tools; RNFS: any; Alert: any; checkpoints: CheckpointMod; checkpointTools: CheckpointTools } {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const rn = require('react-native');
  rn.NativeModules.AtlasDevice = {
    hasAllFilesAccess: jest.fn().mockResolvedValue(false),
    storageRoot: jest.fn().mockResolvedValue('/storage/emulated/0'),
  };
  const RNFS = require('react-native-fs');
  RNFS.ExternalDirectoryPath = '/external';
  return {
    tools: require('../../../src/atlasTools/deviceTools'),
    RNFS, Alert: rn.Alert,
    checkpoints: require('../../../src/services/checkpoints/fileCheckpoints'),
    checkpointTools: require('../../../src/services/tools/checkpointTool'),
  };
}

function answer(Alert: any, text: string): void {
  jest.spyOn(Alert, 'alert').mockImplementation(((_t: string, _m: string, buttons: any[]) => {
    const b = buttons.find((x) => x.text === text);
    (b ?? buttons[0]).onPress();
  }) as never);
}

describe('file checkpoints with real writes', () => {
  it('saves a copy before each replace, then lists, diffs and restores it through the tools', async () => {
    const { tools, RNFS, Alert, checkpoints, checkpointTools } = load();
    const ws = await tools.workspaceDir();
    const path = `${ws}/notes.txt`;
    await RNFS.writeFile(path, 'first draft', 'utf8');
    answer(Alert, 'Replace');

    expect(await tools.writeFile('notes.txt', 'second draft')).toMatch(/^Saved /);
    let entries = checkpoints.listFileCheckpoints({ path });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ note: 'Before replace', existed: true, chars: 11 });
    expect(await checkpoints.checkpointText(entries[0].id)).toBe('first draft');

    expect(await tools.writeFile('notes.txt', 'third draft')).toMatch(/^Saved /);
    entries = checkpoints.listFileCheckpoints({ path });
    expect(entries).toHaveLength(2);
    expect(entries[0].chars).toBe(12);
    expect(await RNFS.readFile(path, 'utf8')).toBe('third draft');

    const oldest = entries[1];
    const listed = await checkpointTools.runCheckpointTool('list_checkpoints', { path });
    expect(listed).toContain('Saved checkpoints');
    expect(listed).toContain(oldest.id);
    expect(listed).toContain('Before replace');

    const diff = await checkpointTools.runCheckpointTool('checkpoint_diff', { checkpoint_id: oldest.id });
    expect(diff).toContain('- first draft');
    expect(diff).toContain('+ third draft');

    const restored = await checkpointTools.runCheckpointTool('restore_checkpoint', { checkpoint_id: oldest.id });
    expect(restored).toMatch(/Restored /);
    expect(await RNFS.readFile(path, 'utf8')).toBe('first draft');
    const after = checkpoints.listFileCheckpoints({ path });
    expect(after).toHaveLength(3);
    expect(after[0].note).toBe('Before restore');
    expect(await checkpoints.checkpointText(after[0].id)).toBe('third draft');
  });

  it('records a checkpoint for a new file and restore removes it, and writeApprovedFile also keeps a copy', async () => {
    const { tools, RNFS, Alert, checkpoints } = load();
    const ws = await tools.workspaceDir();
    answer(Alert, 'Create');
    expect(await tools.writeFile('fresh.txt', 'hello', { conversationId: undefined })).toMatch(/^Saved /);
    const created = checkpoints.listFileCheckpoints({ path: `${ws}/fresh.txt` });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ note: 'Before create', existed: false });
    answer(Alert, 'Replace');
    expect(await tools.writeFile('fresh.txt', 'hello again')).toMatch(/^Saved /);
    const replace = checkpoints.listFileCheckpoints({ path: `${ws}/fresh.txt` });
    expect(replace).toHaveLength(2);
    expect(replace[0].note).toBe('Before replace');

    const approvedPath = `${ws}/approved.txt`;
    await RNFS.writeFile(approvedPath, 'old approved text', 'utf8');
    await tools.writeApprovedFile(approvedPath, 'new approved text');
    const approved = checkpoints.listFileCheckpoints({ path: approvedPath });
    expect(approved).toHaveLength(1);
    expect(await checkpoints.checkpointText(approved[0].id)).toBe('old approved text');
  });

  it('keeps no checkpoint when the person declines or the chat is private', async () => {
    const { tools, RNFS, Alert, checkpoints } = load();
    const ws = await tools.workspaceDir();
    const path = `${ws}/secret.txt`;
    await RNFS.writeFile(path, 'old secret', 'utf8');
    answer(Alert, 'Deny');
    expect(await tools.writeFile('secret.txt', 'new secret')).toMatch(/declined/);
    expect(checkpoints.listFileCheckpoints({ path })).toEqual([]);

    const { useChatStore } = require('../../../src/stores/chatStore');
    const privateId = useChatStore.getState().createConversation('m1', 'Private', undefined, true);
    answer(Alert, 'Replace');
    const result = await tools.writeFile('secret.txt', 'new secret', { conversationId: privateId });
    expect(result).toMatch(/^Saved /);
    expect(checkpoints.listFileCheckpoints({ path })).toEqual([]);
    expect(await checkpoints.saveFileCheckpoint(path, { conversationId: privateId })).toBeNull();
  });
});
