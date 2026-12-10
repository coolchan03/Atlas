/**
 * Tax-year folder: lists the documents for one tax year by kind and flags the gaps against the set the person
 * expects. Read-only. It never files, moves or renames anything.
 */

export type TaxDocKind = 'income' | 'expense-receipt' | 'bank-statement' | 'invoice' | 'contractor-form' | 'tax-return';

export interface TaxDoc { name: string; kind: TaxDocKind; taxYear: number }

export interface TaxYearListing {
  taxYear: number;
  /** Documents for the year, grouped by kind, names sorted. */
  byKind: Record<TaxDocKind, string[]>;
  /** Expected kinds that have no document for the year. */
  gaps: TaxDocKind[];
  /** Documents whose year does not match and were left out. */
  otherYears: string[];
}

export const TAX_DOC_KINDS: readonly TaxDocKind[] = [
  'income', 'expense-receipt', 'bank-statement', 'invoice', 'contractor-form', 'tax-return',
];

export function listTaxYear(
  docs: readonly TaxDoc[],
  taxYear: number,
  expected: readonly TaxDocKind[] = TAX_DOC_KINDS,
): TaxYearListing {
  const byKind = Object.fromEntries(TAX_DOC_KINDS.map((k) => [k, [] as string[]])) as Record<TaxDocKind, string[]>;
  const otherYears: string[] = [];
  for (const d of docs) {
    if (d.taxYear === taxYear) byKind[d.kind].push(d.name);
    else otherYears.push(d.name);
  }
  for (const k of TAX_DOC_KINDS) byKind[k].sort((a, b) => a.localeCompare(b));
  otherYears.sort((a, b) => a.localeCompare(b));
  const gaps = expected.filter((k) => byKind[k].length === 0);
  return { taxYear, byKind, gaps, otherYears };
}

/** A short human line for the gaps, for a card or a checklist. */
export function gapSummary(listing: TaxYearListing): string {
  if (listing.gaps.length === 0) return `Tax year ${listing.taxYear}: every expected kind has a document.`;
  return `Tax year ${listing.taxYear} is missing: ${listing.gaps.join(', ')}.`;
}
