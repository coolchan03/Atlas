import { cpaTopicInput } from '../../src/cpa/topicDeckInput';
import { topicDeck } from '../../src/presentations/topicDeck';

const chapters = [
  { doc: 'FAR-text.pdf', number: 5, title: 'Inventory costing methods' },
  { doc: 'FAR-text.pdf', number: 6, title: 'Leases under ASC 842' },
  { doc: 'AUD-text.pdf', number: 9, title: 'Inventory costing review' },
  { doc: 'FAR-text.pdf', number: 7, title: '' },
];

describe('cpaTopicInput', () => {
  it('uses the matching chapters as points, with their book and chapter as the source', () => {
    const input = cpaTopicInput({ name: 'Inventory costing' }, chapters);
    expect(input.title).toBe('Inventory costing');
    expect(input.points).toEqual([
      { text: 'Inventory costing methods', source: 'Ch. 5, FAR-text' },
      { text: 'Inventory costing review', source: 'Ch. 9, AUD-text' },
    ]);
  });

  it('falls back to the topic as its one point when no chapter matches', () => {
    expect(cpaTopicInput({ name: 'Pensions' }, chapters)).toEqual({ title: 'Pensions', points: [{ text: 'Pensions' }] });
    expect(topicDeck(cpaTopicInput({ name: 'Pensions' })).slides).toHaveLength(4); // title, the point, summary, review
  });
});
