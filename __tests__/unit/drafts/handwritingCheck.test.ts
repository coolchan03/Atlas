import { checkHandwriting } from '../../../src/language/handwritingCheck';

describe('handwriting check (OCR only)', () => {
  it('matches a Devanagari letter read with a trailing space and a zero-width joiner', () => {
    // Target: the letter ka. OCR returns it with a trailing space and a zero-width joiner.
    expect(checkHandwriting('क', 'क ‍')).toEqual({ verdict: 'match', read: 'क' });
  });

  it('reports a mismatch when OCR reads a different character', () => {
    expect(checkHandwriting('あ', 'お').verdict).toBe('mismatch');
  });

  it('says unclear when nothing was read, instead of guessing', () => {
    expect(checkHandwriting('ж', '   ').verdict).toBe('unclear');
  });
});
