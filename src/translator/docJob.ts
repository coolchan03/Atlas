/**
 * Translating a long text a piece at a time: split on paragraph breaks into pieces a small model can handle, translate a few per step
 * (each step is short enough for one tool call), and keep what is done so a stopped job resumes where it left off. Headings, list
 * markers and blank lines are kept by code, so the model only ever sees running text.
 */
export interface DocJob { title: string; from: string | null; to: string; pieces: Array<{ source: string; done?: string }>; }

const MAX_PIECE = 1200;
const MAX_PIECES = 400;

/** Splits text into pieces of whole paragraphs (a very long paragraph is cut at sentence ends). Returns the pieces in order. */
export function splitForTranslation(text: string): string[] | { error: string } {
  const paragraphs = text.replace(/\r\n?/g, '\n').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const pieces: string[] = [];
  for (const p of paragraphs) {
    if (p.length <= MAX_PIECE) { pieces.push(p); continue; }
    let current = '';
    for (const s of p.split(/(?<=[.!?])\s+/)) {
      if (current && current.length + s.length + 1 > MAX_PIECE) { pieces.push(current); current = ''; }
      current = current ? `${current} ${s}` : s;
      while (current.length > MAX_PIECE) { pieces.push(current.slice(0, MAX_PIECE)); current = current.slice(MAX_PIECE); }
    }
    if (current) pieces.push(current);
  }
  return pieces.length > MAX_PIECES ? { error: `That is too long to translate in one job (${pieces.length} pieces; the limit is ${MAX_PIECES}). Translate it in parts.` } : pieces;
}

/** A heading or list line keeps its marker; only the words after it are translated. */
export function splitMarker(piece: string): { marker: string; text: string } {
  const m = /^(#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/.exec(piece);
  return m ? { marker: m[1], text: piece.slice(m[1].length) } : { marker: '', text: piece };
}

export const progress = (job: DocJob): { done: number; total: number; finished: boolean } => {
  const done = job.pieces.filter((p) => p.done !== undefined).length;
  return { done, total: job.pieces.length, finished: done === job.pieces.length };
};

/** The translated text so far, with the pieces not yet done left in their original language and marked. */
export function assemble(job: DocJob, markPending = false): string {
  return `${job.pieces.map((p) => p.done ?? (markPending ? `[not translated yet] ${p.source}` : p.source)).join('\n\n')}\n`;
}
