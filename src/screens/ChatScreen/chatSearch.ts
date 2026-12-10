/** Search inside one chat: which messages match, and which match comes next. Pure, so the screen only shows the result. */

/** The positions (in the list as shown) of the messages whose text contains the query, ignoring case. An empty query matches nothing. */
export function messageMatches(messages: ReadonlyArray<{ content?: string }>, query: string): number[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: number[] = [];
  messages.forEach((m, i) => { if ((m.content ?? '').toLowerCase().includes(q)) hits.push(i); });
  return hits;
}

/** The match after (or before) the current one, wrapping at either end. `current` is an index into the matches. */
export function stepMatch(current: number, count: number, direction: 1 | -1): number {
  if (count <= 0) return 0;
  return (current + direction + count) % count;
}
