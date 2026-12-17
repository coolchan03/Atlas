import { findAll, indentLines, insertLink, lineAndColumn, offsetOfLine, readingMinutes, replaceAll, replaceOne, toggleHeading, toggleList, toggleWrap, wordCount } from '../../../src/artifacts/textEdit';

describe('editor text edits', () => {
  it('wraps and unwraps the selection in bold', () => {
    const on = toggleWrap('make this bold', { start: 5, end: 9 }, '**');
    expect(on.text).toBe('make **this** bold');
    expect(on.selection).toEqual({ start: 7, end: 11 });
    expect(toggleWrap(on.text, on.selection, '**').text).toBe('make this bold');
  });

  it('inserts a placeholder when nothing is selected', () => {
    expect(toggleWrap('ab', { start: 1, end: 1 }, '_').text).toBe('a_text_b');
  });

  it('turns lines into headings and back', () => {
    const h = toggleHeading('Intro\nbody', { start: 2, end: 2 }, 2);
    expect(h.text).toBe('## Intro\nbody');
    expect(toggleHeading(h.text, { start: 3, end: 3 }, 2).text).toBe('Intro\nbody');
    expect(toggleHeading('# Old', { start: 0, end: 0 }, 1).text).toBe('Old');
  });

  it('makes bulleted and numbered lists over several lines', () => {
    const text = 'eggs\nmilk\nbread';
    expect(toggleList(text, { start: 0, end: text.length }, false).text).toBe('- eggs\n- milk\n- bread');
    expect(toggleList(text, { start: 0, end: 9 }, true).text).toBe('1. eggs\n2. milk\nbread');
    expect(toggleList('- a\n- b', { start: 0, end: 7 }, false).text).toBe('a\nb');
  });

  it('adds only safe links', () => {
    expect(insertLink('see docs', { start: 4, end: 8 }, 'https://example.com').text).toBe('see [docs](https://example.com)');
    expect(() => insertLink('x', { start: 0, end: 1 }, 'javascript:alert(1)')).toThrow(/https/);
  });

  it('indents and outdents the touched lines', () => {
    expect(indentLines('a\nb', { start: 0, end: 3 }).text).toBe('  a\n  b');
    expect(indentLines('  a\n\tb\n c', { start: 0, end: 9 }, { outdent: true }).text).toBe('a\nb\nc');
  });

  it('finds and replaces plain text, not patterns', () => {
    expect(findAll('a.b A.B', 'a.b')).toHaveLength(2);
    expect(findAll('a.b A.B', 'a.b', true)).toHaveLength(1);
    expect(replaceAll('x+x+x', { query: 'x', replacement: 'y' })).toEqual({ text: 'y+y+y', count: 3 });
    expect(replaceOne('x x x', { query: 'x', replacement: 'y' }, 1)).toBe('x y x');
  });

  it('goes to a line and reports line and column', () => {
    const text = 'one\ntwo\nthree';
    expect(offsetOfLine(text, 3)).toBe(8);
    expect(offsetOfLine(text, 99)).toBe(8);
    expect(lineAndColumn(text, 9)).toEqual({ line: 3, column: 2 });
  });

  it('counts words for the status line', () => {
    expect(wordCount("It's a well-known test, 2026.")).toBe(5);
    expect(readingMinutes('')).toBe(0);
    expect(readingMinutes('word')).toBe(1);
  });
});
