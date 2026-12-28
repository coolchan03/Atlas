/**
 * Application form planning (Atlantis job assistant, Part 2 section 5).
 * Fills only confirmed profile data and documented facts. Asks when a gap or conflict exists,
 * leaves sensitive disclosures and attestations for the person, and keeps completed fields for resume.
 */
import { fitFieldAnswer } from './behavioral';
import { DEFAULT_SUBMISSION_POLICY, type SubmissionPolicy } from './applicationEvidence';

export type ApplicationFieldKind =
  | 'contact' | 'employment' | 'education' | 'software' | 'certification' | 'years_experience'
  | 'why_company' | 'behavioral' | 'technical' | 'pay' | 'sensitive' | 'attestation' | 'signature' | 'identity';
export type FieldStatus = 'fill' | 'ask' | 'leave_blank' | 'pause';

export interface ApplicationFormField {
  id: string;
  label: string;
  kind: ApplicationFieldKind;
  required?: boolean;
  maxLength?: number;
  /** True when the form accepts one number only (for example an expected salary box). */
  numeric?: boolean;
  /** False when the employer forbids outside help for this answer. */
  outsideAssistanceAllowed?: boolean;
}
/** The form the application assistant plans against when no site adapter supplies real field names. */
export const APPLICATION_FORM_FIELDS: ApplicationFormField[] = [
  { id: 'name', label: 'Full name', kind: 'contact', required: true },
  { id: 'email', label: 'Email', kind: 'contact', required: true },
  { id: 'phone', label: 'Phone', kind: 'contact' },
  { id: 'employment', label: 'Employment history', kind: 'employment', required: true },
  { id: 'education', label: 'Education', kind: 'education' },
  { id: 'software', label: 'Software and tools', kind: 'software' },
  { id: 'certifications', label: 'Certifications', kind: 'certification' },
  { id: 'why_company', label: 'Why do you want to work here?', kind: 'why_company', required: true },
  { id: 'behavioral', label: 'Tell me about a failure', kind: 'behavioral', required: true, maxLength: 500 },
  { id: 'technical', label: 'Technical question', kind: 'technical' },
  { id: 'pay', label: 'Desired salary range', kind: 'pay' },
  { id: 'sensitive', label: 'Voluntary disclosures', kind: 'sensitive' },
  { id: 'signature', label: 'Applicant signature or attestation', kind: 'signature', required: true },
  { id: 'identity', label: 'Identity confirmation', kind: 'identity', required: true },
];

export interface ProfileEmployment { employer: string; title: string; start: string; end?: string }
export interface ProfileEducation { school: string; degree: string; year?: string }
export interface ProfileSkill { name: string; years?: number; documented: boolean; source?: string }
export interface ProfileCertification { name: string; date?: string; verified: boolean; source?: string }
export interface ApplicationProfile {
  name?: string; email?: string; phone?: string; location?: string;
  employment?: ProfileEmployment[]; education?: ProfileEducation[]; skills?: ProfileSkill[]; certifications?: ProfileCertification[];
  yearsExperience?: Record<string, number>;
  approvedSalaryRange?: { min?: string; max?: string };
  sensitiveChoices?: Record<string, string>;
}
export interface ApplicationResearch { facts?: Array<{ claim: string; kind: 'employer_claim' | 'third_party' | 'inferred'; url?: string; date?: string }> }
export interface WhyCompanyInput { verifiedFact: string; sourceUrl?: string; goal: string; example: string }

export interface ApplicationPlanInput {
  form: ApplicationFormField[];
  profile: ApplicationProfile;
  job: { employer: string; title: string; posting?: string; requisitionId?: string };
  employerResearch?: ApplicationResearch;
  whyCompany?: WhyCompanyInput;
  behavioralAnswers?: Record<string, string>;
  technicalAnswers?: Record<string, string>;
  pay?: { posted?: string; market?: Array<{ label: string; value: string; url?: string }> };
  /** Previously filled or saved values; they are restored when the form resumes. */
  preserveProgress?: Record<string, string>;
  now?: number;
}
export interface FieldPlan extends ApplicationFormField {
  status: FieldStatus;
  value?: string;
  question?: string;
  reason?: string;
  source?: string;
  savedValue?: string;
  notes: string[];
}
export interface ApplicationPlan {
  fields: FieldPlan[];
  completed: Record<string, string>;
  progress: Record<string, string>;
  blocking: FieldPlan[];
  paused: boolean;
  readyForReview: boolean;
  policyDefault: SubmissionPolicy;
}

