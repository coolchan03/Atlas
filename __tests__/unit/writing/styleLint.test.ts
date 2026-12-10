import { BRAND_RULES, lintStyle } from '../../../src/writing/styleLint';

describe('style rules', () => {
  it('flags a banned word with its line and column', () => {
    const draft = 'Our app is private.\nWe seamlessly sync your notes.';
    expect(lintStyle(draft, BRAND_RULES)).toEqual([
      { term: 'seamlessly', line: 2, column: 4, text: 'We seamlessly sync your notes.' },
    ]);
  });
});
