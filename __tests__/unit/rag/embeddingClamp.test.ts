import { embeddingService, clampForEmbedding, MAX_EMBED_CHARS, MAX_EMBED_TOKENS, fitEmbeddingTokens } from '../../../src/services/rag/embedding';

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

describe('embedding a bank statement', () => {
  /** Figures and punctuation come close to one token a character, as they do in the real tokenizer. */
  function digitHeavyModel() {
    const tokens = (text: string) => text.length;
    const embedding = jest.fn(async (text: string) => {
      if (tokens(text) > 512) throw new Error('native abort: input is too large to process');
      return { embedding: new Array(384).fill(0.1) };
    });
    const tokenize = jest.fn(async (text: string) => ({ tokens: new Array(tokens(text)).fill(1) }));
    return { embedding, tokenize };
  }
  const statementLines = Array.from({ length: 200 }, (_, i) => `01/${String(i % 28 + 1).padStart(2, '0')} POS 4,${i}23.17 -12.00`).join('\n');

  it('cuts by the model\'s own token count, not only by characters', async () => {
    const context = digitHeavyModel();
    const out = await fitEmbeddingTokens(context, statementLines);
    expect(out.length).toBeLessThanOrEqual(MAX_EMBED_TOKENS);
    expect(out.startsWith('01/01')).toBe(true);
  });

  it('never hands the model a statement chunk past its slot, one at a time or in a batch', async () => {
    const context = digitHeavyModel();
    (embeddingService as any).context = context;
    await expect(embeddingService.embed(statementLines)).resolves.toHaveLength(384);
    await expect(embeddingService.embedBatch([statementLines, 'short text'])).resolves.toHaveLength(2);
    for (const call of context.embedding.mock.calls) expect(call[0].length).toBeLessThanOrEqual(512);
    (embeddingService as any).context = null;
  });

  it('falls back to a short cut when the tokenizer fails', async () => {
    const out = await fitEmbeddingTokens({ tokenize: async () => { throw new Error('no'); } }, statementLines);
    expect(out.length).toBeLessThanOrEqual(MAX_EMBED_TOKENS);
  });
});
