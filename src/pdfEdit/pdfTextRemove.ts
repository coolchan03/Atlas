/**
 * Takes words out of a PDF page for real: it follows the page's drawing instructions, finds the letters that spell the words,
 * and rewrites those instructions without them, leaving a gap of the same width so the words around them stay where they were.
 * The old words are then gone from the file, not hidden under a box. It works on the page's own text; words inside an embedded
 * part of the page, in a font whose letters cannot be read, or in a scan are refused with a reason, and nothing is changed.
 */
import { PDFDict, PDFName, type PDFDocument, type PDFPage } from 'pdf-lib';
import { readPageContent, tokenize, writePageContent, type Token } from './pdfContent';
import { loadFont, type FontInfo } from './pdfFonts';

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const move = (tx: number, ty: number): Matrix => [1, 0, 0, 1, tx, ty];

/** One instruction that shows text, with what is needed to write it again. */
interface ShowOp { op: string; s: number; e: number; items: Token[]; extra: Token[]; size: number; scale: number; font: FontInfo }
/** One letter on the page: what it says, where it starts, how far it moves the pen, and where its code sits. */
interface Glyph { text: string; x: number; y: number; advance: number; op: number; item: number; at: number; length: number;
  /** Its height and width on the page, after any scaling of the text. */
  h: number; w: number }

interface State { ctm: Matrix; tc: number; tw: number; th: number; tl: number; rise: number; font: FontInfo | null; size: number }

interface Run { src: string; ops: ShowOp[]; glyphs: Glyph[]; unreadable: boolean }

/** The reader's place while following a page: the graphics state, the text position and the operands so far. */
interface Pen { gs: State; saved: State[]; tm: Matrix; tlm: Matrix; args: Token[]; run: Run }

const arg = (pen: Pen, back: number): number => { const a = pen.args[pen.args.length - 1 - back]; return a?.t === 'num' ? a.v : 0; };
const matrixArgs = (pen: Pen): Matrix => [arg(pen, 5), arg(pen, 4), arg(pen, 3), arg(pen, 2), arg(pen, 1), arg(pen, 0)];
const nextLine = (pen: Pen, tx: number, ty: number): void => { pen.tlm = mul(move(tx, ty), pen.tlm); pen.tm = pen.tlm; };

/** The instructions that change where and how text is drawn, by name. */
const STATE_OPS: Record<string, (pen: Pen) => void> = {
  q: (pen) => { pen.saved.push({ ...pen.gs }); },
  Q: (pen) => { pen.gs = pen.saved.pop() ?? pen.gs; },
  cm: (pen) => { pen.gs.ctm = mul(matrixArgs(pen), pen.gs.ctm); },
  BT: (pen) => { pen.tm = IDENTITY; pen.tlm = IDENTITY; },
  Td: (pen) => nextLine(pen, arg(pen, 1), arg(pen, 0)),
  TD: (pen) => { pen.gs.tl = -arg(pen, 0); nextLine(pen, arg(pen, 1), arg(pen, 0)); },
  Tm: (pen) => { pen.tlm = matrixArgs(pen); pen.tm = pen.tlm; },
  'T*': (pen) => nextLine(pen, 0, -pen.gs.tl),
  TL: (pen) => { pen.gs.tl = arg(pen, 0); },
  Tc: (pen) => { pen.gs.tc = arg(pen, 0); },
  Tw: (pen) => { pen.gs.tw = arg(pen, 0); },
  Tz: (pen) => { pen.gs.th = arg(pen, 0) / 100; },
  Ts: (pen) => { pen.gs.rise = arg(pen, 0); },
};

/** Lists each letter of one string the pen draws, moving the pen past it. */
function showString(pen: Pen, str: Token, place: { op: number; item: number }): void {
  const { gs } = pen;
  if (str.t !== 'str' || !gs.font) return;
  const { font } = gs;
  for (let at = 0; at + font.bytes <= str.bytes.length; at += font.bytes) {
    const code = font.bytes === 2 ? str.bytes[at] * 256 + str.bytes[at + 1] : str.bytes[at];
    const origin = mul(mul([gs.size * gs.th, 0, 0, gs.size, 0, gs.rise], pen.tm), gs.ctm);
    const onPage = mul(pen.tm, gs.ctm);
    const space = font.bytes === 1 && code === 32 ? gs.tw : 0;
    const advance = ((font.width(code) / 1000) * gs.size + gs.tc + space) * gs.th;
    pen.run.glyphs.push({ text: font.text(code), x: origin[4], y: origin[5], advance, op: place.op, item: place.item, at, length: font.bytes,
      h: Math.hypot(origin[2], origin[3]), w: advance * Math.hypot(onPage[0], onPage[1]) });
    pen.tm = mul(move(advance, 0), pen.tm);
  }
}

