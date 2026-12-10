import { verifyNotes } from '../../../src/reading/readingNotes';

const pdf = '(p. 1) Chapter one opens with the river survey.\n(p. 2) The second survey found the bridge was unsafe, said the ‘engineer’.';

describe('reading notes with page numbers', () => {
  it('keeps a note whose quote is on the cited page, ignoring case and curly quotes', () => {
    const r = verifyNotes(pdf, [{ page: 2, quote: "the 'engineer'", note: 'Who gave the warning.' }]);
    expect(r.kept).toHaveLength(1);
    expect(r.dropped).toHaveLength(0);
  });

  it('drops a note that cites the wrong page, a quote not in the text, or a quote too short to find', () => {
    const r = verifyNotes(pdf, [
      { page: 1, quote: 'bridge was unsafe', note: 'wrong page' },
      { page: 2, quote: 'a passage that is not there', note: 'invented' },
      { page: 2, quote: 'bridge', note: 'too short' },
    ]);
    expect(r.kept).toHaveLength(0);
    expect(r.dropped).toHaveLength(3);
  });
});
