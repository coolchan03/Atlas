import { askModel } from '../study/engine';
import { parseVacationWords, vacationPrompt } from './words';
import { useVacation, packKey } from './store';

/**
 * Writes the trip word list for a language with the on-device model and keeps it. Returns how many words were added.
 * A language that already has its list is not written again, so an overnight plan that includes it costs nothing.
 */
export async function makeVacationWords(language: string, ask: typeof askModel = askModel): Promise<number> {
  const name = language.trim();
  if (!name) throw new Error('Name the language first.');
  const existing = useVacation.getState().packs[packKey(name)];
  if (existing?.words.length) return 0;
  const prompt = vacationPrompt(name);
  const words = parseVacationWords(await ask(prompt.system, prompt.user));
  if (!words.length) throw new Error(`The words for ${name} could not be read. Try again.`);
  return useVacation.getState().addWords(name, words);
}
