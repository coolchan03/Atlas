/**
 * "Word Cam": a photo of what is around the learner becomes a few words in the language, each with a short sentence. A model that can see
 * pictures names what it sees; code does the rest: only words that are really translated are kept, repeats are dropped, a sentence is kept
 * only if it actually contains its word, and the list is cut to a few so it can be learned. The screen says the AI can be wrong about a picture.
 * Pure, so it is tested without a device.
 */
import { parseJsonLoose, str } from '../study/games/json';
import { needsRomanization } from './coursePrompts';
import { methodFor, type LevelGuide } from './teaching';

export interface Sentence { t: string; en: string; r?: string }
export interface Found { en: string; t: string; r?: string; sentence?: Sentence }

export function wordCamPrompt(o: { language: string; code: string; level: LevelGuide }): string {
  const roman = needsRomanization(o.code) ? ', "r": pronunciation in Latin letters' : '';
  return `Look at this picture. ${methodFor(o.level, o.language)} Name up to 6 clearly visible objects (not people's faces) in ${o.language}. Only name what you can really see.\nReply with ONLY JSON: {"items": [{"en": "the object in English", "t": "the ${o.language} word with its article if the language has one"${roman}, "sentence": {"t": "one short sentence in ${o.language} using that word, at most ${o.level.maxWords} words", "en": "English"${roman}}}]}`;
}

const MAX_FOUND = 6;
const has = (sentence: string, word: string): boolean => sentence.toLowerCase().includes(word.toLowerCase().replace(/^(el|la|los|las|un|una|le|les|l'|der|die|das|il|lo|gli|o|a)\s+/i, ''));

/** The words the model found, checked; an empty list when none is usable. */
export function parseWordCam(raw: string, code: string): Found[] {
  const d = parseJsonLoose<any>(raw);
  const list: any[] = Array.isArray(d?.items) ? d.items : Array.isArray(d) ? d : [];
  const roman = needsRomanization(code);
  const out: Found[] = [];
  for (const x of list) {
    const [en, t] = [str(x?.en, 60), str(x?.t, 80)];
    if (!en || !t || en.toLowerCase() === t.toLowerCase() || out.some((y) => y.t.toLowerCase() === t.toLowerCase() || y.en.toLowerCase() === en.toLowerCase())) continue;
    const [st, sen] = [str(x?.sentence?.t, 200), str(x?.sentence?.en, 200)];
    const sr = roman ? str(x?.sentence?.r, 200) : '';
    const r = roman ? str(x?.r, 80) : '';
    out.push({ en, t, ...(r ? { r } : {}), ...(st && sen && has(st, t) ? { sentence: { t: st, en: sen, ...(sr ? { r: sr } : {}) } } : {}) });
    if (out.length >= MAX_FOUND) break;
  }
  return out;
}
