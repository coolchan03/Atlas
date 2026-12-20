/**
 * Sizes a coding request so the Coder knows how much process it needs. Small jobs are done directly; medium jobs get a review
 * pass; large and extra large jobs are planned, built step by step, debugged and improved (code and UI/UX).
 * Pure and rule-based, so a weak local model gets the same sizing as a strong one.
 */
export type TaskSize = 'small' | 'medium' | 'large' | 'xlarge';

export interface TaskSizeInfo { size: TaskSize; score: number; reasons: string[] }

const EXPLICIT_XLARGE = /\b(extra[- ]?large|xl|huge|massive)\b/i;
const EXPLICIT_LARGE = /\b(large|big) (project|app|application|job|task|build)\b/i;
const EXPLICIT_SMALL = /\b(small|tiny|quick|simple) (change|fix|tweak|edit|task|update|website|site|page|app|demo)\b/i;
const XLARGE_SIGNALS = /\b(entire|complete|full[- ]?(stack|app|application|platform|system|game|store|product|saas)|from scratch|production[- ]ready|multi[- ]?(player|user|tenant)|e[- ]?commerce|marketplace|social network|monorepo|many pages|dozens of|whole (app|site|website|project|system))\b/gi;
const LARGE_SIGNALS = /\b(website|web ?site|web ?app|application|app|game|dashboard|api|backend|frontend|database|login|auth\w*|platform|portal|store|blog|admin panel|cms|checkout|payments?|chat app|newsletter|booking|tracker|inventory|calendar app)\b/gi;
const MULTI_PART = /\b(several|multiple|many) (pages|files|screens|routes|views|components)\b/gi;
const MEDIUM_SIGNALS = /\b(feature|component|screen|page|module|endpoint|class|script|refactor|migrate|integration|form|table|chart|import|export|test suite|function|route|style|layout|parser|command)\b/gi;
const SMALL_SIGNALS = /\b(test|demo|example|sample|toy|practice|hello world|single[- ]page|one[- ]page|prototype|mockup)\b/gi;
const SMALL_VERB = /^(rename|fix|change|update|tweak|remove|delete|replace|correct|adjust|add a (?:small|simple|single|one))\b/i;

const uniqueMatches = (text: string, pattern: RegExp): string[] => {
  const found = text.match(pattern) ?? [];
  return [...new Set(found.map((x) => x.toLowerCase()))];
};

/** How big the job is, with a short reason for each point that moved the score. */
export function classifyTaskSize(task: string): TaskSizeInfo {
  const t = task.trim();
  const reasons: string[] = [];
  let score = 0;
  if (EXPLICIT_XLARGE.test(t)) { score += 6; reasons.push('says extra large'); }
  else if (EXPLICIT_LARGE.test(t)) { score += 4; reasons.push('says large'); }
  if (EXPLICIT_SMALL.test(t)) { score -= 3; reasons.push('says small'); }
  if (t.length <= 100 && SMALL_VERB.test(t)) { score -= 1; reasons.push('short change verb'); }
  const xl = uniqueMatches(t, XLARGE_SIGNALS);
  if (xl.length) { score += Math.min(2, xl.length) * 3; reasons.push(`wide scope: ${xl.slice(0, 2).join(', ')}`); }
  // One word such as "website" or "app" is one part, not a big job. Several parts and wide scope make a job big.
  const large = uniqueMatches(t, LARGE_SIGNALS);
  if (large.length) { score += Math.min(2, large.length); reasons.push(`large parts: ${large.slice(0, 2).join(', ')}`); }
  const multi = uniqueMatches(t, MULTI_PART);
  if (multi.length) { score += Math.min(2, multi.length) * 2; reasons.push(`several parts: ${multi.slice(0, 2).join(', ')}`); }
  const medium = uniqueMatches(t, MEDIUM_SIGNALS);
  if (medium.length) { score += 1; reasons.push(`parts: ${medium.slice(0, 2).join(', ')}`); }
  const small = uniqueMatches(t, SMALL_SIGNALS);
  if (small.length) { score -= Math.min(2, small.length); reasons.push(`small scope: ${small.slice(0, 2).join(', ')}`); }
  if (t.length > 900) { score += 3; reasons.push('very long request'); }
  else if (t.length > 400) { score += 3; reasons.push('long request'); }
  else if (t.length > 150) { score += 1; reasons.push('detailed request'); }
  const items = t.split('\n').filter((line) => /^\s*(?:[-*\u2022]|\d+[.)])\s+/.test(line)).length;
  if (items >= 5) { score += 2; reasons.push(`${items} listed parts`); }
  else if (items >= 3) { score += 1; reasons.push(`${items} listed parts`); }
  const size: TaskSize = score >= 6 ? 'xlarge' : score >= 3 ? 'large' : score >= 1 ? 'medium' : 'small';
  return { size, score, reasons };
}

/** Size names in plain words for a chat line. */
export const SIZE_LABEL: Record<TaskSize, string> = {
  small: 'small', medium: 'medium', large: 'large', xlarge: 'extra large',
};

/** What each size does. Shown to the model and posted in the chat. */
export const SIZE_PLAN: Record<TaskSize, string> = {
  small: 'Do it directly.',
  medium: 'Build it, then run one review-and-fix pass.',
  large: 'Plan, build every step, debug it, then improve code and UI/UX.',
  xlarge: 'Plan, build every step, debug in rounds, then improve code and UI/UX in rounds.',
};
