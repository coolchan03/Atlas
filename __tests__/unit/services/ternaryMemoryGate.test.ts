import { checkMemoryForModel } from '../../../src/services/llmSafetyChecks';
import { cacheBasisBytes } from '../../../src/services/cpuOnlyQuants';

const GB = 1024 * 1024 * 1024;
const phone = (freeGB: number) => async () => ({ available: freeGB * GB, total: 14.8 * GB });

describe('memory gate for a ternary 27B file', () => {
  const file = 5.99 * GB;
  const path = '/models/Ternary-Bonsai-2.5-27B-Uncensored-PTQ1_0.gguf';

  it('counts the cache from the real parameter count, not the 1.75-bit file size', () => {
    expect(cacheBasisBytes(path, file)).toBeGreaterThan(file * 2.4);
    expect(cacheBasisBytes('/models/Qwen3.5-9B-Q4_K_M.gguf', 5 * GB)).toBe(5 * GB);
  });

  it('refuses at 8192 context on a phone with 9.5 GB free, where the old rule let it load', async () => {
    const old = await checkMemoryForModel({ modelFileSize: file, contextLength: 8192, getAvailableMemory: phone(9.5), quantizedCache: true });
    const now = await checkMemoryForModel({ modelFileSize: file, contextLength: 8192, getAvailableMemory: phone(9.5), quantizedCache: true, cacheBasisBytes: cacheBasisBytes(path, file) });
    expect(old.safe).toBe(true);
    expect(now.safe).toBe(false);
  });
});
