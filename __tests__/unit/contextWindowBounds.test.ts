import { autoReplyTokens, contextOutputReserve, fitMessagesToContext, resolveReplyTokens } from '../../src/services/contextWindow';

describe('context budgeting and prompt token cache', () => {
  it('never reserves less than the actual automatic reply limit on small windows', () => {
    for (const size of [256, 512, 1024, 2048, 4096, 32768]) {
      const reply = autoReplyTokens(size);
      expect(reply).toBeLessThanOrEqual(contextOutputReserve(size, reply));
      expect(reply).toBeGreaterThan(0);
    }
    expect(autoReplyTokens(NaN)).toBe(1638);
  });
  it('clamps manual output to the active context while preserving smaller settings', () => {
    expect(resolveReplyTokens({ maxTokens: 4096, maxTokensMode: 'manual' }, 1024)).toBe(409);
    expect(resolveReplyTokens({ maxTokens: 32, maxTokensMode: 'manual' }, 1024)).toBe(32);
  });
  it('reuses exact prompt token counts within one fit but not across requests', async () => {
    const messages = [{role:'system',content:'s'}, {role:'user',content:'x'.repeat(300)}];
    const countTokens = jest.fn(async (text: string) => text.length);
    const args = {messages, contextTokens:256, outputTokens:64, format:(m: typeof messages)=>m.map(x=>x.content).join(' '),countTokens};
    const result = await fitMessagesToContext(args);
    expect(result.latestTruncated).toBe(true);
    expect(result.promptTokens).toBeLessThanOrEqual(result.budgetTokens);
    expect(new Set(countTokens.mock.calls.map(c=>c[0])).size).toBe(countTokens.mock.calls.length);
    const before = countTokens.mock.calls.length;
    await fitMessagesToContext(args);
    expect(countTokens.mock.calls.length).toBe(before * 2);
  });
});