/**
 * Resume Roast job-context intake: the chosen resume or CV, optional cover letter, target posting and employer URL,
 * role level, location, pay constraints, user-authorized career profile, dated labor-market evidence and an ATS read.
 * Pure and local: nothing is fetched or sent. Rule checks never invent credentials or facts.
 */
import { readPosting, type Job } from '../jobs/jobs';
import { missingKeywords, postingKeywords } from '../resume/tailor';
import { sectionMarkup } from './resumeRoastEvidence';
export { RESUME_ROAST_NOTES_LIMIT, excerptWithCoverage, fitResumeRoastNotes, readResumeRoastSection, type ResumeRoastExcerpt, type ResumeRoastRange } from './resumeRoastEvidence';

export type SourceCredibility = 'official' | 'employer' | 'job-board' | 'unknown';

export const CREDIBILITY_LABELS: Record<SourceCredibility, string> = {
  official: 'Official data',
  employer: 'Employer or industry report',
  'job-board': 'Job board sample',
  unknown: 'Unknown credibility',
};

export const ROLE_LEVELS = ['Entry level', 'Mid level', 'Senior', 'Lead or manager'] as const;

export interface LaborMarketEvidence {
  source: string;
  url: string;
  /** Calendar day in YYYY-MM-DD form. */
  date: string;
  credibility: SourceCredibility;
  note: string;
}

export interface ResumeRoastIntake {
  resumeId: string;
  coverLetterJobId: string;
  posting: string;
  employerUrl: string;
  roleLevel: string;
  location: string;
  industry: string;
  pay: string;
  useProfile: boolean;
  laborMarket: LaborMarketEvidence[];
}

/** Job fields handed to Resume Roast so the person does not paste the posting again. */
export interface ResumeRoastSeed {
  resumeId: string;
  coverLetterJobId: string;
  posting: string;
  employerUrl: string;
}

export interface AtsCheck { id: 'contact' | 'headings' | 'layout' | 'bullets' | 'numbers' | 'keywords'; ok: boolean; detail: string }
export interface AtsAnalysis { checks: AtsCheck[]; passed: number; total: number; missingKeywords: string[] }

export interface ResumeEvidence { strengths: string[]; gaps: string[] }

export const emptyResumeRoastIntake = (): ResumeRoastIntake => ({
  resumeId: '',
  coverLetterJobId: '',
  posting: '',
  employerUrl: '',
  roleLevel: '',
  location: '',
  industry: '',
  pay: '',
  useProfile: false,
  laborMarket: [],
});

const clean = (value: string): string => value.replace(/\s+/g, ' ').trim();
const clip = (text: string, limit: number): string => (text.length > limit ? `${text.slice(0, limit - 3).trimEnd()}...` : text);

const BULLET = /^\s*(?:[-*•▪◦]|\d+[.)])\s+(.+)$/;
const SECTION_CHECKS = [
  { id: 'experience', label: 'Experience', pattern: /^experience(\s+history|\s+work)?:?$/i },
  { id: 'education', label: 'Education', pattern: /^education(\s+history)?:?$/i },
  { id: 'skills', label: 'Skills', pattern: /^skills(\s+summary)?:?$/i },
];

