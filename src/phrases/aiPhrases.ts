/**
 * Optional AI translation for a phrase typed by the person (S2-06). Nothing runs on its own: the screen calls
 * translatePhrase only after the person taps the button. Output is validated before it is shown or cached, failures
 * stay visible, and only validated results are saved in a bounded local cache on this device.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Message } from '../types';
import type { PhraseLanguage } from './data';
import { phraseCacheKey, usesRomanLine } from './catalog';

export const PHRASE_CACHE_KEY = 'atlas-phrase-ai-cache-v1';
export const MAX_PHRASE_CHARS = 160;
export const MAX_CACHE_ENTRIES = 200;

export type Ask = (messages: Message[]) => Promise<string>;

export interface AiPhrase {
  text: string;
  roman?: string;
}

export type PhraseValidation = ({ ok: true } & AiPhrase) | { ok: false; reason: string };

interface CachedPhrase extends AiPhrase {
  lang: string;
  en: string;
  at: number;
}

export type TranslateResult =
  | { ok: true; phrase: AiPhrase & { en: string }; cached: boolean }
  | { ok: false; message: string };

type LangLike = Pick<PhraseLanguage, 'code' | 'name'>;

/** Script test for languages that do not use Latin letters; null for Latin-script languages. */
export function scriptFor(langCode: string): RegExp | null {
  if (/^ja/i.test(langCode)) return /[\u3040-\u30ff\u4e00-\u9fff]/;
  if (/^zh/i.test(langCode)) return /[\u4e00-\u9fff]/;
  if (/^ar/i.test(langCode)) return /[\u0600-\u06ff]/;
  if (/^hi/i.test(langCode)) return /[\u0900-\u097f]/;
  if (/^ru/i.test(langCode)) return /[\u0400-\u04ff]/;
  return null;
}

