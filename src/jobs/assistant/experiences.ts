/**
 * Reusable library of real professional experiences (Atlantis job assistant, Part 2 section 3).
 * Pure and local: facts come only from the person's resume, approved profile or answers. Nothing is invented,
 * client names and confidential details are removed, and a story is saved only when the person asks to save it.
 */
export type ExperienceCategory =
  | 'mistake' | 'financial_discrepancy' | 'internal_controls' | 'incomplete_information' | 'missed_deadline'
  | 'disagreement' | 'difficult_client' | 'process_change' | 'initiative' | 'accomplishment';

export interface ExperienceCategoryInfo { id: ExperienceCategory; label: string; competency: string; question: string }

export const EXPERIENCE_CATEGORIES: readonly ExperienceCategoryInfo[] = [
  { id: 'mistake', label: 'A mistake or missed item', competency: 'accuracy_correction_review', question: 'Tell me about a real mistake or something you missed at work. What did you personally miss, how did you find it, who was affected, how did you correct it, and what changed afterward?' },
  { id: 'financial_discrepancy', label: 'A financial discrepancy', competency: 'detect_escalate_prevent', question: 'Tell me about a financial discrepancy you found or handled. How did you find it, what did you personally do, and what changed afterward?' },
  { id: 'internal_controls', label: 'A control or process improvement', competency: 'detect_escalate_prevent', question: 'Tell me about a weak control or process you helped improve. What did you notice, what did you change, and what was the result?' },
  { id: 'incomplete_information', label: 'A decision with incomplete information', competency: 'risk_judgment_incomplete_info', question: 'Tell me about a decision you made with incomplete information. What did you check, what did you decide, and what happened?' },
  { id: 'missed_deadline', label: 'A missed or late deadline', competency: 'accountability_close_process', question: 'Tell me about a deadline or close you missed or nearly missed. What happened, what did you personally do, and what changed afterward?' },
  { id: 'disagreement', label: 'A disagreement at work', competency: 'delegation_follow_through', question: 'Tell me about a disagreement about the right way to do the work. What did you do, and how was it resolved?' },
  { id: 'difficult_client', label: 'A difficult client or colleague', competency: 'delegation_follow_through', question: 'Tell me about a difficult client or colleague. What did you personally do, and what was the result?' },
  { id: 'process_change', label: 'A process change', competency: 'accountability_close_process', question: 'Tell me about a process change you proposed or carried out. What did you change, and what was the result?' },
  { id: 'initiative', label: 'Taking initiative', competency: 'accountability_close_process', question: 'Tell me about something you took initiative on without being asked. What did you do, and what was the result?' },
  { id: 'accomplishment', label: 'An accomplishment', competency: 'accuracy_correction_review', question: 'Tell me about a result you are proud of. What did you personally do, and what confirmed number shows the result?' },
];

const SETBACK_CATEGORIES = new Set<ExperienceCategory>(['mistake', 'financial_discrepancy', 'missed_deadline']);
export const isSetbackCategory = (category: ExperienceCategory): boolean => SETBACK_CATEGORIES.has(category);
const CATEGORY_BY_ID = new Map(EXPERIENCE_CATEGORIES.map((item) => [item.id, item] as const));

export interface KnownFact { id: string; kind: 'role' | 'skill' | 'certification' | 'number' | 'profile'; label: string; value: string; source: 'resume' | 'profile' }
export type ExperienceSource = 'resume' | 'profile' | 'user' | 'reply';

export interface ExperienceEntry {
  id: string;
  category: ExperienceCategory;
  situation: string;
  responsibility: string;
  /** Only the candidate's own actions. Team results are kept apart in teamOutcomes. */
  personalActions: string[];
  teamOutcomes: string;
  result: string;
  lesson: string;
  confirmedNumbers: string[];
  competencies: string[];
  source: ExperienceSource;
  createdAt: number;
  lastConfirmedAt: number;
  /** words or codes such as "no client names" or "do not share in applications" */
  restrictions: string[];
  privateByDefault: boolean;
  /** True only when this is the candidate's own setback, never someone else's mistake. */
  personalResponsibility: boolean;
}

