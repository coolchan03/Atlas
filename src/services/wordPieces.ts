/**
 * whisper.cpp cuts at tokens, not words, when `maxLen` is 1 (whisper.rn cannot ask it to split on words): "farmer" can arrive as " farm" and
 * "er". A word starts with a space, so a piece without one belongs to the word before it; the pieces are joined and the word spans all of
 * their times. Output without a single leading space (words already trimmed, or whole sentences) is returned as it is.
 */
export function joinWordPieces(segments: Array<{ text: string; t0: number; t1: number }>): Array<{ text: string; t0: number; t1: number }> {
  if (!segments.some((s) => /^\s/.test(s.text))) return segments;
  const out: Array<{ text: string; t0: number; t1: number }> = [];
  for (const s of segments) {
    const last = out[out.length - 1];
    if (last && !/^\s/.test(s.text)) { last.text += s.text; last.t1 = s.t1; } else out.push({ ...s });
  }
  return out;
}

