import { rng } from './lessons';

/**
 * Vacation basics: a short set of everyday travel phrases (greetings, thank you, the bathroom,
 * prices, the bill, help, numbers 1 to 10) with a pronunciation hint, and a quick quiz.
 * Pure data and logic: no React, no storage. Written by an AI, not checked by native speakers yet.
 */

/** The English prompts, in the order they are taught. */
export const VACATION_EN: string[] = [
  'Hello',
  'Goodbye',
  'Thank you',
  'Where is the bathroom?',
  'How much is it?',
  'The check, please.',
  'Help!',
  'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
];

/** Target-language phrases in the phrase-card language codes, aligned with VACATION_EN: [text, pronunciation hint]. */
const VACATION_TEXT: Record<string, [string, string][]> = {
  'es-ES': [
    ['Hola', 'OH-lah'], ['Adiós', 'ah-dee-OHS'], ['Gracias', 'GRAH-see-ahs'],
    ['¿Dónde está el baño?', 'DON-deh ehs-TAH el BAN-yoh'], ['¿Cuánto cuesta?', 'KWAHN-toh KWES-tah'],
    ['La cuenta, por favor', 'lah KWEN-tah por fah-VOR'], ['¡Ayuda!', 'ah-YOO-dah'],
    ['uno', 'OO-noh'], ['dos', 'dohs'], ['tres', 'trehs'], ['cuatro', 'KWAH-troh'], ['cinco', 'SEEN-koh'],
    ['seis', 'sayss'], ['siete', 'see-EH-teh'], ['ocho', 'OH-choh'], ['nueve', 'NWEH-veh'], ['diez', 'dee-EHS'],
  ],
  'fr-FR': [
    ['Bonjour', 'bon-ZHOOR'], ['Au revoir', 'oh ruh-VWAR'], ['Merci', 'mair-SEE'],
    ['Où sont les toilettes ?', 'oo sohn lay twah-LET'], ['Combien ça coûte ?', 'kom-bee-AN sah KOOT'],
    ["L'addition, s'il vous plaît", 'la-dee-SYON seel voo PLEH'], ['Au secours !', 'oh suh-KOOR'],
    ['un', 'uh(n)'], ['deux', 'duh'], ['trois', 'twah'], ['quatre', 'KAHT-ruh'], ['cinq', 'sank'],
    ['six', 'sees'], ['sept', 'set'], ['huit', 'weet'], ['neuf', 'nuhf'], ['dix', 'dees'],
  ],
  'de-DE': [
    ['Hallo', 'HAH-loh'], ['Auf Wiedersehen', 'owf VEE-der-zay-en'], ['Danke', 'DAHN-keh'],
    ['Wo ist die Toilette?', 'voh ist dee toy-LEH-teh'], ['Wie viel kostet das?', 'vee feel KOS-tet dahs'],
    ['Die Rechnung, bitte', 'dee REKH-noong BIT-teh'], ['Hilfe!', 'HIL-feh'],
    ['eins', 'ynes'], ['zwei', 'tsvy'], ['drei', 'dry'], ['vier', 'feer'], ['fünf', 'fewnf'],
    ['sechs', 'zex'], ['sieben', 'ZEE-ben'], ['acht', 'ahkht'], ['neun', 'noyn'], ['zehn', 'tsayn'],
  ],
  'ja-JP': [
    ['こんにちは', 'kon-nee-chee-wah'], ['さようなら', 'sah-yoh-nah-rah'],
    ['ありがとうございます', 'ah-ree-gah-toh go-zah-ee-mahs'], ['トイレはどこですか？', 'toy-reh wah doh-koh dess-kah'],
    ['いくらですか？', 'ee-koo-rah dess-kah'], ['お会計をお願いします', 'oh-kai-kay oh oh-neh-gai ee-tahs-mahs'],
    ['助けて！', 'tas-keh-teh'],
    ['いち', 'ee-chee'], ['に', 'nee'], ['さん', 'sahn'], ['よん', 'yohn'], ['ご', 'goh'],
    ['ろく', 'roh-koo'], ['なな', 'nah-nah'], ['はち', 'hah-chee'], ['きゅう', 'kyoo'], ['じゅう', 'joo'],
  ],
};

export interface VacationItem { en: string; text: string; hint: string }

export interface VacationQuestion {
  prompt: string;
  answer: string;
  options: string[];
}

/** Languages the vacation set has translations for. */
export const VACATION_LANGUAGES: string[] = Object.keys(VACATION_TEXT);

/** The phrases for one language, or null when that language has no vacation set. */
export function vacationItems(code: string): VacationItem[] | null {
  const rows = VACATION_TEXT[code];
  if (!rows || rows.length !== VACATION_EN.length) return null;
  return VACATION_EN.map((en, i) => ({ en, text: rows[i][0], hint: rows[i][1] }));
}

const shuffle = <T,>(list: T[], r: () => number): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/**
 * One multiple-choice question per phrase, in shuffled order. Each has the English prompt,
 * the right phrase, and three wrong phrases from the same set. Seeded, so a test can fix it.
 */
export function buildVacationQuiz(items: VacationItem[], seed = Date.now()): VacationQuestion[] {
  const r = rng(seed);
  return shuffle(items, r).map((item) => {
    const wrong = shuffle(items.filter((o) => o.text !== item.text), r).slice(0, 3).map((o) => o.text);
    return { prompt: item.en, answer: item.text, options: shuffle([item.text, ...wrong], r) };
  });
}