/** A show-text instruction (Tj, TJ, ' or "): notes it and lists its letters. */
function showText(pen: Pen, tok: Token & { t: 'op' }): void {
  const { gs, args } = pen;
  if (tok.v === "'") nextLine(pen, 0, -gs.tl);
  if (tok.v === '"') { gs.tw = arg(pen, 2); gs.tc = arg(pen, 1); nextLine(pen, 0, -gs.tl); }
  const operand = args[args.length - 1];
  const items = tok.v === 'TJ' && operand?.t === 'arr' ? operand.items : operand ? [operand] : [];
  if (!gs.font) { if (items.some((it) => it.t === 'str' && it.bytes.length)) pen.run.unreadable = true; return; }
  const extra = tok.v === '"' ? args.slice(-3, -1) : [];
  const op = pen.run.ops.push({ op: tok.v, s: (extra[0] ?? operand ?? tok).s, e: tok.e, items, extra, size: gs.size, scale: gs.th, font: gs.font }) - 1;
  items.forEach((it, item) => {
    if (it.t === 'num') pen.tm = mul(move((-it.v / 1000) * gs.size * gs.th, 0), pen.tm);
    else showString(pen, it, { op, item });
  });
}

const SHOW = new Set(['Tj', 'TJ', "'", '"']);

/** Follows a page's instructions and lists every letter it draws, with the instructions that draw them. */
function walk(src: string, fontNamed: (name: string) => FontInfo | null): Run {
  const run: Run = { src, ops: [], glyphs: [], unreadable: false };
  const pen: Pen = { gs: { ctm: IDENTITY, tc: 0, tw: 0, th: 1, tl: 0, rise: 0, font: null, size: 0 }, saved: [], tm: IDENTITY, tlm: IDENTITY, args: [], run };
  for (const tok of tokenize(src)) {
    if (tok.t !== 'op') { pen.args.push(tok); continue; }
    if (tok.v === 'Tf') {
      const f = pen.args[pen.args.length - 2];
      pen.gs.font = f?.t === 'name' ? fontNamed(f.v) : null;
      pen.gs.size = arg(pen, 0);
      if (!pen.gs.font) run.unreadable = true;
    } else if (SHOW.has(tok.v)) showText(pen, tok);
    else STATE_OPS[tok.v]?.(pen);
    pen.args = [];
  }
  return run;
}

/** Where the words are among the letters: each match as the first and last letter, ignoring spaces. */
function matches(glyphs: Glyph[], words: string): Array<[number, number]> {
  const target = words.replace(/\s+/g, '');
  if (!target) return [];
  let flat = '';
  const owner: number[] = [];
  glyphs.forEach((g, i) => { for (const ch of g.text.replace(/\s+/g, '')) { flat += ch; owner.push(i); } });
  const found: Array<[number, number]> = [];
  for (let at = flat.indexOf(target); at >= 0; at = flat.indexOf(target, at + 1)) {
    const end = at + target.length - 1;
    if (end < owner.length) found.push([owner[at], owner[end]]);
  }
  return found;
}

const hexOf = (bytes: number[]): string => `<${bytes.map((b) => b.toString(16).padStart(2, '0')).join('')}>`;
const numText = (v: number): string => String(Math.round(v * 1000) / 1000);

