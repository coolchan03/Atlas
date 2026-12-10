import { Platform } from 'react-native';
import { buildModelParams } from '../../../src/services/llmHelpers';

describe('load parameters for a storage-backed (MoE) model', () => {
  const originalOS = Platform.OS;
  afterEach(() => { (Platform as { OS: string }).OS = originalOS; });

  it('stays mmap-backed and asks the engine for an expert cache', () => {
    (Platform as { OS: string }).OS = 'android';
    const { baseParams } = buildModelParams('/models/Qwen4-35B-A3B-Q4_0-00001-of-00003.gguf', { inferenceBackend: 'cpu' });
    expect(baseParams).toMatchObject({ use_mmap: true });
    expect(baseParams).toMatchObject({ moe_cache_mb: 256 });
  });

  it('keeps the existing rule for a dense repackable quant on Android (mmap off)', () => {
    (Platform as { OS: string }).OS = 'android';
    const { baseParams } = buildModelParams('/models/Qwen3-8B-Q4_0.gguf', { inferenceBackend: 'cpu' });
    expect(baseParams).toMatchObject({ use_mmap: false });
    expect(baseParams).not.toHaveProperty('moe_cache_mb');
  });
});
