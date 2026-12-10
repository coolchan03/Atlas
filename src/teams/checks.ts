import type { CheckHit, TeamCheck } from './types';

/** Sentences (or lines) of a text, used as the passage a finding names. */
export function splitPassages(text: string): string[] {
  return text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Runs one check on a draft. Checks are plain string logic: no model is involved. */
export function runCheck(check: TeamCheck, draft: string, documents: string[] = []): CheckHit[] {
  const lower = draft.toLowerCase();
  switch (check.kind) {
    case 'outline':
      return check.items
        .map((item) => item.trim())
        .filter((item) => item && !lower.includes(item.toLowerCase()))
        .map((item) => ({ checkId: check.id, key: `${check.id}:${item}`, passage: item, issue: `Outline point "${item}" is not covered.` }));
    case 'banned':
      return check.words.flatMap((word) => {
        const w = word.trim();
        if (!w) return [];
        const re = new RegExp(`\\b${escapeRegExp(w)}\\b`, 'i');
        return splitPassages(draft)
          .filter((s) => re.test(s))
          .map((s) => ({ checkId: check.id, key: `${check.id}:${s}`, passage: s, issue: `"${w}" is on the banned list.` }));
      });
    case 'phrase': {
      const p = check.phrase.trim();
      if (!p) return [];
      return splitPassages(draft)
        .filter((s) => s.toLowerCase().includes(p.toLowerCase()))
        .map((s) => ({ checkId: check.id, key: `${check.id}:${s}`, passage: s, issue: `The phrase "${p}" must not appear.` }));
    }
    case 'documents': {
      const have = documents.map((d) => d.toLowerCase());
      return check.required
        .map((name) => name.trim())
        .filter((name) => name && !have.some((d) => d.includes(name.toLowerCase())))
        .map((name) => ({ checkId: check.id, key: `${check.id}:${name}`, passage: name, issue: `Required document "${name}" is not in the project.` }));
    }
  }
}

/** Every check's hits on the draft, in the order the checks are listed. */
export function runChecks(checks: TeamCheck[], draft: string, documents: string[] = []): CheckHit[] {
  return checks.flatMap((c) => runCheck(c, draft, documents));
}