/** One show-text instruction written again without the given letters, as a TJ with a gap where they were. */
function rewrite(op: ShowOp, removed: Glyph[], src: string): string {
  const unit = op.size * op.scale;
  const parts: string[] = [];
  op.items.forEach((it, k) => {
    if (it.t !== 'str') { parts.push(src.slice(it.s, it.e)); return; }
    const gone = removed.filter((g) => g.item === k);
    if (!gone.length) { parts.push(src.slice(it.s, it.e)); return; }
    let kept: number[] = [];
    let gap = 0;
    const flushKept = (): void => { if (kept.length) { parts.push(hexOf(kept)); kept = []; } };
    const flushGap = (): void => { if (gap) { parts.push(numText(unit ? (-gap / unit) * 1000 : 0)); gap = 0; } };
    for (let at = 0; at + op.font.bytes <= it.bytes.length; at += op.font.bytes) {
      const g = gone.find((x) => x.at === at);
      if (g) { flushKept(); gap += g.advance; } else { flushGap(); kept.push(...it.bytes.slice(at, at + op.font.bytes)); }
    }
    flushKept();
    flushGap();
  });
  const shown = `[${parts.join(' ')}] TJ`;
  if (op.op === "'") return `T* ${shown}`;
  if (op.op === '"') return `${src.slice(op.extra[0].s, op.extra[0].e)} Tw ${src.slice(op.extra[1].s, op.extra[1].e)} Tc T* ${shown}`;
  return shown;
}

/** The page's fonts by the names its instructions use. */
function pageFonts(doc: PDFDocument, page: PDFPage): (name: string) => FontInfo | null {
  const resources = page.node.Resources();
  const fonts = resources ? doc.context.lookup(resources.get(PDFName.of('Font'))) : undefined;
  const cache = new Map<string, FontInfo | null>();
  return (name) => {
    if (!cache.has(name)) cache.set(name, fonts instanceof PDFDict ? loadFont(doc, fonts.get(PDFName.of(name))) : null);
    return cache.get(name) ?? null;
  };
}

export interface Removed { x: number; y: number; size: number; width: number }

/** How many times the words are in the page's own text, as this file says it. */
export function countWords(doc: PDFDocument, pageIndex: number, words: string): number {
  const page = doc.getPage(pageIndex);
  return matches(walk(readPageContent(doc, page), pageFonts(doc, page)).glyphs, words).length;
}

/**
 * Takes the words out of one page and says where they were, so new words can go in their place. The words must be on the page
 * once. Throws, changing nothing, when they cannot be taken out.
 */
export function removeWords(doc: PDFDocument, pageIndex: number, words: string): Removed {
  const page = doc.getPage(pageIndex);
  const fonts = pageFonts(doc, page);
  const run = walk(readPageContent(doc, page), fonts);
  const found = matches(run.glyphs, words);
  if (!found.length) {
    throw new Error(run.unreadable || !run.glyphs.length
      ? `"${words}" could not be taken out of page ${pageIndex + 1}: its letters are in a font or a part of the page this cannot read. Nothing was changed.`
      : `"${words}" could not be taken out of page ${pageIndex + 1}: it is inside an embedded part of the page this cannot change. Nothing was changed.`);
  }
  if (found.length > 1) throw new Error(`"${words}" is in ${found.length} places on page ${pageIndex + 1}. Give more of the words around it.`);
  const [first, last] = found[0];
  const gone = run.glyphs.slice(first, last + 1);
  const byOp = new Map<number, Glyph[]>();
  for (const g of gone) byOp.set(g.op, [...(byOp.get(g.op) ?? []), g]);
  let out = run.src;
  for (const index of [...byOp.keys()].sort((a, b) => b - a)) {
    const op = run.ops[index];
    out = out.slice(0, op.s) + rewrite(op, byOp.get(index) as Glyph[], run.src) + out.slice(op.e);
  }
  const after = matches(walk(out, fonts).glyphs, words).length;
  if (after !== found.length - 1) throw new Error(`"${words}" could not be taken out of page ${pageIndex + 1} cleanly. Nothing was changed.`);
  writePageContent(doc, page, out);
  const start = run.glyphs[first];
  return { x: start.x, y: start.y, size: start.h, width: gone.reduce((w, g) => w + g.w, 0) };
}

/** Each letter of a page's own text with where it starts, in drawing order. */
export function pageLetters(doc: PDFDocument, pageIndex: number): Array<{ text: string; x: number; y: number }> {
  const page = doc.getPage(pageIndex);
  return walk(readPageContent(doc, page), pageFonts(doc, page)).glyphs.map(({ text, x, y }) => ({ text, x, y }));
}