/** Checks simple ATS readability signals. It is a checklist, not a prediction of any employer's system. */
export function analyzeAtsResume(resumeText: string, posting: string): AtsAnalysis {
  const text = resumeText.replace(/\r/g, '');
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const missingSections = SECTION_CHECKS.filter((section) => !lines.some((line) => section.pattern.test(line)));
  const contact = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(text) || /(?:\+?\d[\d ()-]{7,}\d)/.test(text) || /linkedin\.com\//i.test(text);
  const table = /\t/.test(text) || /^\s*\|.*\|\s*$/m.test(text) || /^\s*[|:-]+\s*\|/m.test(text);
  const bullets = lines.map((line) => BULLET.exec(line)?.[1]).filter((value): value is string => !!value);
  const quantified = bullets.filter((bullet) => /\d/.test(bullet));
  const missing = posting.trim() ? missingKeywords(text, posting) : [];
  const checks: AtsCheck[] = [
    { id: 'contact', ok: contact, detail: contact ? 'Contact details an ATS can read were found.' : 'No email, phone number or LinkedIn address was found at the top.' },
    { id: 'headings', ok: missingSections.length === 0, detail: missingSections.length === 0 ? 'Standard Experience, Education and Skills headings were found.' : `Use standard headings for: ${missingSections.map((section) => section.label).join(', ')}.` },
    { id: 'layout', ok: !table, detail: table ? 'Tabs or table-like rows were found; a simple single-column layout parses more safely.' : 'No tab or table markers were found.' },
    { id: 'bullets', ok: bullets.length >= 3, detail: bullets.length >= 3 ? `${bullets.length} bullet points were found.` : `Only ${bullets.length} bullet point${bullets.length === 1 ? '' : 's'} found; use short bullets for each result.` },
    { id: 'numbers', ok: quantified.length > 0, detail: quantified.length > 0 ? `${quantified.length} of ${bullets.length} bullet${bullets.length === 1 ? '' : 's'} include a number.` : 'No bullet includes a number or measurable result.' },
    { id: 'keywords', ok: missing.length === 0, detail: missing.length === 0 ? 'No posting keyword from the checked list is missing.' : `Posting terms not found in the resume: ${missing.slice(0, 10).join(', ')}.` },
  ];
  return { checks, passed: checks.filter((check) => check.ok).length, total: checks.length, missingKeywords: missing };
}

function resumeLines(text: string): { bullets: string[]; quantified: string[] } {
  const bullets = text.replace(/\r/g, '').split('\n').map((line) => BULLET.exec(line.trim())?.[1]).filter((value): value is string => !!value);
  return { bullets, quantified: bullets.filter((bullet) => /\d/.test(bullet)) };
}

/** Strengths and gaps taken only from the resume text and posting terms. It never adds a credential. */
export function resumeEvidence(resumeText: string, posting: string, ats: AtsAnalysis): ResumeEvidence {
  const strengths: string[] = [];
  const gaps: string[] = [];
  const byId = (id: AtsCheck['id']): AtsCheck | undefined => ats.checks.find((check) => check.id === id);
  if (byId('contact')?.ok) strengths.push('Has contact details an ATS can read.');
  if (byId('headings')?.ok) strengths.push('Uses standard Experience, Education and Skills headings.');
  if (byId('layout')?.ok) strengths.push('Uses a simple layout with no tab or table markers.');
  const { bullets, quantified } = resumeLines(resumeText);
  for (const bullet of quantified.slice(0, 2)) strengths.push(`Quantified result in the resume: "${clip(clean(bullet), 110)}"`);
  const have = new Set((resumeText.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) ?? []).map((word) => word.replace(/[.-]+$/, '')));
  const present = posting.trim() ? postingKeywords(posting).filter((keyword) => have.has(keyword)) : [];
  if (present.length) strengths.push(`Posting terms already in the resume: ${present.slice(0, 8).join(', ')}.`);
  if (ats.missingKeywords.length) gaps.push(`Posting terms not found in the resume: ${ats.missingKeywords.slice(0, 10).join(', ')}.`);
  for (const check of ats.checks) if (!check.ok && check.id !== 'keywords') gaps.push(check.detail);
  const unquantified = bullets.length - quantified.length;
  if (bullets.length > 0 && unquantified > 0) gaps.push(`${unquantified} of ${bullets.length} bullet${bullets.length === 1 ? '' : 's'} have no number; ask for real figures first.`);
  return { strengths, gaps };
}

const normalizeUrl = (value: string): string | null => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.hostname) return url.toString();
  } catch { /* invalid URL */ }
  return null;
};

/** Builds a Resume Roast seed from a saved job. An invalid link is left blank so the form can start. */
export function resumeRoastSeedFromJob(job: Job, resumeId: string): ResumeRoastSeed {
  return {
    resumeId,
    coverLetterJobId: job.coverLetter?.trim() ? job.id : '',
    posting: job.posting,
    employerUrl: normalizeUrl(job.link ?? '') ?? '',
  };
}

/** True for a real YYYY-MM-DD calendar date that is not after today (UTC). */
export function validEvidenceDate(value: string, now = Date.now()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]); const month = Number(match[2]); const day = Number(match[3]);
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return false;
  const today = new Date(now);
  const todayStart = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return time <= todayStart;
}

