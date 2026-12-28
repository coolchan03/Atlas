/**
 * Behavioral interview answers for a particular employer (Atlantis job assistant, Part 2 section 4).
 * Uses only confirmed experiences from the local library. New employer facts may change emphasis, never the facts.
 * Research citations stay in the review pane unless the person asks to put them in the answer.
 */
import { isSetbackCategory, isShareableExperience, redactSensitive, type ExperienceEntry } from './experiences';

export type CompetencyId =
  | 'detect_escalate_prevent' | 'accountability_close_process' | 'risk_judgment_incomplete_info'
  | 'forecast_testing' | 'delegation_follow_through' | 'accuracy_correction_review';

export interface PositionGuidance { position: string; competency: CompetencyId; competencyLabel: string; explore: string; demonstrates: string; keywords: string[] }

/** The position -> explore -> demonstrate guidance from the handoff (Part 2 section 4). */
export const BEHAVIORAL_GUIDANCE: readonly PositionGuidance[] = [
  { position: 'Internal Auditor', competency: 'detect_escalate_prevent', competencyLabel: 'Detection, escalation and prevention', explore: 'An overlooked exception or weak control', demonstrates: 'Detection, escalation and prevention', keywords: ['internal audit', 'auditor', 'audit', 'internal control', 'control testing', 'compliance'] },
  { position: 'Assistant Controller', competency: 'accountability_close_process', competencyLabel: 'Accountability and changes to the process', explore: 'A close or reporting delay', demonstrates: 'Accountability and changes to the process', keywords: ['assistant controller', 'controller', 'month-end close', 'month end', 'close process', 'financial reporting', 'reporting delay'] },
  { position: 'Credit Analyst', competency: 'risk_judgment_incomplete_info', competencyLabel: 'Risk judgment and checking assumptions', explore: 'A decision made with incomplete information', demonstrates: 'Risk judgment and checking assumptions', keywords: ['credit analyst', 'credit analysis', 'credit', 'loan', 'underwriting', 'borrower'] },
  { position: 'Financial Analyst', competency: 'forecast_testing', competencyLabel: 'How the estimate was tested and revised', explore: 'An inaccurate forecast assumption', demonstrates: 'How the estimate was tested and revised', keywords: ['financial analyst', 'fp&a', 'forecast', 'variance', 'budget model', 'financial planning'] },
  { position: 'Accounting Manager', competency: 'delegation_follow_through', competencyLabel: 'Leadership and follow-through', explore: 'A delegation or capacity problem', demonstrates: 'Leadership and follow-through', keywords: ['accounting manager', 'manager', 'supervis', 'team lead', 'delegat', 'direct report'] },
  { position: 'Staff Accountant', competency: 'accuracy_correction_review', competencyLabel: 'Accuracy, correction and review', explore: 'A posting or reconciliation error', demonstrates: 'Accuracy, correction and review', keywords: ['staff accountant', 'accountant', 'bookkeep', 'reconcil', 'journal entry', 'posting', 'general ledger'] },
];

export interface JobForBehavioral { title: string; posting?: string; duties?: string }
export interface ResearchFactForAnswer { claim: string; kind: 'employer_claim' | 'third_party' | 'inferred'; url?: string; date?: string; passage?: string }
export interface EmployerResearchForAnswer {
  priorities?: Array<{ priority: string; sources?: Array<{ title?: string; url?: string; date?: string }>; candidateExperience?: string }>;
  facts?: ResearchFactForAnswer[];
  verifiedIdentity?: boolean;
  unknown?: string[];
}
export interface CompetencyMatch { guidance: PositionGuidance; matchedOn: 'title' | 'duties' | 'research' | 'default' }
export type BehavioralFocus = 'documentation' | 'deadlines' | 'client' | 'none';

const matches = (text: string, guidance: PositionGuidance): boolean => guidance.keywords.some((word) => text.includes(word));
const DEFAULT_GUIDANCE = BEHAVIORAL_GUIDANCE[5];

