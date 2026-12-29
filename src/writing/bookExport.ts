/**
 * Export a project's documents as Markdown, as XHTML ready for an EPUB package, or as a structured book
 * (title, summary, chapters, sections and subheadings) for PDF, Word, Markdown and plain text.
 * The table of contents is built from the headings in the text, in reading order, so the outputs agree.
 */

import { stripThinkingRemnants } from '../book/bookTextClean';

export interface ExportDocument { title: string; markdown: string; name?: string }
export interface TocEntry { level: number; text: string; id: string }
export interface BookChapter { title: string; markdown: string }
export interface BookModel { title: string; summary: string; chapters: BookChapter[] }
export interface BookStats { words: number; chapters: number; headings: number }

type Block = { kind: 'heading'; level: number; text: string } | { kind: 'para'; text: string };

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*```/;
const PUBLISHED_DOC = /^book\s*-\s*published(?:\.md)?$/i;
const REVIEWED_DOC = /^book\s*-\s*reviewed(?:\.md)?$/i;
const REVIEW_REPORT_DOC = /^book\s*-\s*review report(?:\.md)?$/i;
const STAGE_DOC = /^book\s*-\s*\d+/i;
const SETUP_DOCS = new Set(['story bible', 'story bible.md', 'running summary', 'running summary.md', 'book so far', 'book so far.md']);

const baseName = (name: string): string => name.replace(/\.[a-z0-9]{1,8}$/i, '').trim();
const normalize = (s: string): string => s.trim().toLowerCase().replace(/\s+/g, ' ');
const docName = (doc: ExportDocument): string => doc.name ?? doc.title;

/** A copy of a source document with model reasoning wrappers removed from its title and text. */
function cleanDoc(doc: ExportDocument): ExportDocument {
  return { ...doc, title: stripThinkingRemnants(doc.title), markdown: stripThinkingRemnants(doc.markdown) };
}

/** Blocks of one document: headings, and paragraphs split on blank lines. Code fences stay as text. */
function blocksOf(markdown: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  let fenced = false;
  const flush = () => {
    if (para.length) out.push({ kind: 'para', text: para.join('\n') });
    para = [];
  };
  for (const line of stripThinkingRemnants(markdown).split('\n')) {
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
  docs.map(cleanDoc).forEach((doc) => {
    blocksOf(doc.markdown).forEach((b) => {
      if (b.kind === 'heading') entries.push({ level: b.level, text: b.text, id: `sec-${entries.length + 1}` });
    });
  });
  return entries;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Markdown export: a contents list of the headings, then each document in order. */
export function toMarkdown(title: string, docs: ExportDocument[]): string {
  const clean = docs.map(cleanDoc);
  const toc = tableOfContents(clean).map((e) => `${'  '.repeat(e.level - 1)}- ${e.text}`);
  const body = clean.map((d) => d.markdown.trim()).join('\n\n');
  return [`# ${stripThinkingRemnants(title).trim()}`, '', '## Contents', '', ...toc, '', body].join('\n');
}

/** XHTML for an EPUB content file: a nav list linked to each heading, and the text as paragraphs. */
export function toEpubHtml(title: string, docs: ExportDocument[]): string {
  let n = 0;
  const clean = docs.map(cleanDoc);
  const sections = clean.map((doc) => blocksOf(doc.markdown).map((b) => {
    if (b.kind === 'para') return `<p>${escapeHtml(b.text)}</p>`;
    n += 1;
    return `<h${b.level} id="sec-${n}">${escapeHtml(b.text)}</h${b.level}>`;
  }).join('\n')).join('\n');
  const nav = tableOfContents(clean)
    .map((e) => `<li class="l${e.level}"><a href="#${e.id}">${escapeHtml(e.text)}</a></li>`)
    .join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">',
    `<head><meta charset="UTF-8"/><title>${escapeHtml(stripThinkingRemnants(title).trim())}</title></head>`,
    '<body>',
    `<nav epub:type="toc"><h1>Contents</h1><ol>\n${nav}\n</ol></nav>`,
    sections,
    '</body>',
    '</html>',
  ].join('\n');
}

/** True when a source document is the finished story written by the book runner. */
export function isPublishedBookDoc(doc: ExportDocument): boolean {
  return PUBLISHED_DOC.test(docName(doc)) || PUBLISHED_DOC.test(baseName(doc.title));
}

/** True for the edited copy saved by the existing-book critic -> writer -> editor review. */
export function isReviewedBookDoc(doc: ExportDocument): boolean {
  return REVIEWED_DOC.test(docName(doc)) || REVIEWED_DOC.test(baseName(doc.title));
}

/**
 * Which documents make the book. A finished story uses only its final published document; a writing project
 * without one leaves out the story bible, running summary and working drafts. Other projects use every document.
 */
