import { DraftHistory } from '../../../src/writing/draftHistory';

describe('versioned drafts', () => {
  it('shows the lines a second version added and removed', () => {
    const history = new DraftHistory();
    history.save('Intro line\nThe old claim.\nEnd.');
    history.save('Intro line\nThe new claim.\nEnd.\nAppendix.');
    expect(history.list().map((v) => v.n)).toEqual([1, 2]);
    expect(history.diff(1, 2)).toEqual([
      { kind: 'same', text: 'Intro line' },
      { kind: 'removed', text: 'The old claim.' },
      { kind: 'added', text: 'The new claim.' },
      { kind: 'same', text: 'End.' },
      { kind: 'added', text: 'Appendix.' },
    ]);
  });
});
