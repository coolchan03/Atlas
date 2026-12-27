/**
 * Local generation boundaries: leaked channel/control tokens never reach streamed or final text, and
 * a failed local generation leaves a bounded diagnostic record with model metadata and a native tail.
 */
jest.mock('../../../src/stores/encryptedChatStorage', () => ({ encryptedChatStorage: {
  getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined), removeItem: jest.fn(async () => undefined),
} }));
import AsyncStorage from '@react-native-async-storage/async-storage';
import { llmService } from '../../../src/services/llm';
import { createMockLlamaContext, resetStores } from '../../utils/testHelpers';
import { createUserMessage } from '../../utils/factories';
import { readGenerationFailures, resetGenerationFailuresForTests } from '../../../src/services/llmFailureDiagnostics';
import { captureNativeLogLine, resetNativeLogCapture } from '../../../src/services/llmNativeLog';

function loadContext(modelPath: string, overrides: Record<string, any> = {}) {
  const ctx = createMockLlamaContext({
    model: {
      nParams: 1_000_000_000,
      metadata: { 'general.architecture': 'gemma4', 'gemma4.context_length': '8192' },
      chatTemplates: { jinja: { default: false, defaultCaps: { tools: false, toolCalls: true, systemRole: true } } },
    },
    ...overrides,
  });
  Object.assign(llmService as any, {
    context: ctx,
    vulkanLoaded: false,
    currentModelPath: modelPath,
    isGenerating: false,
    selectedBackend: 'cpu',
    currentSettings: { nThreads: 4, nBatch: 512, contextLength: 4096 },
    multimodalSupport: null,
    multimodalInitialized: false,
    mtpActive: false,
    activeGpuLayers: 0,
    thinkingSupported: false,
    loadShape: { trainedContext: 8192, kvBytesPerToken: 131072, cacheType: 'f16' },
    lastTokenAt: 0,
  });
  return ctx;
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetStores();
  resetNativeLogCapture();
  await resetGenerationFailuresForTests();
  await AsyncStorage.clear();
});

afterEach(async () => {
  await resetGenerationFailuresForTests();
});

describe('local generation output sanitization', () => {
  it('strips leaked Gemma <channel> tags from stream and answer while keeping the reasoning channel', async () => {
    const chunks = ['<|channel>thought', '\nsecret plan', '<channel|>', 'Hello ', '<channel>', 'world'];
    loadContext('/models/gemma-4-E2B-Q4_K_M.gguf', {
      completion: jest.fn(async (_p: any, cb: any) => {
        let content = '';
        for (const chunk of chunks) {
          content += chunk;
          cb({ token: chunk, content });
        }
        return { text: content, tokens_predicted: chunks.length };
      }),
    });
    const streamed: Array<{ content?: string; reasoningContent?: string }> = [];
    const onComplete = jest.fn();
    const result = await llmService.generateResponse([createUserMessage('Say hello')], {
      onStream: (token) => streamed.push(token),
      onComplete,
    });
    expect(result).toBe('Hello world');
    expect(result).not.toMatch(/channel|secret plan/i);
    const visibleStream = streamed.map((token) => token.content ?? '').join('');
    expect(visibleStream).toBe('Hello world');
    expect(visibleStream).not.toMatch(/channel/i);
    expect(streamed.map((token) => token.reasoningContent ?? '').join('')).toContain('secret plan');
    expect(onComplete).toHaveBeenCalledWith(expect.objectContaining({ content: 'Hello world' }));
  });

  it('cleans a raw Qwen channel answer at the completion boundary', async () => {
    loadContext('/models/Qwen3-1.7B-Q4_K_M.gguf', {
      completion: jest.fn(async (_p: any, cb: any) => {
        const chunks = ['<|channel|>analysis<|message|>hidden analysis<|channel|>final<|message|>Visible ', '<channel>', 'answer'];
        let content = '';
        for (const chunk of chunks) { content += chunk; cb({ token: chunk, content }); }
        return { text: content, tokens_predicted: chunks.length };
      }),
    });
    const streamed: string[] = [];
    const result = await llmService.generateResponse([createUserMessage('Hi')], {
      onStream: (token) => { if (token.content) streamed.push(token.content); },
    });
    expect(result).toBe('Visible answer');
    expect(streamed.join('')).not.toMatch(/<\s*\|?\s*channel/);
  });

  it('sanitizes the hard-capped and tool-selection generation path', async () => {
    const tokens = ['A ', '<channel>', 'B', ' <|im_end|>'];
    loadContext('/models/qwen3-1.7b.gguf', {
      completion: jest.fn(async (_p: any, cb: any) => {
        for (const token of tokens) cb({ token });
        return { text: tokens.join(''), tokens_predicted: tokens.length };
      }),
    });
    const onToken = jest.fn();
    const result = await llmService.generateWithMaxTokens([createUserMessage('x')], 32, { onToken });
    expect(result).toBe('A B');
    expect(onToken.mock.calls.map((call) => call[0]).join('')).toBe('A B');
  });

  it('records a bounded failure receipt with metadata and native log tail when generation fails', async () => {
    const secret = 'hf_AbCdEf123456789';
    loadContext('/models/gemma-4-E2B-Q4_K_M.gguf', {
      clearCache: jest.fn(async () => undefined),
      completion: jest.fn(async () => {
        captureNativeLogLine('error', 'ggml_abort during decode step 42');
        throw new Error(`inference failed (native ggml_abort) ${secret}`);
      }),
    });
    await expect(llmService.generateResponse([createUserMessage('my private prompt words')])).rejects.toThrow(/native/);
    const failures = await readGenerationFailures();
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({
      stage: 'generate', model: 'gemma-4-E2B-Q4_K_M.gguf', family: 'gemma-4', quant: 'Q4_K_M',
      architecture: 'gemma4', backend: 'cpu', contextLength: 4096, trainedContext: 8192,
      kvCacheType: 'f16', gpuLayers: 0, promptChars: 'my private prompt words'.length,
    });
    expect(failures[0].message).not.toContain(secret);
    expect(failures[0].message).not.toContain('my private prompt words');
    const native = failures[0].nativeLog.join('\n');
    expect(native).toContain('ggml_abort during decode step 42');
    expect(native).not.toContain(secret);
  });
});
