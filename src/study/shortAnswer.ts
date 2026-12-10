/**
 * How a typed short answer is matched against its key terms. `strict` is the exact text match (a term must appear as written, after
 * lower-casing and dropping punctuation). `loose` also accepts a near miss: a word of five letters or more may be off by one letter
 * (a typo, a dropped or added letter, a plural "s"). Short words still have to match exactly. Pure, so it is tested without a device.
 */
export type AnswerStrictness = 'strict' | 'loose';

/** Lower-cases, drops punctuation other than digits, letters, dot, percent, dollar and dash, and collapses spaces. */
export const normText = (s: unknown): string => String(s ?? '').toLowerCase().replace(/[^a-z0-9.%$ -]+/g, ' ').replace(/\s+/g, ' ').trim();

/** Whether `a` and `b` differ by at most one letter: one changed, added or dropped. */
function withinOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.length === long.length ? short.slice(i + 1) === long.slice(i + 1) : short.slice(i) === long.slice(i + 1);
}

/** Whether a word of the answer stands for the key word: exact, or a near miss for a word of five letters or more. */
function wordMatches(keyWord: string, word: string, strictness: AnswerStrictness): boolean {
  if (keyWord === word) return true;
  return strictness === 'loose' && keyWord.length >= 5 && withinOne(keyWord, word);
}

/** Whether the key term appears in the answer. Loose matching checks each word of the term, in order, against the answer's words. */
export function termFound(term: string, answer: string, strictness: AnswerStrictness = 'strict'): boolean {
  const text = normText(answer);
  const key = normText(term);
  if (text.includes(key)) return true;
  if (strictness === 'strict') return false;
  const words = text.split(' ');
  const keyWords = key.split(' ');
  return words.some((_, start) => keyWords.every((kw, k) => words[start + k] !== undefined && wordMatches(kw, words[start + k], strictness)));
}
