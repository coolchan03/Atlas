import {
  normalizeProjectChatOverrides, replyLengthFromOptionId, replyLengthOptionId, replyLengthTokens,
  PROJECT_REPLY_AUTO_TOKENS,
} from '../../../src/projects/projectChatOverrides';

describe('per-project chat setting overrides, the rules', () => {
  it('turns Auto, 512 or a token number into the reply cap, and leaves normal settings alone', () => {
    expect(replyLengthTokens(undefined)).toBeUndefined();
    expect(replyLengthTokens('auto')).toBe(PROJECT_REPLY_AUTO_TOKENS);
    expect(replyLengthTokens(8192)).toBe(8192);
    expect(replyLengthTokens(512)).toBe(512);
  });

  it('keeps only valid override values', () => {
    expect(normalizeProjectChatOverrides(undefined)).toBeUndefined();
    expect(normalizeProjectChatOverrides({})).toBeUndefined();
    expect(normalizeProjectChatOverrides({ answerStyle: 'huge', replyLength: 3, temperature: -1 })).toBeUndefined();
    expect(normalizeProjectChatOverrides({ answerStyle: 'detailed', replyLength: 'auto', temperature: 0.9 }))
      .toEqual({ answerStyle: 'detailed', replyLength: 'auto', temperature: 0.9 });
    expect(normalizeProjectChatOverrides({ answerStyle: 'balanced', replyLength: 2048, temperature: 0.7 }))
      .toEqual({ answerStyle: 'balanced', replyLength: 2048, temperature: 0.7 });
  });

  it('maps UI option ids to reply lengths and back', () => {
    expect(replyLengthOptionId(undefined)).toBe('default');
    expect(replyLengthOptionId('auto')).toBe('auto');
    expect(replyLengthOptionId(4096)).toBe('4096');
    expect(replyLengthFromOptionId('default')).toBeUndefined();
    expect(replyLengthFromOptionId('bogus')).toBeUndefined();
    expect(replyLengthFromOptionId('auto')).toBe('auto');
    expect(replyLengthFromOptionId('2048')).toBe(2048);
  });
});