export interface ExperienceQuestion { id: string; category: ExperienceCategory; competency: string; text: string; missing: string; reason: string }
export interface ExperienceQuestionState { answered?: string[]; skipped?: string[]; factsChanged?: boolean }
export interface RedactionResult { text: string; removed: string[] }

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Removes client names, e-mail addresses, phone numbers, SSNs and long account numbers from text. */
export function redactSensitive(text: string, opts: { clientNames?: string[]; extraTerms?: string[] } = {}): RedactionResult {
  let out = String(text ?? '');
  const removed: string[] = [];
  const replace = (pattern: RegExp, label: string) => {
    out = out.replace(pattern, (match) => { if (match) removed.push(label); return `[${label}]`; });
  };
  for (const name of [...(opts.clientNames ?? []), ...(opts.extraTerms ?? [])]) {
    const clean = name.trim();
    if (!clean) continue;
    const re = new RegExp(escapeRegExp(clean), 'gi');
    if (re.test(out)) { re.lastIndex = 0; out = out.replace(re, '[client]'); removed.push(clean); }
  }
  replace(/\b\d{3}-\d{2}-\d{4}\b/g, 'redacted');
  replace(/\b(?:\d[ -]?){12,19}\b/g, 'redacted');
  replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, 'redacted');
  return { text: out, removed };
}

const PROFILE_SKILLS = /\b(CPA|CMA|CFA|CIA|EA|QuickBooks|Excel|SAP|NetSuite|Xero|GAAP|IFRS|reconciliation|audit|payroll|bookkeep(?:ing|er)?|tax prep(?:aration)?|financial reporting|internal controls?)\b/gi;
const ROLE_LINE = /^(.{2,70}?)\s+(?:at|@)\s+(.{2,60})$/;
const NUMBER_TOKEN = /(?:\$\s?\d[\d,]*(?:\.\d+)?|\b\d+(?:\.\d+)?\s?%|\b\d+\+?\s+years?\b)/gi;

/** Facts that can be read directly from the resume and approved profile. Never guesses a missing fact. */
export function extractKnownFacts(resume: string, profile = ''): KnownFact[] {
  const out = new Map<string, KnownFact>();
  const add = (fact: KnownFact) => { if (fact.value.trim()) out.set(`${fact.kind}:${fact.value.toLowerCase()}`, fact); };
  const scan = (text: string, source: 'resume' | 'profile') => {
    for (const rawLine of String(text ?? '').split(/\r?\n/)) {
      const line = rawLine.replace(/\s+/g, ' ').trim();
      if (!line) continue;
      const role = ROLE_LINE.exec(line);
      if (role && source === 'resume') add({ id: `role:${out.size}`, kind: 'role', label: 'Role', value: `${role[1].trim()} at ${role[2].trim()}`, source });
      for (const match of line.matchAll(NUMBER_TOKEN)) add({ id: `number:${out.size}`, kind: 'number', label: 'Confirmed number', value: match[0].trim(), source });
      for (const match of line.matchAll(PROFILE_SKILLS)) {
        const value = match[0].trim();
        add({ id: `skill:${out.size}`, kind: value.length <= 4 && value === value.toUpperCase() ? 'certification' : 'skill', label: 'Known skill or credential', value, source });
      }
    }
  };
  scan(resume, 'resume');
  const shared = String(profile ?? '').replace(/\s+/g, ' ').trim();
  if (shared) add({ id: 'profile:0', kind: 'profile', label: 'Approved profile', value: shared.slice(0, 400), source: 'profile' });
  return [...out.values()];
}

const sentencesOf = (text: string): string[] => String(text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
const LABEL_PATTERN = /^(situation|responsibility|actions?|result|lesson|numbers?|competenc(?:y|ies)|restrictions?)\s*:\s*(.*)$/i;
const LESSON_WORDS = /\b(learn(?:ed)?|since then|what changed|now I|afterward|so I changed|changed the process|never again)\b/i;
const RESULT_WORDS = /\b(result(?:ed)?|reduced|saved|found|fixed|corrected|resolved|prevented|improved|recovered|cleared|faster|cut|increased)\b/i;
const RESPONSIBILITY_WORDS = /\b(responsible|my job|my role|in charge|tasked with|oversaw|owned)\b/i;

interface ParsedFields { situation: string; responsibility: string; personalActions: string[]; result: string; lesson: string; confirmedNumbers: string[]; competencies: string[]; restrictions: string[] }

function parseLabelled(answer: string): ParsedFields | null {
  const fields: ParsedFields = { situation: '', responsibility: '', personalActions: [], result: '', lesson: '', confirmedNumbers: [], competencies: [], restrictions: [] };
  let found = false;
  for (const line of String(answer ?? '').split(/\r?\n/)) {
    const m = LABEL_PATTERN.exec(line.trim());
    if (!m) continue;
    found = true;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'situation') fields.situation = value;
    else if (key === 'responsibility') fields.responsibility = value;
    else if (key.startsWith('action')) fields.personalActions.push(...value.split(/\s*;\s*/).filter(Boolean));
    else if (key === 'result') fields.result = value;
    else if (key === 'lesson') fields.lesson = value;
    else if (key.startsWith('number')) fields.confirmedNumbers.push(...value.split(/\s*;\s*/).filter(Boolean));
    else if (key.startsWith('competenc')) fields.competencies.push(...value.split(/\s*,\s*/).filter(Boolean));
    else if (key.startsWith('restriction')) fields.restrictions.push(...value.split(/\s*;\s*/).filter(Boolean));
  }
  return found ? fields : null;
}

