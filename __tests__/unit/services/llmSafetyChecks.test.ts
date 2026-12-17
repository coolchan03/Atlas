import RNFS from 'react-native-fs';
import { validateModelFile, checkMemoryForModel, safeCompletion, resolveSafeContext } from '../../../src/services/llmSafetyChecks';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;

describe('validateModelFile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns invalid when file is too small', async () => {
    mockedRNFS.stat.mockResolvedValue({ size: 100 } as any);

    const result = await validateModelFile('/models/tiny.gguf');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('too small');
  });

  it('returns valid for a proper GGUF file', async () => {
    mockedRNFS.stat.mockResolvedValue({ size: 1_000_000 } as any);
    mockedRNFS.read.mockResolvedValue('GGUF');

    const result = await validateModelFile('/models/test.gguf');
    expect(result).toEqual({ valid: true });
  });

  it('returns invalid when header is not GGUF', async () => {
    mockedRNFS.stat.mockResolvedValue({ size: 1_000_000 } as any);
    mockedRNFS.read.mockResolvedValue('NOPE');

    const result = await validateModelFile('/models/test.bin');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('not a GGUF file');
  });

  it('returns valid when RNFS.read() throws (iOS bridging workaround)', async () => {
    mockedRNFS.stat.mockResolvedValue({ size: 1_000_000 } as any);
    mockedRNFS.read.mockRejectedValueOnce(new Error('NSInteger bridge error'));

    const result = await validateModelFile('/models/test.gguf');
    expect(result).toEqual({ valid: true });
  });

  it('returns invalid when stat throws', async () => {
    mockedRNFS.stat.mockRejectedValue(new Error('file not found'));

    const result = await validateModelFile('/models/missing.gguf');
    expect(result.valid).toBe(false);
    expect(result.reason).toContain('Failed to validate');
  });

  it('handles string file size from stat', async () => {
    mockedRNFS.stat.mockResolvedValue({ size: '5000000' } as any);
    mockedRNFS.read.mockResolvedValue('GGUF');

    const result = await validateModelFile('/models/test.gguf');
    expect(result).toEqual({ valid: true });
  });
});

describe('checkMemoryForModel', () => {
  const mockGetMemory = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns safe when enough memory is available', async () => {
    mockGetMemory.mockResolvedValue({
      available: 4 * 1024 * 1024 * 1024, // 4 GB
      total: 8 * 1024 * 1024 * 1024,
    });

    const result = await checkMemoryForModel({
      modelFileSize: 500 * 1024 * 1024, // 500 MB model
      contextLength: 2048,
      getAvailableMemory: mockGetMemory,
    });
    expect(result.safe).toBe(true);
  });

  it('returns unsafe when not enough memory', async () => {
    mockGetMemory.mockResolvedValue({
      available: 300 * 1024 * 1024, // 300 MB
      total: 4 * 1024 * 1024 * 1024,
    });

    const result = await checkMemoryForModel({
      modelFileSize: 2 * 1024 * 1024 * 1024, // 2 GB model
      contextLength: 4096,
      getAvailableMemory: mockGetMemory,
    });
    expect(result.safe).toBe(false);
    expect(result.reason).toContain('Not enough memory');
  });

  it('returns safe when memory check throws', async () => {
    mockGetMemory.mockRejectedValue(new Error('not supported'));

    const result = await checkMemoryForModel({ modelFileSize: 500 * 1024 * 1024, contextLength: 2048, getAvailableMemory: mockGetMemory });
    expect(result.safe).toBe(true);
  });

  it('scales KV cache with model size — a large model at high context is unsafe', async () => {
    // ~5 GB available; a 4 GB model at 8192 ctx. The old fixed ~2 MB KV estimate
    // wrongly called this safe; the size-scaled estimate flags it.
    mockGetMemory.mockResolvedValue({
      available: 5 * 1024 * 1024 * 1024,
      total: 8 * 1024 * 1024 * 1024,
    });
    const result = await checkMemoryForModel({ modelFileSize: 4 * 1024 * 1024 * 1024, contextLength: 8192, getAvailableMemory: mockGetMemory });
    expect(result.safe).toBe(false);
  });

  it('a quantized KV cache lowers the estimate enough to fit where f16 would not', async () => {
    const mem = { available: 3300 * 1024 * 1024, total: 6 * 1024 * 1024 * 1024 };
    mockGetMemory.mockResolvedValue(mem);
    const args = { modelFileSize: 2 * 1024 * 1024 * 1024, contextLength: 8192, getAvailableMemory: mockGetMemory };
    const f16 = await checkMemoryForModel({ ...args, quantizedCache: false });
    const quant = await checkMemoryForModel({ ...args, quantizedCache: true });
    expect(quant.estimatedMB).toBeLessThan(f16.estimatedMB);
    expect(f16.safe).toBe(false);
    expect(quant.safe).toBe(true);
  });
});

