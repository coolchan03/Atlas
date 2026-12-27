/**
 * Imported materials for story lessons. Builds an offline lesson from the person's own file or notes only:
 * each question blanks one key word in a real sentence, and the three wrong choices are other words from the
 * same material. Explanations quote the original sentence, so no fact is added or changed.
 */
import type { ImportedMaterial, SceneId, VisualNovelLesson, VisualNovelQuestion } from './types';

export const IMPORTED_SUBJECT_ID = 'imported';
export const IMPORTED_SUBJECT_LABEL = 'My materials';
export const MAX_MATERIAL_CHARS = 24000;
export const MIN_MATERIAL_CHARS = 120;
export const MIN_MATERIAL_QUESTIONS = 4;
export const MAX_MATERIAL_QUESTIONS = 5;
export const MATERIAL_CHOICE_COUNT = 4;

const SCENE_IDS: SceneId[] = ['library', 'cafe', 'field-trip', 'laboratory'];
const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'-]*/g;
const STOP_WORDS = new Set([
  'about', 'after', 'again', 'against', 'almost', 'along', 'already', 'also', 'although', 'always', 'among', 'another',
  'because', 'before', 'being', 'below', 'between', 'both', 'cannot', 'could', 'does', 'doing', 'done', 'down', 'during',
  'each', 'either', 'else', 'even', 'ever', 'every', 'from', 'further', 'have', 'having', 'here', 'hers', 'herself', 'himself',
  'into', 'itself', 'just', 'know', 'known', 'last', 'less', 'like', 'made', 'make', 'many', 'more', 'most', 'much', 'must',
  'near', 'need', 'never', 'next', 'none', 'often', 'once', 'only', 'other', 'others', 'over', 'own', 'part', 'same', 'shall',
  'should', 'since', 'some', 'some', 'such', 'than', 'that', 'their', 'theirs', 'them', 'themselves', 'then', 'there', 'these',
  'they', 'this', 'those', 'through', 'thus', 'together', 'under', 'until', 'upon', 'used', 'uses', 'using', 'very', 'well',
  'were', 'what', 'when', 'where', 'which', 'while', 'will', 'with', 'within', 'without', 'would', 'your', 'yours', 'yourself',
  'also', 'however', 'therefore', 'example', 'about', 'above', 'across', 'along', 'around', 'because', 'become', 'becomes',
  'called', 'different', 'first', 'second', 'third', 'important', 'usually', 'often', 'something', 'anything', 'everything',
  'someone', 'anyone', 'everyone', 'people', 'person', 'things', 'thing', 'ways', 'used', 'means', 'mean', 'means', 'including',
]);

interface Token {
  text: string;
  lower: string;
  index: number;
}

function hashText(text: string): number {
  let hash = 5381;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 33 + text.charCodeAt(i)) % 4294967296;
  return hash;
}

