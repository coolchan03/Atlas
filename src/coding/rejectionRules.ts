/**
 * Rules learned from rejected coding changes. When the person rejects a held change and says why, the reason is kept
 * as a rule for that repo, and every later coding task in that repo reads it in its prompt. Pure: no storage here.
 */

export interface RejectionRule { repo: string; text: string; at: number }

/** Most rules kept per repo. The oldest go first, so the prompt stays short. */
export const MAX_RULES_PER_REPO = 20;
/** Longest rule kept. A longer reason is cut. */
export const MAX_RULE_CHARS = 200;

const oneLine = (text: string): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_RULE_CHARS ? `${flat.slice(0, MAX_RULE_CHARS - 1)}…` : flat;
};

/** Adds a rule for a repo. Empty reasons and repeats of the same rule are not kept twice. Returns a new list. */
export function addRejectionRule(rules: readonly RejectionRule[], entry: { repo: string; reason: string; at: number }): RejectionRule[] {
  const { repo, at } = entry;
  const text = oneLine(entry.reason);
  const key = repo.trim();
  if (!text || !key) return [...rules];
  if (rules.some((r) => r.repo === key && r.text === text)) return [...rules];
  const kept = [...rules, { repo: key, text, at }];
  const own = kept.filter((r) => r.repo === key);
  const drop = new Set(own.slice(0, Math.max(0, own.length - MAX_RULES_PER_REPO)));
  return kept.filter((r) => !drop.has(r));
}

/** The rule texts for one repo, oldest first. */
export function rulesForRepo(rules: readonly RejectionRule[], repo: string): string[] {
  return rules.filter((r) => r.repo === repo.trim()).map((r) => r.text);
}

/** The prompt block for a repo's rules. Empty when the repo has no rules yet. */
export function rejectionNotes(texts: readonly string[]): string {
  if (texts.length === 0) return '';
  return ['Rules from changes the person rejected in this repo. Do not repeat these mistakes:', ...texts.map((t) => `- ${t}`)].join('\n');
}