interface PlanContext {
  profile: ApplicationProfile;
  job: ApplicationPlanInput['job'];
  employerResearch?: ApplicationResearch;
  whyCompany?: WhyCompanyInput;
  behavioralAnswers: Record<string, string>;
  technicalAnswers: Record<string, string>;
  pay?: ApplicationPlanInput['pay'];
  nowYear: number;
}

const sentence = (text: string): string => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
};
const plan = (field: ApplicationFormField, status: FieldStatus, extra: Partial<FieldPlan> = {}): FieldPlan => ({ ...field, status, notes: [], ...extra });

const yearsOf = (value?: string): number | null => {
  if (!value) return null;
  if (/present|current|now/i.test(value)) return 2026;
  const m = /(\d{4})/.exec(value);
  return m ? Number(m[1]) : null;
};

function employmentIssues(items: ProfileEmployment[]): string[] {
  const issues: string[] = [];
  const sorted = items.map((item) => ({ item, start: yearsOf(item.start), end: yearsOf(item.end) ?? 2026 }))
    .filter((row) => row.start !== null).sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
  let previousEnd: number | null = null;
  for (const row of sorted) {
    const start = row.start as number;
    if (previousEnd !== null && start < previousEnd) issues.push(`Dates overlap around ${start} for ${row.item.employer}; confirm the correct dates.`);
    else if (previousEnd !== null && start - previousEnd > 1) issues.push(`There is a gap between ${previousEnd} and ${start}. Confirm what you did during that time.`);
    previousEnd = Math.max(previousEnd ?? 0, row.end);
  }
  return issues;
}

function contactValue(field: ApplicationFormField, profile: ApplicationProfile): string {
  const label = field.label.toLowerCase();
  if (/e-?mail/.test(label)) return profile.email ?? '';
  if (/phone|mobile|cell/.test(label)) return profile.phone ?? '';
  if (/\bname\b/.test(label)) return profile.name ?? '';
  if (/city|location|address/.test(label)) return profile.location ?? '';
  return '';
}

function planContact(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const value = contactValue(field, ctx.profile);
  if (value.trim()) return plan(field, 'fill', { value, source: 'profile' });
  return plan(field, 'ask', { question: `What ${field.label.toLowerCase()} should go on the application?`, reason: 'Not in the confirmed profile.' });
}

function planEmployment(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const jobs = ctx.profile.employment ?? [];
  if (!jobs.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: 'Add your employment history to your profile.', reason: 'No confirmed employment history.' });
  const label = field.label.toLowerCase();
  const recentOnly = /most recent|current employer|current job|present employer/.test(label);
  const value = recentOnly
    ? `${jobs[0].title}, ${jobs[0].employer} (${jobs[0].start} - ${jobs[0].end ?? 'Present'})`
    : jobs.map((job) => `${job.title}, ${job.employer} (${job.start} - ${job.end ?? 'Present'})`).join('; ');
  const issues = recentOnly ? [] : employmentIssues(jobs);
  if (issues.length) return plan(field, 'ask', { value, question: issues[0], reason: 'Confirm the gap or date conflict before filling.' });
  return plan(field, 'fill', { value, source: 'profile' });
}

function planEducation(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const list = ctx.profile.education ?? [];
  if (!list.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: 'Add your education history to your profile.', reason: 'No confirmed education history.' });
  const value = list.map((item) => `${item.degree}, ${item.school}${item.year ? ` (${item.year})` : ''}`).join('; ');
  return plan(field, 'fill', { value, source: 'profile' });
}

function planSoftware(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const skills = ctx.profile.skills ?? [];
  const label = field.label.toLowerCase();
  const matched = skills.filter((skill) => label.includes(skill.name.toLowerCase()));
  const chosen = matched.length ? matched : (/software|tools|systems|applications/.test(label) ? skills : []);
  if (!chosen.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: `Which documented software or tools fit "${field.label}"?`, reason: 'No matching skill in the profile.' });
  const documented = chosen.filter((skill) => skill.documented && skill.source !== 'coursework');
  if (!documented.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: `Confirm your documented experience with ${chosen.map((s) => s.name).join(', ')}.`, reason: 'Not documented; coursework is not experience.' });
  const value = documented.map((skill) => `${skill.name}${skill.years ? ` (${skill.years} years)` : ''}`).join(', ');
  return plan(field, 'fill', { value, source: 'profile' });
}

function planCertification(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const certs = ctx.profile.certifications ?? [];
  const matched = certs.filter((cert) => field.label.toLowerCase().includes(cert.name.toLowerCase()));
  const chosen = matched.length ? matched : (/certif|licen/.test(field.label.toLowerCase()) ? certs : []);
  if (!chosen.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: 'Add any verified certification and its date.', reason: 'No verified certification in the profile.' });
  const verified = chosen.filter((cert) => cert.verified && cert.source !== 'coursework');
  if (!verified.length) return plan(field, field.required ? 'ask' : 'leave_blank', { question: 'Confirm the certification and its date. Coursework is not a credential.', reason: 'Not verified; never infer a credential from coursework.' });
  return plan(field, 'fill', { value: verified.map((cert) => `${cert.name}${cert.date ? ` (${cert.date})` : ''}`).join(', '), source: 'profile' });
}

