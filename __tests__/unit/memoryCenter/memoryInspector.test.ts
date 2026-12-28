import { memoryUseReason } from '../../../src/memoryCenter/memoryCenter';
import { selectMemories } from '../../../src/services/memorySelection';

describe('memory inspector reason and exclusion', () => {
  it('explains scope and why a saved fact is included or excluded', () => {
    expect(memoryUseReason({ source: 'about-you', mode: 'all' }).included).toBe(true);
    expect(memoryUseReason({ source: 'about-you', mode: 'all' }).reason).toMatch(/within the memory budget/);
    expect(memoryUseReason({ source: 'about-you', mode: 'relevant' }).reason).toMatch(/matches its words/);
    expect(memoryUseReason({ source: 'about-you', mode: 'all', rule: 'always' }).reason).toMatch(/every chat/);
    expect(memoryUseReason({ source: 'about-you', mode: 'all', rule: 'paused' })).toMatchObject({ included: false });
    expect(memoryUseReason({ source: 'about-you', mode: 'off' })).toMatchObject({ included: false });
    expect(memoryUseReason({ source: 'agent' }).reason).toMatch(/agent memories or pinned/);
  });

  it('drops an excluded fact from retrieval', () => {
    const facts = ['Mara prefers window seats', 'Mara works in Lyon'];
    const before = selectMemories({ facts, query: 'Where does Mara work?', mode: 'all', rules: {}, maxChars: 500 });
    expect(before).toContain('Mara works in Lyon');
    const after = selectMemories({ facts, query: 'Where does Mara work?', mode: 'all', rules: { 'Mara works in Lyon': 'paused' }, maxChars: 500 });
    expect(after).not.toContain('Mara works in Lyon');
    expect(after).toContain('Mara prefers window seats');
  });
});
