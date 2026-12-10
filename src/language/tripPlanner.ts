import { rng } from './lessons';
import { BANK, ENGLISH, phrasesNativeChecked, type PhraseKey } from './tripPhrases';

/**
 * Trip planner, rules only (no model call). From where, when, and how the person travels, it
 * picks a tailored set of phrases: basics and numbers always, then the travel mode, then the
 * season of the trip. Concerns and questions are kept as notes on the trip, not parsed.
 */

export type TravelMode = 'train' | 'plane' | 'car';
export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export const TRAVEL_MODES: { id: TravelMode; label: string }[] = [
  { id: 'train', label: 'Train' }, { id: 'plane', label: 'Plane' }, { id: 'car', label: 'Car' },
];

export interface TripInput {
  city: string;
  country: string;
  mode: TravelMode;
  /** Start date as YYYY-MM-DD. */
  startDate: string;
  concerns: string;
}

export interface PhraseItem { key: PhraseKey; en: string; text: string; hint: string }
export interface PlanSection { title: string; items: PhraseItem[] }
/** `phrasesChecked` is false until a native speaker has checked this language's phrases. */
export interface TripPlan { language: string; season: Season; sections: PlanSection[]; phrasesChecked: boolean }
export type PlanResult = { ok: true; plan: TripPlan } | { ok: false; error: string };

/** Countries we have a phrase bank for, mapped to the phrase-card language code. */
const COUNTRY_LANGUAGE: Record<string, string> = {
  germany: 'de-DE', deutschland: 'de-DE', austria: 'de-DE',
  spain: 'es-ES', mexico: 'es-ES', argentina: 'es-ES', colombia: 'es-ES', chile: 'es-ES', peru: 'es-ES',
  france: 'fr-FR',
  japan: 'ja-JP',
};

const CORE: PhraseKey[] = ['hello', 'goodbye', 'thanks', 'bathroom', 'howMuch', 'check', 'help'];
const NUMBERS: PhraseKey[] = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'n10'];
const MODE_KEYS: Record<TravelMode, PhraseKey[]> = {
  train: ['trainLeaves', 'trainArrives', 'station', 'ticket', 'platform'],
  plane: ['airport', 'gate'],
  car: ['park'],
};
const SEASON_KEYS: Record<Season, PhraseKey[]> = {
  winter: ['cold', 'snow', 'coat', 'xmas', 'xmasMarket'],
  summer: ['hot', 'water'],
  spring: [],
  autumn: [],
};
const SEASON_TITLE: Record<Season, string> = {
  winter: 'Winter weather and the holidays', summer: 'Hot weather', spring: 'Spring', autumn: 'Autumn',
};

/** The language to learn for a country name, or null when there is no phrase bank for it yet. */
export function languageForCountry(country: string): string | null {
  return COUNTRY_LANGUAGE[country.trim().toLowerCase()] ?? null;
}

/** Winter is December to February, whatever the hemisphere (a rough first draft). */
export function seasonFor(startDate: string): Season | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate.trim());
  if (!m) return null;
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  if (month === 12 || month <= 2) return 'winter';
  if (month <= 5) return 'spring';
  if (month <= 8) return 'summer';
  return 'autumn';
}

/** A date `days` after `now`, as YYYY-MM-DD in local time. */
export function isoDateAfter(days: number, now: Date = new Date()): string {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const itemsFor =(language: string, keys: PhraseKey[]): PhraseItem[] => {
  const bank = BANK[language] ?? {};
  return keys.flatMap((key) => {
    const row = bank[key];
    return row ? [{ key, en: ENGLISH[key], text: row[0], hint: row[1] }] : [];
  });
};

/** Build the phrase set for one trip. Sections with no phrases are dropped. */
export function planTrip(input: TripInput): PlanResult {
  const language = languageForCountry(input.country);
  if (!language) return { ok: false, error: `No phrases yet for ${input.country.trim() || 'that country'}. Try Germany, Spain, France or Japan.` };
  const season = seasonFor(input.startDate);
  if (!season) return { ok: false, error: 'Use the start date as YYYY-MM-DD.' };
  const sections: PlanSection[] = [
    { title: 'Basics', items: itemsFor(language, CORE) },
    { title: 'Numbers 1 to 10', items: itemsFor(language, NUMBERS) },
    { title: `Getting there by ${input.mode}`, items: itemsFor(language, MODE_KEYS[input.mode]) },
    { title: SEASON_TITLE[season], items: itemsFor(language, SEASON_KEYS[season]) },
  ].filter((s) => s.items.length > 0);
  return { ok: true, plan: { language, season, sections, phrasesChecked: phrasesNativeChecked(language) } };
}

const shuffle = <T,>(list: T[], r: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

export interface QuizQuestion { prompt: string; answer: string; options: string[] }

/** One four-option question per planned phrase, in shuffled order. Seeded, so tests can fix it. */
export function buildTripQuiz(items: PhraseItem[], seed = Date.now()): QuizQuestion[] {
  const r = rng(seed);
  return shuffle(items, r).map((item) => {
    const wrong = shuffle(items.filter((o) => o.text !== item.text), r).slice(0, 3).map((o) => o.text);
    return { prompt: item.en, answer: item.text, options: shuffle([item.text, ...wrong], r) };
  });
}
