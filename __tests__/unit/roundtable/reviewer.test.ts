import { markReviewed, newSession, type Turn } from '../../../src/roundtable/engine';
import { formatById } from '../../../src/roundtable/formats';

const turns: Turn[] = [
  { role: 'writer', name: 'Writer', text: 'First draft.' },
  { role: 'editor', name: 'Editor', text: 'Name the day.' },
  { role: 'writer', name: 'Writer', text: 'Revised draft.' },
];

describe('the reviewer step', () => {
  it('marks the latest turn of the reviewed role as approved when the reply begins APPROVED', () => {
    const out = markReviewed(turns, 'writer', 'APPROVED. It is right.');
    expect(out.map((t) => t.reviewed)).toEqual([undefined, undefined, 'approved']);
  });

  it('asks for changes when the reply does not begin APPROVED, and leaves other turns alone', () => {
    const out = markReviewed(turns, 'writer', 'The second paragraph is wrong.');
    expect(out[2].reviewed).toBe('changes');
    expect(out[0].reviewed).toBeUndefined();
  });

  it('does nothing when the reviewed role has not written a turn', () => {
    expect(markReviewed(turns, 'nobody', 'APPROVED')).toBe(turns);
  });
});
