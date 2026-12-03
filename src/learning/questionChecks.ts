/**
 * Deterministic checks on a proposed study question. They run before the judge's verdict is read, and the judge
 * cannot override them: a question that fails here is blocked and is not sent to appeal.
 */
export interface QuestionCheck { ok: boolean; reason?: string }

const MIN_LENGTH = 12;
const MAX_LENGTH = 300;
const SIMILAR = 0.75;
const STOP = new Set(['what', 'when', 'where', 'which', 'with', 'that', 'this', 'from', 'have', 'does', 'should', 'your', 'about', 'into', 'their', 'there', 'them', 'they', 'will', 'would', 'could', 'make']);

export const normalize = (text: string): string => text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (text: string): string[] => normalize(text).split(' ').filter((w) => w.length >= 4 && !STOP.has(w));

/** Jaccard similarity of the content words of two questions. */
export function similarity(a: string, b: string): number {
  const wa = new Set(words(a)), wb = new Set(words(b));
  if (!wa.size || !wb.size) return 0;
  let common = 0;
  for (const w of wa) if (wb.has(w)) common += 1;
  return common / (wa.size + wb.size - common);
}

/** Refuses a question that is too short or too long, repeats an answered question, or shares no content word with the topic. */
export function checkQuestion(question: string, topic: string, answered: readonly string[]): QuestionCheck {
  const q = question.trim();
  if (q.length < MIN_LENGTH) return { ok: false, reason: 'The question is too short to study.' };
  if (q.length > MAX_LENGTH) return { ok: false, reason: `The question is longer than ${MAX_LENGTH} characters.` };
  if (answered.some((a) => normalize(a) === normalize(q) || similarity(a, q) >= SIMILAR)) return { ok: false, reason: 'The question repeats one already answered.' };
  const topicWords = new Set(words(topic));
  if (topicWords.size && !words(q).some((w) => topicWords.has(w))) return { ok: false, reason: 'The question does not mention the topic.' };
  return { ok: true };
}
