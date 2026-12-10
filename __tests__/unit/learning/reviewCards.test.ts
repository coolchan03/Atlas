import { MasteryStore } from '../../../src/learning/masteryStore';
import { cardsFromReading, gradeCard } from '../../../src/learning/reviewCards';
import { memoryKnowledgeDb } from '../../harness/memoryKnowledgeDb';

const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000);
const HOUR = 3_600_000;

describe('spaced review cards from a reading', () => {
  it('a graded card reschedules: a wrong answer brings it back within hours', () => {
    const [card] = cardsFromReading('A tourniquet goes above the wound, never below it.', 'first aid');
    expect(card.question).toContain('_____');
    const store = new MasteryStore(memoryKnowledgeDb(), () => day(0));
    gradeCard(store, { subjectId: 's', card, outcome: 'correct' });
    expect(store.due('s', new Date(day(0).getTime() + 6 * HOUR))).toEqual([]);
    gradeCard(store, { subjectId: 's', card, outcome: 'wrong' });
    expect(store.due('s', new Date(day(0).getTime() + 6 * HOUR)).map((d) => d.question)).toEqual([card.question]);
  });
});
