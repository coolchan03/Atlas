/** The passage with its first characters dropped when they repeat the end of the passage before it (the overlap between two windows). Kept whole when the overlap is short. */
export function withoutSharedStart(previous: string, current: string): string {
  // Stored passages may start with their section path ("[Lease > Classification]" and a line break): that is compared without it, and put back.
  const head = /^\[[^\]\n]+\]\n/.exec(current)?.[0] ?? '';
  const body = current.slice(head.length);
  const max = Math.min(previous.length, body.length, 400);
  for (let n = max; n >= 30; n -= 1) {
    if (previous.endsWith(body.slice(0, n))) {
      const rest = body.slice(n).replace(/^\s+/, '');
      return rest.trim() ? `${head}${rest}` : current; // a passage that is only the overlap is kept whole, never sent empty
    }
  }
  return current;
}

/** Strip HTML-like tags without regex backtracking risk. */
function stripAngleBracketTags(text: string): string {
  let result = '';
  let inTag = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '<') { inTag = true; continue; }
    if (text[i] === '>') { inTag = false; continue; }
    if (!inTag) result += text[i];
  }
  return result;
}

export interface PromptChunk { doc_id?: number; name: string; position: number; content: string }
/** Use the exact same excerpt in the prompt and in the answer audit. */
export function promptPassage(chunks: PromptChunk[], chunk: PromptChunk): string {
  const before = chunks.find(c => (chunk.doc_id !== undefined ? c.doc_id === chunk.doc_id : c.name === chunk.name) && c.position === chunk.position - 1);
  return stripAngleBracketTags(before ? withoutSharedStart(before.content, chunk.content) : chunk.content);
}