/** Infers the competency from the actual job title/duties first, then from the employer research. */
export function inferCompetency(job: JobForBehavioral, research?: EmployerResearchForAnswer): CompetencyMatch {
  const title = (job.title ?? '').toLowerCase();
  const titleHit = BEHAVIORAL_GUIDANCE.find((item) => matches(title, item));
  if (titleHit) return { guidance: titleHit, matchedOn: 'title' };
  const duties = `${job.posting ?? ''} ${job.duties ?? ''}`.toLowerCase();
  const dutyHit = BEHAVIORAL_GUIDANCE.find((item) => matches(duties, item));
  if (dutyHit) return { guidance: dutyHit, matchedOn: 'duties' };
  const researchText = `${(research?.priorities ?? []).map((p) => p.priority).join(' ')} ${(research?.facts ?? []).map((f) => f.claim).join(' ')}`.toLowerCase();
  const researchHit = BEHAVIORAL_GUIDANCE.find((item) => matches(researchText, item));
  if (researchHit) return { guidance: researchHit, matchedOn: 'research' };
  return { guidance: { ...DEFAULT_GUIDANCE, position: 'Professional role' }, matchedOn: 'default' };
}

const FAILURE_QUESTION = /\b(fail(?:ure|ed)?|mistake|setback|went wrong|disappoint(?:ed|ment)?|missed a deadline|overlooked|error you made|did not go well|didn't go well)\b/i;
export const isFailureQuestion = (question: string): boolean => FAILURE_QUESTION.test(question);

export const ALEX_BOOKKEEPING_QUESTION = 'When you took over bookkeeping work, was there a time you underestimated the cleanup or found a discrepancy later than you wanted?';

const PREFERRED_CATEGORIES: Record<CompetencyId, string[]> = {
  detect_escalate_prevent: ['internal_controls', 'financial_discrepancy', 'mistake', 'process_change'],
  accountability_close_process: ['missed_deadline', 'process_change', 'mistake', 'disagreement'],
  risk_judgment_incomplete_info: ['incomplete_information', 'financial_discrepancy', 'mistake'],
  forecast_testing: ['incomplete_information', 'mistake', 'process_change'],
  delegation_follow_through: ['disagreement', 'missed_deadline', 'difficult_client', 'process_change'],
  accuracy_correction_review: ['mistake', 'financial_discrepancy', 'internal_controls'],
};

const words = (text: string): Set<string> => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);
const sharedWords = (a: string, b: string): number => { const other = words(b); return [...words(a)].filter((word) => other.has(word)).length; };

export const hasOwnedSetback = (entry: ExperienceEntry): boolean => isSetbackCategory(entry.category)
  && entry.personalResponsibility && entry.personalActions.length > 0 && /\bI\b/.test(entry.personalActions.join(' '));

export interface ScoredExperience { experience: ExperienceEntry; score: number; fit: string }

