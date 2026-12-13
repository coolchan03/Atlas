import { embeddingService, clampForEmbedding, MAX_EMBED_CHARS } from '../../../src/services/rag/embedding';

/** A stand-in for the native model that aborts, as the real one does, on text past its slot. */
function fakeNativeModel() {
  const seen: number[] = [];
  const embedding = jest.fn(async (text: string) => {
    seen.push(text.length);
    if (text.length > MAX_EMBED_CHARS + 1) throw new Error('native abort: input past context');
    return { embedding: new Array(384).fill(0.1) };
  });
  return { seen, context: { embedding } };
}

describe('embedding a long message', () => {
  it('keeps the start and the end of a long text and nothing in between', () => {
    const long = `START${'x'.repeat(30000)}END`;
    const out = clampForEmbedding(long);
    expect(out.length).toBeLessThanOrEqual(MAX_EMBED_CHARS + 1);
    expect(out.startsWith('START')).toBe(true);
    expect(out.endsWith('END')).toBe(true);
  });

  it('leaves short text alone', () => {
    expect(clampForEmbedding('how do I split a chapter')).toBe('how do I split a chapter');
  });

  it('never hands the native model more than its slot can hold', async () => {
    const { seen, context } = fakeNativeModel();
    (embeddingService as any).context = context;
    await expect(embeddingService.embed('y'.repeat(60000))).resolves.toHaveLength(384);
    expect(Math.max(...seen)).toBeLessThanOrEqual(MAX_EMBED_CHARS + 1);
    (embeddingService as any).context = null;
  });
});
