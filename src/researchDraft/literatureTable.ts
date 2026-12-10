/**
 * Literature review table: merges claims pulled from many sources, removes
 * duplicates, and marks each claim as single-source, agreeing or contradicting.
 * Pure logic. The caller supplies the claims; nothing is fetched or parsed here.
 */

export interface LiteratureEntry {
  /** Stable id for the source (DOI, URL, or project document id). */
  sourceId: string;
  /** Question the claim answers, e.g. "sleep-duration-effect-on-recall". */
  claimKey: string;
  /** The claim as the author states it. */
  claim: string;
  /** Position the source takes on the question, e.g. "positive" or "no effect". */
  value: string;
  /** Verbatim quote supporting the claim, with its page if known. */
  quote?: string;
}

export interface LiteraturePosition {
  sourceId: string;
  value: string;
  quotes: string[];
}

export type LiteratureStatus = 'single' | 'agree' | 'contradict';

export interface LiteratureRow {
  claimKey: string;
  claim: string;
  positions: LiteraturePosition[];
  status: LiteratureStatus;
}

export interface LiteratureTable {
  sources: string[];
  rows: LiteratureRow[];
}

const norm = (s: string): string => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function buildLiteratureTable(entries: LiteratureEntry[]): LiteratureTable {
  const sources: string[] = [];
  const groups = new Map<string, { claim: string; positions: Map<string, LiteraturePosition> }>();

  for (const e of entries) {
    const sourceId = e.sourceId.trim();
    if (!sourceId) continue;
    if (!sources.includes(sourceId)) sources.push(sourceId);

    const key = norm(e.claimKey);
    const value = norm(e.value);
    let group = groups.get(key);
    if (!group) {
      group = { claim: e.claim.trim(), positions: new Map() };
      groups.set(key, group);
    }
    if (!group.claim && e.claim.trim()) group.claim = e.claim.trim();

    // Same source plus same value is one position. Quotes are merged and de-duplicated.
    const posKey = `${sourceId}\u0000${value}`;
    let pos = group.positions.get(posKey);
    if (!pos) {
      pos = { sourceId, value, quotes: [] };
      group.positions.set(posKey, pos);
    }
    const quote = e.quote?.trim();
    if (quote && !pos.quotes.includes(quote)) pos.quotes.push(quote);
  }

  const rows: LiteratureRow[] = [];
  for (const [claimKey, group] of groups) {
    const positions = [...group.positions.values()];
    const distinctValues = new Set(positions.map((p) => p.value));
    const status: LiteratureStatus =
      distinctValues.size > 1 ? 'contradict' : positions.length > 1 ? 'agree' : 'single';
    rows.push({ claimKey, claim: group.claim, positions, status });
  }

  return { sources, rows };
}
