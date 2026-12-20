/**
 * Small one-shot tasks (coding files, plans, rewrites) must use the active text engine. On a phone that runs a LiteRT
 * model, the old llama-only call failed with "No model loaded", so coding tasks could not run.
 */
import { completeSmallTask } from '../../../src/services/engines';
import { llmService } from '../../../src/services/llm';
import { liteRTService } from '../../../src/services/litert';
import { useAppStore } from '../../../src/stores/appStore';

let prepare: jest.SpyInstance;
let raw: jest.SpyInstance;
let invalidate: jest.SpyInstance;
let liteGenerating: jest.SpyInstance;

beforeEach(() => {
  useAppStore.setState({
    downloadedModels: [{ id: 'litert-model', name: 'Gemma', engine: 'litert' } as never],
    activeModelId: 'litert-model',
    loadedTextModelId: 'litert-model',
  });
  prepare = jest.spyOn(liteRTService, 'prepareConversation').mockResolvedValue(undefined as never);
  raw = jest.spyOn(liteRTService, 'generateRaw').mockResolvedValue('the answer');
  invalidate = jest.spyOn(liteRTService, 'invalidateConversation').mockImplementation(() => {});
  liteGenerating = jest.spyOn(liteRTService, 'isCurrentlyGenerating').mockReturnValue(false);
  jest.spyOn(llmService, 'isCurrentlyGenerating').mockReturnValue(false);
  jest.spyOn(liteRTService, 'isModelLoaded').mockReturnValue(true);
  jest.spyOn(llmService, 'isModelLoaded').mockReturnValue(false);
});

afterEach(() => { jest.restoreAllMocks(); });

it('runs a small task on the active LiteRT model instead of the unloaded llama engine', async () => {
  const reply = await completeSmallTask([{ id: '1', role: 'user', content: 'Reply with JSON', timestamp: 0 }], 'busy');
  expect(reply).toBe('the answer');
  expect(prepare).toHaveBeenCalledWith('__standalone__', '', expect.objectContaining({ history: [] }));
  expect(raw).toHaveBeenCalledWith('Reply with JSON', undefined, expect.any(Object));
  expect(invalidate).toHaveBeenCalled();
  expect(liteGenerating).toHaveBeenCalled();
});

it('says the model is busy while the active engine is writing a chat answer', async () => {
  liteGenerating.mockReturnValue(true);
  await expect(completeSmallTask([{ id: '1', role: 'user', content: 'x', timestamp: 0 }], 'The model is busy.')).rejects.toThrow('The model is busy.');
});
