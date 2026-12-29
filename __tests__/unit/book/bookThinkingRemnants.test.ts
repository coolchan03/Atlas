/** Shared removal of model reasoning wrappers from book text, manuscripts, project exports and final files. */
import { stripThinkingRemnants, isBlankAfterCleaning } from '../../../src/book/bookTextClean';
import { freezeManuscript, manuscriptText } from '../../../src/book/manuscript';
import { sanitizeBookText } from '../../../src/book/bookTypeset';
import { buildEpubEntries, buildDocxBytes, bookMarkdown as deliveryMarkdown, readZip } from '../../../src/book/bookDelivery';
import { manuscriptFromBookModel, manuscriptFromRun } from '../../../src/book/bookSource';
import { compileBook, bookMarkdown, bookText, selectBookDocuments, toEpubHtml, toMarkdown, markdownToParagraphs } from '../../../src/writing/bookExport';
import type { BookRun } from '../../../src/book/bookRun';

describe('stripThinkingRemnants', () => {
  it('removes paired, unclosed, analysis and bracket reasoning blocks while keeping the real prose', () => {
    expect(stripThinkingRemnants('\x3cthink\x3e\nsecret plan\n\x3c/think\x3e\n\nMara kept the ledger.')).toBe('Mara kept the ledger.');
    expect(stripThinkingRemnants('Before. \x3cthink\x3e still reasoning\nmore reasoning')).toBe('Before.');
    expect(stripThinkingRemnants('One.\n\x3canalysis\x3eThe critic is unsure.\x3c/analysis\x3e\nTwo.')).toBe('One.\n\nTwo.');
    expect(stripThinkingRemnants('[reasoning]private notes[/reasoning]Visible.')).toBe('Visible.');
    expect(stripThinkingRemnants('One.\x3c/think\x3e Two.')).toBe('One. Two.');
    expect(stripThinkingRemnants('\uFEFFthinking: A clear opening.').replace(/^\uFEFF/, '')).toBe('A clear opening.');
    expect(stripThinkingRemnants('assistant: thinking: A clear ending.')).toBe('A clear ending.');
  });

  it('preserves legitimate prose that talks about thinking', () => {
    expect(stripThinkingRemnants('She was thinking about the harbor. The thinking: part came later.')).toBe('She was thinking about the harbor. The thinking: part came later.');
    expect(stripThinkingRemnants('I keep thinking of the storm.')).toBe('I keep thinking of the storm.');
    expect(isBlankAfterCleaning('\x3cthink\x3e\nonly plans\n\x3c/think\x3e\n')).toBe(true);
    expect(isBlankAfterCleaning('\x3c/think\x3e\nReal text.')).toBe(false);
  });
});

