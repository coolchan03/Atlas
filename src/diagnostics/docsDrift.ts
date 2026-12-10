/**
 * Docs drift check: compares the claims a README makes with the facts the code states. Pure. The caller extracts
 * both lists; this module only matches them by key and reports claims that disagree or have no fact.
 */
export interface Claim { key: string; value: string; where: string }
export interface Fact { key: string; value: string }
export type DriftItem =
  | { kind: 'mismatch'; key: string; claimed: string; actual: string; where: string }
  | { kind: 'unverified'; key: string; claimed: string; where: string };

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function checkDocsDrift(claims: readonly Claim[], facts: readonly Fact[]): DriftItem[] {
  const factByKey = new Map(facts.map((f) => [f.key, f.value]));
  const out: DriftItem[] = [];
  for (const c of claims) {
    const actual = factByKey.get(c.key);
    if (actual === undefined) {
      out.push({ kind: 'unverified', key: c.key, claimed: c.value, where: c.where });
    } else if (norm(actual) !== norm(c.value)) {
      out.push({ kind: 'mismatch', key: c.key, claimed: c.value, actual, where: c.where });
    }
  }
  return out;
}