/** Normalises line endings and spaces without changing any fact or word. */
export function cleanMaterialText(text: string): string {
  return String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]*\n[ \t]*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, Math.max(0, max - 1))}…` : text);

/** Plain sentences of a useful length. A sentence must be long enough to make a fair question. */
function sentencesOf(text: string): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  const parts = flat.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [];
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length >= 35 && part.length <= 300);
}

function tokensOf(sentence: string): Token[] {
  const out: Token[] = [];
  WORD_RE.lastIndex = 0;
  let match = WORD_RE.exec(sentence);
  while (match) {
    out.push({ text: match[0], lower: match[0].toLowerCase(), index: match.index });
    match = WORD_RE.exec(sentence);
  }
  return out;
}

function isKeyToken(token: Token): boolean {
  return token.text.length >= 4 && !STOP_WORDS.has(token.lower) && !/^\d+$/.test(token.text);
}

/** Terms from one sentence that appear once, longest first (a longer word is usually the clearest key term). */
function keyTermsOfSentence(sentence: string): Token[] {
  const tokens = tokensOf(sentence);
  const counts = new Map<string, number>();
  for (const token of tokens) counts.set(token.lower, (counts.get(token.lower) ?? 0) + 1);
  return tokens
    .filter((token) => isKeyToken(token) && counts.get(token.lower) === 1)
    .sort((a, b) => b.text.length - a.text.length || a.index - b.index);
}

function uniqueTermsInText(sentences: string[]): Token[] {
  const seen = new Set<string>();
  const out: Token[] = [];
  for (const sentence of sentences) {
    for (const token of tokensOf(sentence)) {
      if (!isKeyToken(token) || seen.has(token.lower)) continue;
      seen.add(token.lower);
      out.push(token);
    }
  }
  return out;
}

/** Replaces one whole word in the sentence with a blank, keeping the rest of the sentence exact. */
function blankToken(sentence: string, target: Token): string | null {
  const match = tokensOf(sentence).find((token) => token.lower === target.lower);
  if (!match) return null;
  return `${sentence.slice(0, match.index)}_____${sentence.slice(match.index + match.text.length)}`;
}

function shuffledChoices(correct: string, distractors: string[], seed: string): { choices: string[]; answer: number } {
  const choices = [correct, ...distractors];
  for (let i = choices.length - 1; i > 0; i -= 1) {
    const j = hashText(`${seed}:${i}`) % (i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return { choices, answer: choices.indexOf(correct) };
}

export interface MaterialTitleInput {
  title?: string;
  sourceName?: string;
  text: string;
}

/** A clean, short lesson title. Uses the person's title, then the file name, then the first sentence. */
export function materialLessonTitle(input: MaterialTitleInput): string {
  const given = (input.title ?? '').replace(/\s+/g, ' ').trim();
  if (given) return clip(given, 70);
  const source = (input.sourceName ?? '').replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (source && !/^(pasted notes?|notes?|text)$/i.test(source)) return clip(source, 70);
  const sentence = sentencesOf(cleanMaterialText(input.text))[0] ?? cleanMaterialText(input.text);
  const words = sentence.replace(/[.,!?;:].*$/, '').split(/\s+/).filter(Boolean).slice(0, 7).join(' ');
  if (!words) return 'My study notes';
  return clip(words.charAt(0).toUpperCase() + words.slice(1), 70);
}

/** A short plain error when the material is empty or too short, or null when it can make a lesson. */
export function validateMaterialText(text: string): string | null {
  const clean = cleanMaterialText(text);
  if (!clean) return 'Add some text first.';
  if (clean.length < MIN_MATERIAL_CHARS) {
    return 'That text is too short. Add at least 4 full sentences so Atlantis can make a lesson.';
  }
  if (sentencesOf(clean).length < MIN_MATERIAL_QUESTIONS) {
    return 'Add more text. Atlantis needs at least 4 full sentences with different key words to make a lesson.';
  }
  return null;
}

export interface CreateMaterialLessonInput {
  id: string;
  lessonId?: string;
  title?: string;
  sourceName?: string;
  text: string;
  license: 'imported' | 'user';
  createdAt?: number;
}

/**
 * Builds a deterministic offline lesson from the material. It throws a short plain-English error when the
 * material cannot support at least 4 questions. Every question quotes a real sentence; no fact is invented.
 */
export function createLessonFromMaterial(input: CreateMaterialLessonInput): VisualNovelLesson {
  const clean = cleanMaterialText(input.text);
  const problem = validateMaterialText(clean);
  if (problem) throw new Error(problem);
  const text = clip(clean, MAX_MATERIAL_CHARS);
  const usableSentences = sentencesOf(text);
  const allTerms = uniqueTermsInText(usableSentences);
  const title = materialLessonTitle({ title: input.title, sourceName: input.sourceName, text });
  const sourceName = clip((input.sourceName ?? '').trim() || 'Pasted notes', 100);
  const lessonId = input.lessonId ?? `material-${input.id}`;
  const seedBase = `${lessonId}:${hashText(text)}`;
  const usedTargets = new Set<string>();
  const questions: VisualNovelQuestion[] = [];

  for (const sentence of usableSentences) {
    if (questions.length >= MAX_MATERIAL_QUESTIONS) break;
    const sentenceTokens = tokensOf(sentence);
    const sentenceLowers = new Set(sentenceTokens.map((token) => token.lower));
    const target = keyTermsOfSentence(sentence).find((token) => !usedTargets.has(token.lower));
    if (!target) continue;
    const blanked = blankToken(sentence, target);
    if (!blanked) continue;
    const pool = allTerms.filter((term) => term.lower !== target.lower && !sentenceLowers.has(term.lower));
    if (pool.length < MATERIAL_CHOICE_COUNT - 1) continue;
    const seed = `${seedBase}:${questions.length}:${target.lower}`;
    const distractors = [...pool]
      .sort((a, b) => hashText(`${seed}:${a.lower}`) - hashText(`${seed}:${b.lower}`) || a.lower.localeCompare(b.lower))
      .slice(0, MATERIAL_CHOICE_COUNT - 1)
      .map((term) => term.text);
    const { choices, answer } = shuffledChoices(target.text, distractors, seed);
    const questionId = `${lessonId}-q${questions.length + 1}`;
    usedTargets.add(target.lower);
    questions.push({
      id: questionId,
      concept: `Key term: ${target.text}`,
      topic: 'From your material',
      prompt: `Which word from the material completes this sentence?\n“${blanked}”`,
      choices,
      answer,
      explanation: `The material says: “${sentence}”`,
      hint: 'Read the sentence again. The missing word is in the material.',
      sourceNote: `Your material “${title}”: “${clip(sentence, 140)}”`,
    });
  }

  if (questions.length < MIN_MATERIAL_QUESTIONS) {
    throw new Error('Add more text. Atlantis needs at least 4 full sentences with different key words to make a lesson.');
  }

  const summarySentences = usableSentences.slice(0, 2).join(' ');
  const summary = clip(summarySentences || title, 220);
  return {
    id: lessonId,
    subjectId: IMPORTED_SUBJECT_ID,
    subject: IMPORTED_SUBJECT_LABEL,
    title,
    summary,
    sceneId: SCENE_IDS[hashText(seedBase) % SCENE_IDS.length],
    source: {
      title,
      note: `Your imported material${input.license === 'user' ? ' (pasted notes)' : ` from ${sourceName}`}. Questions use only this text.`,
      license: input.license,
      excerpt: clip(text, 1400),
    },
    questions,
  };
}

/** Converts a stored or entered material into a lesson, with the stored lesson id kept stable. */
export function lessonFromImportedMaterial(material: ImportedMaterial): VisualNovelLesson {
  return createLessonFromMaterial({
    id: material.id, lessonId: material.lessonId, title: material.title, sourceName: material.sourceName,
    text: material.text, license: material.license, createdAt: material.createdAt,
  });
}

/** True when a value looks like a saved material with usable fields. */
export function isImportedMaterial(value: unknown): value is ImportedMaterial {
  if (!value || typeof value !== 'object') return false;
  const raw = value as Partial<ImportedMaterial>;
  return typeof raw.id === 'string' && raw.id.length > 0 && typeof raw.text === 'string' && typeof raw.title === 'string'
    && typeof raw.sourceName === 'string' && typeof raw.lessonId === 'string'
    && (raw.license === 'imported' || raw.license === 'user');
}
