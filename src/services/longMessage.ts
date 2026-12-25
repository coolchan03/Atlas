/**
 * Very long messages. A message over SPLIT_CHARS is sent as several numbered parts in the same chat, so no single bubble or prompt
 * is huge, and the model is told to wait for the last part before it answers. Each part starts with "Part 2 of 6" so the
 * person sees where they are; the first part also carries a short note for the assistant.
 */
export const SPLIT_CHARS = 12_000;
/** Text pasted into the box above this size is held outside the box (as a chip) so the box itself never has to draw it. */
export const LONG_PASTE_CHARS = 20_000;
/** The most one message may hold in total, parts included. */
export const MAX_TOTAL_CHARS = 1_000_000;

/** Cuts at a paragraph break, then a line break, then a sentence end, then a space, and only as a last resort mid-word. */
export function splitIntoParts(text: string, size = SPLIT_CHARS): string[] {
  const parts: string[] = [];
  const source = text.trim();
  let start = 0;
  while (start < source.length) {
    // Skip white space left by the previous cut without copying the whole remainder of a huge message each time.
    while (start < source.length && /\s/.test(source[start])) start += 1;
    if (start >= source.length) break;
    if (source.length - start <= size) { parts.push(source.slice(start).trim()); break; }
    const windowEnd = start + size;
    const floor = start + Math.floor(size * 0.5);
    const cut = [
      source.lastIndexOf('\n\n', windowEnd - 1),
      source.lastIndexOf('\n', windowEnd - 1),
      source.lastIndexOf('. ', windowEnd - 1),
      source.lastIndexOf(' ', windowEnd - 1),
    ].find((i) => i >= floor);
    const end = cut === undefined ? windowEnd : cut + 1;
    const piece = source.slice(start, end).trim();
    if (piece) parts.push(piece);
    start = end;
  }
  return parts;
}

/**
 * While a reply is still arriving, only the newest window is drawn: Markdown re-layout of a very long
 * streaming reply is slow on low-memory phones. The full text stays in the message and shows in pages once done.
 */
export function streamingTail(text: string, size = SPLIT_CHARS): string {
  if (text.length <= size) return text;
  const start = text.length - size;
  const line = text.indexOf('\n', start);
  return line >= 0 && line - start < 1000 ? text.slice(line + 1) : text.slice(start);
}

/** The text of one part, with the label people read and, on the first part, the note for the assistant. */
export function labelPart(body: string, index: number, total: number): string {
  const label = index === total ? `Part ${index} of ${total} (last part)` : `Part ${index} of ${total}`;
  const note = index === 1
    ? `\n(For the assistant: this message arrives in ${total} parts. Do not answer until you have Part ${total} of ${total}, then answer all of it.)`
    : '';
  return `${label}${note}\n\n${body}`;
}

/** Every part of `text`, labelled. A message that fits comes back as one unlabelled part. */
export function partsToSend(text: string): string[] {
  const parts = splitIntoParts(text);
  return parts.length <= 1 ? [text.trim()] : parts.map((p, i) => labelPart(p, i + 1, parts.length));
}
