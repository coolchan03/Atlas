import { canContinueAssistantMessage, continuationInstruction } from '../../../src/chats/interruptedResponse';

describe('interrupted response helpers', () => {
  it('offers Continue only for a finished assistant answer with text', () => {
    expect(canContinueAssistantMessage({ role: 'assistant', content: 'Half an answer' })).toBe(true);
    expect(canContinueAssistantMessage({ role: 'assistant', content: '   ' })).toBe(false);
    expect(canContinueAssistantMessage({ role: 'user', content: 'Question' })).toBe(false);
    expect(canContinueAssistantMessage({ role: 'assistant', content: 'Half an answer' }, true)).toBe(false);
  });

  it('asks for the missing tail without repeating the original answer', () => {
    const prompt = continuationInstruction();
    expect(prompt).toMatch(/Continue your last answer/);
    expect(prompt).toMatch(/Do not repeat text that is already shown/);
  });
});
