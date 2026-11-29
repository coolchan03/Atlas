/**
 * Translating a long text a piece at a time: the text is cut into pieces a small model can handle, a few are translated per step (each step
 * is short enough for one tool call), and what is done is kept so a stopped job resumes. Structure is kept by code, not by the model: each
 * heading and each list item is its own piece with its marker taken off and put back, code blocks are copied untouched, and the blank
 * lines between pieces are remembered. The model only ever sees running text.
 */
export interface Piece { source: string; done?: string; /** What goes before this piece: a blank line, or a single line break inside a list. */ gap: string; /** Copied as it is (code). */ keep?: boolean }
export interface DocJob { title: string; from: string | null; to: string; pieces: Piece[] }

const MAX_PIECE = 1200;
const MAX_PIECES = 400;
const MARKER = /^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/;
// Sentence ends in Latin and CJK scripts (. ! ? and the full-width forms).
const SENTENCE_END = /(?<=[.!?。！？])\s*/;

function cutLong(text: string): string[] {
  const out: string[] = [];
  let current = '';
  for (const s of text.split(SENTENCE_END).filter(Boolean)) {
    if (current && current.length + s.length + 1 > MAX_PIECE) { out.push(current); current = ''; }
    current = current ? `${current} ${s}` : s;
    while (current.length > MAX_PIECE) { out.push(current.slice(0, MAX_PIECE)); current = current.slice(MAX_PIECE); }
  }
  return current ? [...out, current] : out;
}

/** Splits text into pieces in order. Returns an error sentence when the text is too long for one job. */
export function splitForTranslation(text: string): Piece[] | { error: string } {
  const pieces: Piece[] = [];
  const blocks = text.replace(/\r\n?/g, '\n').split(/(```[\s\S]*?```)/); // fenced code stays whole, blank lines and all
  for (const block of blocks) {
    if (/^```/.test(block)) { pieces.push({ source: block, keep: true, gap: '\n\n' }); continue; }
    for (const para of block.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)) {
      const lines = para.split('\n');
      const structured = lines.length > 1 && lines.some((l) => MARKER.test(l.trim()));
      if (structured) lines.forEach((l, i) => { if (l.trim()) pieces.push({ source: l.trim(), gap: i === 0 ? '\n\n' : '\n' }); });
      else cutLong(para.replace(/\n/g, ' ')).forEach((p, i) => pieces.push({ source: p, gap: i === 0 ? '\n\n' : ' ' }));
    }
  }
  return pieces.length > MAX_PIECES ? { error: `That is too long to translate in one job (${pieces.length} pieces; the limit is ${MAX_PIECES}). Translate it in parts.` } : pieces;
}

/** A heading or list line keeps its marker; only the words after it are translated. */
export function splitMarker(piece: string): { marker: string; text: string } {
  const m = MARKER.exec(piece);
  return m ? { marker: m[1], text: piece.slice(m[1].length) } : { marker: '', text: piece };
}

export const progress = (job: DocJob): { done: number; total: number; finished: boolean } => {
  const done = job.pieces.filter((p) => p.done !== undefined || p.keep).length;
  return { done, total: job.pieces.length, finished: done === job.pieces.length };
};

/** The translated text so far, with the pieces not yet done left in their original language and marked. */
export function assemble(job: DocJob, markPending = false): string {
  const text = job.pieces.map((p, i) => `${i === 0 ? '' : p.gap}${p.keep ? p.source : p.done ?? (markPending ? `[not translated yet] ${p.source}` : p.source)}`).join('');
  return `${text}\n`;
}
