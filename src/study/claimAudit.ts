import { checkSupport, claimSentences, compareClaim, contradictedBy } from '../learning/claimText';

const refs = (s: string): number[] => [...new Set(Array.from(s.matchAll(/\[(\d+)\]/g), m => Number(m[1])))];
function checkClaim(claim: string, evidence: string[]): 'conflict' | 'weak' | 'matched' {
  const plain = claim.replace(/\[\d+\]/g, '');
  const candidates = evidence.flatMap(p => claimSentences(p)).map((text, i) => ({ text, id: String(i) }));
  if (contradictedBy(plain, evidence) || compareClaim(plain, candidates).relation === 'contradicts') return 'conflict';
  return evidence.some(p => {
    const support = checkSupport(plain, [p]);
    return support.supported === true && support.overlap >= 0.6;
  }) ? 'matched' : 'weak';
}
/** Deterministic screening: not proof of factual correctness. */
export function auditClaims(paragraphs: string[], passages: string[]): string {
  let checked = 0, conflicts = 0, weak = 0, uncited = 0, limited = false;
  for (const paragraph of paragraphs) {
    const claims = claimSentences(paragraph);
    for (const claim of claims.length ? claims : [paragraph]) {
      if (checked + uncited >= 32) { limited = true; break; }
      const cited = refs(claim);
      const numbers = cited.length ? cited : refs(paragraph);
      if (!numbers.length) { uncited++; continue; }
      checked++;
      const warning = checkClaim(claim, numbers.map(n => passages[n - 1]).filter(Boolean));
      if (warning === 'conflict') conflicts++;
      if (warning === 'weak') weak++;
    }
    if (limited) break;
  }
  return `Checked ${checked} cited claim(s): ${conflicts} potential conflict(s), ${weak} weak or missing support, ${uncited} uncited claim(s).${limited ? ' Limited to the first 32 claims.' : ''} These checks compare wording and figures, not truth or complete factual entailment.`;
}
