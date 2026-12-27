import { levelGuide, methodFor, type LevelId } from './teaching';

/**
 * Instructions for chats in the Learn a language project, for the language and level being
 * learned. Without a level it is the original built-in prompt (so older installs are recognised).
 */
export const tutorPrompt = (language: string, level?: LevelId, materialTitles: string[] = []) => {
  const base = `You are a patient ${language} tutor. Help the user practice their ${language} conversation skills.\n\nGuidelines:\n- Respond in ${language}, but provide English translations in parentheses for difficult words\n- Gently correct any grammar or vocabulary mistakes the user makes\n- Explain corrections briefly\n- Adjust your complexity based on the user's apparent level\n- Encourage the user and make learning fun\n- When the user writes in English, respond in ${language} and encourage them to try in ${language}${level ? '\n- '.concat(String(methodFor(levelGuide(level), language)), '\n- Keep each reply short (two to four sentences) and end with a question so the user practises replying') : ''}`;
  const names = materialTitles.map((name) => String(name).replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!names.length) return base;
  return `${base}\n- Study materials added to this project: ${names.join('; ')}. Use the material text from the project when it fits the question. If the material does not cover it, say so.`;
};

const LEVELED_LINE = /^\n- You teach [^\n]*\n- Keep each reply short \(two to four sentences\) and end with a question so the user practises replying/;
const MATERIALS_LINE = /^\n- Study materials added to this project: [^\n]*$/;

/** True for a prompt Atlas wrote (any language, any level, with or without materials), which may be updated; false once the user edits it. */
export function isGeneratedTutorPrompt(prompt: string): boolean {
  const { PHRASE_LANGUAGES } = require('../phrases/data');
  return PHRASE_LANGUAGES.some((l: { name: string }) => {
    const base = tutorPrompt(l.name);
    if (prompt === base) return true;
    if (!prompt.startsWith(base)) return false;
    let rest = prompt.slice(base.length);
    // Any level, including ones written by an older version of the course method.
    if (rest.startsWith('\n- You teach ')) {
      const match = LEVELED_LINE.exec(rest);
      if (!match) return false;
      rest = rest.slice(match[0].length);
    }
    if (rest.startsWith('\n- Study materials added to this project:')) {
      const match = MATERIALS_LINE.exec(rest);
      if (!match) return false;
      rest = rest.slice(match[0].length);
    }
    return rest === '';
  });
}

/** The id of the built-in language project (kept from its old name, Spanish Learning). */
export const LANGUAGE_PROJECT_ID = 'spanish-learning';
export const LANGUAGE_PROJECT_NAME = 'Learn a language';
export const languageProjectDescription = (language: string) => `Lessons, games, stories and practice chats in ${language}`;
