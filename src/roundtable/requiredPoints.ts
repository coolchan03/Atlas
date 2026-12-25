/**
 * Required debate points: a side must say a given point word for word or very close. The engine adds the
 * unused points to that side's prompt, checks the reply, asks again when a point is missing, and records
 * honestly when a point is still not met. Pure helpers so the matching rules are tested without a model.
 */
export interface RequiredPoint {
  id: string;
  /** The role id that must say this point, for example 'pro' or 'con'. */
  side: string;
  text: string;
}

export interface RequiredPointStatus extends RequiredPoint {
  said: boolean;
}

export interface TurnLike {
  role: string;
  text: string;
  hidden?: boolean;
}

export const MAX_REQUIRED_POINTS = 10;
export const MAX_REQUIRED_POINT_CHARS = 400;
/** A reply counts as "very similar" when the token sequence is at least this close to the required words. */
export const REQUIRED_MATCH_RATIO = 0.75;
export const MAX_REQUIRED_RETRIES = 2;

const STOPWORDS = new Set(['a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'its', 'this', 'that', 'so', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'as', 'at', 'by']);
const NEGATIONS = new Set(['not', 'no', 'never', 'cannot', 'none', 'without', 'neither', 'nor']);

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bcan't\b/g, 'cannot'],
  [/\bwon't\b/g, 'will not'],
  [/\bshan't\b/g, 'shall not'],
  [/\bain't\b/g, 'is not'],
  [/\b(\w+)n't\b/g, '$1 not'],
  [/\b(\w+)'re\b/g, '$1 are'],
  [/\b(\w+)'ve\b/g, '$1 have'],
  [/\b(\w+)'ll\b/g, '$1 will'],
  [/\b(\w+)'d\b/g, '$1 would'],
  [/\b(it|that|there|what|who|he|she|here)'s\b/g, '$1 is'],
  [/\blet's\b/g, 'let us'],
];

/** Lowercase words with punctuation removed and common contractions expanded. Pure. */
export function normalizePointTokens(text: string): string[] {
  let clean = String(text ?? '').toLowerCase().replace(/[‘’`]/g, "'").replace(/[‐‑‒–—_/]/g, ' ');
  for (const [pattern, replacement] of CONTRACTIONS) clean = clean.replace(pattern, replacement);
  return clean.match(/[a-z0-9]+/g) ?? [];
}

function levenshtein(a: readonly string[], b: readonly string[]): number {
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = new Array<number>(b.length + 1);
    current[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

/** Token-level similarity between two word lists, from 0 to 1. Pure. */
export function tokenSequenceSimilarity(required: readonly string[], candidate: readonly string[]): number {
  const longest = Math.max(required.length, candidate.length);
  if (!longest) return 1;
  return 1 - levenshtein(required, candidate) / longest;
}

const hasNegation = (tokens: readonly string[]): boolean => tokens.some((token) => NEGATIONS.has(token));

/** Share of the required content words that appear in the reply, ignoring word order. Pure. */
export function contentWordCoverage(required: readonly string[], reply: readonly string[]): number {
  const wanted = required.filter((token) => !STOPWORDS.has(token));
  if (!wanted.length) return required.length ? 1 : 0;
  const pool = new Map<string, number>();
  for (const token of reply) pool.set(token, (pool.get(token) ?? 0) + 1);
  let matched = 0;
  for (const token of wanted) {
    const count = pool.get(token) ?? 0;
    if (count > 0) { matched += 1; pool.set(token, count - 1); }
  }
  return matched / wanted.length;
}

/** Longest run of consecutive words shared by both token lists, in order. Pure. */
export function longestSharedRun(required: readonly string[], reply: readonly string[]): number {
  let best = 0;
  const previous = new Array<number>(reply.length + 1).fill(0);
  for (let i = 1; i <= required.length; i += 1) {
    let diagonal = 0;
    for (let j = 1; j <= reply.length; j += 1) {
      const saved = previous[j];
      previous[j] = required[i - 1] === reply[j - 1] ? diagonal + 1 : 0;
      if (previous[j] > best) best = previous[j];
      diagonal = saved;
    }
  }
  return best;
}

/**
 * Best similarity of the required point against any nearby-length word window in the reply.
 * Exact word-for-word matches return 1. Short points (four words or fewer) need an exact token sequence.
 * A window that adds or removes a negation is skipped so "not" cannot flip the meaning of a point silently.
 */
export function bestPointSimilarity(pointText: string, replyText: string): number {
  const required = normalizePointTokens(pointText);
  const reply = normalizePointTokens(replyText);
  if (!required.length) return 1;
  if (!reply.length) return 0;
  if (reply.join(' ').includes(required.join(' '))) return 1;
  if (required.length <= 4) return 0;
  const requiredNegated = hasNegation(required);
  const spread = 3;
  let best = 0;
  const shortest = Math.max(1, required.length - spread);
  const longest = Math.min(reply.length, required.length + spread);
  for (let size = shortest; size <= longest; size += 1) {
    for (let start = 0; start + size <= reply.length; start += 1) {
      const window = reply.slice(start, start + size);
      if (hasNegation(window) !== requiredNegated) continue;
      const score = tokenSequenceSimilarity(required, window);
      if (score > best) best = score;
      if (best === 1) return 1;
    }
  }
  return best;
}

/**
 * True when the reply says the point word for word or very similar. A longer point also passes when the reply
 * keeps at least 85% of its content words, shares a run of three or more words in order, and keeps negation the same.
 */
export function pointSaid(pointText: string, replyText: string): boolean {
  const required = normalizePointTokens(pointText);
  const reply = normalizePointTokens(replyText);
  if (!required.length) return true;
  if (bestPointSimilarity(pointText, replyText) >= REQUIRED_MATCH_RATIO) return true;
  if (required.length < 6 || !reply.length) return false;
  if (hasNegation(required) !== hasNegation(reply)) return false;
  return contentWordCoverage(required, reply) >= 0.85 && longestSharedRun(required, reply) >= 3;
}

/** Removes invalid, empty and repeated points and limits the list. Pure. */
export function cleanRequiredPoints(input: unknown, allowedSides: readonly string[]): RequiredPoint[] {
  if (!Array.isArray(input)) return [];
  const sides = new Set(allowedSides);
  const seen = new Set<string>();
  const out: RequiredPoint[] = [];
  for (let index = 0; index < input.length && out.length < MAX_REQUIRED_POINTS; index += 1) {
    const raw = input[index] as Partial<RequiredPoint> | null | undefined;
    const side = typeof raw?.side === 'string' ? raw.side.trim() : '';
    const text = typeof raw?.text === 'string' ? raw.text.replace(/\s+/g, ' ').trim().slice(0, MAX_REQUIRED_POINT_CHARS) : '';
    if (!sides.has(side) || normalizePointTokens(text).length === 0) continue;
    const key = `${side}:${normalizePointTokens(text).join(' ')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const id = typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `rp-${out.length + 1}`;
    out.push({ id, side, text });
  }
  return out;
}

/** Whether each required point has been said by its side in the visible turns. Pure. */
export function requiredPointStatus(points: readonly RequiredPoint[], turns: readonly TurnLike[]): RequiredPointStatus[] {
  return points.map((point) => ({
    ...point,
    said: turns.some((turn) => !turn.hidden && turn.role === point.side && pointSaid(point.text, turn.text)),
  }));
}

/** Required points for one side that have not been said yet. Pure. */
export function pendingRequiredPoints(points: readonly RequiredPoint[], side: string, turns: readonly TurnLike[]): RequiredPoint[] {
  const status = requiredPointStatus(points.filter((point) => point.side === side), turns);
  return status.filter((item) => !item.said).map(({ said: _said, ...point }) => point);
}

/** Prompt block that lists the points a side must make. Pure. */
export function requiredPointsPrompt(points: readonly RequiredPoint[]): string {
  if (!points.length) return '';
  const lines = points.map((point, index) => `${index + 1}. "${point.text}"`);
  return [
    'REQUIRED POINTS FOR YOUR SIDE (you must include each one in a reply, word for word or very close; do not paraphrase the meaning away):',
    ...lines,
    'Copy the words of each point into a natural sentence of your reply. If the topic is a yes/no motion, treat Pro as yes and Con as no.',
  ].join('\n');
}

/** Correction prompt used when a reply missed a required point. Pure. */
export function requiredPointCorrection(points: readonly RequiredPoint[]): string {
  if (!points.length) return '';
  const quoted = points.map((point) => `"${point.text}"`).join('; ');
  const noun = points.length === 1 ? 'this required point' : 'these required points';
  return `Your reply did not include ${noun}: ${quoted}. Write your turn again and include ${points.length === 1 ? 'it' : 'them'} word for word or very close. Do not change the meaning or add a negation.`;
}

/** The authoritative required-point check given to the judge and shown for transparency. Pure. */
export function requiredPointsCheckText(points: readonly RequiredPoint[], turns: readonly TurnLike[], roleName: (id: string) => string): string {
  if (!points.length) return '';
  const lines = requiredPointStatus(points, turns).map((item) => `- ${roleName(item.side)}: ${item.said ? 'SAID' : 'NOT SAID'} — "${item.text}"`);
  return ['REQUIRED-POINT CHECK (made by the engine from the transcript; this check is authoritative):', ...lines].join('\n');
}
