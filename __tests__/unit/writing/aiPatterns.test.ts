import { checkStyle, cleanMechanical } from '../../../src/writing/aiPatterns';
import { runWorkTool } from '../../../src/services/tools/workTools';

describe('writing style check', () => {
  const draft = 'It is worth noting that this “plan” serves as a testament — truly!\nShort line.';

  it('finds each habit with its line and calls clean text clean', () => {
    const r = checkStyle(draft);
    const rules = r.hits.map((h) => h.rule);
    expect(rules).toEqual(expect.arrayContaining(['filler phrase', 'curly quote', 'stock phrase', 'stock word', 'em dash', 'exclamation mark']));
    expect(r.hits.every((h) => h.line === 1)).toBe(true);
    expect(checkStyle('Short plain line. It works.').verdict).toBe('clean');
  });

  it('fixes only the mechanical habits and leaves the wording alone', () => {
    const fixed = cleanMechanical(draft);
    expect(fixed).not.toMatch(/[“”—!]/);
    expect(fixed).toContain('It is worth noting that this "plan" serves as a testament');
  });

  it('reports through the tool the Writer uses', () => {
    const out = runWorkTool('check_writing_style', { text: draft, fix: true });
    expect(out).toMatch(/found in/);
    expect(out).toMatch(/With the mechanical fixes applied/);
  });
});
