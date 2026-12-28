/**
 * Imported materials for story lessons. Builds an offline lesson from the person's own file or notes only:
 * each question blanks one key word in a real sentence, and the three wrong choices are other words from the
 * same material. Explanations quote the original sentence, so no fact is added or changed.
 *
 * Long sources are split into stable character-range sections. The first lesson covers the first section, and the
 * person can continue with the next section; earlier questions and ranges are kept.
 */
import type { ImportedMaterial, MaterialSectionRange, SceneId, VisualNovelLesson, VisualNovelQuestion } from './types';

export const IMPORTED_SUBJECT_ID = 'imported';
export const IMPORTED_SUBJECT_LABEL = 'My materials';
/** The largest section used to build questions, in characters. */
export const MAX_MATERIAL_CHARS = 24000;
/** Safety bound for material text kept on the device. Long sources are split into sections below this. */
export const MAX_MATERIAL_SOURCE_CHARS = 500000;
export const MIN_MATERIAL_CHARS = 120;
export const MIN_MATERIAL_QUESTIONS = 4;
export const MAX_MATERIAL_QUESTIONS = 5;
export const MATERIAL_CHOICE_COUNT = 4;

const SCENE_IDS: SceneId[] = ['library', 'cafe', 'field-trip', 'laboratory'];
const WORD_RE = /[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'-]*/g;
const SENTENCE_RE = /[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g;
const MAX_TERMS = 5000;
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

const formatCount = (value: number): string => String(Math.max(0, Math.round(value))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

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
  const parts = flat.match(SENTENCE_RE) ?? [];
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length >= 35 && part.length <= 300);
}

interface SentenceSpan {
  start: number;
  end: number;
  /** True when the sentence is long enough and short enough to make a question. */
  usable: boolean;
}

/** Sentence positions in the original text, so section ranges stay exact. */
function sentenceSpansOf(text: string): SentenceSpan[] {
  const spans: SentenceSpan[] = [];
  const re = new RegExp(SENTENCE_RE.source, 'g');
  let match = re.exec(text);
  while (match) {
    const raw = match[0];
    const leading = raw.length - raw.trimStart().length;
    const trimmed = raw.trim();
    if (trimmed) {
      const start = match.index + leading;
      const flat = trimmed.replace(/\s+/g, ' ');
      spans.push({ start, end: start + trimmed.length, usable: flat.length >= 35 && flat.length <= 300 });
    }
    if (match.index === re.lastIndex) re.lastIndex += 1;
    match = re.exec(text);
  }
  return spans;
}

export interface MaterialSection extends MaterialSectionRange {
  index: number;
  text: string;
}

/** Splits text at sentence boundaries into stable, contiguous character ranges of at most `maxChars`. Pure. */
export function splitMaterialSections(text: string, maxChars = MAX_MATERIAL_CHARS): MaterialSection[] {
  const clean = String(text ?? '');
  if (!clean.trim()) return [];
  const limit = Math.max(MIN_MATERIAL_CHARS, Math.floor(maxChars));
  const spans = sentenceSpansOf(clean);
  const boundaries: MaterialSectionRange[] = [];
  if (!spans.length) {
    for (let start = 0; start < clean.length; start += limit) {
      boundaries.push({ start, end: Math.min(clean.length, start + limit) });
    }
  } else {
    let start = 0;
    let lastEnd = spans[0].end;
    let usable = spans[0].usable ? 1 : 0;
    for (let i = 1; i < spans.length; i += 1) {
      const span = spans[i];
      // Close a section only when it has enough usable sentences, so the tail is not cut off into a tiny section.
      if (span.end - start > limit && usable >= MIN_MATERIAL_QUESTIONS) {
        boundaries.push({ start, end: lastEnd });
        start = lastEnd;
        usable = 0;
      }
      lastEnd = span.end;
      if (span.usable) usable += 1;
    }
    boundaries.push({ start, end: clean.length });
    if (boundaries.length > 1) {
      const last = boundaries[boundaries.length - 1];
      const lastUsable = sentenceSpansOf(clean.slice(last.start, last.end)).filter((span) => span.usable).length;
      if (lastUsable < MIN_MATERIAL_QUESTIONS) {
        boundaries.pop();
        boundaries[boundaries.length - 1] = { start: boundaries[boundaries.length - 1].start, end: clean.length };
      }
    }
  }
  return boundaries.map((range, index) => ({ index, start: range.start, end: range.end, text: clean.slice(range.start, range.end).trim() }));
}

const isRange = (value: unknown, length: number): value is MaterialSectionRange => {
  if (!value || typeof value !== 'object') return false;
  const range = value as Partial<MaterialSectionRange>;
  return Number.isInteger(range.start) && Number.isInteger(range.end)
    && (range.start as number) >= 0 && (range.end as number) > (range.start as number) && (range.end as number) <= length;
};

/**
 * The sections already turned into questions, as exact section ranges. Missing or unusable saved ranges fall back
 * to the first section (old materials saved before sections existed). Pure.
 */
export function coveredRangesOf(text: string, covered?: MaterialSectionRange[]): MaterialSectionRange[] {
  const sections = splitMaterialSections(text);
  if (!sections.length) return [];
  const wanted = Array.isArray(covered) ? covered.filter((range) => isRange(range, text.length)) : [];
  const first = { start: sections[0].start, end: sections[0].end };
  if (!wanted.length) return [first];
  const picked = sections.filter((section) => wanted.some((range) => range.start < section.end && range.end > section.start));
  return picked.length ? picked.map((section) => ({ start: section.start, end: section.end })) : [first];
}

/** The first section's range, the coverage of a newly added material. */
export function initialMaterialCoverage(text: string): MaterialSectionRange[] {
  const sections = splitMaterialSections(text);
  return sections.length ? [{ start: sections[0].start, end: sections[0].end }] : [];
}

export interface MaterialCoverageInfo {
  sections: Array<{ index: number; start: number; end: number; covered: boolean }>;
  totalSections: number;
  coveredSections: number;
  totalChars: number;
  coveredChars: number;
  coveredRanges: MaterialSectionRange[];
  nextRange: MaterialSectionRange | null;
  nextSection: number | null;
  complete: boolean;
  label: string;
}

/** What part of a material is covered by the lesson, in plain words. Pure. */
export function materialCoverage(material: Pick<ImportedMaterial, 'text' | 'covered'>): MaterialCoverageInfo {
  const sections = splitMaterialSections(material.text);
  const coveredRanges = coveredRangesOf(material.text, material.covered);
  const coveredKeys = new Set(coveredRanges.map((range) => `${range.start}:${range.end}`));
  const flags = sections.map((section) => coveredKeys.has(`${section.start}:${section.end}`));
  const coveredSections = flags.filter(Boolean).length;
  const coveredChars = sections.reduce((sum, section, index) => sum + (flags[index] ? section.end - section.start : 0), 0);
  const nextIndex = flags.findIndex((flag) => !flag);
  const coveredParts = sections.filter((_, index) => flags[index]);
  const totalChars = material.text.length;
  const coveredStart = coveredParts.length ? coveredParts[0].start : 0;
  const coveredEnd = coveredParts.length ? coveredParts[coveredParts.length - 1].end : 0;
  const total = sections.length;
  const sectionWord = total === 1 ? 'section' : 'sections';
  const label = total === 0
    ? 'No text coverage yet.'
    : coveredSections === total
      ? `Covered all characters 1–${formatCount(totalChars)} (${total} of ${total} ${sectionWord}).`
      : coveredSections === 0
        ? `No sections covered yet (0 of ${total}).`
        : `Covered characters ${formatCount(coveredStart + 1)}–${formatCount(coveredEnd)} of ${formatCount(totalChars)} (${coveredSections} of ${total} ${sectionWord}).`;
  const nextSection = nextIndex < 0 ? null : nextIndex;
  const nextRange = nextIndex < 0 ? null : { start: sections[nextIndex].start, end: sections[nextIndex].end };
  return {
    sections: sections.map((section, index) => ({ index, start: section.start, end: section.end, covered: flags[index] })),
    totalSections: total,
    coveredSections,
    totalChars,
    coveredChars,
    coveredRanges: coveredParts.map((section) => ({ start: section.start, end: section.end })),
    nextRange,
    nextSection,
    complete: total > 0 && coveredSections === total,
    label,
  };
}

function tokensOf(sentence: string): Token[] {
  const out: Token[] = [];
  const re = new RegExp(WORD_RE.source, 'g');
  let match = re.exec(sentence);
  while (match) {
    out.push({ text: match[0], lower: match[0].toLowerCase(), index: match.index });
    match = re.exec(sentence);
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

function uniqueTermsInText(sentences: string[], limit = MAX_TERMS): Token[] {
  const seen = new Set<string>();
  const out: Token[] = [];
  for (const sentence of sentences) {
    for (const token of tokensOf(sentence)) {
      if (!isKeyToken(token) || seen.has(token.lower)) continue;
      seen.add(token.lower);
      out.push(token);
      if (out.length >= limit) return out;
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
  /** Sections already turned into questions. Defaults to the first section. */
  covered?: MaterialSectionRange[];
}

/**
 * Builds a deterministic offline lesson from the covered sections of the material. It throws a short plain-English
 * error when the material cannot support at least 4 questions. Every question quotes a real sentence; no fact is
 * invented. Questions from earlier sections keep their ids and content when a later section is added.
 */
export function createLessonFromMaterial(input: CreateMaterialLessonInput): VisualNovelLesson {
  const clean = cleanMaterialText(input.text);
  const problem = validateMaterialText(clean);
  if (problem) throw new Error(problem);
  const text = clean.length > MAX_MATERIAL_SOURCE_CHARS ? clean.slice(0, MAX_MATERIAL_SOURCE_CHARS) : clean;
  const sections = splitMaterialSections(text);
  const ranges = coveredRangesOf(text, input.covered);
  const coveredSections = ranges
    .map((range) => sections.find((section) => section.start === range.start && section.end === range.end))
    .filter((section): section is MaterialSection => !!section);
  const allTerms = uniqueTermsInText(sentencesOf(text));
  const title = materialLessonTitle({ title: input.title, sourceName: input.sourceName, text });
  const sourceName = clip((input.sourceName ?? '').trim() || 'Pasted notes', 100);
  const lessonId = input.lessonId ?? `material-${input.id}`;
  const seedBase = `${lessonId}:${hashText(text)}`;
  const usedTargets = new Set<string>();
  const questions: VisualNovelQuestion[] = [];

  for (const section of coveredSections) {
    let made = 0;
    for (const sentence of sentencesOf(section.text)) {
      if (made >= MAX_MATERIAL_QUESTIONS) break;
      const sentenceTokens = tokensOf(sentence);
      const sentenceLowers = new Set(sentenceTokens.map((token) => token.lower));
      const target = keyTermsOfSentence(sentence).find((token) => !usedTargets.has(token.lower));
      if (!target) continue;
      const blanked = blankToken(sentence, target);
      if (!blanked) continue;
      const pool = allTerms.filter((term) => term.lower !== target.lower && !sentenceLowers.has(term.lower));
      if (pool.length < MATERIAL_CHOICE_COUNT - 1) continue;
      const seed = `${seedBase}:s${section.index}:${made}:${target.lower}`;
      const distractors = [...pool]
        .sort((a, b) => hashText(`${seed}:${a.lower}`) - hashText(`${seed}:${b.lower}`) || a.lower.localeCompare(b.lower))
        .slice(0, MATERIAL_CHOICE_COUNT - 1)
        .map((term) => term.text);
      const { choices, answer } = shuffledChoices(target.text, distractors, seed);
      const questionId = `${lessonId}-q${questions.length + 1}`;
      usedTargets.add(target.lower);
      made += 1;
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
  }

  if (questions.length < MIN_MATERIAL_QUESTIONS) {
    throw new Error('Add more text. Atlantis needs at least 4 full sentences with different key words to make a lesson.');
  }

  const coverage = materialCoverage({ text, covered: ranges });
  const summarySentences = sentencesOf(coveredSections[0]?.text ?? '').slice(0, 2).join(' ');
  const summary = clip(summarySentences || title, 220);
  const origin = input.license === 'user' ? ' (pasted notes)' : ` from ${sourceName}`;
  return {
    id: lessonId,
    subjectId: IMPORTED_SUBJECT_ID,
    subject: IMPORTED_SUBJECT_LABEL,
    title,
    summary,
    sceneId: SCENE_IDS[hashText(seedBase) % SCENE_IDS.length],
    source: {
      title,
      note: `Your imported material${origin}. Questions use only this text. ${coverage.label}`,
      license: input.license,
      excerpt: clip(coveredSections[0]?.text ?? text, 1400),
    },
    questions,
  };
}

/** Converts a stored or entered material into a lesson, with the stored lesson id and covered sections kept stable. */
export function lessonFromImportedMaterial(material: ImportedMaterial): VisualNovelLesson {
  return createLessonFromMaterial({
    id: material.id, lessonId: material.lessonId, title: material.title, sourceName: material.sourceName,
    text: material.text, license: material.license, createdAt: material.createdAt, covered: material.covered,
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