function pickSentence(input: { sentences: string[]; used: Set<number>; predicate: (sentence: string) => boolean; fromEnd?: boolean }): string {
  const indices = input.sentences.map((_, index) => index);
  for (const index of input.fromEnd ? indices.reverse() : indices) {
    if (input.used.has(index) || !input.predicate(input.sentences[index])) continue;
    input.used.add(index);
    return input.sentences[index];
  }
  return '';
}

function parseUnlabelled(answer: string): ParsedFields {
  const sentences = sentencesOf(answer);
  const fields: ParsedFields = { situation: '', responsibility: '', personalActions: [], result: '', lesson: '', confirmedNumbers: [], competencies: [], restrictions: [] };
  if (!sentences.length) return fields;
  fields.situation = sentences[0];
  const used = new Set<number>([0]);
  fields.lesson = pickSentence({ sentences, used, predicate: (line) => LESSON_WORDS.test(line), fromEnd: true });
  fields.responsibility = pickSentence({ sentences, used, predicate: (line) => RESPONSIBILITY_WORDS.test(line) && !/\bI\s+\w+ed\b/i.test(line) });
  fields.result = pickSentence({ sentences, used, predicate: (line) => RESULT_WORDS.test(line) || /\d/.test(line) });
  for (let i = 1; i < sentences.length; i += 1) {
    if (!used.has(i) && /\bI\b/.test(sentences[i])) { fields.personalActions.push(sentences[i]); used.add(i); }
  }
  for (let i = 1; i < sentences.length; i += 1) {
    if (used.has(i)) continue;
    if (!fields.result && fields.personalActions.length) { fields.result = sentences[i]; used.add(i); }
    else if (!fields.responsibility) { fields.responsibility = sentences[i]; used.add(i); }
  }
  return fields;
}

const THIRD_PARTY_BLAME = /\b(?:someone else|another (?:bookkeeper|person|colleague|accountant)|my (?:colleague|teammate|coworker|manager|boss) (?:made|missed|caused|forgot|failed)|not my (?:mistake|fault)|their (?:mistake|fault))\b/i;

