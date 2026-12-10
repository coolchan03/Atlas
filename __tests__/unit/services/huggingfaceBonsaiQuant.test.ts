import { huggingFaceService } from '../../../src/services/huggingface';

/** Lists a repo with the given GGUF file names through the tree endpoint and returns the quantization of each. */
async function quantsFor(names: string[]): Promise<Record<string, string>> {
  (global as any).fetch = jest.fn(async () => ({
    ok: true,
    json: async () => names.map(path => ({ type: 'file', path, size: 1000 })),
  }));
  const files = await huggingFaceService.getModelFiles('prism-ml/Ternary-Bonsai-2-27B-gguf');
  return Object.fromEntries(files.map(f => [f.name, f.quantization]));
}

describe('PrismML quantizations in file names', () => {
  it('tells the Q2_0, PQ2_0 and PTQ1_0 Bonsai files apart', async () => {
    const quants = await quantsFor([
      'Ternary-Bonsai-2-27B-Q2_0.gguf',
      'Ternary-Bonsai-2-27B-PQ2_0.gguf',
      'Ternary-Bonsai-2-27B-PTQ1_0.gguf',
      'Ternary-Bonsai-2-27B-Q1_0.gguf',
    ]);
    expect(quants).toEqual({
      'Ternary-Bonsai-2-27B-Q2_0.gguf': 'Q2_0',
      'Ternary-Bonsai-2-27B-PQ2_0.gguf': 'PQ2_0',
      'Ternary-Bonsai-2-27B-PTQ1_0.gguf': 'PTQ1_0',
      'Ternary-Bonsai-2-27B-Q1_0.gguf': 'Q1_0',
    });
  });
});
