import { MAX_LINES, MAX_LINE_CHARS, MAX_TITLE_CHARS, normalizeWidget, widgetJson } from '../../../src/widgets/contract';

it('keeps a short, clean title and up to six lines of text', () => {
  const long = 'x'.repeat(200);
  const content = normalizeWidget({ title: '  Today   ', lines: ['one', '', 42, long, 'three', 'four', 'five', 'six', 'seven'] });
  expect(content.title).toBe('Today');
  expect(content.lines).toHaveLength(MAX_LINES);
  expect(content.lines[0]).toBe('one');
  expect(content.lines[1]).toHaveLength(MAX_LINE_CHARS);
});

it('falls back to the default title and no lines for anything that is not a widget', () => {
  expect(normalizeWidget(null)).toEqual({ title: 'Atlas', lines: [] });
  expect(normalizeWidget({ title: 'x'.repeat(100), lines: 'not a list' }).title).toHaveLength(MAX_TITLE_CHARS);
});

it('gives the native side the same JSON for the same content', () => {
  expect(JSON.parse(widgetJson({ title: 'Plan', lines: ['Call Mom'] }))).toEqual({ title: 'Plan', lines: ['Call Mom'] });
});
