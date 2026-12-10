/**
 * Export a project's documents as Markdown, or as XHTML ready for an EPUB package. The table of
 * contents is built from the headings in the text, in reading order, so the two outputs always
 * agree. Pure: the caller writes the string to a file.
 */

export interface ExportDocument { title: string; markdown: string }
export interface TocEntry { level: number; text: string; id: string }

type Block = { kind: 'heading'; level: number; text: string } | { kind: 'para'; text: string };

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*```/;

/** Blocks of one document: headings, and paragraphs split on blank lines. Code fences stay as text. */
function blocksOf(markdown: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  let fenced = false;
  const flush = () => {
    if (para.length) out.push({ kind: 'para', text: para.join('\n') });
    para = [];
  };
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) { fenced = !fenced; para.push(line); continue; }
    const heading = !fenced ? HEADING.exec(line) : null;
    if (heading) {
      flush();
      out.push({ kind: 'heading', level: heading[1].length, text: heading[2] });
    } else if (line.trim() === '' && !fenced) {
      flush();
    } else {
      para.push(line);
    }
  }
  flush();
  return out;
}

/** Headings of every document, in order, each with an id unique across the whole export. */
export function tableOfContents(docs: ExportDocument[]): TocEntry[] {
  const entries: TocEntry[] = [];
  docs.forEach((doc) => {
    blocksOf(doc.markdown).forEach((b) => {
      if (b.kind === 'heading') entries.push({ level: b.level, text: b.text, id: `sec-${entries.length + 1}` });
    });
  });
  return entries;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Markdown export: a contents list of the headings, then each document in order. */
export function toMarkdown(title: string, docs: ExportDocument[]): string {
  const toc = tableOfContents(docs).map((e) => `${'  '.repeat(e.level - 1)}- ${e.text}`);
  const body = docs.map((d) => d.markdown.trim()).join('\n\n');
  return [`# ${title}`, '', '## Contents', '', ...toc, '', body].join('\n');
}

/** XHTML for an EPUB content file: a nav list linked to each heading, and the text as paragraphs. */
export function toEpubHtml(title: string, docs: ExportDocument[]): string {
  let n = 0;
  const sections = docs.map((doc) => blocksOf(doc.markdown).map((b) => {
    if (b.kind === 'para') return `<p>${escapeHtml(b.text)}</p>`;
    n += 1;
    return `<h${b.level} id="sec-${n}">${escapeHtml(b.text)}</h${b.level}>`;
  }).join('\n')).join('\n');
  const nav = tableOfContents(docs)
    .map((e) => `<li class="l${e.level}"><a href="#${e.id}">${escapeHtml(e.text)}</a></li>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">',
    `<head><meta charset="UTF-8"/><title>${escapeHtml(title)}</title></head>`,
    '<body>',
    `<nav epub:type="toc"><h1>Contents</h1><ol>\n${nav}\n</ol></nav>`,
    sections,
    '</body>',
    '</html>',
  ].join('\n');
}
