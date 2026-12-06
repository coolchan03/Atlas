import { askModel } from '../study/engine';
import type { Verdict } from './examMatch';

/**
 * Judges whether the learner's documents teach an exam topic, by reading the passages most similar in meaning to it. The keyword check
 * in examMatch misses a topic taught in other words; this asks the on-device model one question per topic. Documents never leave the phone.
 */
export type JudgeAsk = (system: string, user: string) => Promise<string>;

/** Passages are cut to this many characters in total, so a topic fits the model's context with room for the answer. */
const PASSAGE_CHARS = 2400;

export function judgePrompt(topic: string, passages: string[]): { system: string; user: string } {
  let room = PASSAGE_CHARS;
  const shown: string[] = [];
  for (const p of passages) {
    if (room <= 0) break;
    const text = p.slice(0, room);
    shown.push(text);
    room -= text.length;
  }
  const numbered = shown.map((p, i) => `[${i + 1}] ${p}`).join('\n\n') || '(none)';
  return {
    system: 'You check whether a textbook teaches a topic. Reply with exactly one word: YES, PARTLY or NO.',
    user: `Topic: ${topic}\n\nPassages from the textbook:\n${numbered}\n\nDoes the textbook teach this topic? YES if the passages explain it, PARTLY if they touch on it only briefly, NO if they do not. Words in other forms or wording count (for example "recognized" for "recognition"). Reply with one word.`,
  };
}

/** Reads the model's one-word answer. Null when the answer is none of the three, so the caller keeps the keyword check. */
export function parseVerdict(answer: string): Verdict | null {
  const word = answer.trim().toUpperCase().match(/\b(YES|PARTLY|NO)\b/);
  if (!word) return null;
  return word[1] === 'YES' ? 'found' : word[1] === 'PARTLY' ? 'thin' : 'missing';
}

/** The verdict for one topic. Null when the model's answer could not be read. */
export async function judgeTopic(topic: string, passages: string[], ask: JudgeAsk = askModel): Promise<Verdict | null> {
  const prompt = judgePrompt(topic, passages);
  return parseVerdict(await ask(prompt.system, prompt.user));
}
