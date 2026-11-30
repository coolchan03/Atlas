/**
 * Translating a long text a piece at a time: the text is cut into pieces a small model can handle, a few are translated per step (each step
 * is short enough for one tool call), and what is done is kept so a stopped job resumes. Structure is kept by code, not by the model: each
 * heading, list item or quoted line is its own piece with its marker and indentation taken off and put back, code blocks and table rows
 * are copied as they are, and the exact whitespace between pieces is remembered, so putting the untranslated pieces back together gives
 * the original text. The model only ever sees running text.
 */
export interface Piece {
  source: string;
  done?: string;
  /** The text that came before this piece in the original: a blank line, a line break, or the space at a sentence end. */
  gap?: string;
  /** Copied as it is (code, table rows). */
  keep?: boolean;
}
export interface DocJob { title: string; from: string | null; to: string; pieces: Piece[] }

const MAX_PIECE = 1200;
const MAX_PIECES = 400;
const MARKER = /^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?)/;
const LINE_START = /^(\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?)/;

/** Cuts a long text at sentence ends (a Latin . ! ? followed by a space, or a CJK 。！？), never inside "3.14" or "example.com". The cuts lose nothing: each piece remembers the whitespace that was between. */
function cutLong(text: string, firstGap: string): Piece[] {
  const out: Piece[] = [];
  let [rest, gap] = [text, firstGap];
  while (rest.length > MAX_PIECE) {
    const window = rest.slice(0, MAX_PIECE);
    const ends = /[.!?]+(\s+)|[。！？]+/g;
    let [cut, between] = [-1, ''];
    for (let m = ends.exec(window); m; m = ends.exec(window)) { cut = m.index + m[0].length - (m[1]?.length ?? 0); between = m[1] ?? ''; }
    if (cut <= 0) { cut = MAX_PIECE; between = ''; }
    out.push({ source: rest.slice(0, cut), gap });
    rest = rest.slice(cut + between.length);
    const lead = /^\s*/.exec(rest)![0];
    gap = between + lead;
    rest = rest.slice(lead.length);
  }
  out.push({ source: rest, gap });
  return out;
}

function pieceLines(lines: string[]): Piece[] {
  const out: Piece[] = [];
  lines.forEach((line, i) => { if (line.trim()) out.push(...cutLong(line.trimEnd(), i === 0 ? '\n\n' : '\n')); });
  return out;
}

function paragraphPieces(para: string): Piece[] {
  const lines = para.split('\n');
  if (lines.every((l) => /^\s*\|/.test(l))) return lines.map((l, i) => ({ source: l, keep: true, gap: i === 0 ? '\n\n' : '\n' })); // table rows
  if (lines.length > 1 && lines.some((l) => MARKER.test(l))) return pieceLines(lines); // a list, quote or headed block: one piece per line
  return cutLong(para, '\n\n'); // running text (any line breaks inside it stay inside the piece)
}

/** Splits text into pieces in order. Returns an error sentence when the text is too long for one job. */
export function splitForTranslation(text: string): Piece[] | { error: string } {
  const pieces: Piece[] = [];
  for (const block of text.replace(/\r\n?/g, '\n').split(/(```[\s\S]*?```)/)) { // fenced code stays whole, blank lines and all
    if (/^```/.test(block)) { pieces.push({ source: block, keep: true, gap: '\n\n' }); continue; }
    for (const raw of block.split(/\n{2,}/)) {
      const para = raw.replace(/^\n+/, '').trimEnd();
      if (para.trim()) pieces.push(...paragraphPieces(para));
    }
  }
  return pieces.length > MAX_PIECES ? { error: `That is too long to translate in one job (${pieces.length} pieces; the limit is ${MAX_PIECES}). Translate it in parts.` } : pieces;
}

/** A heading, list item or quoted line keeps its marker and indentation; only the words after it are translated. */
export function splitMarker(piece: string): { marker: string; text: string } {
  const marker = LINE_START.exec(piece)![1];
  return { marker, text: piece.slice(marker.length) };
}

export const progress = (job: DocJob): { done: number; total: number; finished: boolean } => {
  const done = job.pieces.filter((p) => p.done !== undefined || p.keep).length;
  return { done, total: job.pieces.length, finished: done === job.pieces.length };
};

/** The translated text so far, with the pieces not yet done left in their original language and marked. (Jobs saved before gaps were kept use blank lines.) */
export function assemble(job: DocJob, markPending = false): string {
  const text = job.pieces.map((p, i) => `${i === 0 ? '' : p.gap ?? '\n\n'}${p.keep ? p.source : p.done ?? (markPending ? `[not translated yet] ${p.source}` : p.source)}`).join('');
  return `${text}\n`;
}
