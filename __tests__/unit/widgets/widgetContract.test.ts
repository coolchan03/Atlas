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
  expect(normalizeWidget(null)).toEqual({ title: 'Atlantis', lines: [] });
  expect(normalizeWidget({ title: 'x'.repeat(100), lines: 'not a list' }).title).toHaveLength(MAX_TITLE_CHARS);
});

it('gives the native side the same JSON for the same content', () => {
  expect(JSON.parse(widgetJson({ title: 'Plan', lines: ['Call Mom'] }))).toEqual({ title: 'Plan', lines: ['Call Mom'] });
});

describe('the people source', () => {
  it('lists who is due only when the person allowed People', async () => {
    const { CUSTOM_SOURCES } = require('../../../src/widgets/customSources');
    const { resolveDesign } = require('../../../src/widgets/design');
    const { useContacts } = require('../../../src/crm/contactStore');
    const { newContact, DAY } = require('../../../src/crm/contacts');
    useContacts.setState({ contacts: [newContact('Dana', { nextStep: 'Send the quote', nextDate: Date.now() - 2 * DAY })] });
    const design = { elements: [{ kind: 'list', source: 'peopleDue', max: 4, color: '#FFFFFF' }] };
    const blocked = await resolveDesign(design, CUSTOM_SOURCES, new Set());
    expect(JSON.stringify(blocked)).toContain('needs permission: people');
    const shown = await resolveDesign(design, CUSTOM_SOURCES, new Set(['people']));
    expect(JSON.stringify(shown)).toContain('Dana');
  });
});
