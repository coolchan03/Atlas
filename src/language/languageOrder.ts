/**
 * The order languages are offered in: the one you have got furthest in comes first. Progress is the number of
 * lessons finished across a language's units. Ties keep the original order.
 */
export function languagesByProgress<T extends { code: string }>(
  langs: readonly T[],
  progress: Record<string, Record<string, { lessons: number }>>,
): T[] {
  const score = (code: string) => Object.values(progress[code] ?? {}).reduce((sum, u) => sum + u.lessons, 0);
  return langs.map((l, i) => ({ l, i, s: score(l.code) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.l);
}
