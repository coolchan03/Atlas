import { autoReplyTokens, resolveReplyTokens, contextOutputReserve } from '../../src/services/contextWindow';
import { buildCompletionParams, replyTokensFor } from '../../src/services/llmHelpers';

describe('automatic reply length', () => {
  it('follows the memory window within limits', () => {
    expect(autoReplyTokens(512)).toBe(204); // small context windows still reserve space for instructions and input
    expect(autoReplyTokens(2048)).toBe(819);
    expect(autoReplyTokens(4096)).toBe(1638);
    expect(autoReplyTokens(16384)).toBe(6553);
    expect(autoReplyTokens(65536)).toBe(8192); // never above 8K
  });
  it('never asks for more than the prompt guard will keep free', () => {
    for (const ctx of [256, 512, 1024, 2048, 4096, 8192, 16384, 32768]) {
      expect(contextOutputReserve(ctx, autoReplyTokens(ctx))).toBe(autoReplyTokens(ctx));
    }
  });
  it('uses the chosen number when manual', () => {
    expect(resolveReplyTokens({ maxTokens: 700, maxTokensMode: 'manual' }, 16384)).toBe(700);
  });
  it('is automatic when nothing was chosen (older saved settings)', () => {
    expect(resolveReplyTokens({ maxTokens: 1024 }, 8192)).toBe(3276);
  });
  it('falls back to the number when the window size is unknown', () => {
    expect(resolveReplyTokens({ maxTokens: 1024, maxTokensMode: 'auto' })).toBe(1024);
  });
  it('is what the model is asked for', () => {
    expect(buildCompletionParams({ maxTokens: 1024, maxTokensMode: 'auto' }, { contextLength: 8192 }).n_predict).toBe(3276);
    expect(buildCompletionParams({ maxTokens: 1024, maxTokensMode: 'manual' }, { contextLength: 8192 }).n_predict).toBe(1024);
  });
});

describe('reply length with an agent or low-battery limit', () => {
  const auto = { maxTokens: 1024, maxTokensMode: 'auto' as const };
  it('a limit below the room is the reply length, and the window reserves only that', () => {
    expect(replyTokensFor(auto, 8192, 256)).toBe(256);
    expect(contextOutputReserve(8192, replyTokensFor(auto, 8192, 256))).toBe(256);
  });
  it('a limit above the room the window keeps free is held to that room, so the reply cannot run past the context', () => {
    expect(replyTokensFor(auto, 4096, 4096)).toBe(1638);
    expect(replyTokensFor({ maxTokens: 700, maxTokensMode: 'manual' }, 2048, 4000)).toBe(819);
  });
  it('without a limit it is the setting, as before', () => {
    expect(replyTokensFor(auto, 8192, undefined)).toBe(resolveReplyTokens(auto, 8192));
    expect(replyTokensFor(auto, 8192, Number.NaN)).toBe(resolveReplyTokens(auto, 8192));
  });
  it('keeps the limit when the window size is unknown', () => {
    expect(replyTokensFor(auto, undefined, 300)).toBe(300);
  });
  it('is what the model is asked for when an agent limit is active', () => {
    const { useAgentStore } = require('../../src/stores/agentStore');
    const before = useAgentStore.getState().activeAgentId;
    const a = useAgentStore.getState().createAgent({ name: 'Long', description: '', systemPrompt: 'p', maxTokens: 4096, enabledTools: [] } as never);
    useAgentStore.setState({ activeAgentId: a.id });
    try {
      expect(buildCompletionParams(auto, { contextLength: 4096 }).n_predict).toBe(1638);
      expect(buildCompletionParams(auto, { contextLength: 16384 }).n_predict).toBe(4096);
    } finally { useAgentStore.setState({ activeAgentId: before }); }
  });
});
