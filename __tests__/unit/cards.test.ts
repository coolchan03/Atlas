import { cardsFromActionItems, cardsFromDocument, cardsFromGraph, dueCards, graded, newMemory, type Card } from '../../src/cards/cards';

const DOC = `# Trip plan

We leave for Lisbon on the 3rd of June. We stay six nights in the old town.

## Money

Budget: 1,500 euros for the whole trip
Tram - the yellow trains that climb the hills

## Packing

Pack light clothes, a hat and walking shoes for the cobbled streets.`;

describe('review cards from text', () => {
  it('makes a card for each section and each "term: meaning" line, with the answer taken from the text', () => {
    const cards = cardsFromDocument(DOC, 'Trip plan');
    expect(cards.map((c) => c.front)).toEqual(expect.arrayContaining([
      'In "Trip plan": what does the part "Trip plan" say?', 'In "Trip plan": what does the part "Packing" say?', 'In "Trip plan": what is Budget?', 'In "Trip plan": what is Tram?',
    ]));
    expect(cards.find((c) => c.front.includes('what is Budget'))!.back).toBe('1,500 euros for the whole trip');
    expect(cards.find((c) => c.front.includes('part "Trip plan"'))!.back).toContain('Lisbon on the 3rd of June');
    expect(cardsFromDocument('', 't')).toEqual([]);
    expect(cardsFromDocument('Just a sentence with no structure.', 't')).toEqual([]);
  });
  it('does not turn ordinary sentences into definitions, and never repeats a card', () => {
    const cards = cardsFromDocument('# A\n\nThe plan is to leave early in the morning.\n\n# A\n\nThe plan is to leave early in the morning.', 'T');
    expect(cards.filter((c) => c.front.includes('what is'))).toEqual([]);
    expect(new Set(cards.map((c) => c.front)).size).toBe(cards.length);
  });
  it('makes cards for who is responsible for each action item, and for each fact in a graph', () => {
    const due = Date.parse('2026-12-05T09:00:00Z');
    expect(cardsFromActionItems([{ owner: 'Joao', text: 'send the pricing sheet', due }, { owner: 'Maria', text: 'book the room' }], 'Launch sync')).toEqual([
      { front: 'Launch sync: who is responsible for "send the pricing sheet" and by when?', back: 'Joao, by 2026-12-05' },
      { front: 'Launch sync: who is responsible for "book the room"?', back: 'Maria' },
    ]);
    const graph = { nodes: [{ id: 'a', name: 'Maria', type: 'person', aliases: [], notes: '' }, { id: 'b', name: 'Acme', type: 'company', aliases: [], notes: '' }], edges: [{ from: 'a', to: 'b', relation: 'works at' }] };
    expect(cardsFromGraph(graph)).toEqual([{ front: 'Maria works at ...?', back: 'Acme' }]);
  });
});

describe('scheduling', () => {
  const card = (id: string, box: number, due: number): Card => ({ id, front: id, back: 'x', deck: 'd', kind: 'own', memory: { box, due } });
  it('lists due cards, weakest box first, and holds back the ones not due yet', () => {
    const list = [card('a', 3, 50), card('b', 1, 90), card('c', 1, 40), card('d', 2, 500)];
    expect(dueCards(list, 100).map((c) => c.id)).toEqual(['c', 'b', 'a']);
    expect(dueCards(list, 100, 2)).toHaveLength(2);
  });
  it('moves a right answer up a box and a day or more out, and a wrong one back to box 1, due now', () => {
    const c = card('a', 2, 0);
    const right = graded(c, true, 1000);
    expect(right.memory.box).toBe(3);
    expect(right.memory.due).toBeGreaterThan(1000 + 86_400_000);
    const wrong = graded(right, false, 2000);
    expect(wrong.memory).toMatchObject({ box: 1, due: 2000 });
    expect(newMemory(5)).toEqual({ box: 1, due: 5 });
  });
});