describe('KV cache size from the model file header', () => {
  const MB = 1024 * 1024;
  const memory = (availableMB: number) => jest.fn().mockResolvedValue({ available: availableMB * MB, total: 12 * 1024 * MB });

  it('uses the exact per-token size: a grouped-query 8B model at 8192 fits where the size guess said it would not', async () => {
    // Llama 3 8B Q4_K_M (4.9 GB): the guess puts its 8192-token f16 cache near 2.9 GB, the header gives 1 GB (128 KB per token).
    const args = { modelFileSize: 4.9 * 1024 * MB, contextLength: 8192, getAvailableMemory: memory(7500) };
    const guessed = await checkMemoryForModel(args);
    const exact = await checkMemoryForModel({ ...args, kvBytesPerToken: 131072 });
    expect(guessed.safe).toBe(false);
    expect(exact.safe).toBe(true);
    expect(exact.estimatedMB - (4.9 * 1024 * 1.2)).toBeCloseTo(1024, 0);
  });

  it('catches a model whose cache the guess under-counts: Phi-3 mini keeps 384 KB per token', async () => {
    const args = { modelFileSize: 2.2 * 1024 * MB, contextLength: 4096, getAvailableMemory: memory(3800) };
    expect((await checkMemoryForModel(args)).safe).toBe(true);
    expect((await checkMemoryForModel({ ...args, kvBytesPerToken: 393216 })).safe).toBe(false);
  });

  it('keeps the guess when the header gave no size', async () => {
    const args = { modelFileSize: 2 * 1024 * MB, contextLength: 4096, getAvailableMemory: memory(6000) };
    const a = await checkMemoryForModel(args);
    const b = await checkMemoryForModel({ ...args, kvBytesPerToken: null });
    const c = await checkMemoryForModel({ ...args, kvBytesPerToken: 0 });
    expect(b.estimatedMB).toBe(a.estimatedMB);
    expect(c.estimatedMB).toBe(a.estimatedMB);
  });

  it('steps the context down with the exact size too, keeping the largest that fits', async () => {
    // 1 GB of weights (1229 MB resident) + 200 MB headroom; 3000 MB free leaves ~1571 MB: 12288 tokens (1536 MB) fit, 14336 do not.
    const result = await resolveSafeContext({
      fileSize: 1024 * MB, requestedCtx: 16384, quantizedCache: false, kvBytesPerToken: 131072, getAvailableMemory: memory(3000),
    });
    expect(result.ctxLen).toBe(12288);
    expect(result.memCheck.safe).toBe(true);
  });
});

describe('safeCompletion', () => {
  it('returns result of completionFn on success', async () => {
    const mockContext = { clearCache: jest.fn() };
    const result = await safeCompletion(mockContext as any, async () => 'ok');
    expect(result).toBe('ok');
  });

  it('throws wrapped error and clears KV cache on native crash (ggml)', async () => {
    const mockContext = { clearCache: jest.fn().mockResolvedValue(undefined) };
    await expect(
      safeCompletion(mockContext as any, async () => {
        throw new Error('ggml alloc failed');
      }),
    ).rejects.toThrow('Model inference failed (native error)');
    expect(mockContext.clearCache).toHaveBeenCalledWith(true);
  });

  it('throws wrapped error even when clearCache also fails', async () => {
    const mockContext = { clearCache: jest.fn().mockRejectedValue(new Error('cache clear failed')) };
    await expect(
      safeCompletion(mockContext as any, async () => {
        throw new Error('abort detected');
      }),
    ).rejects.toThrow('Model inference failed (native error)');
  });

  it('re-throws non-native errors unchanged', async () => {
    const mockContext = { clearCache: jest.fn() };
    await expect(
      safeCompletion(mockContext as any, async () => {
        throw new Error('unknown error');
      }),
    ).rejects.toThrow('unknown error');
    expect(mockContext.clearCache).not.toHaveBeenCalled();
  });

  it('recognises OOM as native crash keyword', async () => {
    const mockContext = { clearCache: jest.fn().mockResolvedValue(undefined) };
    await expect(
      safeCompletion(mockContext as any, async () => {
        throw new Error('OOM: out of memory');
      }),
    ).rejects.toThrow('Model inference failed (native error)');
    expect(mockContext.clearCache).toHaveBeenCalled();
  });

  it('uses String(error) when thrown value has no message', async () => {
    const mockContext = { clearCache: jest.fn().mockResolvedValue(undefined) };
    await expect(
      safeCompletion(mockContext as any, async () => {
        throw new Error('tensor error string');
      }),
    ).rejects.toThrow('Model inference failed (native error)');
  });
});
