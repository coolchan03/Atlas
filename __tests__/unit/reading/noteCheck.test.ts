import { checkNotesAgainstPagedText } from '../../../src/reading/noteCheck';

const paged = [
  '(p. 1) The lease starts in May and runs for twelve months.',
  '(p. 2) The deposit is the rent for two months, paid on signing.',
].join('\n');

describe('checking reading notes against the pages', () => {
  it('keeps a note whose quote is on the page it cites', () => {
    const r = checkNotesAgainstPagedText(paged, [{ page: 2, quote: 'The deposit is the rent for two months', note: 'deposit amount' }]);
    expect(r.hasPages).toBe(true);
    expect(r.kept).toHaveLength(1);
    expect(r.dropped).toHaveLength(0);
  });

  it('drops a note that cites the wrong page', () => {
    const r = checkNotesAgainstPagedText(paged, [{ page: 1, quote: 'The deposit is the rent for two months', note: 'deposit amount' }]);
    expect(r.kept).toHaveLength(0);
    expect(r.dropped).toHaveLength(1);
  });

  it('keeps no notes when the text has no page markers', () => {
    const r = checkNotesAgainstPagedText('Plain text with no pages.', [{ page: 1, quote: 'Plain text with no pages', note: 'x' }]);
    expect(r.hasPages).toBe(false);
    expect(r.kept).toHaveLength(0);
  });
});