export function selectBookDocuments(project: { kind?: string }, docs: ExportDocument[]): ExportDocument[] {
  const usable = docs.map(cleanDoc).filter((doc) => doc.markdown.trim());
  // A reviewed copy is the newest final text. The original published file and drafts stay untouched.
  const finalDoc = usable.find(isReviewedBookDoc) ?? usable.find(isPublishedBookDoc);
  if (finalDoc) return [finalDoc];
  if (project.kind !== 'writing') return usable;
  return usable.filter((doc) => {
    const name = baseName(docName(doc));
    return !STAGE_DOC.test(name) && !REVIEW_REPORT_DOC.test(name) && !SETUP_DOCS.has(name.toLowerCase());
  });
}

interface Stripped { lines: string[]; headingTitle: string }

/** Remove a leading H1 that is the book's title (or the published story's own title), keeping it as the title. */
function stripLeadingTitle(markdown: string, title: string, force: boolean): Stripped {
  const lines = stripThinkingRemnants(markdown).replace(/\r\n?/g, '\n').split('\n');
  const first = lines.findIndex((line) => line.trim() !== '');
  if (first < 0) return { lines: [], headingTitle: '' };
  const match = /^#\s+(.+?)\s*#*\s*$/.exec(lines[first].trim());
  if (!match) return { lines, headingTitle: '' };
  if (!force && normalize(match[1]) !== normalize(title)) return { lines, headingTitle: '' };
  return { lines: lines.slice(first + 1), headingTitle: match[1].trim() };
}

function headingLevels(lines: string[]): number[] {
  const levels: number[] = [];
  let fenced = false;
  for (const line of lines) {
    if (FENCE.test(line)) { fenced = !fenced; continue; }
    const match = !fenced ? HEADING.exec(line.trim()) : null;
    if (match) levels.push(match[1].length);
  }
  return levels;
}

/** Split one source into chapters. Headings at the chapter level start chapters; deeper headings become ## and ###. */
function chaptersFromLines(lines: string[], fallbackTitle: string, chapterLevel: number): BookChapter[] {
  const chapters: BookChapter[] = [];
  let current: { title: string; body: string[] } | null = null;
  let fenced = false;
  const push = () => {
    if (!current) return;
    const markdown = current.body.join('\n').trim();
    if (current.title.trim() || markdown) chapters.push({ title: current.title.trim() || fallbackTitle, markdown });
    current = null;
  };
  for (const raw of lines) {
    if (FENCE.test(raw)) {
      fenced = !fenced;
      if (!current) current = { title: fallbackTitle, body: [] };
      current.body.push(raw);
      continue;
    }
    const heading = !fenced ? HEADING.exec(raw.trim()) : null;
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level <= chapterLevel) {
        push();
        current = { title: text, body: [] };
      } else {
        if (!current) current = { title: fallbackTitle, body: [] };
        current.body.push(level === chapterLevel + 1 ? `## ${text}` : `### ${text}`);
      }
      continue;
    }
    if (!current) {
      if (!raw.trim()) continue;
      current = { title: fallbackTitle, body: [] };
    }
    current.body.push(raw);
  }
  push();
  return chapters;
}

/** The first ordinary paragraph of a document, used as the summary when the project has no description. */
function firstParagraph(markdown: string): string {
  let fenced = false;
  const lines: string[] = [];
  for (const raw of markdown.split('\n')) {
    if (FENCE.test(raw)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const line = raw.trim();
    if (!line || HEADING.test(line)) {
      if (lines.length) break;
      continue;
    }
    lines.push(line);
  }
  const text = lines.join(' ').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1').replace(/`(.+?)`/g, '$1').trim();
  return text.length > 900 ? `${text.slice(0, 897).trimEnd()}...` : text;
}

/** Build a structured book from selected documents: title, summary, chapters and their subheadings. */
export function compileBook(title: string, summary: string, docs: ExportDocument[]): BookModel {
  const usable = docs.map(cleanDoc).filter((doc) => doc.markdown.trim());
  const explicitTitle = stripThinkingRemnants(title).trim();
  const cleanSummary = stripThinkingRemnants(summary).trim();
  if (!usable.length) {
    return { title: explicitTitle || 'Untitled book', summary: cleanSummary || 'No documents yet.', chapters: [] };
  }
  const publishedSingle = usable.length === 1 && (isPublishedBookDoc(usable[0]) || isReviewedBookDoc(usable[0]));
  const firstHeading = publishedSingle ? stripLeadingTitle(usable[0].markdown, '', true).headingTitle : '';
  const bookTitle = explicitTitle || firstHeading || 'Untitled book';
  const chapters: BookChapter[] = [];
  usable.forEach((doc) => {
    const force = publishedSingle || normalize(doc.title) === normalize(bookTitle);
    const stripped = stripLeadingTitle(doc.markdown, bookTitle, force);
    const levels = headingLevels(stripped.lines);
    const chapterLevel = levels.includes(1) ? 1 : publishedSingle && levels.includes(2) ? 2 : 1;
    const fallback = baseName(doc.title) || baseName(docName(doc)) || bookTitle;
    chapters.push(...chaptersFromLines(stripped.lines, fallback, chapterLevel));
  });
  const fallbackSummary = firstParagraph(usable[0].markdown);
  return {
    title: bookTitle,
    summary: cleanSummary || stripThinkingRemnants(fallbackSummary).trim() || 'A book compiled from the project documents.',
    chapters,
  };
}

/** Counts words, chapters and section/subheading titles in a compiled book for the preview. */
export function bookStats(book: BookModel): BookStats {
  if (!book.chapters.length) return { words: 0, chapters: 0, headings: 0 };
  let headings = 0;
  for (const chapter of book.chapters) {
    for (const line of chapter.markdown.split('\n')) {
      if (/^#{2,3}\s+/.test(line.trim())) headings += 1;
    }
  }
  const text = [book.summary, ...book.chapters.map((chapter) => chapter.markdown)].join('\n')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|]/g, ' ');
  const words = text.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word) || Array.from(word).some((ch) => ch.charCodeAt(0) > 0x7F)).length;
  return { words, chapters: book.chapters.length, headings };
}

