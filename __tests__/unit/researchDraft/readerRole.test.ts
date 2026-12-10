import { buildReaderPrompt } from '../../../src/researchDraft/readerRole';

describe('buildReaderPrompt', () => {
  it('names the target reader and asks for paragraph references', () => {
    const prompt = buildReaderPrompt(
      { name: 'Priya, a nurse who reads for pleasure', background: 'No statistics', goal: 'decide if the study is worth her time' },
      'First paragraph about recall.\n\nSecond paragraph with the method.',
    );
    expect(prompt).toContain('Priya, a nurse who reads for pleasure');
    expect(prompt).toMatch(/paragraph reference/i);
    expect(prompt).toContain('[P1] First paragraph about recall.');
    expect(prompt).toContain('[P2] Second paragraph with the method.');
  });
});
