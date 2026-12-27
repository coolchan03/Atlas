import { buildPageDocument, findInDocument, MAX_CHUNK_CHARS } from '../../../src/services/browser/pageDocument';
import { formatSnapshot, MAX_SNAPSHOT_ELEMENTS, type PageSnapshot } from '../../../src/services/browser/pageSnapshot';

const FILLER = 'This paragraph explains routine account terms and conditions with enough words to take real space on the page.';

function longParagraphs(count: number): string {
  return Array.from({ length: count }, (_, i) => `Paragraph ${i + 1}: ${FILLER}`).join('\n\n');
}

describe('chunked page text with citations (B04)', () => {
  it('splits a long page into cited parts and finds a fact past the first 4,000 characters', () => {
    const blocks = [
      { type: 'heading', text: 'Terms', level: 1 },
      { type: 'paragraph', text: longParagraphs(70) },
      { type: 'heading', text: 'Fees', level: 2 },
      { type: 'table', text: '| Fee | Amount |\n| --- | --- |\n| Late filing | 75 GBP |' },
      { type: 'paragraph', text: 'The unique audit reference is ZX-9042-QQ and it appears near the end of the page.' },
    ];
    const doc = buildPageDocument({
      url: 'https://gov.example/rules',
      title: 'Rules',
      blocks,
      links: [{ text: 'Rules PDF', url: 'https://gov.example/rules.pdf' }],
      retrievedAt: '2026-12-23T10:00:00.000Z',
    });
    expect(doc.chunks.length).toBeGreaterThan(2);
    expect(doc.chunks.every((chunk) => chunk.text.length <= MAX_CHUNK_CHARS + 400)).toBe(true);
    expect(doc.chunks[0].heading).toBe('Terms');
    const last = doc.chunks[doc.chunks.length - 1];
    expect(last.heading).toBe('Fees');
    expect(last.text).toContain('| Late filing | 75 GBP |');
    expect(last.text).toContain('ZX-9042-QQ');
    expect(last.citation).toContain('https://gov.example/rules');
    expect(last.citation).toContain(`part ${last.index}/${doc.chunks.length}`);
    expect(last.citation).toContain('retrieved 2026-12-23');
    const beforeLast = doc.chunks.slice(0, -1).reduce((sum, chunk) => sum + chunk.text.length, 0);
    expect(beforeLast).toBeGreaterThan(4000);

    const matches = findInDocument(doc, 'ZX-9042-QQ');
    expect(matches).toHaveLength(1);
    expect(matches[0].index).toBe(last.index);
    expect(matches[0].citation).toBe(last.citation);
    expect(matches[0].excerpt).toContain('ZX-9042-QQ');
    expect(findInDocument(doc, 'nothing-like-this')).toEqual([]);

    const snap: PageSnapshot = { url: doc.url, title: doc.title, text: doc.chunks[0].text, elements: [], document: doc, links: doc.links };
    const first = formatSnapshot(snap);
    expect(first).toContain(`part 1 of ${doc.chunks.length}`);
    expect(first).toContain('Source: https://gov.example/rules');
    expect(first).toContain('More text not shown');
    expect(first).not.toContain('ZX-9042-QQ');
    expect(first).toContain('Rules PDF: https://gov.example/rules.pdf');

    const found = formatSnapshot(snap, { find: 'ZX-9042-QQ' });
    expect(found).toContain('ZX-9042-QQ');
    expect(found).toContain(`Source: ${last.citation}`);

    const later = formatSnapshot(snap, { page: last.index });
    expect(later).toContain('Late filing');
    expect(later).toContain(last.citation);

    const clamped = formatSnapshot(snap, { page: 999 });
    expect(clamped).toContain('asked for part 999');
    expect(clamped).toContain(`part ${last.index} of`);
  });

  it('builds cited parts from plain text when no blocks were extracted', () => {
    const text = `${longParagraphs(60)}\n\nThe final clause code is TREASURE-77.`;
    const doc = buildPageDocument({ url: 'https://example.com/long', title: 'Long page', text, retrievedAt: '2026-12-23T00:00:00.000Z' });
    expect(doc.chunks.length).toBeGreaterThan(1);
    expect(doc.chunks[0].text).not.toContain('TREASURE-77');
    const found = findInDocument(doc, 'TREASURE-77');
    expect(found[0].excerpt).toContain('TREASURE-77');
    expect(found[0].citation).toContain('https://example.com/long');
    expect(doc.truncated).toBe(false);
  });

  it('extracts links from text and flags the extraction cap', () => {
    const huge = `${'x'.repeat(60_000)} https://example.com/ref`;
    const doc = buildPageDocument({ url: 'https://example.com/', title: 'Big', text: huge });
    expect(doc.truncated).toBe(true);
    expect(doc.links.map((link) => link.url)).toContain('https://example.com/ref');
  });
});

describe('snapshot formatting (B03/B05/B11)', () => {
  it('describes new control kinds, viewport, hidden count and handoff', () => {
    const snap: PageSnapshot = {
      url: 'https://shop.example.com/form',
      title: 'Form',
      text: 'Short page text.',
      elements: [
        { id: 1, kind: 'field', label: 'Country', inputType: 'select', value: 'GB', options: ['GB', 'US'] },
        { id: 3, kind: 'menuitem', label: 'Export' },
        { id: 4, kind: 'tab', label: 'Details' },
        { id: 5, kind: 'file', label: 'Upload receipt', inputType: 'file' },
        { id: 6, kind: 'choice', label: 'Gift wrap', checked: true },
        { id: 7, kind: 'button', label: 'Save', disabled: true },
      ],
      viewport: { scrollY: 1200, height: 800, width: 1200, scrollHeight: 4000 },
      hiddenElements: 14,
      handoff: { active: true, kind: 'captcha', message: 'Ask the person to complete it.', blocking: true, url: 'https://shop.example.com/form' },
    };
    const text = formatSnapshot(snap, { find: 'Upload' });
    expect(text).toContain('Handoff: Ask the person to complete it.');
    expect(text).toContain('(choices: GB, US)');
    expect(text).toContain('[3] menu item: Export');
    expect(text).toContain('[4] tab: Details');
    expect(text).toContain('[5] file field: Upload receipt (the person chooses files in the browser window, not you)');
    expect(text).toContain('[6] choice: Gift wrap (checked)');
    expect(text).toContain('[7] button: Save (disabled)');
    expect(text).toContain('Viewport: near y=1200 of 4000px');
    expect(text).toContain('14 more not listed');
    expect(text).toContain('Controls that match your search:');
    expect(formatSnapshot({ ...snap, elements: [] })).toContain('none found');
  });

  it('keeps the element cap and explains when there are no controls', () => {
    const many = Array.from({ length: MAX_SNAPSHOT_ELEMENTS + 5 }, (_, i) => ({ id: i + 1, kind: 'link' as const, label: `Link ${i + 1}` }));
    const snap: PageSnapshot = { url: 'https://example.com/', title: 'Many', text: 'Text.', elements: many };
    const out = formatSnapshot(snap);
    expect(out).toContain('[60] link: Link 60');
    expect(out).not.toContain('[61] link: Link 61');
    expect(out).toContain('5 more not listed');
  });
});
