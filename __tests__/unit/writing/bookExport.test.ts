import { tableOfContents, toEpubHtml, type ExportDocument } from '../../../src/writing/bookExport';

const docs: ExportDocument[] = [
  { title: 'Book', markdown: '# Part One\n\nIntro text.\n\n## Leases\n\nA lease gives use.\n\n```\n# not a heading\n```' },
  { title: 'Appendix', markdown: '## Glossary\n\n### Term & more' },
];

describe('export table of contents', () => {
  it('lists each heading in order, across documents', () => {
    const toc = tableOfContents(docs);
    expect(toc.map((e) => [e.level, e.text])).toEqual([
      [1, 'Part One'],
      [2, 'Leases'],
      [2, 'Glossary'],
      [3, 'Term & more'],
    ]);
    expect(new Set(toc.map((e) => e.id)).size).toBe(toc.length);
    const html = toEpubHtml('Book', docs);
    expect(html.indexOf('href="#sec-1"')).toBeLessThan(html.indexOf('href="#sec-2"'));
    expect(html).toContain('<h3 id="sec-4">Term &amp; more</h3>');
  });
});