/** Removes quotes, markdown ticks and a leading label from one reply line. */
export function cleanLine(raw: string): string {
  return raw
    .replace(/^\s*(?:translation|phrase|answer)\s*[:：-]\s*/i, '')
    .replace(/^[\s"'`“”‘’«»]+/, '')
    .replace(/[\s"'`“”‘’«»]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const repeatsEnglish = (text: string, english: string): boolean => {
  const norm = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '');
  return norm(text).length > 0 && norm(text) === norm(english);
};

/** Checks a model reply before it is shown or cached. Rejects empty, too long, English explanations and wrong scripts. */
export function validateGeneratedPhrase(raw: string, lang: LangLike, english: string): PhraseValidation {
  const withoutThought = String(raw ?? '').replace(/<think[\s\S]*?<\/think>/gi, '');
  const lines = withoutThought.replace(/```[a-z]*\n?/gi, '').split(/\r?\n/).map(cleanLine).filter(Boolean);
  if (!lines.length) return { ok: false, reason: 'The model returned an empty answer.' };
  const script = scriptFor(lang.code);
  if (script ? lines.length > 2 : lines.length > 1) {
    return { ok: false, reason: 'The model returned more than one line instead of one phrase.' };
  }
  const text = lines[0];
  if (text.length > MAX_PHRASE_CHARS) return { ok: false, reason: 'The translation is too long.' };
  if (/\p{Cc}/u.test(text) || /<\/?(?:think|channel)\b/i.test(text)) {
    return { ok: false, reason: 'The answer contained text that cannot be shown.' };
  }
  if (/^(?:i cannot|i can't|i am sorry|i'm sorry|as an ai|here is|here's|sorry|sure|translation|thinking|thought|reasoning|note)\b/i.test(text)) {
    return { ok: false, reason: 'The model answered with an explanation instead of a translation.' };
  }
  if (repeatsEnglish(text, english)) return { ok: false, reason: 'The model repeated the English phrase instead of translating it.' };
  if (script && !script.test(text)) return { ok: false, reason: `The answer was not written in ${lang.name}.` };
  if (script && lines[1]) {
    const roman = lines[1];
    if (!/[A-Za-z]/.test(roman) || roman.length > MAX_PHRASE_CHARS) {
      return { ok: false, reason: 'The second line was not a Latin-letter pronunciation.' };
    }
    return { ok: true, text, roman };
  }
  return { ok: true, text };
}

const validCached = (value: unknown, key: string): value is CachedPhrase => {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<CachedPhrase>;
  return typeof v.text === 'string' && v.text.length > 0 && v.text.length <= MAX_PHRASE_CHARS
    && typeof v.en === 'string' && v.en.length > 0 && v.en.length <= MAX_PHRASE_CHARS
    && typeof v.lang === 'string' && key.startsWith(`${v.lang}|`)
    && (v.roman === undefined || (typeof v.roman === 'string' && v.roman.length <= MAX_PHRASE_CHARS))
    && typeof v.at === 'number' && Number.isFinite(v.at);
};

async function readEntries(): Promise<Record<string, CachedPhrase>> {
  try {
    const raw = await AsyncStorage.getItem(PHRASE_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown };
    if (parsed?.version !== 1 || !parsed.entries || typeof parsed.entries !== 'object') return {};
    const clean: Record<string, CachedPhrase> = {};
    for (const [key, value] of Object.entries(parsed.entries as Record<string, unknown>)) {
      if (key.length <= 240 && validCached(value, key)) {
        clean[key] = { lang: value.lang, en: value.en, text: value.text, at: value.at, ...(value.roman ? { roman: value.roman } : {}) };
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function prune(entries: Record<string, CachedPhrase>): Record<string, CachedPhrase> {
  const newest = Object.entries(entries).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_CACHE_ENTRIES);
  return Object.fromEntries(newest);
}

let chain: Promise<void> = Promise.resolve();

async function remember(key: string, entry: CachedPhrase): Promise<void> {
  const task = chain.then(async () => {
    const entries = await readEntries();
    entries[key] = entry;
    await AsyncStorage.setItem(PHRASE_CACHE_KEY, JSON.stringify({ version: 1, entries: prune(entries) }));
  });
  chain = task.catch(() => undefined);
  try { await task; } catch { /* the phrase still shows; only the local cache failed */ }
}

/** Saved AI phrases for one language, newest first. */
export async function listCachedPhrases(langCode: string): Promise<Array<AiPhrase & { english: string; at: number }>> {
  await chain.catch(() => undefined);
  const entries = await readEntries();
  return Object.values(entries)
    .filter((entry) => entry.lang === langCode)
    .sort((a, b) => b.at - a.at)
    .map((entry) => ({ english: entry.en, text: entry.text, at: entry.at, ...(entry.roman ? { roman: entry.roman } : {}) }));
}

/** Clears saved AI phrases (all languages, or one) and leaves no pending writes. */
export async function clearCachedPhrases(langCode?: string): Promise<void> {
  await chain.catch(() => undefined);
  if (!langCode) {
    chain = Promise.resolve();
    try { await AsyncStorage.removeItem(PHRASE_CACHE_KEY); } catch { /* nothing to clear */ }
    return;
  }
  const task = chain.then(async () => {
    const entries = await readEntries();
    for (const key of Object.keys(entries)) if (entries[key].lang === langCode) delete entries[key];
    await AsyncStorage.setItem(PHRASE_CACHE_KEY, JSON.stringify({ version: 1, entries }));
  });
  chain = task.catch(() => undefined);
  try { await task; } catch { /* cache stays as it was */ }
}

const defaultAsk: Ask = async (messages) => {
  const { ensureTextModel } = require('../atlasTools/models') as typeof import('../atlasTools/models');
  const { completeSmallTask } = require('../services/engines') as typeof import('../services/engines');
  await ensureTextModel(null);
  return completeSmallTask(messages, 'The model is busy with another answer. Try again in a moment.');
};

const message = (role: Message['role'], content: string): Message => ({ id: role, content, role, timestamp: 0 });

/** Optional one-tap translation. Only call after the person asks for it. Valid results are cached on this device. */
export async function translatePhrase(english: string, lang: LangLike, options: { ask?: Ask; now?: number } = {}): Promise<TranslateResult> {
  const wanted = english.trim().replace(/\s+/g, ' ');
  if (!wanted) return { ok: false, message: 'Type a phrase first.' };
  if (wanted.length > MAX_PHRASE_CHARS) return { ok: false, message: `Keep the phrase under ${MAX_PHRASE_CHARS} characters.` };
  const key = phraseCacheKey(lang.code, wanted);
  await chain.catch(() => undefined);
  const cachedEntries = await readEntries();
  const hit = cachedEntries[key];
  if (hit) return { ok: true, cached: true, phrase: { en: wanted, text: hit.text, ...(hit.roman ? { roman: hit.roman } : {}) } };
  const romanAsk = usesRomanLine(lang.code) ? ', then on a new line its pronunciation in Latin letters' : '';
  const messages = [
    message('system', `You translate one short phrase from English into ${lang.name}. Reply with ONLY the translation${romanAsk}. No explanations, no notes, no quotes.`),
    message('user', wanted),
  ];
  let reply: string;
  try {
    reply = await (options.ask ?? defaultAsk)(messages);
  } catch (error) {
    const { whatToTry } = require('../utils/whatToTry') as typeof import('../utils/whatToTry');
    return { ok: false, message: `Could not translate. ${whatToTry(error).replace(/\s+/g, ' ')}` };
  }
  const checked = validateGeneratedPhrase(reply, lang, wanted);
  if (!checked.ok) return { ok: false, message: `The AI answer was not usable. ${checked.reason} Try again or use one of the offline phrases.` };
  const phrase: AiPhrase & { en: string } = { en: wanted, text: checked.text, ...(checked.roman ? { roman: checked.roman } : {}) };
  await remember(key, { lang: lang.code, en: wanted, text: checked.text, at: options.now ?? Date.now(), ...(checked.roman ? { roman: checked.roman } : {}) });
  return { ok: true, cached: false, phrase };
}
