import { linesInBox, MAX_SEARCH_CHARS, searchPrompt, selectedText, toggleLine } from '../../../src/lookup/lookupText';

const lines = [
  { text: 'Title', left: 0.1, top: 0.1, width: 0.4, height: 0.05 },
  { text: ' Price $12 ', left: 0.6, top: 0.1, width: 0.2, height: 0.05 },
  { text: 'Footer', left: 0.1, top: 0.9, width: 0.3, height: 0.05 },
];

it('finds the lines whose middle is inside a box', () => {
  expect(linesInBox(lines, { left: 0, top: 0, width: 1, height: 0.5 })).toEqual([0, 1]);
  expect(linesInBox(lines, { left: 0.55, top: 0, width: 0.45, height: 0.3 })).toEqual([1]);
  expect(linesInBox(lines, { left: 0, top: 0.4, width: 1, height: 0.2 })).toEqual([]);
});

it('toggles a line and joins the selection in reading order, trimmed', () => {
  let picked = toggleLine([], 2);
  picked = toggleLine(picked, 1);
  expect(selectedText(lines, picked)).toBe('Price $12\nFooter');
  expect(selectedText(lines, toggleLine(picked, 2))).toBe('Price $12');
  expect(selectedText(lines, [7, -1])).toBe('');
});

it('cuts a long search to its limit', () => {
  const prompt = searchPrompt('a '.repeat(600));
  expect(prompt.length).toBeLessThan(MAX_SEARCH_CHARS + 120);
  expect(prompt).toContain('...');
});
