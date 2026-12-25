import {
  bestPointSimilarity, cleanRequiredPoints, contentWordCoverage, longestSharedRun, MAX_REQUIRED_POINTS,
  MAX_REQUIRED_POINT_CHARS, normalizePointTokens, pendingRequiredPoints, pointSaid, requiredPointCorrection,
  requiredPointStatus, requiredPointsCheckText, requiredPointsPrompt,
} from '../../../src/roundtable/requiredPoints';

const BURRITO = 'It has a bread-like substance surrounding meat, so it is a sandwich.';
const BURRITO_PARAPHRASE = 'A burrito is a sandwich because it has a bread-like substance surrounding meat.';

describe('required debate point matching', () => {
  it('matches the point word for word despite case, punctuation, curly quotes and contractions', () => {
    expect(pointSaid(BURRITO, 'Pro: A burrito has a bread-like substance surrounding meat, so it’s a sandwich!')).toBe(true);
    expect(pointSaid("It's a sandwich", "it is a sandwich.")).toBe(true);
    expect(pointSaid('The side’s case', 'the side’s case')).toBe(true);
    expect(normalizePointTokens("It's bread-like, isn't it?")).toEqual(['it', 'is', 'bread', 'like', 'is', 'not', 'it']);
  });

  it('accepts a very similar reordered paraphrase that keeps the content words and a shared run', () => {
    const required = normalizePointTokens(BURRITO);
    const reply = normalizePointTokens(BURRITO_PARAPHRASE);
    expect(contentWordCoverage(required, reply)).toBeGreaterThanOrEqual(0.85);
    expect(longestSharedRun(required, reply)).toBeGreaterThanOrEqual(3);
    expect(pointSaid(BURRITO, BURRITO_PARAPHRASE)).toBe(true);
    expect(pointSaid(BURRITO, 'Pro: Burritos are a popular lunch food with tortillas and filling.')).toBe(false);
  });

  it('does not let a short point pass on a partial or negated match', () => {
    expect(pointSaid('taxes are theft', 'Taxes are theft.')).toBe(true);
    expect(pointSaid('taxes are theft', 'taxes are not theft')).toBe(false);
    expect(pointSaid('bread is a wrapper', 'bread is not a wrapper')).toBe(false);
    expect(pointSaid('a tortilla is not bread', 'a tortilla is bread')).toBe(false);
  });

  it('rejects a long reply that flips the meaning with a negation', () => {
    const flipped = 'A burrito does not have a bread like substance surrounding meat so it is not a sandwich.';
    expect(bestPointSimilarity(BURRITO, flipped)).toBeLessThan(0.75);
    expect(pointSaid(BURRITO, flipped)).toBe(false);
  });

  it('cleans points: allowed sides only, no duplicates, bounded count and length', () => {
    const long = 'x'.repeat(MAX_REQUIRED_POINT_CHARS + 50);
    const raw = [
      { id: 'p1', side: 'pro', text: '  It has a bread-like substance surrounding meat, so it is a sandwich.  ' },
      { id: 'p2', side: 'pro', text: 'it has a bread like substance surrounding meat, so it is a sandwich' },
      { id: 'p3', side: 'judge', text: 'The judge must mention this.' },
      { id: 'p4', side: 'con', text: '   ' },
      { id: 'p5', side: 'con', text: long },
      ...Array.from({ length: 20 }, (_, i) => ({ side: 'pro', text: `Extra required point number ${i + 1}.` })),
    ];
    const cleaned = cleanRequiredPoints(raw, ['pro', 'con']);
    expect(cleaned).toHaveLength(MAX_REQUIRED_POINTS);
    expect(cleaned[0]).toEqual({ id: 'p1', side: 'pro', text: 'It has a bread-like substance surrounding meat, so it is a sandwich.' });
    expect(cleaned[1].text).toHaveLength(MAX_REQUIRED_POINT_CHARS);
    expect(cleaned.every((point) => point.side === 'pro' || point.side === 'con')).toBe(true);
    expect(cleanRequiredPoints('bad', ['pro'])).toEqual([]);
  });

  it('tracks which side said which point across turns and lists pending points', () => {
    const points = [
      { id: 'p1', side: 'pro', text: BURRITO },
      { id: 'p2', side: 'con', text: 'A tortilla is not bread, so it is not a sandwich.' },
    ];
    const turns = [
      { role: 'pro', text: `Pro: ${BURRITO_PARAPHRASE}` },
      { role: 'con', text: 'Con: People like tacos.' },
    ];
    const status = requiredPointStatus(points, turns);
    expect(status.map((item) => item.said)).toEqual([true, false]);
    expect(pendingRequiredPoints(points, 'pro', turns)).toEqual([]);
    expect(pendingRequiredPoints(points, 'con', turns).map((item) => item.id)).toEqual(['p2']);
    // A hidden state line from the referee never counts as a side saying its point.
    expect(requiredPointStatus(points, [{ role: 'pro', text: BURRITO, hidden: true }])[0].said).toBe(false);
  });

  it('builds the prompt, correction and judge check text', () => {
    const points = [{ id: 'p1', side: 'pro', text: BURRITO }];
    const prompt = requiredPointsPrompt(points);
    expect(prompt).toContain('REQUIRED POINTS FOR YOUR SIDE');
    expect(prompt).toContain(`"${BURRITO}"`);
    expect(requiredPointCorrection(points)).toContain('did not include this required point');
    const check = requiredPointsCheckText(points, [{ role: 'pro', text: BURRITO_PARAPHRASE }], (id) => (id === 'pro' ? 'Pro' : id));
    expect(check).toContain('REQUIRED-POINT CHECK');
    expect(check).toContain('Pro: SAID');
    expect(requiredPointsCheckText(points, [], (id) => id)).toContain('pro: NOT SAID');
    expect(requiredPointsPrompt([])).toBe('');
  });
});
