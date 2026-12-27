/**
 * Travel phrase catalog helpers: situation categories, phrase-of-the-day and per-category offline lists.
 * Uses the existing phrase data without reordering it, because language lessons share those indexes.
 */
import { PHRASE_LANGUAGES, PHRASES_EN, type Phrase, type PhraseLanguage } from './data';

export type PhraseCategoryId = 'emergency' | 'health' | 'communication' | 'water-food' | 'getting-around' | 'stay';

export interface PhraseCategoryMeta {
  id: PhraseCategoryId;
  label: string;
  icon: string;
  description: string;
}

export const PHRASE_CATEGORIES: PhraseCategoryMeta[] = [
  { id: 'emergency', label: 'Emergency', icon: 'alert-triangle', description: 'Call for help or warn of danger' },
  { id: 'health', label: 'Health', icon: 'heart', description: 'Doctor, hospital, medicine and allergies' },
  { id: 'communication', label: 'Communication', icon: 'message-circle', description: 'Ask someone to speak slowly, in English, or say yes and no' },
  { id: 'water-food', label: 'Water and food', icon: 'droplet', description: 'Ask for water and check that it is safe to drink' },
  { id: 'getting-around', label: 'Getting around', icon: 'map-pin', description: 'Find your way, the police, prices or a phone charger' },
  { id: 'stay', label: 'Where to stay', icon: 'home', description: 'Find a place to sleep' },
];

/** Category of each English phrase, in the same order as PHRASES_EN. */
export const PHRASE_CATEGORY_OF: PhraseCategoryId[] = [
  'emergency', 'health', 'emergency', 'health', 'health', 'health', 'health', 'health', 'health', 'getting-around',
  'water-food', 'water-food', 'emergency', 'communication', 'communication', 'communication', 'communication',
  'getting-around', 'stay', 'getting-around', 'emergency', 'emergency', 'emergency', 'communication',
];

export interface PhraseEntry {
  index: number;
  english: string;
  text: string;
  roman?: string;
  category: PhraseCategoryId;
}

const CATEGORY_IDS = new Set<string>(PHRASE_CATEGORIES.map((c) => c.id));

/** Category for a phrase index; unknown or new entries fall back to Emergency so nothing is dropped from the list. */
export function categoryOf(index: number): PhraseCategoryId {
  const found = PHRASE_CATEGORY_OF[index];
  return found && CATEGORY_IDS.has(found) ? found : 'emergency';
}

export function categoryMeta(id: PhraseCategoryId): PhraseCategoryMeta {
  return PHRASE_CATEGORIES.find((c) => c.id === id) ?? PHRASE_CATEGORIES[0];
}

/** Every phrase in a language paired with its English text, pronunciation and category. */
export function phraseEntries(lang: PhraseLanguage): PhraseEntry[] {
  const out: PhraseEntry[] = [];
  lang.phrases.forEach((phrase: Phrase, index: number) => {
    const english = PHRASES_EN[index];
    if (!english || !phrase?.[0]) return;
    out.push({ index, english, text: phrase[0], ...(phrase[1] ? { roman: phrase[1] } : {}), category: categoryOf(index) });
  });
  return out;
}

/** Offline phrase list for one category, or all phrases when category is 'all'. */
export function entriesInCategory(lang: PhraseLanguage, category: PhraseCategoryId | 'all'): PhraseEntry[] {
  const all = phraseEntries(lang);
  return category === 'all' ? all : all.filter((entry) => entry.category === category);
}

function dayStamp(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Deterministic phrase for a language and local day, so it stays the same all day offline. */
export function phraseOfDay(lang: PhraseLanguage, date: Date = new Date()): PhraseEntry {
  const entries = phraseEntries(lang);
  if (!entries.length) return { index: 0, english: '', text: '', category: 'emergency' };
  const seed = `${lang.code}|${dayStamp(date)}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 4294967296;
  return entries[hash % entries.length];
}

/** Stable key for a language and English phrase, used by the optional AI cache. */
export function phraseCacheKey(langCode: string, english: string): string {
  return `${langCode}|${english.trim().replace(/\s+/g, ' ').toLowerCase()}`;
}

/** Languages in the catalog that use a non-Latin script (their cards show a pronunciation line). */
export function usesRomanLine(langCode: string): boolean {
  return /^(ja|zh|ar|hi|ru)/i.test(langCode);
}

export const ALL_PHRASE_LANGUAGE_CODES: string[] = PHRASE_LANGUAGES.map((l) => l.code);
