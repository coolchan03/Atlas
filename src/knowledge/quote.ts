/**
 * Checks that words really are on a page. Shared by the study step, the case summaries and the audit, so every one of them
 * means the same thing by "the quote is on the page" and "the number is on the page".
 */
const flat = (t: string) => t.toLowerCase().replace(/[\s ]+/g, ' ').replace(/[^a-z0-9% .,'$-]/g, '').trim();

/** True when the quote really is in the text (case, spacing and punctuation aside). Quotes shorter than 10 characters never count. */
export const quoteIsOnThePage = (quote: string, text: string): boolean => { const q = flat(quote); return q.length >= 10 && flat(text).includes(q); };

/** Amounts, percentages and years in `text` (two or more digits), with thousands separators, % signs and trailing punctuation dropped, so "25%" and "25 percent" are the same number. */
function numbersIn(text: string): string[] {
  return Array.from(new Set((text.match(/\$?\d[\d,]*(?:\.\d+)?%?/g) ?? []).map((n) => n.replace(/[,$%]/g, '').replace(/\.$/, '')).filter((n) => n.replace(/\D/g, '').length >= 2)));
}

/** The numbers in `claim` that do not appear in `source`: each is something a summary or finding may have invented or garbled. */
export function numbersMissingFrom(claim: string, source: string): string[] {
  const have = new Set(numbersIn(source));
  return numbersIn(claim).filter((n) => !have.has(n));
}
