/** Generation checkpoints: saved before inference and each tool step, recovered once after a crash. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  GENERATION_CHECKPOINT_KEY, clearGenerationCheckpoint, describeUnfinishedGeneration, isExternalActionTool,
  noteGenerationToolStep, readGenerationCheckpoint, recoverUnfinishedGeneration, resetGenerationCheckpointForTests,
  saveGenerationCheckpoint,
} from '../../../src/services/generationCheckpoint';

beforeEach(async () => {
  await AsyncStorage.clear();
  await resetGenerationCheckpointForTests();
});

describe('generation checkpoint', () => {
  it('saves before inference and keeps the same start time and tool steps for the same running turn', async () => {
    await saveGenerationCheckpoint({ chatId: 'chat-1', model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'opencl', contextLength: 4096 });
    const first = await readGenerationCheckpoint();
    expect(first).toMatchObject({ chatId: 'chat-1', phase: 'before-inference', model: 'Qwen4-E3B-Q4_K_M.gguf', backend: 'opencl', contextLength: 4096, toolSteps: [] });
    await noteGenerationToolStep({ chatId: 'chat-1', tool: 'read_file' });
    await saveGenerationCheckpoint({ chatId: 'chat-1', promptChars: 1200 });
    const second = await readGenerationCheckpoint();
    expect(second?.startedAt).toBe(first?.startedAt);
    expect(second?.toolSteps).toEqual([{ name: 'read_file', external: false }]);
    expect(second?.promptChars).toBe(1200);
  });

  it('marks external-action tools and describes the unfinished turn without auto-retrying', async () => {
    expect(isExternalActionTool('read_file')).toBe(false);
    expect(isExternalActionTool('run_shell')).toBe(true);
    expect(isExternalActionTool('email')).toBe(true);
    expect(isExternalActionTool('github_create_pull_request')).toBe(true);
    await saveGenerationCheckpoint({ chatId: 'chat-2', model: 'm.gguf' });
    await noteGenerationToolStep({ chatId: 'chat-2', tool: 'run_shell' });
    const cp = await readGenerationCheckpoint();
    expect(cp?.phase).toBe('tool');
    expect(cp?.lastTool).toEqual({ name: 'run_shell', external: true });
    const message = describeUnfinishedGeneration(cp!);
    expect(message).toMatch(/"run_shell" tool/);
    expect(message).toMatch(/Check the chat and any changed files before you retry/);
    expect(message).toMatch(/nothing is repeated automatically/i);
    expect(message).toMatch(/Open chat settings/);
  });

  it('says plainly when the unfinished step changed nothing outside the app', async () => {
    await saveGenerationCheckpoint({ chatId: 'chat-3' });
    await noteGenerationToolStep({ chatId: 'chat-3', tool: 'calculator' });
    const message = describeUnfinishedGeneration((await readGenerationCheckpoint())!);
    expect(message).toMatch(/Nothing was sent or changed outside the app/);
    expect(message).not.toMatch(/may have run/);
  });

  it('returns the unfinished turn once, then clears it when a turn finishes or stops', async () => {
    await saveGenerationCheckpoint({ chatId: 'chat-1' });
    const recovered = await recoverUnfinishedGeneration();
    expect(recovered?.chatId).toBe('chat-1');
    expect(recovered?.reportedAt).toBeGreaterThan(0);
    expect(await recoverUnfinishedGeneration()).toBeNull();
    await clearGenerationCheckpoint('other-chat');
    expect(await readGenerationCheckpoint()).not.toBeNull();
    await clearGenerationCheckpoint('chat-1');
    expect(await readGenerationCheckpoint()).toBeNull();
    expect(await AsyncStorage.getItem(GENERATION_CHECKPOINT_KEY)).toBeNull();
  });

  it('stores no chat text, prompt text or secrets in the checkpoint', async () => {
    await saveGenerationCheckpoint({ chatId: 'chat-4', model: 'm.gguf', promptChars: 900 });
    await noteGenerationToolStep({ chatId: 'chat-4', tool: 'write_file' });
    const raw = (await AsyncStorage.getItem(GENERATION_CHECKPOINT_KEY)) as string;
    expect(raw).toContain('chat-4');
    expect(raw).not.toContain('api_key');
    expect(raw).not.toContain('content');
    expect(raw).not.toContain('secret');
  });
});