function planYears(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const entries = Object.entries(ctx.profile.yearsExperience ?? {});
  const label = field.label.toLowerCase();
  const match = entries.find(([name]) => label.includes(name.toLowerCase()));
  if (match) return plan(field, 'fill', { value: `${match[1]} years`, source: 'profile' });
  return plan(field, field.required ? 'ask' : 'leave_blank', { question: `How many documented years of ${field.label.replace(/years.*/i, '').trim() || 'experience'} do you have?`, reason: 'Not in the confirmed profile.' });
}

function planWhyCompany(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const draft = ctx.whyCompany;
  if (!draft?.verifiedFact.trim()) return plan(field, 'ask', { question: `Which verified fact about ${ctx.job.employer} connects to your goal and an example?`, reason: 'Needs a verified employer fact first.' });
  const facts = ctx.employerResearch?.facts ?? [];
  if (facts.length) {
    const wanted = draft.verifiedFact.trim().toLowerCase();
    const match = facts.find((fact) => fact.kind !== 'inferred' && (fact.claim.toLowerCase().includes(wanted) || wanted.includes(fact.claim.toLowerCase())));
    if (!match) return plan(field, 'ask', { question: 'Use a verified employer fact from the research, not an inferred topic.', reason: 'The fact is not in the verified research.' });
  }
  if (!draft.goal.trim() || !draft.example.trim()) return plan(field, 'ask', { question: 'Connect that employer fact to a genuine goal and a real example.', reason: 'A goal and an example are needed.' });
  const value = `${sentence(draft.verifiedFact)} ${sentence(draft.goal)} ${sentence(draft.example)}`;
  return plan(field, 'fill', { value, source: draft.sourceUrl, notes: draft.sourceUrl ? [`Verified source: ${draft.sourceUrl}`] : [] });
}

function planAnswer(field: ApplicationFormField, ctx: PlanContext, kind: 'behavioral' | 'technical'): FieldPlan {
  const answers = kind === 'behavioral' ? ctx.behavioralAnswers : ctx.technicalAnswers;
  if (field.outsideAssistanceAllowed === false) {
    return plan(field, 'ask', { question: 'This employer does not allow outside assistance here. Answer this field yourself.', reason: 'Outside assistance restriction.' });
  }
  const raw = answers[field.id] ?? answers[field.label] ?? '';
  if (!raw.trim()) {
    const question = kind === 'behavioral'
      ? `Use a confirmed story to answer "${field.label}".`
      : `Add a checked technical answer for "${field.label}".`;
    return plan(field, 'ask', { question, reason: kind === 'behavioral' ? 'No confirmed story chosen for this field.' : 'No checked technical answer yet.' });
  }
  const value = field.maxLength ? fitFieldAnswer(raw, field.maxLength) : raw.trim();
  const notes = field.maxLength && value.length < raw.trim().length ? [`Shortened to the ${field.maxLength}-character limit, keeping the corrective action and lesson.`] : [];
  return plan(field, 'fill', { value, source: kind === 'behavioral' ? 'confirmed story' : 'checked reasoning', notes });
}

function parseMoney(value?: string): number | null {
  if (!value) return null;
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(k)?/i.exec(value.replace(/\$/g, ''));
  if (!m) return null;
  const base = Number(m[1].replace(/,/g, ''));
  return Number.isFinite(base) ? (m[2] ? base * 1000 : base) : null;
}
const money = (value: number): string => `$${Math.round(value).toLocaleString('en-US')}`;

function payNotes(ctx: PlanContext): string[] {
  const notes: string[] = [];
  if (ctx.pay?.posted) notes.push(`Posted pay: ${ctx.pay.posted}`);
  for (const source of ctx.pay?.market ?? []) notes.push(`Market (${source.label}): ${source.value}${source.url ? ` - ${source.url}` : ''}`);
  return notes;
}

function numericPayAsk(field: ApplicationFormField, range: { min: number | null; max: number | null }, notes: string[]): FieldPlan {
  const { min, max } = range;
  const single = min !== null && (max === null || min === max) ? min : null;
  if (single !== null) return plan(field, 'fill', { value: String(single), source: 'approved range', notes });
  const shown = max !== null && min !== null && min !== max ? `${money(min)} - ${money(max)}` : money(min ?? max ?? 0);
  return plan(field, 'ask', { question: `This form takes one number. Your approved range is ${shown}; which single figure do you approve?`, reason: 'The form forces a figure that is not approved.', notes });
}

