import { tripBoardFor, sectionIndexOf, TRIP_LEVELS } from '../../../src/language/tripBoard';
import type { TripPlan } from '../../../src/language/tripPlanner';

const plan: TripPlan = {
  language: 'de',
  season: 'winter',
  phrasesChecked: false,
  sections: [
    { title: 'Greetings and basics', items: [] },
    { title: 'Trains and stations', items: [] },
    { title: 'Winter and markets', items: [] },
  ],
};

describe('vacation board', () => {
  it('starts with the culture introduction and ends with a trip check', () => {
    const board = tripBoardFor('t1', plan, 'new');
    expect(board[0]).toEqual(expect.objectContaining({ kind: 'intro', key: 'trip:t1:intro' }));
    expect(board[board.length - 1]).toEqual(expect.objectContaining({ kind: 'checkpoint', key: 'trip:t1:check' }));
  });

  it('puts one square per plan section, in order', () => {
    const board = tripBoardFor('t1', plan, 'some');
    const sections = board.filter((s) => s.kind === 'trip');
    expect(sections.map((s) => s.title)).toEqual(['Greetings and basics', 'Trains and stations', 'Winter and markets']);
    expect(sections.map((s) => sectionIndexOf(s.key))).toEqual([0, 1, 2]);
  });

  it('skips the introduction and the greetings for someone who knows quite a lot', () => {
    const board = tripBoardFor('t1', plan, 'comfortable');
    expect(board.some((s) => s.kind === 'intro')).toBe(false);
    expect(board.filter((s) => s.kind === 'trip').map((s) => s.title)).toEqual(['Trains and stations', 'Winter and markets']);
  });

  it('keys stay per trip, so two trips to one country do not share progress', () => {
    const a = tripBoardFor('a', plan, 'some').map((s) => s.key);
    const b = tripBoardFor('b', plan, 'some').map((s) => s.key);
    expect(a.some((k) => b.includes(k))).toBe(false);
  });

  it('offers three answers to how much you know', () => {
    expect(TRIP_LEVELS.map((l) => l.id)).toEqual(['new', 'some', 'comfortable']);
  });
});