describe('book storage and exports strip reasoning remnants', () => {
  it('cleans manuscripts at freeze time, including titles and chapter headings', () => {
    const book = freezeManuscript({
      title: '\x3cthink\x3ehidden\x3c/think\x3e The Ledger',
      chapters: [{ title: 'The Harbor \x3cthink\x3ex', paragraphs: ['A clear line.', '\x3cthink\x3e\nhidden\n\x3c/think\x3e\nA second line.', 'Another line. \x3cthink\x3etail'] }],
    });
    expect(book.title).toBe('The Ledger');
    expect(book.chapters[0].title).toBe('The Harbor');
    expect(book.chapters[0].paragraphs).toEqual(['A clear line.', 'A second line.', 'Another line.']);
    expect(manuscriptText(book)).not.toMatch(/think|hidden|tail/i);
    expect(sanitizeBookText('Before \x3cthink\x3esecret\x3c/think\x3e After')).toBe('Before After');
  });

  it('cleans project compiler output, Markdown, text, HTML and the EPUB/DOCX/PDF source Markdown', () => {
    const docs = [{
      name: 'Book - Published.md',
      title: 'Book - Published',
      markdown: '# The Ledger \x3cthink\x3ex\x3c/think\x3e\n\n## The Harbor\n\nMara kept \x3cthink\x3e\nsecret\n\x3c/think\x3ethe ledger.\n\n### Detail\n\nShe rowed out.</p>',
    }];
    const compiled = compileBook('The Ledger', '\x3cthink\x3e\nsummary\n\x3c/think\x3e\nA harbor story.', docs);
    expect(JSON.stringify(compiled)).not.toMatch(/think|secret|summary\\n/);
    expect(compiled.chapters[0].title).toBe('The Harbor');
    expect(compiled.chapters[0].markdown).toContain('Mara kept the ledger.');
    expect(markdownToParagraphs('## Heading\n\nA line.\n\n- One item\n- Two items')).toEqual(['Heading', 'A line.', 'One item', 'Two items']);
    const md = bookMarkdown(compiled);
    const text = bookText(compiled);
    const html = toEpubHtml('The Ledger', docs);
    const mdAll = toMarkdown('The Ledger', docs);
    for (const value of [md, text, html, mdAll]) expect(value).not.toMatch(/think|secret/i);
    expect(md).toContain('Mara kept the ledger.');
    expect(text).toContain('Mara kept the ledger.');
    expect(text).toContain('DETAIL');

    const book = freezeManuscript({
      title: 'Old book \x3cthink\x3ehidden\x3c/think\x3e',
      chapters: [{ title: 'One', paragraphs: ['A clear opening.', '\x3c/think\x3eThe last line.'] }],
    });
    const brief = { genre: 'fiction' as const, author: 'A. Writer' };
    const epub = readZip((() => {
      // Build the ZIP through the existing helper only for inspection.
      const { buildZip } = require('../../../src/book/bookDelivery') as typeof import('../../../src/book/bookDelivery');
      const entries = buildEpubEntries(book, brief, new Date('2026-01-01T00:00:00Z'));
      return buildZip(entries);
    })());
    for (const entry of epub.entries.filter((e) => /\.(xhtml|opf)$/.test(e.path))) expect(entry.text).not.toMatch(/think|hidden/i);
    const docx = readZip(buildDocxBytes(book));
    for (const entry of docx.entries.filter((e) => e.path === 'word/document.xml')) expect(entry.text).not.toMatch(/think|hidden/i);
    expect(deliveryMarkdown(book)).not.toMatch(/think|hidden/i);
    expect(deliveryMarkdown(book)).toContain('The last line.');
  });

  it('prefers a reviewed book copy over the older published file and leaves the review report out of the book', () => {
    const docs = [
      { name: 'Book - Published.md', title: 'Book - Published', markdown: '# Old\n\n## Chapter\n\nOld text.' },
      { name: 'Book - Reviewed.md', title: 'Book - Reviewed', markdown: '# New\n\n## Chapter\n\nNew text.' },
      { name: 'Book - Review report.md', title: 'Book - Review report', markdown: '# Report\n\nDetails.' },
    ];
    const selected = selectBookDocuments({ kind: 'writing' }, docs);
    expect(selected.map((doc) => doc.name)).toEqual(['Book - Reviewed.md']);
    const compiled = compileBook('Book', '', selected);
    expect(compiled.chapters[0].markdown).toContain('New text.');
    const noFinal = selectBookDocuments({ kind: 'writing' }, [docs[0], docs[2]]);
    expect(noFinal.map((doc) => doc.name)).toEqual(['Book - Published.md']);
  });

  it('builds a cleaned manuscript from an old book model and from a saved book run', () => {
    const model = compileBook('Old Book', '', [{
      name: 'Book - Published.md', title: 'Book - Published',
      markdown: '# Old Book\n\n## First\n\nA clean paragraph.\n\nA second paragraph \x3cthink\x3esecret',
    }]);
    const manuscript = manuscriptFromBookModel(model);
    expect(manuscript.title).toBe('Old Book');
    expect(manuscript.chapters[0].paragraphs).toEqual(['A clean paragraph.', 'A second paragraph']);
    const run = {
      id: 'r1', projectId: 'p1', title: 'Run Book', premise: 'idea', status: 'done', stage: 10, unit: 0,
      chapters: ['First'], texts: { revision2: ['Old text. \x3cthink\x3ehidden\x3c/think\x3e'] }, createdAt: 1,
    } as BookRun;
    const fromRun = manuscriptFromRun(run)!;
    expect(fromRun.title).toBe('Run Book');
    expect(fromRun.chapters[0].paragraphs[0]).toBe('Old text.');
  });
});
