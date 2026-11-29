/**
 * "Tiny lesson for a moment": the learner describes a situation (lost a passport, ordering at a restaurant, a job interview) and gets a
 * small lesson for exactly that: phrases to say, a few key words, a short exchange, and one or two notes. What the model writes is
 * checked here before anything is shown: enough phrases, really translated (not copied back), short enough for the level, no repeats.
 * Pure, so it is tested without a device.
 */
import { parseJsonLoose, str } from '../study/games/json';
import { needsRomanization } from './coursePrompts';
import type { Item } from './lessons';
import { methodFor, type LevelGuide } from './teaching';

type Msg = { id: string; role: 'system' | 'user'; content: string; timestamp: number };
const msgs = (system: string, user: string): Msg[] => [{ id: 's', role: 'system', content: system, timestamp: 0 }, { id: 'u', role: 'user', content: user, timestamp: 0 }];

export interface Phrase extends Item { /** When to say it, in English. */ when?: string }
export interface Turn { who: string; t: string; en: string; r?: string }
export interface SituationLesson { title: string; situation: string; phrases: Phrase[]; words: Item[]; exchange: Turn[]; tips: string[]; createdAt: number }

/** What the learner typed, cleaned: one line, a sensible length. Returns null when there is nothing to work with. */
export function cleanSituation(text: string): string | null {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 160);
  return t.length >= 3 && /\p{L}/u.test(t) ? t : null;
}

export function situationPrompt(o: { language: string; code: string; level: LevelGuide; situation: string; known: string[] }): Msg[] {
  const roman = needsRomanization(o.code) ? ', "r": pronunciation in Latin letters' : '';
  return msgs(
    `You are a careful ${o.language} teacher helping a learner with one real moment. ${methodFor(o.level, o.language)} Use only common, correct, polite everyday ${o.language}. Never invent words. If you are unsure of a phrase, leave it out.`,
    `The learner's situation: "${o.situation}".\nWrite a tiny lesson in ${o.language} for exactly this situation.\nReply with ONLY JSON: {"title": "short English title", "phrases": [{"en": "what to say, in English", "t": "${o.language}"${roman}, "when": "when you would say it, in English"}], "words": [{"en": "...", "t": "..."${roman}}], "exchange": [{"who": "You", "en": "...", "t": "..."${roman}}, {"who": "Them", "en": "...", "t": "..."${roman}}], "tips": ["one short note about grammar, politeness or culture"]}\nGive 6 phrases (each at most ${Math.round(o.level.maxWords * 1.5)} words), 5 key words, an exchange of 4 turns alternating You and Them, and at most 2 tips.${o.known.length ? `\nThe learner already knows: ${o.known.slice(0, 40).join(', ')}.` : ''}`,
  );
}

const MAX_PHRASES = 8;
const MAX_WORDS = 8;

function items(list: unknown, code: string, maxWords: number): Phrase[] {
  const roman = needsRomanization(code);
  const out: Phrase[] = [];
  for (const x of Array.isArray(list) ? (list as Array<Record<string, unknown>>) : []) {
    const [en, t] = [str(x?.en, 200), str(x?.t, 200)];
    if (!en || !t || en.toLowerCase() === t.toLowerCase() || t.split(/\s+/).length > maxWords) continue;
    if (out.some((y) => y.t.toLowerCase() === t.toLowerCase())) continue;
    const r = roman ? str(x?.r, 200) : '';
    const when = str(x?.when, 160);
    out.push({ en, t, ...(r ? { r } : {}), ...(when ? { when } : {}) });
  }
  return out;
}

/** The lesson the model wrote, checked; null when it is too thin or not translated (the learner is told to try again). */
export function parseSituation(raw: string, o: { level: LevelGuide; code: string; situation: string; now?: number }): SituationLesson | null {
  const d = parseJsonLoose<any>(raw);
  if (!d || typeof d !== 'object') return null;
  const phrases = items(d.phrases, o.code, Math.ceil(o.level.maxWords * 1.5)).slice(0, MAX_PHRASES);
  const words = items(d.words, o.code, 3).filter((w) => !phrases.some((p) => p.t.toLowerCase() === w.t.toLowerCase())).slice(0, MAX_WORDS);
  if (phrases.length < 4 || words.length < 3) return null;
  const roman = needsRomanization(o.code);
  const exchange: Turn[] = (Array.isArray(d.exchange) ? d.exchange : []).flatMap((x: any) => {
    const [t, en, who] = [str(x?.t, 220), str(x?.en, 220), str(x?.who, 20)];
    const r = roman ? str(x?.r, 220) : '';
    return t && en && who && t.toLowerCase() !== en.toLowerCase() ? [{ who, t, en, ...(r ? { r } : {}) }] : [];
  }).slice(0, 8);
  const tips = (Array.isArray(d.tips) ? d.tips : []).map((x: unknown) => str(x, 240)).filter(Boolean).slice(0, 2);
  return { title: str(d.title, 80) || o.situation, situation: o.situation, phrases, words, exchange: exchange.length >= 2 ? exchange : [], tips, createdAt: o.now ?? Date.now() };
}
