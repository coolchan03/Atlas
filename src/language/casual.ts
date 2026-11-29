/**
 * "Casual talk": a short, natural conversation between two friends in the language, the way people really speak, with a note on each
 * informal or slang expression. Slang is the part a small model is most likely to get wrong, so code checks what it can: every expression
 * listed must really appear in the conversation (the lines it is in are recorded), every one needs a meaning, and a list with fewer than
 * two real entries is thrown away. The screen also says plainly that it is AI-made and worth checking with a native speaker.
 * Pure, so it is tested without a device.
 */
import { parseJsonLoose, str } from '../study/games/json';
import { needsRomanization } from './coursePrompts';
import { methodFor, type LevelGuide } from './teaching';

type Msg = { id: string; role: 'system' | 'user'; content: string; timestamp: number };
const msgs = (system: string, user: string): Msg[] => [{ id: 's', role: 'system', content: system, timestamp: 0 }, { id: 'u', role: 'user', content: user, timestamp: 0 }];

export interface CasualLine { speaker: string; t: string; en: string; r?: string }
export interface Slang { t: string; meaning: string; note: string; /** Index of the first line the expression is in. */ line: number }
export interface CasualChat { title: string; setting: string; lines: CasualLine[]; slang: Slang[]; createdAt: number }

export function casualPrompt(o: { language: string; code: string; level: LevelGuide; topic: string }): Msg[] {
  const roman = needsRomanization(o.code) ? ', "r": pronunciation in Latin letters' : '';
  return msgs(
    `You write realistic casual ${o.language} for learners. ${methodFor(o.level, o.language)} Friends talk the way people really do: contractions, fillers and everyday informal expressions, but nothing offensive, and only expressions you are sure are real and in common use. Do not invent slang.`,
    `Write a short casual conversation in ${o.language} between two friends, Sam and Alex${o.topic ? `, about ${o.topic}` : ''}, with 8 lines, each at most ${o.level.maxWords * 2} words.\nReply with ONLY JSON: {"title": "short English title", "setting": "one English sentence: where they are", "lines": [{"speaker": "Sam", "t": "${o.language}"${roman}, "en": "natural English"}], "slang": [{"t": "an informal expression EXACTLY as written in a line", "meaning": "what it means in English", "note": "one short note: how casual it is, or when to use it"}]}\nList 3 informal expressions in "slang".`,
  );
}

const norm = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\s'’-]/gu, ' ').replace(/\s+/g, ' ').trim();

/** The chat the model wrote, checked; null when it is too thin or the slang list does not hold up. */
export function parseCasual(raw: string, o: { code: string; topic: string; level: LevelGuide; now?: number }): CasualChat | null {
  const d = parseJsonLoose<any>(raw);
  if (!d || typeof d !== 'object') return null;
  const roman = needsRomanization(o.code);
  const lines: CasualLine[] = (Array.isArray(d.lines) ? d.lines : []).flatMap((x: any) => {
    const [speaker, t, en] = [str(x?.speaker, 20), str(x?.t, 260), str(x?.en, 260)];
    const r = roman ? str(x?.r, 260) : '';
    return speaker && t && en && t.toLowerCase() !== en.toLowerCase() ? [{ speaker, t, en, ...(r ? { r } : {}) }] : [];
  }).slice(0, 14);
  if (lines.length < 6 || new Set(lines.map((l) => l.speaker)).size < 2) return null;
  const seen = new Set<string>();
  const slang: Slang[] = [];
  for (const x of Array.isArray(d.slang) ? (d.slang as Array<Record<string, unknown>>) : []) {
    const [t, meaning, note] = [str(x?.t, 80), str(x?.meaning, 200), str(x?.note, 200)];
    const key = norm(t);
    if (!key || !meaning || key === norm(meaning) || seen.has(key)) continue;
    const at = lines.findIndex((l) => norm(l.t).includes(key));
    if (at < 0) continue; // an expression that is not in the conversation was made up on the side: dropped
    seen.add(key);
    slang.push({ t, meaning, note, line: at });
  }
  if (slang.length < 2) return null;
  return { title: str(d.title, 80) || o.topic || 'Casual talk', setting: str(d.setting, 200), lines, slang: slang.slice(0, 5), createdAt: o.now ?? Date.now() };
}
