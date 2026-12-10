/**
 * Language order for the picker: the languages the learner is furthest along in come first. A language with no progress counts as zero.
 * Ties keep the order they had, so the list is stable and the same every time it is opened. Pure: the caller reads progress and renders.
 */

export function orderByProgress<T extends { code: string }>(items: T[], progress: Record<string, number>): T[] {
  const score = (code: string): number => {
    const v = progress[code];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  };
  return items
    .map((item, index) => ({ item, index, s: score(item.code) }))
    .sort((a, b) => b.s - a.s || a.index - b.index)
    .map((x) => x.item);
}