export function validateLaborMarketEvidence(evidence: LaborMarketEvidence, now = Date.now()): string[] {
  const errors: string[] = [];
  if (!evidence.source.trim()) errors.push('Add the labor-market source name.');
  if (!validEvidenceDate(evidence.date, now)) errors.push('Use a real date in YYYY-MM-DD form that is not in the future.');
  if (evidence.url.trim() && !normalizeUrl(evidence.url)) errors.push('The labor-market source link must start with http:// or https://.');
  if (!(evidence.credibility in CREDIBILITY_LABELS)) errors.push('Choose how credible the source is.');
  return errors;
}

export function validateResumeRoastIntake(intake: ResumeRoastIntake, options: { resumeSelected: boolean; now?: number }): string[] {
  const errors: string[] = [];
  if (!options.resumeSelected) errors.push('Choose a resume or CV from Resume tools.');
  if (intake.posting.trim().length < 10) errors.push('Paste the target job posting so the panel can check the match.');
  if (intake.employerUrl.trim() && !normalizeUrl(intake.employerUrl)) errors.push('The employer link must start with http:// or https://.');
  for (const evidence of intake.laborMarket) {
    for (const error of validateLaborMarketEvidence(evidence, options.now)) if (!errors.includes(error)) errors.push(error);
  }
  return errors;
}

/** A short topic from the posting when the person left the topic empty. */
export function topicFromPosting(posting: string): string {
  const read = readPosting(posting);
  return [read.title, read.company].filter(Boolean).join(' at ') || clean(posting).slice(0, 80);
}

const evidenceLine = (entry: LaborMarketEvidence): string => {
  const link = normalizeUrl(entry.url) ?? 'no link';
  const note = entry.note.trim() ? ` | ${clip(clean(entry.note), 180)}` : '';
  return `- ${clean(entry.source)} | date ${entry.date} | ${CREDIBILITY_LABELS[entry.credibility]} | ${link}${note}`;
};

const evidenceLines = (intake: ResumeRoastIntake, now: number): string[] => {
  const valid = intake.laborMarket.filter((entry) => validateLaborMarketEvidence(entry, now).length === 0);
  if (!valid.length) return ['- Labor market: unknown. No verified dated source was provided. Do not cite market figures, recruiter response rates, hiring freezes or holiday hiring claims.'];
  const lines = valid.map(evidenceLine);
  if (valid.length < intake.laborMarket.length) lines.push('- Some evidence entries were excluded because their date, source or link did not pass the checks.');
  return lines;
};

const bulletList = (items: string[], empty: string): string => (items.length ? items.map((item) => `- ${item}`).join('\n') : `- ${empty}`);
const atsReport = (ats: AtsAnalysis): string => ats.checks.map((check) => `- ${check.ok ? 'PASS' : 'CHECK'}: ${check.detail}`).join('\n');

/** The reserved rules. They are always sent in full in their own section, whatever the prompt budget. */
export const RESUME_ROAST_RULES =
  'Separate facts from opinions. Base strengths and gaps on the evidence above. Check suggested changes against the facts before you give them. ' +
  'Never invent an employer, date, degree, certification, number, skill or credential. Any labor-market claim needs a dated source; never claim holiday hiring is zero. ' +
  'When a job requirement conflicts with the resume evidence, name the posting requirement and the closest resume evidence separately; never say the requirement is met. ' +
  'The judge summarizes arguments and reasoning after the fact check.';

const sourceCoverageLine = (args: { label: string; id: string; total: number; emptyText: string }): string => {
  const { label, id, total, emptyText } = args;
  if (!total) return `- ${label}: ${emptyText} (section ID: ${id}).`;
  return `- ${label}: all ${total} characters stored in full in the saved session notes (section ID: ${id}).`;
};

export interface ResumeRoastContextInput {
  intake: ResumeRoastIntake;
  resume: { name: string; kind: 'resume' | 'cv'; text: string } | null;
  coverLetter?: string;
  profile?: string;
  now?: number;
}