function planPay(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const range = ctx.profile.approvedSalaryRange;
  const min = parseMoney(range?.min); const max = parseMoney(range?.max);
  const notes = payNotes(ctx);
  if (min === null && max === null) return plan(field, 'ask', { question: 'What pay range do you approve for this application? No approved range is on file.', reason: 'Never guess pay.', notes });
  if (field.numeric) return numericPayAsk(field, { min, max }, notes);
  const value = min !== null && max !== null && min !== max ? `${money(min)} - ${money(max)}` : money((min ?? max) as number);
  return plan(field, 'fill', { value, source: 'approved range', notes });
}

function planSensitive(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  const choice = ctx.profile.sensitiveChoices?.[field.id] ?? ctx.profile.sensitiveChoices?.[field.label];
  if (choice && choice.trim()) return plan(field, 'fill', { value: choice.trim(), source: 'explicit choice on file' });
  return plan(field, 'leave_blank', { reason: 'Sensitive or voluntary disclosure: leave for the person to answer. Never infer from a profile.' });
}

function planPaused(field: ApplicationFormField, jobTitle: string): FieldPlan {
  return plan(field, 'pause', { reason: `${jobTitle} needs the person's own review: "${field.label}". Completed fields are saved so they can resume.` });
}

function planField(field: ApplicationFormField, ctx: PlanContext): FieldPlan {
  if (field.kind === 'contact') return planContact(field, ctx);
  if (field.kind === 'employment') return planEmployment(field, ctx);
  if (field.kind === 'education') return planEducation(field, ctx);
  if (field.kind === 'software') return planSoftware(field, ctx);
  if (field.kind === 'certification') return planCertification(field, ctx);
  if (field.kind === 'years_experience') return planYears(field, ctx);
  if (field.kind === 'why_company') return planWhyCompany(field, ctx);
  if (field.kind === 'behavioral') return planAnswer(field, ctx, 'behavioral');
  if (field.kind === 'technical') return planAnswer(field, ctx, 'technical');
  if (field.kind === 'pay') return planPay(field, ctx);
  if (field.kind === 'sensitive') return planSensitive(field, ctx);
  return planPaused(field, field.kind === 'attestation' ? 'This attestation' : field.kind === 'signature' ? 'This signature' : 'This identity check');
}

/** Builds a plan for every form field. Missing facts ask a question; signature/sensitive fields never auto-fill. */
export function planApplicationFields(input: ApplicationPlanInput): ApplicationPlan {
  const ctx: PlanContext = {
    profile: input.profile, job: input.job, employerResearch: input.employerResearch, whyCompany: input.whyCompany,
    behavioralAnswers: input.behavioralAnswers ?? {}, technicalAnswers: input.technicalAnswers ?? {}, pay: input.pay,
    nowYear: new Date(input.now ?? Date.UTC(2026, 11, 28)).getUTCFullYear(),
  };
  const progress = input.preserveProgress ?? {};
  const fields = input.form.map((field) => {
    const result = planField(field, ctx);
    if (result.status === 'fill') return result;
    const savedValue = progress[field.id];
    return savedValue !== undefined ? { ...result, savedValue } : result;
  });
  const completed = Object.fromEntries(fields.filter((field) => field.status === 'fill' && field.value !== undefined).map((field) => [field.id, field.value as string]));
  const mergedProgress: Record<string, string> = { ...progress, ...completed };
  for (const field of fields) if (field.savedValue !== undefined) mergedProgress[field.id] = field.savedValue;
  const blocking = fields.filter((field) => field.status === 'ask' || field.status === 'pause');
  return {
    fields, completed, progress: mergedProgress, blocking,
    paused: blocking.some((field) => field.status === 'pause'),
    readyForReview: blocking.length === 0,
    policyDefault: DEFAULT_SUBMISSION_POLICY,
  };
}

/** A job uses its own chosen resume first. The default resume is only a fallback and is never changed here. */
export function resumeForJob(input: { jobResumeId?: string; defaultResumeId?: string; resumes: Array<{ id: string; text: string }> }): { resume?: { id: string; text: string }; source: 'job' | 'default' | 'none' } {
  const own = input.jobResumeId ? input.resumes.find((resume) => resume.id === input.jobResumeId) : undefined;
  if (own) return { resume: own, source: 'job' };
  const fallback = input.defaultResumeId ? input.resumes.find((resume) => resume.id === input.defaultResumeId) : undefined;
  return fallback ? { resume: fallback, source: 'default' } : { source: 'none' };
}
