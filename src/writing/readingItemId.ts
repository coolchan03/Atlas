/** The project document id inside a reading queue item id (`<projectId>:doc-<id>`), or null when it is another kind of item. */
export function readingDocId(itemId: string): number | null {
  const match = /(?:^|:)doc-(\d+)$/.exec(itemId);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) ? id : null;
}