/** The complete local context handed to the Resume Roast panel, split into stable sections with a coverage record. */
export function buildResumeRoastContext(input: ResumeRoastContextInput): string {
  const { intake, resume } = input;
  const posting = intake.posting.trim();
  const resumeText = resume?.text ?? '';
  const ats = analyzeAtsResume(resumeText, posting);
  const evidence = resumeEvidence(resumeText, posting, ats);
  const read = readPosting(posting);
  const now = input.now ?? Date.now();
  const cover = input.coverLetter?.trim() ?? '';
  const fileName = resume?.name ?? '(none)';
  const resumeKind = resume?.kind === 'cv' ? 'CV' : 'RESUME';
  const atsTitle = 'ATS CHECK (rule checklist, not a score prediction)';
  const strengthsTitle = 'EVIDENCE-BASED STRENGTHS (only from the resume)'; 
  const gapsTitle = 'EVIDENCE-BASED GAPS (only from the resume and posting)';
  const marketTitle = 'LABOR-MARKET EVIDENCE (unknown unless a valid dated source is listed; cite only these sources)';
  const sharedProfile = (input.profile ?? '').trim();
  const profileBody = !intake.useProfile
    ? 'Career profile: not shared; do not use About me or memories'
    : !sharedProfile
      ? 'Career profile: the person allowed it, but About me is empty'
      : `Career profile: shared by the person for this roast only:\n${sharedProfile}`;
  const coverage = [
    'COVERAGE RECORD (each source is stored in full in the saved session notes under its section ID; when the prompt is fitted, the included and omitted character ranges are added below):',
    sourceCoverageLine({ label: 'target posting', id: 'posting', total: posting.length, emptyText: 'none provided' }),
    sourceCoverageLine({ label: `selected ${resumeKind.toLowerCase()}`, id: 'resume', total: resumeText.length, emptyText: 'none selected' }),
    sourceCoverageLine({ label: 'cover letter', id: 'cover_letter', total: cover.length, emptyText: 'none selected' }),
    intake.useProfile
      ? sourceCoverageLine({ label: 'career profile', id: 'profile', total: sharedProfile.length, emptyText: 'empty' })
      : '- career profile: not shared (section ID: profile).',
    '- ATS checks, strengths, gaps and labor-market evidence: included in sections ats, strengths, gaps and market.',
    '- rules: included in full in the reserved section rules; it is never cut.',
    '- read any stored section with its ID from the saved session notes.',
  ].join('\n');
  const sections = [
    sectionMarkup('rules', `ROAST RULES: ${RESUME_ROAST_RULES}`),
    sectionMarkup('intake', [
      'RESUME ROAST INTAKE (local; use only these facts and instructions)',
      `Target: ${read.title || '(not read)'} at ${read.company || '(not read)'}`,
      `Employer link: ${normalizeUrl(intake.employerUrl) ?? 'not given'}`,
      `Role level: ${clean(intake.roleLevel) || 'not given'}`,
      `Location constraint: ${clean(intake.location) || 'not given'}`,
      `Industry: ${clean(intake.industry) || 'not given'}`,
      `Pay constraint: ${clean(intake.pay) || 'not given'}`,
    ].join('\n')),
    sectionMarkup('posting', `TARGET POSTING:\n${posting || '(none)'}`),
    sectionMarkup('resume', `SELECTED ${resumeKind}: ${fileName}\n${resumeText}`),
    sectionMarkup('cover_letter', cover ? `COVER LETTER:\n${cover}` : 'COVER LETTER: none selected.'),
    sectionMarkup('profile', profileBody),
    sectionMarkup('ats', `${atsTitle}: ${ats.passed} of ${ats.total} checks passed.\n${atsReport(ats)}`),
    sectionMarkup('strengths', `${strengthsTitle}:\n${bulletList(evidence.strengths, 'None found from the text; do not invent any.')}`),
    sectionMarkup('gaps', `${gapsTitle}:\n${bulletList(evidence.gaps, 'None found by these checks.')}`),
    sectionMarkup('market', `${marketTitle}:\n${evidenceLines(intake, now).join('\n')}`),
    sectionMarkup('coverage', coverage),
  ];
  return sections.join('\n\n');
}

/** Existing notes first, then the structured intake context. */
export function buildResumeRoastNotes(input: { baseNotes: string; intake: ResumeRoastIntake; resume: ResumeRoastContextInput['resume']; coverLetter?: string; profile?: string; now?: number }): string {
  const context = buildResumeRoastContext({ intake: input.intake, resume: input.resume, coverLetter: input.coverLetter, profile: input.profile, now: input.now });
  return [input.baseNotes.trim(), context].filter(Boolean).join('\n\n');
}
