/**
 * Turns an error into the message an alert shows: what went wrong (the original text, shortened), then one thing to try.
 * The rules match the common causes on a phone, so the person knows what to do next instead of reading a stack message.
 */
const TIPS: Array<{ match: RegExp; tip: string }> = [
  { match: /out of memory|memory|jetsam|allocat|oom/i, tip: 'This phone is short on memory. Close other apps, or use a smaller model.' },
  { match: /no space|enospc|disk full|storage full/i, tip: 'The phone is out of storage. Free some space in Storage settings, then try again.' },
  { match: /network|fetch|timed? ?out|timeout|enotfound|econn|offline|unreachable/i, tip: 'Check your internet connection, then try again.' },
  { match: /permission|denied|not allowed|unauthori[sz]ed|\b40[13]\b/i, tip: 'Allow the permission in your phone settings, then try again.' },
  { match: /no model|model not loaded|not loaded|no active model/i, tip: 'Choose a model in Models, then try again.' },
  { match: /enoent|not found|no such file|does not exist/i, tip: 'The file is no longer there. Pick it again.' },
];

const FALLBACK = 'Try again. If it keeps happening, restart the app.';
const MAX_CAUSE = 200;

/** The alert text for an error: the cause, a blank line, then one thing to try. */
export function whatToTry(error: unknown): string {
  const raw = String((error as { message?: string } | undefined)?.message ?? error ?? 'Unknown error');
  const cause = raw.length > MAX_CAUSE ? `${raw.slice(0, MAX_CAUSE)}…` : raw;
  const tip = TIPS.find((t) => t.match.test(raw))?.tip ?? FALLBACK;
  return `${cause}\n\n${tip}`;
}
