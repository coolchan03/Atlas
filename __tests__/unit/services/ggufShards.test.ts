import { groupShardedFiles, parseShard } from '../../../src/services/ggufShards';
import type { ModelFile } from '../../../src/types';

const file = (name: string, size: number): ModelFile => ({
  name, size, quantization: 'Q4_K_M', downloadUrl: `https://x/${name}`,
});

describe('parseShard', () => {
  it('reads the group, index and total of a shard name', () => {
    expect(parseShard('Qwen4-35B-Q4_K_M-00002-of-00003.gguf')).toEqual({ group: 'Qwen4-35B-Q4_K_M', index: 2, total: 3 });
  });

  it('returns null for a single-file GGUF', () => {
    expect(parseShard('model-Q4_K_M.gguf')).toBeNull();
  });
});

describe('groupShardedFiles', () => {
  it('lists a complete shard set once, loading the first shard and summing the size', () => {
    const files = [
      file('m-00002-of-00002.gguf', 200),
      file('m-00001-of-00002.gguf', 100),
    ];
    const [entry] = groupShardedFiles(files);
    expect(entry.name).toBe('m-00001-of-00002.gguf');
    expect(entry.size).toBe(300);
    expect(entry.shards?.map(s => s.name)).toEqual(['m-00001-of-00002.gguf', 'm-00002-of-00002.gguf']);
  });

  it('keeps single-file models unchanged', () => {
    const single = file('tiny-Q8_0.gguf', 50);
    expect(groupShardedFiles([single])).toEqual([single]);
  });

  it('drops an incomplete shard set rather than offering a model that cannot load', () => {
    expect(groupShardedFiles([file('m-00001-of-00003.gguf', 1), file('m-00002-of-00003.gguf', 1)])).toEqual([]);
  });

  it('keeps separate quantizations as separate models', () => {
    const files = [
      file('q4-00001-of-00002.gguf', 1), file('q4-00002-of-00002.gguf', 1),
      file('q8-00001-of-00002.gguf', 2), file('q8-00002-of-00002.gguf', 2),
    ];
    const names = groupShardedFiles(files).map(f => f.name);
    expect(names).toEqual(['q4-00001-of-00002.gguf', 'q8-00001-of-00002.gguf']);
  });
});
