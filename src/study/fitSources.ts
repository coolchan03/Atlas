/** The most seconds a phone should spend just reading one story's sources before it starts writing. */
const READ_SECONDS = 20;
const CHARS_PER_TOKEN = 3.6;

/**
 * A slow reader pays for every character of source: at 15 tokens a second, 4,000 characters is over a minute of reading before the first word.
 * When this phone's reading speed is measured, each story's sources are cut to what it reads in READ_SECONDS (never under 800 characters, and
 * only whole sources, the first ones first). A fast reader, or nothing measured yet, keeps everything.
 */
export function fitSources<T extends { text: string }>(sources: T[], prefillTokensPerSecond: number): T[] {
  if (!Number.isFinite(prefillTokensPerSecond) || prefillTokensPerSecond <= 0) return sources;
  const room = Math.max(800, Math.floor(prefillTokensPerSecond * READ_SECONDS * CHARS_PER_TOKEN));
  const kept: T[] = [];
  let used = 0;
  for (const s of sources) {
    if (kept.length && used + s.text.length > room) break;
    kept.push(kept.length === 0 && s.text.length > room ? { ...s, text: s.text.slice(0, room) } : s);
    used += Math.min(s.text.length, room);
  }
  return kept;
}

/** How many earlier stories the prompt lists as "already covered": the last few are enough to avoid repeating, and a longer list is more to read for every story. */
export const COVERED_SHOWN = 4;
