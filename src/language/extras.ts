/**
 * The three small language activities: a tiny lesson for a situation the learner describes, a casual conversation with notes on the
 * informal expressions, and Word Cam (a photo becomes words). Each asks the loaded model, has the answer checked by code (situation.ts,
 * casual.ts, wordcam.ts), tries once more when the answer is unusable, and keeps what was made so it can be opened again.
 */
import { PHRASE_LANGUAGES } from '../phrases/data';
import { askAboutPicture, type Picture } from '../services/pictureAsk';
import { casualPrompt, parseCasual, type CasualChat } from './casual';
import { languageService, model } from './languageService';
import { cleanSituation, parseSituation, situationPrompt, type SituationLesson } from './situation';
import { useLanguage } from './store';
import { levelGuide } from './teaching';
import { parseWordCam, wordCamPrompt, type Found } from './wordcam';

const KEEP = 30;
const langName = (code: string): string => PHRASE_LANGUAGES.find((l) => l.code === code)?.name ?? code;
const TRY_AGAIN = 'The model did not write it in the expected format. Try again, or use a bigger model.';

/** Asks the model and checks the answer; one more try when the answer cannot be used. */
async function generate<T>(messages: unknown[], parse: (raw: string) => T | null, onStep: (m: string) => void): Promise<T> {
  onStep('Loading the language model...');
  const llm = await model();
  for (let attempt = 1; attempt <= 2; attempt++) {
    onStep(attempt === 1 ? 'Writing...' : 'Trying once more...');
    const made = parse(await llm.generateResponse(messages, { disableThinking: true }));
    if (made) return made;
  }
  throw new Error(TRY_AGAIN);
}

function keep<K extends 'situations' | 'casuals'>(key: K, code: string, item: NonNullable<ReturnType<typeof useLanguage.getState>[K][string]>[number]): void {
  useLanguage.setState((s) => ({ [key]: { ...s[key], [code]: [item, ...(s[key][code] ?? [])].slice(0, KEEP) } }) as never);
}

export const languageExtras = {
  /** A tiny lesson for what the learner described (at least three letters). */
  async situation(text: string, onStep: (m: string) => void = () => undefined): Promise<SituationLesson> {
    const situation = cleanSituation(text);
    if (!situation) throw new Error('Describe the situation in a few words, for example "I lost my passport".');
    const { language: code, level } = useLanguage.getState();
    const guide = levelGuide(level);
    const known = languageService.knownItems(code).map((x) => x.t);
    const lesson = await generate(situationPrompt({ language: langName(code), code, level: guide, situation, known }), (raw) => parseSituation(raw, { level: guide, code, situation }), onStep);
    keep('situations', code, lesson);
    return lesson;
  },

  /** A casual conversation, optionally about a topic. */
  async casual(topic: string, onStep: (m: string) => void = () => undefined): Promise<CasualChat> {
    const { language: code, level } = useLanguage.getState();
    const guide = levelGuide(level);
    const clean = topic.replace(/\s+/g, ' ').trim().slice(0, 100);
    const chat = await generate(casualPrompt({ language: langName(code), code, level: guide, topic: clean }), (raw) => parseCasual(raw, { code, topic: clean, level: guide }), onStep);
    keep('casuals', code, chat);
    return chat;
  },

  /** The words for what a picture shows. Needs a model that can see pictures (the error says so when it cannot). */
  async wordCam(picture: Picture): Promise<Found[]> {
    const { language: code, level } = useLanguage.getState();
    const prompt = wordCamPrompt({ language: langName(code), code, level: levelGuide(level) });
    for (let attempt = 1; attempt <= 2; attempt++) {
      const found = parseWordCam(await askAboutPicture(picture, prompt, 'Word Cam'), code);
      if (found.length) return found;
    }
    throw new Error('No objects could be named from this picture. Try a clearer, closer photo of one thing.');
  },

  /** Saves what was found to My words (words already there or already known are skipped). Returns how many were new. */
  saveFound(found: Found[]): number {
    return languageService.saveWords(found.map((f) => ({ t: f.t, en: f.en })));
  },

  remove(kind: 'situations' | 'casuals', createdAt: number): void {
    const code = useLanguage.getState().language;
    useLanguage.setState((s) => ({ [kind]: { ...s[kind], [code]: (s[kind][code] ?? []).filter((x) => x.createdAt !== createdAt) } }) as never);
  },
};
