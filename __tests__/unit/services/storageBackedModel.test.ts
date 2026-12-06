import { residentWeightBytes, isStorageBackedModelName } from '../../../src/services/llmSafetyChecks';

describe('storage-backed (mixture-of-experts) models', () => {
  const GB = 1024 * 1024 * 1024;

  it('counts only the resident part of a 35B-A3B file, and the whole file of a dense model', () => {
    expect(residentWeightBytes('/m/Qwen4-35B-A3B-Q4_K_M-00001-of-00003.gguf', 20 * GB)).toBe(4 * GB);
    expect(residentWeightBytes('/m/Qwen3-8B-Q4_K_M.gguf', 5 * GB)).toBe(5 * GB);
  });

  it('recognises active-parameter and MoE names but not dense ones', () => {
    expect(isStorageBackedModelName('Qwen4-35B-A3B-Q4.gguf')).toBe(true);
    expect(isStorageBackedModelName('model-moe-Q4.gguf')).toBe(true);
    expect(isStorageBackedModelName('gemma-4-E2B-it-Q4_K_M.gguf')).toBe(false);
    expect(isStorageBackedModelName('Bonsai-8B-Q1_0.gguf')).toBe(false);
  });
});
