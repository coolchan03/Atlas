/**
 * Interview preparation and follow-up (Atlantis job assistant, Part 2 section 6).
 * Interview practice always reopens the exact submitted documents and answers. New employer research is appended
 * to a history without rewriting the submitted snapshot, and a newer resume never replaces the submitted version.
 * Drafts only: sending a thank-you note is always a separate action.
 */
import { isRealConfirmationRef } from './submissionChecks';

export interface SubmittedApplicationSnapshot {
  jobId: string;
  employer: string;
  requisitionId: string;
  title: string;
  submittedAt: number;
  confirmationRef: string;
  resume: { id: string; version: string; text: string };
  coverLetter?: { version: string; text: string };
  answers: Array<{ id: string; question?: string; version: string; text: string }>;
  posting?: string;
  employerBrief?: string;
}
export interface ResearchFact { claim: string; kind: 'employer_claim' | 'third_party' | 'inferred'; url?: string; date?: string; passage?: string }
export interface EmployerResearchSnapshot {
  researchedAt: number;
  brief?: string;
  facts?: ResearchFact[];
  priorities?: Array<{ priority: string; sources?: Array<{ title?: string; url?: string; date?: string }> }>;
  unknown?: string[];
  verifiedIdentity?: boolean;
}
export interface InterviewPrepRecord {
  snapshot: SubmittedApplicationSnapshot;
  invitationAt: number;
  researchHistory: EmployerResearchSnapshot[];
  /** A newer resume kept aside. It never replaces the submitted version. */
  currentResume?: { id: string; version: string; text: string };
  history: Array<{ at: number; event: string }>;
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Opens interview preparation from a confirmed submission. Rejects an unconfirmed or placeholder submission. */
export function openInterviewPrep(input: { snapshot: SubmittedApplicationSnapshot; invitationAt: number; research?: EmployerResearchSnapshot; currentResume?: { id: string; version: string; text: string } }): InterviewPrepRecord {
  const { snapshot, invitationAt } = input;
  if (!isRealConfirmationRef(snapshot.confirmationRef) || !snapshot.submittedAt) {
    throw new Error('Interview preparation needs a confirmed submission snapshot with a real confirmation reference.');
  }
  const researchHistory = input.research ? [clone(input.research)] : [];
  return {
    snapshot: clone(snapshot),
    invitationAt,
    researchHistory,
    ...(input.currentResume ? { currentResume: clone(input.currentResume) } : {}),
    history: [{ at: invitationAt, event: 'Opened interview preparation from the exact submitted application.' }],
  };
}

/** Appends fresher employer research. The submitted snapshot and earlier research stay unchanged. */
export function refreshEmployerResearch(record: InterviewPrepRecord, research: EmployerResearchSnapshot, at: number): InterviewPrepRecord {
  return {
    ...record,
    researchHistory: [...record.researchHistory, clone(research)],
    history: [...record.history, { at, event: 'Employer research refreshed; the submitted application record was not rewritten.' }],
  };
}

export const latestResearch = (record: InterviewPrepRecord): EmployerResearchSnapshot | undefined => record.researchHistory[record.researchHistory.length - 1];

const TECHNICAL_TOPICS: Array<{ match: RegExp; question: string }> = [
  { match: /reconcil|bank rec|tie[- ]?out/i, question: 'Walk through how you reconcile an account, including how you find and clear an unexplained difference.' },
  { match: /internal control|control testing|audit/i, question: 'Describe how you would test one internal control and what evidence you would keep.' },
  { match: /gaap|financial statement|closing|close/i, question: 'Explain one month-end close check you rely on and why it catches errors early.' },
  { match: /journal entr|posting|ledger/i, question: 'How do you check a journal entry for accuracy, approval and period cutoff?' },
  { match: /credit|loan|borrower|underwriting/i, question: 'How would you assess a borrower when some financial information is missing?' },
  { match: /forecast|budget|variance/i, question: 'How do you test a forecast assumption and explain a large variance?' },
  { match: /payroll|tax|sales tax/i, question: 'What checks would you run on a payroll or tax reconciliation before filing?' },
  { match: /excel|spreadsheet|data/i, question: 'Describe how you validate a spreadsheet calculation before relying on its result.' },
];

const technicalTopicsFor = (snapshot: SubmittedApplicationSnapshot): Array<{ topic: string; prompt: string; source: string }> => {
  const text = `${snapshot.title} ${snapshot.posting ?? ''}`;
  const found = TECHNICAL_TOPICS.filter((topic) => topic.match.test(text)).map((topic) => ({ topic: snapshot.title, prompt: topic.question, source: 'Posting or role title' }));
  if (found.length) return found;
  return [{ topic: snapshot.title, prompt: `Walk through a technical problem typical for the ${snapshot.title} role and explain how you would check your work.`, source: 'Role title' }];
};

const followUpsFor = (kind: LikelyQuestion['kind']): string[] => {
  if (kind === 'behavioral') return ['What did you personally do?', 'What was the result, in confirmed facts or numbers?', 'What changed afterward?'];
  if (kind === 'technical') return ['What assumption did you check first?', 'What would you do differently with incomplete data?'];
  return ['How would you measure success in the first 90 days?', 'What would you prioritize first, and why?'];
};

export interface LikelyQuestion { question: string; kind: 'behavioral' | 'technical' | 'role' | 'company'; evidenceAnswer?: string; sourceNote?: string; followUps: string[] }
export interface InterviewPackOptions {
  postedPay?: string;
  approvedRange?: { min?: number; max?: number };
  marketSources?: Array<{ label: string; value: string; url?: string }>;
  interviewerName?: string;
}
export interface InterviewPack {
  usesSubmission: {
    submittedAt: number; confirmationRef: string; resumeId: string; resumeVersion: string;
    coverLetterVersion: string; answerVersions: Record<string, string>; requisitionId: string;
  };
  companyBriefing: string;
  likelyQuestions: LikelyQuestion[];
  technicalPractice: Array<{ topic: string; prompt: string; source: string }>;
  questionsForInterviewer: string[];
  salaryNotes: { postedPay?: string; approvedRange?: string; marketSources: Array<{ label: string; value: string; url?: string }>; suggestedQuestion: string; note: string };
  voiceMock: { enabled: true; turns: Array<{ question: string; followUps: string[] }>; note: string };
  thankYouDraft: string;
  sending: { action: null; note: string };
  notices: string[];
}

const money = (value: number): string => `$${Math.round(value).toLocaleString('en-US')}`;

function salarySection(options: InterviewPackOptions): InterviewPack['salaryNotes'] {
  const range = options.approvedRange;
  const rangeText = range && (range.min !== undefined || range.max !== undefined)
    ? `${range.min !== undefined ? money(range.min) : 'open'} - ${range.max !== undefined ? money(range.max) : 'open'}` : undefined;
  const sources = options.marketSources ?? [];
  const parts: string[] = [];
  if (options.postedPay?.trim()) parts.push(`The posted pay is ${options.postedPay.trim()}.`);
  if (rangeText) parts.push(`Your approved range is ${rangeText}.`);
  else parts.push('No approved range is on file.');
  if (sources.length) parts.push(`Market sources: ${sources.map((source) => `${source.label}: ${source.value}${source.url ? ` (${source.url})` : ''}`).join('; ')}.`);
  else parts.push('No market source is on file; no market figure is assumed.');
  const suggestedQuestion = options.postedPay?.trim() && rangeText
    ? `Could you explain how the posted range (${options.postedPay.trim()}) maps to experience and responsibilities?`
    : 'What pay range is approved for this role, and how does the range map to experience?';
  return {
    ...(options.postedPay?.trim() ? { postedPay: options.postedPay.trim() } : {}),
    ...(rangeText ? { approvedRange: rangeText } : {}),
    marketSources: sources,
    suggestedQuestion,
    note: `${parts.join(' ')} Discuss pay only with approved facts; ask the person before naming an unapproved figure.`,
  };
}

function likelyQuestionsFor(record: InterviewPrepRecord, research?: EmployerResearchSnapshot): LikelyQuestion[] {
  const questions: LikelyQuestion[] = [];
  for (const answer of record.snapshot.answers) {
    questions.push({
      question: answer.question?.trim() || `Submitted answer for the ${record.snapshot.title} application`,
      kind: 'behavioral',
      evidenceAnswer: answer.text,
      sourceNote: `Submitted answer, version ${answer.version}; used exactly as submitted.`,
      followUps: followUpsFor('behavioral'),
    });
  }
  for (const priority of research?.priorities ?? []) {
    questions.push({
      question: `How would you address ${priority.priority.trim().replace(/\.$/, '')} in the ${record.snapshot.title} role?`,
      kind: 'role',
      sourceNote: priority.sources?.[0]?.url ? `Based on employer research: ${priority.sources[0].url}` : 'Based on the saved employer research.',
      followUps: followUpsFor('role'),
    });
  }
  if (!questions.some((item) => item.kind === 'behavioral')) {
    questions.push({ question: `Tell me about a real experience that fits the ${record.snapshot.title} role.`, kind: 'behavioral', sourceNote: 'No submitted behavioral answer was saved; use a confirmed story.', followUps: followUpsFor('behavioral') });
  }
  return questions;
}

function questionsForInterviewer(record: InterviewPrepRecord, research?: EmployerResearchSnapshot): string[] {
  const out = [`What does success look like in the ${record.snapshot.title} role in the first 90 days?`];
  for (const priority of research?.priorities ?? []) out.push(`How does the team handle ${priority.priority.trim().replace(/\.$/, '').toLowerCase()} today?`);
  if (research?.unknown?.length) out.push(`What can you share about ${research.unknown[0].replace(/\.$/, '').toLowerCase()}?`);
  out.push('How does the team review work and give feedback?', 'What are the biggest priorities for this role in the first year?');
  return [...new Set(out)];
}

/** Builds the full interview pack from the submitted snapshot and the latest research. Drafts only. */
export function buildInterviewPack(record: InterviewPrepRecord, options: InterviewPackOptions = {}): InterviewPack {
  const research = latestResearch(record);
  const snapshot = record.snapshot;
  const notices: string[] = [];
  const current = record.currentResume;
  if (current && (current.id !== snapshot.resume.id || current.version !== snapshot.resume.version || current.text !== snapshot.resume.text)) {
    notices.push('The current resume differs from the submitted version. Practice uses the exact submitted version; the new resume stays intact.');
  }
  if (current && !notices.length) notices.push('Interview practice uses the exact submitted documents and answers.');
  if (research?.verifiedIdentity === false) notices.push('Employer identity is not fully verified. Check company facts before repeating them.');
  if (!research) notices.push('No employer research is saved yet. The briefing uses only the submitted posting and application.');
  const answerVersions: Record<string, string> = {};
  for (const answer of snapshot.answers) answerVersions[answer.id] = answer.version;
  const briefingParts = [
    research?.brief?.trim() || snapshot.employerBrief?.trim() || `No verified employer brief is saved yet for ${snapshot.employer}. Use verified posting details and show what is unknown.`,
    ...(research?.priorities ?? []).map((priority) => `Priority: ${priority.priority}`),
    ...(research?.unknown ?? []).map((item) => `Unknown: ${item}`),
  ];
  const likelyQuestions = likelyQuestionsFor(record, research);
  const technicalPractice = technicalTopicsFor(snapshot);
  const salaryNotes = salarySection(options);
  const interviewer = options.interviewerName?.trim() || 'hiring team';
  const thankYouDraft = [
    `Dear ${interviewer},`,
    '',
    `Thank you for the conversation about the ${snapshot.title} role at ${snapshot.employer}. I appreciated learning more about [the topic we discussed].`,
    '[Add one specific detail from the conversation.]',
    '',
    'Best regards,',
    '[Your name]',
  ].join('\n');
  return {
    usesSubmission: {
      submittedAt: snapshot.submittedAt, confirmationRef: snapshot.confirmationRef, resumeId: snapshot.resume.id,
      resumeVersion: snapshot.resume.version, coverLetterVersion: snapshot.coverLetter?.version ?? '',
      answerVersions, requisitionId: snapshot.requisitionId,
    },
    companyBriefing: briefingParts.filter(Boolean).join('\n'),
    likelyQuestions,
    technicalPractice,
    questionsForInterviewer: questionsForInterviewer(record, research),
    salaryNotes,
    voiceMock: {
      enabled: true,
      turns: likelyQuestions.slice(0, 6).map((item) => ({ question: item.question, followUps: item.followUps })),
      note: 'Voice mock turns come from the submitted application and saved employer research. Follow-ups probe for personal action, result and lesson; they add no invented facts.',
    },
    thankYouDraft,
    sending: { action: null, note: 'Sending is separate. This is a draft only; Atlantis does not send messages.' },
    notices,
  };
}

/** The exact submitted answer text for a question id, or undefined when it was not submitted. */
export const submittedAnswerText = (record: InterviewPrepRecord, answerId: string): string | undefined =>
  record.snapshot.answers.find((answer) => answer.id === answerId)?.text;