/** Plain paragraphs of a chapter's markdown, with headings kept as separate readable paragraphs. */
export function markdownToParagraphs(markdown: string): string[] {
  const out: string[] = [];
  let current: string[] = [];
  let fenced = false;
  const flush = () => {
    const text = current.join(' ').replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
    current = [];
  };
  for (const raw of stripThinkingRemnants(markdown).replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trim();
    if (FENCE.test(raw)) { fenced = !fenced; flush(); continue; }
    if (fenced) { current.push(line); continue; }
    if (!line) { flush(); continue; }
    if (/^[-*_]{3,}$/.test(line)) { flush(); continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      const text = plainLine(heading[2]).trim();
      if (text) out.push(text);
      continue;
    }
    const item = /^(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line);
    if (item) {
      flush();
      const text = plainLine(item[1]).trim();
      if (text) out.push(text);
      continue;
    }
    current.push(plainLine(line));
  }
  flush();
  return out.filter(Boolean);
}

/** Markdown of a structured book: title page with summary, then one page per chapter. */
export function bookMarkdown(book: BookModel): string {
  const parts: string[] = [`# ${stripThinkingRemnants(book.title).trim()}`, '', '## Summary', '', stripThinkingRemnants(book.summary).trim(), ''];
  book.chapters.forEach((chapter) => {
    parts.push('---', '', `# ${stripThinkingRemnants(chapter.title).trim()}`, '', stripThinkingRemnants(chapter.markdown).trim(), '');
  });
  return `${parts.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

const plainLine = (line: string): string => line
  .replace(/\*\*(.+?)\*\*/g, '$1')
  .replace(/\*(.+?)\*/g, '$1')
  .replace(/`(.+?)`/g, '$1');

/** Ordinary text of a chapter, with section and subheader lines kept clearly separated. */
function plainChapterBody(markdown: string): string {
  const out: string[] = [];
  let fenced = false;
  for (const raw of markdown.split('\n')) {
    if (FENCE.test(raw)) { fenced = !fenced; out.push(raw); continue; }
    const line = raw.trimEnd();
    if (!fenced) {
      const section = /^##\s+(.+)$/.exec(line.trim());
      if (section) {
        const text = plainLine(section[1]).trim();
        out.push('', text.toUpperCase(), '-'.repeat(Math.min(60, Math.max(8, text.length))));
        continue;
      }
      const sub = /^###\s+(.+)$/.exec(line.trim());
      if (sub) { out.push('', plainLine(sub[1]).trim()); continue; }
    }
    out.push(fenced ? line : plainLine(line));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Plain .txt of a structured book, with form-feed page breaks and clear titles, summaries and headings. */
export function bookText(book: BookModel): string {
  const title = stripThinkingRemnants(book.title).trim();
  const rule = '='.repeat(Math.min(72, Math.max(8, title.length)));
  const pages: string[] = [
    [title.toUpperCase(), rule, '', 'SUMMARY', '', stripThinkingRemnants(book.summary).trim()].join('\n'),
    ...book.chapters.map((chapter) => {
      const chapterTitle = stripThinkingRemnants(chapter.title).trim();
      return [
        chapterTitle.toUpperCase(),
        '-'.repeat(Math.min(72, Math.max(8, chapterTitle.length))),
        '',
        plainChapterBody(stripThinkingRemnants(chapter.markdown)),
      ].join('\n');
    }),
  ];
  return `${pages.join('\n\f\n').trimEnd()}\n`;
}
