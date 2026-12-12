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
  let rest = text.trim();
  while (rest.length > size) {
    const window = rest.slice(0, size);
    const floor = Math.floor(size * 0.5);
    const cut = [window.lastIndexOf('\n\n'), window.lastIndexOf('\n'), window.lastIndexOf('. '), window.lastIndexOf(' ')]
      .find((i) => i >= floor);
    const end = cut === undefined ? size : cut + 1;
    parts.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trim();
  }
  if (rest) parts.push(rest);
  return parts;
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
