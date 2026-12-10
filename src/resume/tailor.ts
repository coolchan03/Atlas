/** Applicant tracking help: the keywords a job posting uses that the resume does not yet contain. Pure. */
const STOP = new Set([
  'the', 'and', 'for', 'with', 'you', 'your', 'our', 'are', 'will', 'this', 'that', 'from', 'have', 'has', 'who',
  'what', 'able', 'work', 'team', 'role', 'years', 'such', 'their', 'they', 'can', 'all', 'any', 'more', 'also',
]);

const words = (text: string) => (text.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) ?? []).map((w) => w.replace(/[.-]+$/, ''));

/** The most repeated non-filler words in a posting, most frequent first. */
export function postingKeywords(posting: string, limit = 20): string[] {
  const counts = new Map<string, number>();
  for (const w of words(posting)) if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([w]) => w);
}

/** Posting keywords that do not appear anywhere in the resume text. */
export function missingKeywords(resume: string, posting: string): string[] {
  const have = new Set(words(resume));
  return postingKeywords(posting).filter((k) => !have.has(k));
}
