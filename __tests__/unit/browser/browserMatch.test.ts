/** Picking one control by its words, and the plain replies when nothing or too much matches. */
import { CLICK_TEXT_KINDS, FILL_KINDS, ambiguousReply, matchLines, parseKind, pickControl } from '../../../src/services/browser/browserMatch';
import type { PageElement } from '../../../src/services/browser/pageSnapshot';

const el = (id: number, kind: PageElement['kind'], label: string): PageElement => ({ id, kind, label });

describe('browser control matching by words', () => {
  it('accepts only known kinds and a missing kind means no filter', () => {
    expect(parseKind(undefined, CLICK_TEXT_KINDS)).toBeUndefined();
    expect(parseKind('  ', CLICK_TEXT_KINDS)).toBeUndefined();
    expect(parseKind('Button', CLICK_TEXT_KINDS)).toBe('button');
    expect(parseKind('link', CLICK_TEXT_KINDS)).toBe('link');
    expect(parseKind('field', FILL_KINDS)).toBe('field');
    expect(() => parseKind('field', CLICK_TEXT_KINDS)).toThrow(/kind must be one of: link, button, menuitem, tab, choice\./);
  });

  it('picks one control when the label is exact, starts the words, or is the only match', () => {
    expect(pickControl([el(1, 'link', 'Learn more')], 'learn more')).toEqual({ kind: 'one', el: el(1, 'link', 'Learn more') });
    expect(pickControl([el(1, 'button', 'Sign in'), el(2, 'button', 'Sign in with email')], 'Sign in')).toEqual({ kind: 'one', el: el(1, 'button', 'Sign in') });
    expect(pickControl([el(1, 'button', 'Sign in now'), el(2, 'button', 'Sign up')], 'Sign in')).toEqual({ kind: 'one', el: el(1, 'button', 'Sign in now') });
    expect(pickControl([el(1, 'field', 'Email address'), el(2, 'field', 'Phone')], 'email')).toEqual({ kind: 'one', el: el(1, 'field', 'Email address') });
  });

  it('stays ambiguous when two controls both fit, so nothing is pressed or typed', () => {
    expect(pickControl([el(1, 'button', 'Continue'), el(2, 'button', 'Continue')], 'Continue')).toEqual({ kind: 'many', matches: [el(1, 'button', 'Continue'), el(2, 'button', 'Continue')] });
    expect(pickControl([el(1, 'field', 'Address'), el(2, 'field', 'Address')], 'Address')).toEqual({ kind: 'many', matches: [el(1, 'field', 'Address'), el(2, 'field', 'Address')] });
    expect(pickControl([el(1, 'button', 'Save now'), el(2, 'button', 'Save later')], 'Save')).toEqual({ kind: 'many', matches: [el(1, 'button', 'Save now'), el(2, 'button', 'Save later')] });
  });

  it('reports no match when the page returned nothing', () => {
    expect(pickControl([], 'Continue')).toEqual({ kind: 'none' });
  });

  it('writes a short numbered list and a reply that names the next tool', () => {
    const many = [el(5, 'button', 'Continue'), el(6, 'button', 'Continue')];
    expect(matchLines(many)).toBe('[5] button: Continue\n[6] button: Continue');
    expect(matchLines([el(1, 'field', '')])).toBe('[1] field: (no label)');
    const reply = ambiguousReply('Address', many, { what: 'field', total: 9, nextTool: 'browse_type' });
    expect(reply).toContain('More than one field matches "Address".');
    expect(reply).toContain('Use browse_type with the number');
    expect(reply).toContain('[5] button: Continue');
    expect(reply).toContain('(9 in all');
    expect(ambiguousReply('Continue', many, { what: 'button', total: 2, nextTool: 'browse_click' })).not.toContain('narrow it with more words');
  });
});