/** Up to three confirmed, relevant stories. A failure question accepts only a story that owns a personal setback. */
export function selectBehavioralExperiences(input: {
  question: string; job: JobForBehavioral; entries: ExperienceEntry[]; research?: EmployerResearchForAnswer; limit?: number; allowPrivate?: boolean;
}): ScoredExperience[] {
  const guidance = inferCompetency(input.job, input.research).guidance;
  const competency = guidance.competency;
  const failure = isFailureQuestion(input.question);
  const limit = Math.max(1, Math.min(3, input.limit ?? 3));
  const preferred = PREFERRED_CATEGORIES[competency] ?? [];
  const scored = input.entries
    .filter((entry) => entry.lastConfirmedAt > 0 && isShareableExperience(entry, input.allowPrivate))
    .filter((entry) => !failure || hasOwnedSetback(entry))
    .map((entry) => {
      const haystack = `${entry.situation} ${entry.responsibility} ${entry.personalActions.join(' ')} ${entry.result} ${entry.lesson}`;
      let score = preferred.includes(entry.category) ? 4 : 0;
      if (entry.competencies.includes(competency)) score += 3;
      if (failure && hasOwnedSetback(entry)) score += 2;
      score += Math.min(6, sharedWords(input.question, haystack));
      if (entry.category === 'accomplishment' && failure) score -= 4;
      const evidence = entry.personalActions[0] ?? entry.result;
      const fit = evidence ? `Shows ${guidance.competencyLabel.toLowerCase()}: ${cut(evidence, 120)}` : `Matches ${competency}`;
      return { experience: entry, score, fit };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.experience.lastConfirmedAt - a.experience.lastConfirmedAt);
  return scored.slice(0, limit);
}

const cut = (text: string, max: number): string => (text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`);
const ensureSentence = (text: string): string => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
};
const lowerFirst = (text: string): string => (text ? `${text.charAt(0).toLowerCase()}${text.slice(1)}` : text);
const asAction = (text: string): string => (/^(I|My|We)\b/.test(text) ? text : `I ${text}`);
const asResponsibility = (text: string): string => {
  if (/^(I|My|We)\b/.test(text)) return text;
  if (/^responsible\b/i.test(text)) return `I was ${lowerFirst(text)}`;
  return `My responsibility was to ${lowerFirst(text)}`;
};

export type FocusKeywords = 'documentation' | 'deadlines' | 'client';
const FOCUS_WORDS: Record<FocusKeywords, RegExp> = {
  documentation: /document|control|audit|review|log|evidence|escalat|reconcil|check|record/i,
  deadlines: /deadline|close|month|schedul|priorit|plan|time|communicat|team|deliver/i,
  client: /client|customer|relationship|listen|expectation|explain|patient/i,
};
const FOCUS_EXPLANATION: Record<BehavioralFocus, string> = {
  documentation: 'This employer stresses documentation and controls, so the answer leads with the checks and records.',
  deadlines: 'This employer stresses close and reporting deadlines, so the answer leads with planning and follow-through.',
  client: 'This employer stresses client work, so the answer leads with communication and expectations.',
  none: '',
};

function focusFrom(input: { employerFocus?: BehavioralFocus; research?: EmployerResearchForAnswer }): BehavioralFocus {
  if (input.employerFocus && input.employerFocus !== 'none') return input.employerFocus;
  const text = `${(input.research?.priorities ?? []).map((p) => p.priority).join(' ')} ${(input.research?.facts ?? []).map((f) => f.claim).join(' ')}`.toLowerCase();
  if (!text.trim()) return 'none';
  if (FOCUS_WORDS.documentation.test(text)) return 'documentation';
  if (FOCUS_WORDS.deadlines.test(text)) return 'deadlines';
  if (FOCUS_WORDS.client.test(text)) return 'client';
  return 'none';
}

function orderActionsForFocus(actions: string[], focus: BehavioralFocus): string[] {
  if (focus === 'none') return actions;
  const pattern = FOCUS_WORDS[focus];
  return actions.map((text, index) => ({ text, index, hit: pattern.test(text) ? 1 : 0 }))
    .sort((a, b) => b.hit - a.hit || a.index - b.index).map((item) => item.text);
}

interface AnswerPart { role: 'situation' | 'responsibility' | 'action' | 'result' | 'lesson'; text: string }

const joinParts = (parts: AnswerPart[]): string => parts.map((part) => part.text).filter(Boolean).join(' ');
const CORRECTIVE = /\b(correct(?:ed|ion)?|fix(?:ed)?|chang(?:ed|e)|add(?:ed)?|prevent(?:ed)?|resolv(?:ed)?|reconcil(?:ed)?|escalat(?:ed)?|review(?:ed)?|implement(?:ed)?|updat(?:ed)?|trained?)\b/i;

function compressPart(text: string, room: number): string {
  let out = text.replace(/^(as a result|after that|then|in the end|finally|so)\s*,?\s*/i, '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  if (out.length <= room) return ensureSentence(out);
  const tokens = out.split(' ');
  const kept: string[] = []; let used = 0;
  for (const word of tokens) { if (used + word.length + 1 > Math.max(8, room - 1)) break; kept.push(word); used += word.length + 1; }
  out = `${kept.join(' ').replace(/[,;:]$/, '')}…`;
  return out.length <= room ? out : out.slice(0, Math.max(1, room));
}

/** Fits an answer into a field limit, keeping the corrective action and the lesson whole whenever possible. */
export function fitTaggedAnswer(parts: AnswerPart[], limit: number): { text: string; intact: boolean } {
  const max = Math.max(40, Math.floor(limit));
  const full = joinParts(parts);
  if (full.length <= max) return { text: full, intact: true };
  const lessonIdx = parts.map((p) => p.role).lastIndexOf('lesson');
  const actionIdxs = parts.map((p, i) => (p.role === 'action' ? i : -1)).filter((i) => i >= 0);
  const correctiveIdx = [...actionIdxs].reverse().find((i) => CORRECTIVE.test(parts[i].text)) ?? actionIdxs[actionIdxs.length - 1] ?? -1;
  const mandatory = [...new Set([correctiveIdx, lessonIdx].filter((i) => i >= 0))];
  const essentials = mandatory.length ? mandatory : [0];
  const essentialText = joinParts(essentials.map((i) => parts[i]));
  if (essentialText.length > max) {
    const per = Math.floor((max - (essentials.length - 1)) / essentials.length);
    const shortened = essentials.map((i) => ({ ...parts[i], text: compressPart(parts[i].text, per) }));
    return { text: cut(joinParts(shortened), max), intact: false };
  }
  const chosen = new Set<number>(essentials);
  const priority = [
    parts.map((p) => p.role).lastIndexOf('result'),
    ...actionIdxs.filter((i) => !chosen.has(i)).reverse(),
    parts.findIndex((p) => p.role === 'responsibility'),
    parts.findIndex((p) => p.role === 'situation'),
    ...parts.map((_, i) => i).filter((i) => !chosen.has(i) && !essentials.includes(i)),
  ].filter((i) => i >= 0);
  for (const idx of priority) {
    if (chosen.has(idx)) continue;
    const trial = [...chosen, idx].sort((a, b) => a - b).map((i) => parts[i]);
    if (joinParts(trial).length <= max) chosen.add(idx);
  }
  return { text: cut(joinParts([...chosen].sort((a, b) => a - b).map((i) => parts[i])), max), intact: true };
}

/** Fits plain text into a field limit, keeping the opening and the last two sentences (result/lesson) first. */
export function fitFieldAnswer(text: string, limit: number): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const sentences = clean.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length <= 1) return cut(clean, Math.max(1, Math.floor(limit)));
  const parts: AnswerPart[] = sentences.map((sentence, index) => {
    if (index === 0) return { role: 'situation', text: sentence };
    if (index === sentences.length - 1) return { role: 'lesson', text: sentence };
    return { role: index === sentences.length - 2 ? 'action' : 'responsibility', text: sentence };
  });
  return fitTaggedAnswer(parts, limit).text;
}

export interface ReviewCitation { label: string; url?: string; date?: string; kind: ResearchFactForAnswer['kind'] | 'priority_source' }
export interface SupportingFact { claim: string; fact: string; experienceId: string }
export interface BehavioralAnswerInput {
  job: JobForBehavioral;
  question: string;
  experiences: ExperienceEntry[];
  employerResearch?: EmployerResearchForAnswer;
  fieldLimit?: number;
  allowPrivate?: boolean;
  employerFocus?: BehavioralFocus;
  clientNames?: string[];
  includeCitationsInAnswer?: boolean;
  limit?: number;
}
export interface BehavioralAnswerResult {
  status: 'answered' | 'needs_example';
  competency: CompetencyId;
  guidance: PositionGuidance;
  questionForUser?: string;
  selected: ScoredExperience[];
  fitExplanation: string;
  answers?: { full: string; form: string; spoken: string; fieldLimit: number; withinLimit: boolean };
  reviewPane: { citations: ReviewCitation[]; supportingFacts: SupportingFact[]; researchNotes: string[]; otherOptions: Array<{ id: string; fit: string }> };
  warnings: string[];
  askBeforeSaving: true;
}

const citationsFrom = (research?: EmployerResearchForAnswer): ReviewCitation[] => {
  if (!research) return [];
  const out: ReviewCitation[] = [];
  const seen = new Set<string>();
  const add = (item: ReviewCitation) => { const key = `${item.url ?? ''}|${item.label}`; if (!seen.has(key)) { seen.add(key); out.push(item); } };
  for (const fact of research.facts ?? []) add({ label: cut(fact.claim, 120), url: fact.url, date: fact.date, kind: fact.kind });
  for (const priority of research.priorities ?? []) {
    for (const source of priority.sources ?? []) add({ label: cut(`${priority.priority}: ${source.title ?? 'source'}`, 120), url: source.url, date: source.date, kind: 'priority_source' });
  }
  return out;
};

const sanitizeEntry = (entry: ExperienceEntry, clientNames: string[]): ExperienceEntry => ({
  ...entry,
  situation: redactSensitive(entry.situation, { clientNames }).text,
  responsibility: redactSensitive(entry.responsibility, { clientNames }).text,
  personalActions: entry.personalActions.map((action) => redactSensitive(action, { clientNames }).text),
  teamOutcomes: redactSensitive(entry.teamOutcomes, { clientNames }).text,
  result: redactSensitive(entry.result, { clientNames }).text,
  lesson: redactSensitive(entry.lesson, { clientNames }).text,
});

function answerParts(entry: ExperienceEntry, focus: BehavioralFocus): AnswerPart[] {
  const actions = orderActionsForFocus(entry.personalActions.filter(Boolean), focus);
  const resultText = ensureSentence(entry.result);
  const missingNumbers = entry.confirmedNumbers.filter((number) => number && !`${resultText} ${actions.join(' ')}`.includes(number));
  const result = resultText ? `${resultText}${missingNumbers.length ? ` Confirmed numbers: ${missingNumbers.join(', ')}.` : ''}` : '';
  const all: AnswerPart[] = [
    { role: 'situation', text: ensureSentence(entry.situation) },
    { role: 'responsibility', text: ensureSentence(asResponsibility(entry.responsibility)) },
    ...actions.map((action): AnswerPart => ({ role: 'action', text: ensureSentence(asAction(action)) })),
    { role: 'result', text: result },
    { role: 'lesson', text: ensureSentence(entry.lesson) },
  ];
  return all.filter((part) => part.text);
}

function supportingFactsOf(entry: ExperienceEntry): SupportingFact[] {
  const out: SupportingFact[] = [];
  const add = (claim: string, fact: string) => { if (fact.trim()) out.push({ claim, fact, experienceId: entry.id }); };
  add('Situation', entry.situation);
  add('Responsibility', entry.responsibility);
  entry.personalActions.forEach((action) => add('Personal action', action));
  add('Result', [entry.result, ...entry.confirmedNumbers].filter(Boolean).join(' '));
  add('Lesson', entry.lesson);
  return out;
}

/** Produces an editable first-person answer, a form-length answer and a spoken answer, or asks for a real example. */
export function buildBehavioralAnswer(input: BehavioralAnswerInput): BehavioralAnswerResult {
  const match = inferCompetency(input.job, input.employerResearch);
  const failure = isFailureQuestion(input.question);
  const selected = selectBehavioralExperiences({ question: input.question, job: input.job, entries: input.experiences, research: input.employerResearch, limit: input.limit, allowPrivate: input.allowPrivate });
  const citations = citationsFrom(input.employerResearch);
  const researchNotes = [
    ...(input.employerResearch?.unknown ?? []).map((item) => `Unknown: ${item}`),
    ...(input.employerResearch?.priorities ?? []).map((p) => `Priority "${p.priority}": ${p.candidateExperience ?? 'no confirmed candidate experience linked yet'}`),
  ];
  const warnings: string[] = [];
  if (input.employerResearch && input.employerResearch.verifiedIdentity === false) warnings.push('Employer identity is not verified. Keep the employer name out of the personal story.');
  const reviewPane = { citations, supportingFacts: [] as SupportingFact[], researchNotes, otherOptions: selected.slice(1).map((item) => ({ id: item.experience.id, fit: item.fit })) };
  if (!selected.length) {
    const questionForUser = failure
      ? `Tell me about a real time you personally missed something or made a mistake as a ${input.job.title || match.guidance.position}. What did you miss, how did you find it, who was affected, how did you correct it, and what changed afterward?`
      : `Tell me about a real situation where you ${lowerFirst(match.guidance.explore)} as a ${input.job.title || match.guidance.position}. What did you personally do, and what happened?`;
    return { status: 'needs_example', competency: match.guidance.competency, guidance: match.guidance, questionForUser, selected: [], fitExplanation: 'No confirmed story fits this question yet. Ask for a real example before drafting an answer.', reviewPane, warnings, askBeforeSaving: true };
  }
  const focus = focusFrom({ employerFocus: input.employerFocus, research: input.employerResearch });
  const clientNames = input.clientNames ?? [];
  const top = sanitizeEntry(selected[0].experience, clientNames);
  const parts = answerParts(top, focus);
  const full = joinParts(parts);
  const limit = Math.max(40, Math.floor(input.fieldLimit ?? 500));
  const fitted = fitTaggedAnswer(parts, limit);
  const spokenParts: AnswerPart[] = [
    ...parts.filter((p) => p.role === 'situation' || p.role === 'responsibility'),
    ...parts.filter((p) => p.role === 'action').slice(0, 2),
    ...parts.filter((p) => p.role === 'result' || p.role === 'lesson'),
  ];
  const spokenBody = joinParts(spokenParts);
  let spoken = spokenBody ? `So, ${lowerFirst(spokenBody)}` : '';
  let fullWithCitations = full;
  if (input.includeCitationsInAnswer && citations.length) {
    const refs = citations.map((c, i) => `[${i + 1}] ${[c.label, c.url, c.date].filter(Boolean).join(' - ')}`).join('; ');
    fullWithCitations = `${full}\n\nSources: ${refs}`;
    spoken = `${spoken} Sources: ${citations.map((c, i) => `[${i + 1}] ${c.url ?? c.label}`).join('; ')}`;
  }
  if (!fitted.intact) warnings.push('The field limit is too short to keep the corrective action and lesson whole. Shorten the story or use a larger field.');
  if (!entriesHaveFacts(top)) warnings.push('This story is missing key details. Ask a follow-up before using it.');
  const fitLead = entryLead(top, focus);
  const fitExplanation = [
    `Strongest fit: this story shows ${match.guidance.demonstrates.toLowerCase()} through: ${fitLead}`,
    FOCUS_EXPLANATION[focus],
  ].filter(Boolean).join(' ');
  return {
    status: 'answered', competency: match.guidance.competency, guidance: match.guidance, selected,
    fitExplanation,
    answers: { full: fullWithCitations, form: fitted.text, spoken, fieldLimit: limit, withinLimit: fitted.text.length <= limit },
    reviewPane: { ...reviewPane, supportingFacts: supportingFactsOf(top) },
    warnings, askBeforeSaving: true,
  };
}

const entriesHaveFacts = (entry: ExperienceEntry): boolean => !!entry.situation && entry.personalActions.length > 0 && !!entry.result;
const entryLead = (entry: ExperienceEntry, focus: BehavioralFocus): string => {
  const action = orderActionsForFocus(entry.personalActions, focus)[0] ?? entry.result ?? entry.situation;
  return cut(action, 140);
};
