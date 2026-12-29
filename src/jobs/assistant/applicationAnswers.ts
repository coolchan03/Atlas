/**
 * Reusable application answer bank for the job assistant.
 * Answers the person gives once are kept with their question and job link, then reused and trimmed to fit
 * each later form field. Nothing is invented: a saved answer is the person's own text, optionally refined
 * to a shorter field limit. Pure helpers only; the assistant store persists the entries.
 */
import { fitFieldAnswer } from './behavioral';
import type { ApplicationFieldKind, ApplicationPlan } from './applicationPlan';

export interface AnswerBankEntry {
  /** Stable key from the question and any scope such as the employer for "why this company". */
  key: string;
  question: string;
  label: string;
  fieldId?: string;
  kind?: ApplicationFieldKind | 'page';
  /** The person's original answer. */
  answer: string;
  /** A refined version used when a field has a shorter limit. Kept separate from the original. */
  refinedAnswer?: string;
  jobId?: string;
  jobTitle?: string;
  url?: string;
  createdAt: number;
  updatedAt: number;
  /** How many prepared forms have read this answer. */
  useCount: number;
  lastUsedAt?: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'to', 'of', 'and', 'or', 'for', 'in', 'on', 'at', 'is', 'are', 'you', 'your',
  'what', 'how', 'do', 'does', 'did', 'with', 'this', 'that', 'it', 'be', 'can', 'will', 'would',
  'please', 'tell', 'us', 'me', 'about', 'describe', 'give', 'example', 'as', 'from', 'by', 'if',
  'have', 'has', 'was', 'were', 'we', 'our', 'their', 'there', 'any', 'all', 'so', 'not', 'no',
]);

/** Lower-case words only, so punctuation and spacing do not make the same question look different. */
export function normalizeQuestion(value: string): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Significant words used for matching a page field to a saved question. */
export function questionTokens(value: string): string[] {
  return normalizeQuestion(value).split(' ').filter((word) => word.length > 2 && !STOP_WORDS.has(word));
}

/** Stable answer key. Employer-scoped questions such as "why this company" never cross employers. */
export function answerKey(question: string, opts: { scope?: string } = {}): string {
  const normalized = normalizeQuestion(question);
  const scope = normalizeQuestion(opts.scope ?? '');
  return scope ? `${scope}|${normalized}` : normalized;
}

/** The value to put in a form: the refined answer when present, otherwise the original answer. */
export function answerValue(entry: Pick<AnswerBankEntry, 'answer' | 'refinedAnswer'>): string {
  return (entry.refinedAnswer ?? '').trim() || String(entry.answer ?? '').trim();
}

export interface RefineAnswerOptions {
  fieldLimit?: number;
  kind?: ApplicationFieldKind | 'page';
}

/**
 * Cleans up an answer for a form field. Long behavioral answers are shortened with the existing
 * fitFieldAnswer helper, which keeps the opening, corrective action and lesson. No new facts are added.
 */
