/**
 * Which experts' lessons a chat uses. Each subject (Taxes, Law, Psychology...) learns on its own, so a chat is given
 * only the lessons of the subject it is about, picked by how much the turn shares with the expert's name and topic.
 * Every lesson line is also checked against the turn: a tax fact saved under General does not go into a pasta recipe
 * or a coding job. Pure, so it is tested without a device.
 */
const MIN_SCORE = 2;

export interface ExpertView { id: string; name: string; topic: string; lessons: string }

const STOP = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'you', 'your', 'how', 'what', 'when', 'about', 'into', 'from', 'are', 'can', 'will', 'does', 'have', 'has', 'not']);
/** Words too common to show what a lesson is about: they must not pull a lesson into an unrelated turn. */
const GENERIC = new Set([
  'always', 'use', 'uses', 'used', 'using', 'short', 'answer', 'answers', 'reply', 'replies', 'check', 'checks',
  'follow', 'follows', 'following', 'keep', 'keeps', 'write', 'writes', 'read', 'reads', 'make', 'makes', 'give', 'gives', 'say',
  'says', 'tell', 'tells', 'need', 'needs', 'want', 'wants', 'like', 'likes', 'know', 'knows', 'think', 'thinks', 'look', 'looks',
  'ask', 'asks', 'help', 'helps', 'good', 'best', 'right', 'wrong', 'more', 'less', 'most', 'very', 'just', 'also', 'only', 'one',
  'two', 'three', 'all', 'any', 'some', 'each', 'every', 'they', 'them', 'their', 'there', 'here', 'its', 'was', 'were', 'been',
  'being', 'should', 'would', 'could', 'must', 'never', 'may', 'might', 'shall', 'please', 'thanks', 'thank', 'before', 'after',
  'first', 'then', 'than', 'but', 'if', 'so', 'because', 'while', 'where', 'which', 'who', 'why', 'out', 'off', 'over', 'under',
  'up', 'down', 'on', 'at', 'by', 'as', 'or', 'an', 'to', 'of', 'in', 'is', 'be', 'do', 'did', 'it',
]);

const isMeaningful = (w: string): boolean => w.length > 2 && !STOP.has(w) && !GENERIC.has(w);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(isMeaningful);
const stem = (w: string) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
const stems = (s: string): Set<string> => new Set(words(s).map(stem));

/** Shared words between the message and an expert's name (counting triple) and topic. */
export function expertRelevance(message: string, e: ExpertView): number {
  const have = stems(message);
  const name = stems(e.name);
  const topic = stems(e.topic);
  let nameHits = 0;
  let topicHits = 0;
  for (const w of have) {
    if (name.has(w)) nameHits++;
    if (topic.has(w)) topicHits++;
  }
  // Naming the subject is a clear match. Topic words alone must agree on at least three, so an ordinary word in a
  // topic (a website, a layout) cannot pull in a subject's lessons.
  if (nameHits === 0 && topicHits < 3) return 0;
  return nameHits * 3 + topicHits;
}

/** The expert whose subject the message is about, or undefined when none of them matches well enough. */
export function bestExpert(message: string, experts: ExpertView[]): ExpertView | undefined {
  const best = experts
    .filter((e) => e.lessons.trim())
    .map((e) => ({ e, score: expertRelevance(message, e) }))
    .sort((a, b) => b.score - a.score)[0];
  return best && best.score >= MIN_SCORE ? best.e : undefined;
}

export const GENERAL_CHARS = 600;
export const EXPERT_CHARS = 1400;
/** Ordinary agents use the same bounded prompt budget as a named expert. */
export const AGENT_LESSONS_CHARS = EXPERT_CHARS;

/**
 * Only the lesson lines that share a meaningful word with `text`, newest lines kept when over `maxChars`.
 * A line that does not match is left out, so an unrelated fact cannot enter the prompt.
 */
export function relevantLessons(lessons: string, text: string, maxChars: number): string {
  const have = stems(text);
  if (!have.size) return '';
  const picked: string[] = [];
  for (const raw of lessons.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const lineWords = stems(line);
    let hit = false;
    for (const w of lineWords) if (have.has(w)) { hit = true; break; }
    if (hit) picked.push(line);
  }
  if (!picked.length) return '';
  while (picked.length > 1 && picked.join('\n').length > maxChars) picked.shift();
  const joined = picked.join('\n');
  return joined.length > maxChars ? joined.slice(-maxChars) : joined;
}

export interface ExpertPick { best?: ExpertView; note: string }

/**
 * The prompt note and what was really used: the relevant General lesson lines, plus the matching expert's relevant
 * lines when the turn (message and optional context) is about its subject. `context` is extra turn text such as
 * attached file names or project notes.
 */
export function expertsPick(...args: [message: string, general: string, experts: ExpertView[], context?: string]): ExpertPick {
  const [message, general, experts, context = ''] = args;
  const haystack = `${message}\n${context}`;
  const parts: string[] = [];
  const g = relevantLessons(general.trim(), haystack, GENERAL_CHARS);
  if (g) parts.push(`Lessons learned from practice (follow these):\n${g}`);
  const best = bestExpert(haystack, experts);
  if (best) {
    const domain = `${best.name}\n${best.topic}`;
    const lines = relevantLessons(best.lessons, `${haystack}\n${domain}`, EXPERT_CHARS);
    if (lines) parts.push(`You are acting as an expert in ${best.name}. What you learned about it (follow these):\n${lines}`);
  }
  const used = best && parts.some((p) => p.includes(`expert in ${best.name}`)) ? best : undefined;
  return { best: used, note: parts.length ? `\n\n${parts.join('\n\n')}` : '' };
}

/** The prompt note: the relevant general lessons, plus the best-matching expert's relevant lessons. */
export function expertsNote(...args: [message: string, general: string, experts: ExpertView[], context?: string]): string {
  return expertsPick(...args).note;
}
