/**
 * Turns the pieces of text an OCR engine finds on a page (each with its box) back into the page's lines, left to right.
 * Bank statements are tables: the date, the description and the amount are often found as separate pieces, so pieces on
 * the same row are joined, with a wide gap kept as three spaces so the columns stay apart. Pure.
 */
export interface OcrPiece { text: string; left: number; top: number; width: number; height: number }

const median = (values: number[]): number => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** The page's lines, top to bottom. Pieces whose vertical middles are closer than about half a line height share a row. */
export function piecesToLines(pieces: OcrPiece[]): string[] {
  const usable = pieces.filter((p) => p.text.trim() && Number.isFinite(p.top) && Number.isFinite(p.left) && p.height > 0);
  if (!usable.length) return [];
  const lineHeight = median(usable.map((p) => p.height));
  const sorted = [...usable].sort((a, b) => (a.top + a.height / 2) - (b.top + b.height / 2));
  const rows: Array<{ middle: number; pieces: OcrPiece[] }> = [];
  for (const piece of sorted) {
    const middle = piece.top + piece.height / 2;
    const row = rows[rows.length - 1];
    if (row && Math.abs(middle - row.middle) <= lineHeight * 0.55) {
      row.pieces.push(piece);
      row.middle = row.pieces.reduce((s, p) => s + p.top + p.height / 2, 0) / row.pieces.length;
    } else rows.push({ middle, pieces: [piece] });
  }
  return rows.map((row) => {
    const inOrder = [...row.pieces].sort((a, b) => a.left - b.left);
    let text = '';
    let rightEdge: number | null = null;
    for (const p of inOrder) {
      if (rightEdge !== null) text += p.left - rightEdge > lineHeight * 1.2 ? '   ' : ' ';
      text += p.text.trim();
      rightEdge = Math.max(rightEdge ?? 0, p.left + p.width);
    }
    return text;
  });
}

/** The text of a page from OCR pieces, one line per row. */
export const piecesToText = (pieces: OcrPiece[]): string => piecesToLines(pieces).join('\n');