/** True only when a setback story clearly describes the candidate's own action, not another person's mistake. */
export function inferPersonalResponsibility(answer: string, category: ExperienceCategory): boolean {
  if (!isSetbackCategory(category)) return /\bI\b/.test(answer);
  const text = String(answer ?? '');
  if (THIRD_PARTY_BLAME.test(text)) return false;
  return /\bI\b/.test(text) && /\b(I|me|my)\b[^.]*\b(missed|overlooked|forgot|made|failed|late|error|mistake|did not|didn't|neglected|found|discovered|corrected|fixed|escalated|resolved|handled|reconciled)\b/i.test(text);
}

export interface ExperienceAnswerInput {
  question: ExperienceQuestion;
  answer: string;
  action: 'skip' | 'correct' | 'use_once' | 'save';
  existing?: ExperienceEntry;
  correction?: string;
  now?: number;
  personalResponsibility?: boolean;
  clientNames?: string[];
  restrictions?: string[];
  privateByDefault?: boolean;
}

export interface ExperienceAnswerOutcome {
  entries: ExperienceEntry[];
  entry?: ExperienceEntry;
  persisted: boolean;
  skipped: boolean;
  skippedQuestionId?: string;
  followUp?: string;
  missing: string[];
  redactions: string[];
  errors: string[];
}

const missingFieldsOf = (fields: ParsedFields, personalResponsibility: boolean, category: ExperienceCategory): string[] => {
  const missing: string[] = [];
  if (!fields.situation.trim()) missing.push('situation');
  if (!fields.responsibility.trim()) missing.push('responsibility');
  if (!fields.personalActions.length) missing.push('personal_action');
  if (!fields.result.trim()) missing.push('result');
  if (!fields.lesson.trim()) missing.push('lesson');
  if (isSetbackCategory(category) && !personalResponsibility) missing.push('ownership');
  return missing;
};

const FOLLOW_UP: Record<string, string> = {
  situation: 'What was happening, and what was your part in it?',
  responsibility: 'What were you personally responsible for?',
  personal_action: 'What did you personally do, step by step? Keep team actions separate.',
  result: 'What happened as a result? Use only confirmed facts and numbers.',
  lesson: 'What did you change afterward, or what did you learn?',
  ownership: 'What did you personally miss or do, and what did you change afterward? Do not use another person\'s mistake.',
};

export function validateExperience(entry: ExperienceEntry): string[] {
  const fields: ParsedFields = { situation: entry.situation, responsibility: entry.responsibility, personalActions: entry.personalActions, result: entry.result, lesson: entry.lesson, confirmedNumbers: entry.confirmedNumbers, competencies: entry.competencies, restrictions: entry.restrictions };
  const issues = missingFieldsOf(fields, entry.personalResponsibility, entry.category).map((field) => FOLLOW_UP[field] ?? `Missing ${field}.`);
  if (entry.teamOutcomes.trim() && !entry.personalActions.length) issues.unshift('This is a team outcome without a personal action. Say what you personally did.');
  return issues;
}

const cleanText = (value: string, redactions: string[], clientNames: string[]): string => {
  const result = redactSensitive(value.replace(/\s+/g, ' ').trim(), { clientNames });
  redactions.push(...result.removed);
  return result.text;
};

const cleanList = (items: string[], redactions: string[], clientNames: string[]): string[] => items.map((item) => cleanText(item, redactions, clientNames)).filter(Boolean);

/** Builds a candidate entry from one answer. Missing fields stay empty so the next question asks for them. */
export function buildExperienceEntry(input: ExperienceAnswerInput, existing?: ExperienceEntry): { entry: ExperienceEntry; missing: string[]; redactions: string[] } {
  const now = input.now ?? Date.now();
  const redactions: string[] = [];
  const clientNames = input.clientNames ?? [];
  const raw = input.action === 'correct' ? (input.correction ?? input.answer) : input.answer;
  const parsed = parseLabelled(raw) ?? parseUnlabelled(raw);
  const categoryInfo = CATEGORY_BY_ID.get(input.question.category) ?? EXPERIENCE_CATEGORIES[0];
  const responsibility = input.personalResponsibility ?? inferPersonalResponsibility(raw, input.question.category);
  const entry: ExperienceEntry = {
    id: existing?.id ?? `exp-${input.question.category}-${now}-${String(Math.floor(now % 100000))}`,
    category: input.question.category,
    situation: cleanText(parsed.situation, redactions, clientNames),
    responsibility: cleanText(parsed.responsibility, redactions, clientNames),
    personalActions: cleanList(parsed.personalActions, redactions, clientNames),
    teamOutcomes: existing?.teamOutcomes ?? '',
    result: cleanText(parsed.result, redactions, clientNames),
    lesson: cleanText(parsed.lesson, redactions, clientNames),
    confirmedNumbers: parsed.confirmedNumbers.map((v) => v.trim()).filter(Boolean),
    competencies: [...new Set([...(existing?.competencies ?? []), categoryInfo.competency, ...parsed.competencies.map((v) => v.trim())].filter(Boolean))],
    source: input.action === 'correct' ? (existing?.source ?? 'user') : 'reply',
    createdAt: existing?.createdAt ?? now,
    lastConfirmedAt: now,
    restrictions: [...new Set([...(existing?.restrictions ?? []), ...(input.restrictions ?? []), ...parsed.restrictions.map((v) => v.trim())].filter(Boolean))],
    privateByDefault: input.privateByDefault ?? existing?.privateByDefault ?? false,
    personalResponsibility: responsibility,
  };
  const missing = missingFieldsOf(parsed, responsibility, entry.category);
  return { entry, missing, redactions: [...new Set(redactions)] };
}

/** Applies Skip, Use once, Save for future or Correct. Only Save/Correct change the library. */
export function applyExperienceAnswer(input: ExperienceAnswerInput, library: ExperienceEntry[]): ExperienceAnswerOutcome {
  if (input.action === 'skip') {
    return { entries: library, persisted: false, skipped: true, skippedQuestionId: input.question.id, missing: [], redactions: [], errors: [] };
  }
  if (input.action === 'correct' && !input.existing) {
    return { entries: library, persisted: false, skipped: false, missing: [], redactions: [], errors: ['Choose the saved story to correct.'] };
  }
  const raw = input.action === 'correct' ? (input.correction ?? input.answer) : input.answer;
  if (!String(raw ?? '').trim()) {
    return { entries: library, persisted: false, skipped: false, missing: [], redactions: [], errors: ['Type your answer before saving it.'] };
  }
  const built = buildExperienceEntry(input, input.existing);
  const followUpKey = built.missing[0];
  const outcome: ExperienceAnswerOutcome = {
    entries: library,
    entry: built.entry,
    persisted: false,
    skipped: false,
    missing: built.missing,
    redactions: built.redactions,
    errors: [],
    ...(followUpKey ? { followUp: FOLLOW_UP[followUpKey] } : {}),
  };
  if (input.action === 'use_once') return outcome;
  const saved = library.some((item) => item.id === built.entry.id)
    ? library.map((item) => (item.id === built.entry.id ? built.entry : item))
    : [...library, built.entry];
  return { ...outcome, entries: saved, persisted: true };
}

const ALEX_BOOKKEEPING_QUESTION = 'When you took over bookkeeping work, was there a time you underestimated the cleanup or found a discrepancy later than you wanted?';
export const ALEX_OPENING_QUESTION = ALEX_BOOKKEEPING_QUESTION;
export const ALEX_FOLLOW_UPS = {
  yes: 'What did you personally miss, how did you discover it, who was affected, how did you correct it, and what changed afterward?',
  no: 'Let us explore another real situation from your HOA, clinic or financial reporting work. Was there a time you personally missed something, or found a problem later than you wanted?',
};

const coveredCategories = (entries: ExperienceEntry[], category: ExperienceCategory): boolean => entries.some((entry) => {
  if (entry.category !== category || entry.lastConfirmedAt <= 0) return false;
  if (isSetbackCategory(category)) return entry.personalResponsibility && entry.personalActions.length > 0;
  return true;
});

const answeredOrSkipped = (id: string, state: ExperienceQuestionState): boolean => {
  if (state.factsChanged) return false;
  return (state.answered ?? []).includes(id) || (state.skipped ?? []).includes(id);
};

/** The next single targeted question, or null when every category has a confirmed story. */
export function nextExperienceQuestion(input: { entries: ExperienceEntry[]; knownFacts?: KnownFact[]; state?: ExperienceQuestionState }): ExperienceQuestion | null {
  const state = input.state ?? {};
  const factText = (input.knownFacts ?? []).map((fact) => `${fact.label} ${fact.value}`).join(' ').toLowerCase();
  const isBookkeeping = /bookkeep|bookkeeping|book keeper/.test(factText);
  if (isBookkeeping && !coveredCategories(input.entries, 'mistake')) {
    const id = 'exp:mistake:bookkeeping';
    if (!answeredOrSkipped(id, state)) {
      return { id, category: 'mistake', competency: 'accuracy_correction_review', text: ALEX_BOOKKEEPING_QUESTION, missing: 'personal_action', reason: 'Bookkeeping work is on the resume; no confirmed personal setback story is saved yet.' };
    }
  }
  for (const info of EXPERIENCE_CATEGORIES) {
    if (coveredCategories(input.entries, info.id)) continue;
    const id = `exp:${info.id}:general`;
    if (answeredOrSkipped(id, state)) continue;
    const missing = info.id === 'accomplishment' ? 'result' : isSetbackCategory(info.id) ? 'personal_action' : 'lesson';
    return { id, category: info.id, competency: info.competency, text: info.question, missing, reason: `No confirmed story is saved for "${info.label}".` };
  }
  return null;
}

/** True when a story may be shared in an interview or application (private stories stay local by default). */
export const isShareableExperience = (entry: ExperienceEntry, allowPrivate = false): boolean => {
  if (allowPrivate || !entry.privateByDefault) return true;
  return !entry.restrictions.some((rule) => /do not share|local only|private/i.test(rule));
};
