import { topicDeck, MAX_POINTS } from '../../src/presentations/topicDeck';

describe('topicDeck', () => {
  it('builds a title slide, one slide per point in order, a summary and review questions', () => {
    const deck = topicDeck({ title: 'Leases', points: [
      { text: 'Lessee records a right-of-use asset', source: 'p. 12' },
      { text: 'Lease liability is the present value of payments', source: 'p. 13' },
    ] });
    expect(deck.name).toBe('Leases');
    expect(deck.slides.map((s) => s.layout)).toEqual(['title', 'bullets', 'bullets', 'bullets', 'bullets']);
    expect(deck.slides[0]).toMatchObject({ title: 'Leases', subtitle: '2 points' });
    expect(deck.slides[1]).toMatchObject({ title: 'Leases', subtitle: 'Point 1 of 2 · p. 12', bullets: ['Lessee records a right-of-use asset'] });
    expect(deck.slides[2].subtitle).toBe('Point 2 of 2 · p. 13');
    expect(deck.slides[3]).toMatchObject({ title: 'Summary', bullets: ['Lessee records a right-of-use asset', 'Lease liability is the present value of payments'] });
    expect(deck.slides[4]).toMatchObject({ title: 'Review questions', bullets: ['Explain: Lessee records a right-of-use asset', 'Explain: Lease liability is the present value of payments'] });
  });

  it('continues the summary and review slides every six points', () => {
    const points = Array.from({ length: 7 }, (_, i) => ({ text: `Point ${i + 1} text` }));
    const deck = topicDeck({ title: 'Inventory', points });
    const summaries = deck.slides.filter((s) => s.title === 'Summary');
    expect(summaries.map((s) => s.bullets.length)).toEqual([6, 1]);
    expect(summaries[1].subtitle).toBe('continued');
  });

  it('drops blank points, cleans whitespace and caps the number of points', () => {
    const points = [{ text: '  spaced   out ' }, { text: '   ' }, ...Array.from({ length: MAX_POINTS + 5 }, (_, i) => ({ text: `p${i}` }))];
    const deck = topicDeck({ title: '  ', points });
    expect(deck.name).toBe('Topic');
    expect(deck.slides[1].bullets).toEqual(['spaced out']);
    expect(deck.slides.filter((s) => s.subtitle.startsWith('Point ')).length).toBe(MAX_POINTS);
  });

  it('with no points, gives only the title slide', () => {
    const deck = topicDeck({ title: 'Empty', points: [{ text: ' ' }] });
    expect(deck.slides).toHaveLength(1);
    expect(deck.slides[0]).toMatchObject({ layout: 'title', title: 'Empty', subtitle: '' });
  });
});
