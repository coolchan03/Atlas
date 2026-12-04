/**
 * The words for a trip: each one is a phrase or word a traveller needs, with the emoji that shows it. Pure: the model call is in
 * generate.ts and the games are in game.ts, so this is tested without a device.
 */

export interface VacationWord {
  /** What it means, in English. */
  en: string;
  /** The word or phrase in the language being learned. */
  t: string;
  /** One emoji that shows the word, for the matching game and the picture prompt. */
  emoji: string;
}

export const VACATION_TOPICS = [
  'greetings and being polite',
  'ordering food and drink',
  'asking the way and getting around',
  'shopping, prices and paying',
  'numbers, time and days',
  'checking in at a hotel',
  'emergencies, health and asking for help',
  'yes, no, please and thank you',
];

export function vacationPrompt(language: string, count = 40): { system: string; user: string } {
  return {
    system: 'You write short word lists for travellers. Reply with only a JSON array, no other text.',
    user: `Write ${count} words and short phrases a traveller needs in ${language}, covering: ${VACATION_TOPICS.join('; ')}. `
      + 'Each item is an object with "en" (the English meaning), "t" (the word or phrase in the language being learned, in its usual spelling), and "emoji" (one emoji that shows the meaning). Use common, short items. Reply with only the JSON array.',
  };
}

const PICTOGRAPH = /\p{Extended_Pictographic}/u;

/** Reads the model's JSON array. Items without an English meaning, a target word or a picture are left out; repeats of an English meaning are kept once. */
export function parseVacationWords(raw: string): VacationWord[] {
  const start = raw.indexOf('[');
  const end = raw.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let items: unknown;
  try { items = JSON.parse(raw.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const words: VacationWord[] = [];
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { en, t, emoji } = item as Record<string, unknown>;
    if (typeof en !== 'string' || typeof t !== 'string' || typeof emoji !== 'string') continue;
    const word = { en: en.trim(), t: t.trim(), emoji: emoji.trim() };
    if (!word.en || !word.t || !PICTOGRAPH.test(word.emoji) || seen.has(word.en.toLowerCase())) continue;
    seen.add(word.en.toLowerCase());
    words.push(word);
  }
  return words;
}

/** The form of an answer that is compared: no accents, no capitals, no punctuation, single spaces. Works for Latin, Cyrillic, Greek and CJK text. */
export function answerKey(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Whether a typed answer is the word. Accents, capitals and punctuation do not count. */
export function isRightAnswer(typed: string, word: VacationWord): boolean {
  return answerKey(typed) !== '' && answerKey(typed) === answerKey(word.t);
}
