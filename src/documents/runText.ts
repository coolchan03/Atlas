/**
 * Replacing text in Office XML without losing its look. Word (<w:t>) and PowerPoint (<a:t>) keep the words of a paragraph in runs,
 * one run per stretch of the same font, size and colour. Word often splits one sentence over several runs, so the old text is looked
 * for in each paragraph's whole text, across runs. The new text goes into the first run it touches, keeping that run's formatting;
 * the rest of the old text is taken out of the runs it was in. Nothing else in the file is touched: fonts, pictures, tables, headers,
 * page layout and the other paragraphs stay exactly as they were. Pure text work, so it is tested without a phone.
 */
import type { ExactEdit } from '../coding/exactEdit';

export type XmlFiles = Record<string, string>;
export type RunEditResult = { ok: true; files: XmlFiles; changed: number } | { ok: false; reason: string };
/** Which kind of file: Word runs (w:) or slide runs (a:). */
export type RunKind = 'word' | 'slide';

interface Piece { start: number; end: number; open: string; text: string }
interface Segment { pieces: Piece[]; text: string }

const decode = (s: string): string => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const encode = (s: string): string => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tokenRe = (kind: RunKind): RegExp => (kind === 'word'
  ? /(<w:t(?:\s[^>]*)?>)([^<]*)<\/w:t>|<w:t\s*\/>|<\/w:p>/g
  : /(<a:t(?:\s[^>]*)?>)([^<]*)<\/a:t>|<\/a:p>/g);

/** The text runs of a file, grouped by paragraph. */
export function segments(xml: string, kind: RunKind): Segment[] {
  const out: Segment[] = [];
  let current: Piece[] = [];
  const close = () => { if (current.length) out.push({ pieces: current, text: current.map((p) => p.text).join('') }); current = []; };
  for (const m of xml.matchAll(tokenRe(kind))) {
    if (!m[1]) { if (m[0].startsWith('</')) close(); continue; }
    current.push({ start: m.index ?? 0, end: (m.index ?? 0) + m[0].length, open: m[1], text: decode(m[2]) });
  }
  close();
  return out;
}

const count = (text: string, find: string): number => (find ? text.split(find).length - 1 : 0);

/** A run's new XML. In Word, spaces at the ends are kept, and a line break in the new text becomes a Word line break. */
function runXml(kind: RunKind, open: string, text: string): string {
  if (kind === 'slide') return `${open}${encode(text.replace(/\n/g, ' '))}</a:t>`;
  const keep = /xml:space=/.test(open) ? open : open.replace(/^<w:t/, '<w:t xml:space="preserve"');
  return text.split('\n').map((line) => `${keep}${encode(line)}</w:t>`).join('<w:br/>');
}

/** The new runs of one paragraph after replacing `old` (found once in it) with `next`. */
function replaceIn(seg: Segment, old: string, next: string): Map<Piece, string> {
  const at = seg.text.indexOf(old);
  const stop = at + old.length;
  const texts = new Map<Piece, string>();
  let pos = 0;
  for (const p of seg.pieces) {
    const from = pos;
    const to = pos + p.text.length;
    pos = to;
    if (to <= at || from >= stop) continue;
    const before = from < at ? p.text.slice(0, at - from) : '';
    const after = to > stop ? p.text.slice(stop - from) : '';
    const first = from <= at && at < to;
    texts.set(p, `${before}${first ? next : ''}${after}`);
  }
  return texts;
}

/** Applies one paragraph's new run texts to the file. Runs are replaced from the end, so earlier positions stay right. */
function applyRuns(xml: string, kind: RunKind, texts: Map<Piece, string>): string {
  let out = xml;
  for (const [p, text] of [...texts.entries()].sort((a, b) => b[0].start - a[0].start)) {
    out = `${out.slice(0, p.start)}${runXml(kind, p.open, text)}${out.slice(p.end)}`;
  }
  return out;
}

function oneEdit(files: XmlFiles, kind: RunKind, edit: ExactEdit): { files: XmlFiles; found: number } {
  let found = 0;
  let hit: { name: string; seg: Segment } | null = null;
  for (const [name, xml] of Object.entries(files)) {
    for (const seg of segments(xml, kind)) {
      const n = count(seg.text, edit.old);
      if (n) { found += n; hit = { name, seg }; }
    }
  }
  if (found !== 1 || !hit) return { files, found };
  return { files: { ...files, [hit.name]: applyRuns(files[hit.name], kind, replaceIn(hit.seg, edit.old, edit.new)) }, found };
}

/**
 * Applies each edit in order. The old text must sit inside one paragraph and appear once in all the files together; one that is
 * missing or appears more than once stops everything, so nothing is half applied.
 */
export function editRuns(files: XmlFiles, kind: RunKind, edits: ExactEdit[]): RunEditResult {
  if (!edits.length) return { ok: false, reason: 'No edits were given.' };
  let current = files;
  for (let i = 0; i < edits.length; i += 1) {
    const e = edits[i];
    if (typeof e.old !== 'string' || !e.old) return { ok: false, reason: `Edit ${i + 1} has no old text.` };
    if (typeof e.new !== 'string') return { ok: false, reason: `Edit ${i + 1} has no new text.` };
    const step = oneEdit(current, kind, e);
    if (step.found === 0) return { ok: false, reason: `Edit ${i + 1} did not match. The old text has to be inside one paragraph, exactly as written there.` };
    if (step.found > 1) return { ok: false, reason: `Edit ${i + 1} matched ${step.found} places. Add more of the surrounding words so it matches once.` };
    current = step.files;
  }
  return { ok: true, files: current, changed: edits.length };
}

const PARAGRAPH = /<w:p\b[^>]*>(?:(?!<w:p\b)[\s\S])*?<\/w:p>/g;

/**
 * Adds new paragraphs to a Word document, each after the paragraph that holds `after`, in the same style: the new paragraph copies
 * that paragraph's settings (heading, list, spacing) and its first run's font, so it looks like its neighbour.
 */
export function addParagraphs(xml: string, adds: Array<{ after: string; text: string }>): { ok: true; xml: string } | { ok: false; reason: string } {
  let out = xml;
  for (let i = 0; i < adds.length; i += 1) {
    const { after, text } = adds[i];
    if (!after || typeof text !== 'string') return { ok: false, reason: `Addition ${i + 1} needs the text to add after, and the new text.` };
    const matches = [...out.matchAll(PARAGRAPH)].filter((m) => segments(m[0], 'word').some((s) => s.text.includes(after)));
    if (matches.length !== 1) return { ok: false, reason: matches.length ? `Addition ${i + 1}: that text is in ${matches.length} paragraphs. Give more of it.` : `Addition ${i + 1}: no paragraph holds that text.` };
    const para = matches[0][0];
    const open = /^<w:p\b[^>]*>/.exec(para)?.[0] ?? '<w:p>';
    // The section settings that end a section live in its last paragraph; copied, they would start a new section.
    const pPr = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(para)?.[0] ?? '').replace(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g, '');
    const rPr = /<w:r\b[^>]*>\s*(<w:rPr>[\s\S]*?<\/w:rPr>)/.exec(para)?.[1] ?? '';
    const added = text.split(/\n{2,}/).map((p) => `${open.replace(/\sw14:paraId="[^"]*"|\sw14:textId="[^"]*"/g, '')}${pPr}<w:r>${rPr}${runXml('word', '<w:t>', p)}</w:r></w:p>`).join('');
    const at = (matches[0].index ?? 0) + para.length;
    out = `${out.slice(0, at)}${added}${out.slice(at)}`;
  }
  return { ok: true, xml: out };
}