export function refineApplicationAnswer(answer: string, opts: RefineAnswerOptions = {}): string {
  const clean = String(answer ?? '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return '';
  if (opts.fieldLimit !== undefined && opts.fieldLimit > 0 && clean.length > opts.fieldLimit) {
    if (opts.kind === 'behavioral') return fitBehavioralStory(clean, opts.fieldLimit);
    return fitFieldAnswer(clean, opts.fieldLimit);
  }
  return clean;
}

const STORY_VALUE = /\b(correct(?:ed|ion)?|fix(?:ed)?|resolv(?:ed)?|reconcil(?:ed)?|found|discovered|reduced|saved|prevent(?:ed)?|improv(?:ed)?|result(?:ed)?|\d[\d,.]*%?|learn(?:ed)?|now\b|since then|afterward|changed)\b/i;

/** Shorter behavioral answer that keeps the opening, the action or result, and the lesson within the limit. */
function fitBehavioralStory(text: string, limit: number): string {
  const sentences = text.split(/(?<=[.!?])\s+/).map((sentence) => sentence.trim()).filter(Boolean);
  if (sentences.length <= 1) return fitFieldAnswer(text, limit);
  const first = sentences[0];
  const lastIndex = sentences.length - 1;
  const chosen = new Set<number>([0]);
  let used = first.length;
  const add = (index: number): boolean => {
    const sentence = sentences[index];
    if (chosen.has(index) || used + 1 + sentence.length > limit) return false;
    chosen.add(index);
    used += 1 + sentence.length;
    return true;
  };
  const lessonIndex = sentences.findIndex((sentence, index) => index > 0 && /\b(learn(?:ed)?|now\b|since then|afterward|next time|changed the process)\b/i.test(sentence));
  const keepLast = lessonIndex >= 0 ? lessonIndex : lastIndex;
  // Reserve the lesson sentence first when it is short enough to fit with the opening.
  if (keepLast > 0 && first.length + 1 + sentences[keepLast].length <= limit) {
    used += 1 + sentences[keepLast].length;
    chosen.add(keepLast);
  }
  const priority = sentences
    .map((sentence, index) => ({ index, sentence, score: (STORY_VALUE.test(sentence) ? 10 : 0) + (sentence.length <= limit / 2 ? 2 : 0) }))
    .filter((item) => item.index > 0 && item.index < lastIndex && item.index !== keepLast)
    .sort((a, b) => b.score - a.score || a.index - b.index);
  for (const item of priority) {
    if (used + 1 + item.sentence.length > limit) continue;
    chosen.add(item.index);
    used += 1 + item.sentence.length;
  }
  if (keepLast > 0 && !chosen.has(keepLast)) add(keepLast);
  const output = [...chosen].sort((a, b) => a - b).map((index) => sentences[index]).join(' ');
  return output.length <= limit ? output : fitFieldAnswer(text, limit);
}

function similarity(a: string, b: string): number {
  const left = new Set(questionTokens(a));
  const right = new Set(questionTokens(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) if (right.has(word)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

/**
 * Finds a saved answer for a question. Exact normalized keys win; otherwise token similarity can reuse
 * the same question when a different job wording asks it. Why-this-company answers stay scoped.
 */
export function findSavedAnswer(
  bank: AnswerBankEntry[],
  question: string,
  opts: { key?: string; fieldId?: string; kind?: ApplicationFieldKind | 'page'; scope?: string } = {},
): AnswerBankEntry | undefined {
  const key = opts.key ?? answerKey(question, { scope: opts.scope });
  const exact = bank.find((entry) => entry.key === key);
  if (exact) return exact;
  if (opts.kind === 'why_company') return undefined;
  const target = normalizeQuestion(question);
  if (!target) return undefined;
  const candidates = bank
    .filter((entry) => !entry.key.includes('|') || !opts.scope)
    .filter((entry) => entry.kind !== 'why_company' || entry.key === key)
    .map((entry) => {
      const text = `${entry.label} ${entry.question}`;
      const norm = normalizeQuestion(text);
      let score = similarity(text, question);
      if (opts.fieldId && entry.fieldId === opts.fieldId) score += 0.25;
      if (norm === target || (target.length >= 12 && norm.includes(target)) || (norm.length >= 12 && target.includes(norm))) score = Math.max(score, 0.95);
      return { entry, score };
    })
    .filter((item) => item.score >= 0.7)
    .sort((a, b) => b.score - a.score || b.entry.updatedAt - a.entry.updatedAt);
  return candidates[0]?.entry;
}

/** True when a plan field asks the person for information and may be answered from the bank. */
function isReusableAsk(field: ApplicationPlan['fields'][number]): boolean {
  return field.status === 'ask' && field.outsideAssistanceAllowed !== false;
}

/**
 * Fills every asked plan field that has a matching saved answer. Signature, identity and sensitive
 * fields keep their pause/leave-blank status and are never filled from the bank.
 */
export function applyAnswerBankToPlan(
  plan: ApplicationPlan,
  bank: AnswerBankEntry[],
  context: { employer?: string; jobId?: string; now?: number } = {},
): ApplicationPlan {
  if (!bank.length) return plan;
  let changed = false;
  const fields = plan.fields.map((field) => {
    if (!isReusableAsk(field)) return field;
    const scope = field.kind === 'why_company' ? context.employer : undefined;
    const question = field.question ?? field.label;
    const entry = findSavedAnswer(bank, question, { fieldId: field.id, kind: field.kind, scope });
    if (!entry) return field;
    const raw = answerValue(entry);
    if (!raw.trim()) return field;
    const value = refineApplicationAnswer(raw, { fieldLimit: field.maxLength, kind: field.kind });
    if (!value.trim()) return field;
    changed = true;
    return {
      ...field,
      status: 'fill' as const,
      value,
      source: 'saved answer',
      notes: [
        entry.refinedAnswer ? 'Refined from your saved answer for this field.' : 'Reused from your saved answer.',
        ...(field.maxLength && raw.length > field.maxLength ? [`Fitted to the ${field.maxLength}-character limit.`] : []),
      ],
    };
  });
  if (!changed) return plan;
  const completed: Record<string, string> = {};
  for (const field of fields) if (field.status === 'fill' && field.value !== undefined) completed[field.id] = field.value;
  const askFieldIds = new Set(fields.filter((field) => field.status === 'ask').map((field) => field.id));
  const previousSkipped: Record<string, string> = {};
  for (const [id, value] of Object.entries(plan.progress)) if (askFieldIds.has(id)) previousSkipped[id] = value;
  const blocking = fields.filter((field) => field.status === 'ask' || field.status === 'pause');
  return {
    ...plan,
    fields,
    completed,
    progress: { ...plan.progress, ...previousSkipped, ...completed },
    blocking,
    paused: blocking.some((field) => field.status === 'pause'),
    readyForReview: blocking.length === 0,
  };
}

const RESUME_FACT_FIELDS = new Set(['employment', 'education', 'software', 'certifications', 'years_experience']);

/**
 * Builds a resume addition from answers that fill factual gaps. The original resume is never changed;
 * callers decide whether to save or copy the returned text. Behavioral stories are not pasted into a resume.
 */
export function buildRefinedResumeText(
  baseResume: string,
  bank: AnswerBankEntry[],
  context: { jobId?: string; employer?: string } = {},
): string {
  const base = String(baseResume ?? '').trim();
  const lower = base.toLowerCase();
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const entry of bank) {
    if (!entry.fieldId || !RESUME_FACT_FIELDS.has(entry.fieldId)) continue;
    if (entry.kind === 'why_company' || entry.kind === 'sensitive' || entry.kind === 'signature' || entry.kind === 'identity') continue;
    const value = answerValue(entry).replace(/\s+/g, ' ').trim();
    if (!value) continue;
    const fingerprint = normalizeQuestion(value);
    if (!fingerprint || seen.has(fingerprint) || lower.includes(fingerprint)) continue;
    seen.add(fingerprint);
    const label = (entry.label || entry.question || entry.fieldId).replace(/[?:]+$/, '').trim();
    lines.push(`- **${label}:** ${value}`);
  }
  if (!lines.length) return base;
  const jobLine = context.employer ? ` tailored for ${context.employer}` : '';
  return `${base}${base ? '\n\n' : ''}## Additional confirmed details${jobLine ? ` (${context.employer})` : ''}\n\n${lines.join('\n')}\n`;
}
