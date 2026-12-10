/**
 * Claim check for a draft: each checkable sentence is tagged supported, unsupported or unclear against the
 * passages the author supplies, with the passage sentence that decided it. Reuses the sourceCheck judge, so the
 * words and figures of a claim must appear in the passage. A model never grades its own draft here.
 */
import { claimsOf, judgeClaim } from '../services/sourceCheck';

export type DraftClaimStatus = 'supported' | 'unsupported' | 'unclear';
export interface DraftClaim { claim: string; status: DraftClaimStatus; source?: string; quote?: string }
export interface SourcePassage { name: string; text: string }

/** The passage sentence that shares the most significant words with the claim. Pure. */
export function quoteFor(claim: string, passage: string): string {
  const words = new Set(claim.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);
  const sentences = passage.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
  let best = sentences[0] ?? '';
  let bestScore = -1;
  for (const s of sentences) {
    const score = (s.toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).filter((w) => words.has(w)).length;
    if (score > bestScore) { best = s; bestScore = score; }
  }
  return best;
}

/** Tags every claim of the draft. A matching passage makes it supported; a passage that gives other figures makes it unsupported; no passage speaks of it makes it unclear. Pure. */
export function checkDraftClaims(draft: string, sources: SourcePassage[]): DraftClaim[] {
  return claimsOf(draft).map((claim): DraftClaim => {
    let conflict: DraftClaim | undefined;
    for (const source of sources) {
      const verdict = judgeClaim(claim, source.text);
      const quote = quoteFor(claim, source.text);
      if (verdict === 'supported') return { claim, status: 'supported', source: source.name, quote };
      if (verdict === 'conflict' && !conflict) conflict = { claim, status: 'unsupported', source: source.name, quote };
    }
    return conflict ?? { claim, status: 'unclear' };
  });
}
