/**
 * Auto-apply progression, reusable answer bank and browser field filling.
 * All browser pages, search results and confirmations are deterministic local fixtures.
 */
import {
  answerKey, applyAnswerBankToPlan, buildRefinedResumeText, findSavedAnswer, refineApplicationAnswer,
  type AnswerBankEntry,
} from '../../../src/jobs/assistant/applicationAnswers';
import { APPLICATION_FORM_FIELDS, planApplicationFields, type ApplicationPlan } from '../../../src/jobs/assistant/applicationPlan';
import {
  autofillCandidates, confirmationFromPage, findSubmitControl, planJobAutofill,
} from '../../../src/jobs/assistant/applicationAutofill';
import { planJobApplication, prepareApplicationPacketForJob, saveBatchAnswersForJob } from '../../../src/jobs/assistant/applicationWorkflow';
import { buildApplicationProfile } from '../../../src/jobs/assistant/applicationProfile';
import { autoApplyJobInBrowser } from '../../../src/jobs/applicationAutoApply';
import { runJobTool } from '../../../src/jobs/jobTool';
import { setJobAssistantDeps, type BrowserApplyAdapter } from '../../../src/jobs/jobAssistantRuntime';
import { useJobAssistant } from '../../../src/jobs/assistant/assistantStore';
import { useJobs } from '../../../src/jobs/jobStore';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { EMPTY_ABOUT, useAboutMe } from '../../../src/stores/aboutMeStore';
import { EMPTY_PREFERENCES, useJobPreferences } from '../../../src/jobs/jobPreferences';
import { useAutofillProfile } from '../../../src/services/browser/autofillProfile';
import { newJob, type Job } from '../../../src/jobs/jobs';
import type { PageElement, PageSnapshot } from '../../../src/services/browser/pageSnapshot';

const NOW = Date.parse('2026-12-29T12:00:00Z');
const RESUME = 'Jordan Rivera\njordan@example.test\n(303) 555-1234\nBookkeeper and Staff Accountant\nQuickBooks, Excel, internal controls';
const STORY = 'I found two missed invoices, corrected the posting and added a second review before release. I now check the register before every close.';

function bankEntry(over: Partial<AnswerBankEntry>): AnswerBankEntry {
  const question = over.question ?? 'What is your employment history?';
  return {
    key: answerKey(question), question, label: over.label ?? question, fieldId: 'employment', kind: 'employment',
    answer: 'Bookkeeper at nonprofit (2019 - 2021)', createdAt: NOW, updatedAt: NOW, useCount: 0, ...over,
  };
}

function setupJob(): Job {
  const job: Job = {
    ...newJob({ posting: 'Staff Accountant at Northwind Clinics\nPrepare reconciliations and support audits.', company: 'Northwind Clinics', title: 'Staff Accountant', link: 'https://careers.northwind.test/apply' }, NOW),
    id: 'job-auto-1', requisitionId: 'REQ-42', applicationUrl: 'https://careers.northwind.test/apply',
    coverLetter: 'Dear Northwind Clinics, I keep accurate books for community clinics.',
  };
  useJobs.setState({ jobs: [job] });
  return job;
}

const PAGE_ELEMENTS: PageElement[] = [
  { id: 1, kind: 'field', label: 'Full name', inputType: 'text', required: true },
  { id: 2, kind: 'field', label: 'Email', inputType: 'email', required: true },
  { id: 3, kind: 'field', label: 'Employment history', inputType: 'text', required: true, tag: 'textarea' },
  { id: 4, kind: 'field', label: 'Why do you want to work here?', inputType: 'text', required: true, tag: 'textarea' },
  { id: 5, kind: 'field', label: 'Tell us about a time you failed', inputType: 'text', required: true, tag: 'textarea' },
  { id: 6, kind: 'field', label: 'How did you hear about us?', inputType: 'text', required: true, tag: 'select', options: ['Job board', 'Friend', 'Other'] },
  { id: 7, kind: 'button', label: 'Submit application' },
];

interface FakeBrowser {
  browser: BrowserApplyAdapter;
  typed: Array<{ id: number; text: string }>;
  clicks: number[];
  values: () => Record<number, string>;
}

function fakeBrowser(initial: PageElement[], confirmationRef: string, url = 'https://careers.northwind.test/apply'): FakeBrowser {
  let elements = initial.map((element) => ({ ...element }));
  const typed: Array<{ id: number; text: string }> = [];
  const clicks: number[] = [];
  const snapshot = (): PageSnapshot => ({
    url, title: 'Apply', text: clicks.length ? `Thank you. Confirmation number: ${confirmationRef}.` : 'Complete the application form.',
    elements: elements.map((element) => ({ ...element })),
  });
  const browser: BrowserApplyAdapter = {
    open: async () => snapshot(),
    read: async () => snapshot(),
    type: async ({ id, text }) => {
      typed.push({ id, text });
      const element = elements.find((item) => item.id === id);
      if (element) element.value = text;
      return 'Typed.';
    },
    click: async (id, allow) => {
      if (!allow()) throw new Error('Not allowed.');
      clicks.push(id);
      return 'Pressed.';
    },
  };
  return { browser, typed, clicks, values: () => Object.fromEntries(elements.filter((element) => element.value !== undefined).map((element) => [element.id, element.value as string])) };
}

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useJobAssistant.getState().reset();
  useResumeFiles.setState({ files: [{ id: 'r1', kind: 'resume', name: 'Jordan.pdf', uri: 'file:///Jordan.pdf', text: RESUME, addedAt: 1 }], inUseId: 'r1' });
  useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Jordan Rivera' } });
  useJobPreferences.setState({ preferences: { ...EMPTY_PREFERENCES, minimumPay: '80000' } });
  useAutofillProfile.setState({ profile: { name: 'Jordan Rivera', email: 'jordan@example.test', phone: '(303) 555-1234', address: '12 Main Street', city: 'Denver', postcode: '39201' } });
  setJobAssistantDeps({ now: () => NOW, live: false });
});

afterAll(() => setJobAssistantDeps(null));

describe('reusable application answers', () => {
  it('reuses a saved answer across jobs, trims long answers to a field limit, and scopes why-company answers', () => {
    const base = planApplicationFields({
      form: APPLICATION_FORM_FIELDS,
      profile: { name: 'Jordan Rivera', email: 'jordan@example.test' },
      job: { employer: 'Northwind Clinics', title: 'Staff Accountant' },
      behavioralAnswers: { behavioral: STORY },
      now: NOW,
    });
    const employment = base.fields.find((field) => field.id === 'employment')!;
    const saved = bankEntry({ question: employment.question ?? employment.label, label: employment.label, fieldId: 'employment', kind: 'employment', answer: 'Bookkeeper at nonprofit (2019 - 2021); Staff Accountant at Clinic (2023 - Present)' });
    const filled = applyAnswerBankToPlan(base, [saved], { employer: 'Northwind Clinics', now: NOW });
    expect(filled.fields.find((field) => field.id === 'employment')).toMatchObject({ status: 'fill', source: 'saved answer', value: saved.answer });
    expect(filled.blocking.map((field) => field.id)).not.toContain('employment');

    // Another employer asks the same factual question and reuses the answer.
    const otherEmployer = applyAnswerBankToPlan(base, [saved], { employer: 'Other Clinic', now: NOW });
    expect(otherEmployer.fields.find((field) => field.id === 'employment')?.status).toBe('fill');

    // Why-this-company answers stay with the employer they were written for.
    const whyPlan: ApplicationPlan = {
      ...base,
      fields: base.fields.map((field) => (field.id === 'why_company'
        ? { ...field, status: 'ask' as const, value: undefined, question: 'Why do you want to work for Northwind Clinics?', label: 'Why this company' }
        : field)),
    };
    const whyKey = answerKey('Why do you want to work for Northwind Clinics?', { scope: 'Northwind Clinics' });
    const whyBank = [bankEntry({ key: whyKey, question: 'Why do you want to work for Northwind Clinics?', label: 'Why this company', fieldId: 'why_company', kind: 'why_company', answer: 'I want to support community health.' })];
    expect(applyAnswerBankToPlan(whyPlan, whyBank, { employer: 'Northwind Clinics' }).fields.find((field) => field.id === 'why_company')?.status).toBe('fill');
    expect(applyAnswerBankToPlan(whyPlan, whyBank, { employer: 'Other Clinic' }).fields.find((field) => field.id === 'why_company')?.status).toBe('ask');

    // Punctuation differences still find the saved answer.
    expect(findSavedAnswer(whyBank, 'why do you want to work for northwind clinics', { kind: 'why_company', scope: 'Northwind Clinics' })?.answer).toContain('community health');
  });

  it('refines a long behavioral answer within the limit and builds a resume addition only from factual answers', () => {
    const long = `${STORY} ${'I checked the reconciliation again with the controller and the team. '.repeat(12)}`;
    const refined = refineApplicationAnswer(long, { fieldLimit: 160, kind: 'behavioral' });
    expect(refined.length).toBeLessThanOrEqual(160);
    expect(refined).toContain('corrected the posting');
    expect(refined).toContain('check the register');
    const factual = bankEntry({ question: 'Employment history', label: 'Employment history', fieldId: 'employment', kind: 'employment', answer: 'Staff Accountant at Clinic (2023 - Present)' });
    const story = bankEntry({ key: 'story', question: 'Tell us about a time you failed', label: 'Tell us about a time you failed', fieldId: 'behavioral', kind: 'behavioral', answer: STORY });
    const text = buildRefinedResumeText(RESUME, [factual, story], { employer: 'Northwind Clinics' });
    expect(text.startsWith(RESUME)).toBe(true);
    expect(text).toContain('## Additional confirmed details');
    expect(text).toContain('Staff Accountant at Clinic');
    expect(text).not.toContain('I found two missed invoices');
    expect(buildRefinedResumeText(RESUME, [story])).toBe(RESUME);
  });

  it('saves one batch of answers once, reuses them, and keeps the store payload for backup and sync', () => {
    const job = setupJob();
    const before = prepareApplicationPacketForJob(job, { now: NOW });
    expect(before.questions.length).toBeGreaterThan(2);
    const questions = before.questions;
    const answers = Object.fromEntries(questions.map((question) => {
      if (question.fieldId === 'employment') return [question.key, 'Staff Accountant at Clinic (2023 - Present)'];
      if (question.fieldId === 'why_company') return [question.key, 'I want to support community health in Colorado.'];
      if (question.fieldId === 'behavioral') return [question.key, STORY];
      if (question.fieldId === 'pay') return [question.key, '$85,000 - $95,000'];
      return [question.key, 'Job board'];
    }));
    const first = saveBatchAnswersForJob(job.id, answers, { questions, now: NOW });
    expect(first.saved).toBe(questions.length);
    expect(first.packet?.questions).toEqual([]);
    expect(first.refinedResume).toContain('Additional confirmed details');
    const stored = useJobAssistant.getState();
    expect(stored.answerBank.map((entry) => entry.key)).toEqual(expect.arrayContaining([questions.find((q) => q.fieldId === 'employment')!.key]));
    expect(stored.packets[job.id].url).toBe('https://careers.northwind.test/apply');
    const partial = useJobAssistant.persist.getOptions().partialize?.(stored) as Record<string, unknown>;
    expect(partial.answerBank).toBe(stored.answerBank);
    expect(partial.packets).toBe(stored.packets);

    // A second job with the same questions uses the saved answers without asking again.
    const second: Job = { ...newJob({ posting: 'Staff Accountant at Lakeside Health\nReconciliations.', company: 'Lakeside Health', title: 'Staff Accountant', link: 'https://lakeside.test/apply' }, NOW + 10), id: 'job-auto-2' };
    useJobs.setState({ jobs: [...useJobs.getState().jobs, second] });
    const plan = planJobApplication({
      job: second, app: {}, experiences: [], resumes: useResumeFiles.getState().files, defaultResumeId: 'r1',
      about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences,
      bank: useJobAssistant.getState().answerBank, now: NOW + 10,
    });
    expect(plan.fields.find((field) => field.id === 'employment')).toMatchObject({ status: 'fill', value: 'Staff Accountant at Clinic (2023 - Present)' });
    // Why-company wording is employer-specific and is not copied from another company.
    expect(plan.fields.find((field) => field.id === 'why_company')?.status).toBe('ask');
  });
});

describe('browser autofill planning', () => {
  it('reads dated roles and education from the resume so the plan can fill them without asking', () => {
    const profile = buildApplicationProfile({
      about: { ...EMPTY_ABOUT, name: 'Jordan Rivera' },
      resumeText: 'Jordan Rivera\njordan@example.test\n(303) 555-1234\nStaff Accountant at Northwind Clinic (2023 - Present)\nBookkeeper, nonprofit (2019 - 2021)\nBachelor of Science in Accounting, University of Colorado (2019)',
    });
    expect(profile.phone).toBe('(303) 555-1234');
    expect(profile.employment).toEqual([
      { title: 'Staff Accountant', employer: 'Northwind Clinic', start: '2023', end: 'Present' },
      { title: 'Bookkeeper', employer: 'nonprofit', start: '2019', end: '2021' },
    ]);
    expect(profile.education).toEqual([
      { degree: 'Bachelor of Science in Accounting', school: 'University of Colorado', year: '2019' },
    ]);
  });

  it('fills known contact fields and cover letter, skips passwords, files, sensitive and existing values, and asks missing required questions', () => {
    const job = setupJob();
    const plan = planJobApplication({
      job, app: {}, experiences: [], resumes: useResumeFiles.getState().files, defaultResumeId: 'r1',
      about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences, bank: [], now: NOW,
    });
    const elements: PageElement[] = [
      { id: 1, kind: 'field', label: 'Full name', inputType: 'text', required: true },
      { id: 2, kind: 'field', label: 'First name', inputType: 'text' },
      { id: 3, kind: 'field', label: 'Email', inputType: 'email', required: true },
      { id: 4, kind: 'field', label: 'Phone', inputType: 'tel' },
      { id: 5, kind: 'field', label: 'Street address', inputType: 'text' },
      { id: 6, kind: 'field', label: 'City', inputType: 'text' },
      { id: 7, kind: 'field', label: 'Zip code', inputType: 'text' },
      { id: 8, kind: 'field', label: 'Cover letter', inputType: 'text', tag: 'textarea' },
      { id: 9, kind: 'field', label: 'Password', inputType: 'password', required: true },
      { id: 10, kind: 'field', label: 'Resume upload', inputType: 'file', required: true },
      { id: 11, kind: 'field', label: 'Voluntary disability status', inputType: 'text', required: true },
      { id: 12, kind: 'field', label: 'Email', inputType: 'email', value: 'already@example.test' },
      { id: 13, kind: 'field', label: 'How did you hear about us?', inputType: 'text', required: true, tag: 'select', options: ['Job board', 'Friend'] },
      { id: 14, kind: 'field', label: 'Favorite color', inputType: 'text', required: true },
      { id: 15, kind: 'field', label: 'Resume', inputType: 'text', tag: 'textarea' },
    ];
    const planned = planJobAutofill({
      page: { elements }, plan, bank: [], profile: useAutofillProfile.getState().profile,
      coverLetter: job.coverLetter, resumeText: RESUME, job,
    });
    const byLabel = new Map(planned.steps.map((step) => [step.label, step]));
    expect(byLabel.get('Full name')?.value).toBe('Jordan Rivera');
    expect(byLabel.get('First name')?.value).toBe('Jordan');
    expect(byLabel.get('Email')?.value).toBe('jordan@example.test');
    expect(byLabel.get('Phone')?.value).toBe('(303) 555-1234');
    expect(byLabel.get('Street address')?.value).toBe('12 Main Street');
    expect(byLabel.get('City')?.value).toBe('Denver');
    expect(byLabel.get('Zip code')?.value).toBe('39201');
    expect(byLabel.get('Cover letter')?.value).toContain('Northwind Clinics');
    expect(byLabel.get('Resume')?.key).toBe('resume_text');
    expect(planned.steps.some((step) => step.id === 9 || step.id === 10 || step.id === 11 || step.id === 12)).toBe(false);
    expect(planned.manual.map((item) => item.id)).toEqual(expect.arrayContaining([10, 11]));
    const missingLabels = planned.missing.map((question) => question.label);
    expect(missingLabels).toEqual(expect.arrayContaining(['How did you hear about us?', 'Favorite color']));
    expect(missingLabels).not.toContain('Password');
    expect(planned.missing.find((question) => question.label === 'How did you hear about us?')?.options).toEqual(['Job board', 'Friend']);
    // Candidates contain the person's autofill fields and safe job values only.
    expect(autofillCandidates({ plan, profile: useAutofillProfile.getState().profile, coverLetter: job.coverLetter }).some((item) => item.key === 'postcode')).toBe(true);
    expect(findSubmitControl([...elements, { id: 16, kind: 'button', label: 'Submit application' }])?.id).toBe(16);
    // "Apply now" on a landing page is not a final submit button until the page shows application fields.
    expect(findSubmitControl([{ id: 17, kind: 'button', label: 'Apply now' }])).toBeUndefined();
    expect(findSubmitControl([...elements, { id: 17, kind: 'button', label: 'Apply now' }], { onApplicationForm: true })?.id).toBe(17);
    expect(confirmationFromPage('Thank you. Confirmation number: CONF-778899.')).toBe('CONF-778899');
    expect(confirmationFromPage('No reference here.')).toBeUndefined();
    // Generic page labels and placeholders must never become fake confirmation references.
    expect(confirmationFromPage('APPLICATION STATUS')).toBeUndefined();
    expect(confirmationFromPage('Application Form')).toBeUndefined();
    expect(confirmationFromPage('Confirmation number: here')).toBeUndefined();
    expect(confirmationFromPage('Reference: Form')).toBeUndefined();
  });
});

describe('auto-apply in the browser', () => {
  it('fills known fields, saves the link and all remaining questions together, then reuses answers on the next pass', async () => {
    const job = setupJob();
    const firstBrowser = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const first = await autoApplyJobInBrowser(job, { browser: firstBrowser.browser, now: NOW });
    expect(first.status).toBe('needs_answers');
    expect(first.url).toBe(job.link);
    expect(first.filled.map((field) => field.label)).toEqual(expect.arrayContaining(['Full name', 'Email']));
    expect(first.filled.some((field) => field.label === 'Password')).toBe(false);
    expect(first.questions.map((question) => question.label)).toEqual(expect.arrayContaining(['Employment history', 'Why do you want to work here?', 'How did you hear about us?']));
    expect(first.questions.some((question) => question.label === 'Tell us about a time you failed')).toBe(false); // The plan already asks the behavioral question once.
    expect(firstBrowser.clicks).toEqual([]);
    expect(useJobAssistant.getState().packets[job.id].url).toBe(job.link);
    expect(useJobAssistant.getState().packets[job.id].questions.length).toBe(first.questions.length);

    // The UI/tool saves every answer at once, including the page-only question.
    const answers: Record<string, string> = {};
    for (const question of first.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else if (question.fromPage) answers[question.key] = 'Job board';
      else answers[question.key] = 'Confirmed answer';
    }
    const saved = saveBatchAnswersForJob(job.id, answers, { questions: first.questions, now: NOW + 1 });
    expect(saved.packet?.questions).toEqual([]);
    expect(saved.refinedResume).toContain('Additional confirmed details');

    const secondBrowser = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const second = await autoApplyJobInBrowser(job, { browser: secondBrowser.browser, now: NOW + 2, submitAuthorized: false });
    expect(second.questions).toEqual([]);
    expect(second.status).toBe('needs_review');
    expect(secondBrowser.clicks).toEqual([]);
    expect(secondBrowser.values()).toMatchObject({
      1: 'Jordan Rivera', 2: 'jordan@example.test', 3: 'Staff Accountant at Clinic (2023 - Present)',
      4: 'I want to support community health in Colorado.', 5: STORY, 6: 'Job board',
    });
    expect(secondBrowser.typed.map((item) => item.id)).toEqual(expect.arrayContaining([1, 2, 3, 4, 5, 6]));
  });

  it('submits only under explicit authorized_automatic policy with active standing authorization and records the real site reference', async () => {
    const job = setupJob();
    const initialPlan = prepareApplicationPacketForJob(job, { now: NOW });
    const answers: Record<string, string> = {};
    for (const question of initialPlan.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else answers[question.key] = 'Job board';
    }
    saveBatchAnswersForJob(job.id, answers, { questions: initialPlan.questions, now: NOW });
    // Answer the page-only question the browser discovers.
    const pageOnly = planJobAutofill({
      page: { elements: PAGE_ELEMENTS }, plan: planJobApplication({
        job, app: useJobAssistant.getState().applications[job.id], experiences: [], resumes: useResumeFiles.getState().files, defaultResumeId: 'r1',
        about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences, bank: useJobAssistant.getState().answerBank, now: NOW,
      }), bank: useJobAssistant.getState().answerBank, profile: useAutofillProfile.getState().profile, coverLetter: job.coverLetter, resumeText: RESUME, job,
    }).missing;
    for (const question of pageOnly) useJobAssistant.getState().saveAnswer({ question: question.question, label: question.label, answer: 'Job board', key: question.key });

    const appState = useJobAssistant.getState();
    appState.setApplication(job.id, { policy: 'authorized_automatic', signed: true, disclosuresAnswered: true, siteRulesAllowAutomatic: true });
    appState.setAuthorization(job.id, {
      explicit: true, grantedAt: NOW - 1000, siteRulesAccepted: true,
      limits: { employers: ['Northwind Clinics'], roles: ['Staff Accountant'], maxPerDay: 1, maxTotal: 5, allowUploads: false },
    });

    // Auto-fill is fill-only by default even when authorized automatic policy and standing authorization exist.
    const fillOnly = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const fillResult = await autoApplyJobInBrowser(job, { browser: fillOnly.browser, now: NOW + 4 });
    expect(fillResult.submitted).toBe(false);
    expect(fillOnly.clicks).toEqual([]);

    const run = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const result = await autoApplyJobInBrowser(job, { browser: run.browser, submitAuthorized: true, now: NOW + 5 });
    expect(result.questions).toEqual([]);
    expect(result.submitted).toBe(true);
    expect(result.confirmationRef).toBe('CONF-778899');
    expect(result.status).toBe('submitted');
    expect(run.clicks).toEqual([7]);
    expect(run.values()).toMatchObject({ 1: 'Jordan Rivera', 2: 'jordan@example.test', 3: 'Staff Accountant at Clinic (2023 - Present)', 4: 'I want to support community health in Colorado.', 5: STORY, 6: 'Job board' });
    const stored = useJobAssistant.getState();
    expect(stored.submissions).toHaveLength(1);
    expect(stored.submissions[0]).toMatchObject({ status: 'submitted', confirmationRef: 'CONF-778899', employer: 'Northwind Clinics' });
    expect(useJobs.getState().jobs[0].stage).toBe('applied');
    expect(useJobs.getState().jobs[0].application?.confirmation).toBe('CONF-778899');
  });

  it('saves an unconfirmed attempt right after the submit press so a missing reference never allows a second press', async () => {
    const job = setupJob();
    const initialPlan = prepareApplicationPacketForJob(job, { now: NOW });
    const answers: Record<string, string> = {};
    for (const question of initialPlan.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else answers[question.key] = 'Job board';
    }
    saveBatchAnswersForJob(job.id, answers, { questions: initialPlan.questions, now: NOW });
    const pageOnly = planJobAutofill({
      page: { elements: PAGE_ELEMENTS }, plan: planJobApplication({
        job, app: useJobAssistant.getState().applications[job.id], experiences: [], resumes: useResumeFiles.getState().files, defaultResumeId: 'r1',
        about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences, bank: useJobAssistant.getState().answerBank, now: NOW,
      }), bank: useJobAssistant.getState().answerBank, profile: useAutofillProfile.getState().profile, coverLetter: job.coverLetter, resumeText: RESUME, job,
    }).missing;
    for (const question of pageOnly) useJobAssistant.getState().saveAnswer({ question: question.question, label: question.label, answer: 'Job board', key: question.key });
    const state = useJobAssistant.getState();
    state.setApplication(job.id, { policy: 'authorized_automatic', signed: true, disclosuresAnswered: true, siteRulesAllowAutomatic: true });
    state.setAuthorization(job.id, {
      explicit: true, grantedAt: NOW - 1000, siteRulesAccepted: true,
      limits: { employers: ['Northwind Clinics'], roles: ['Staff Accountant'], maxPerDay: 1, maxTotal: 5, allowUploads: false },
    });
    const first = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const browserWithoutRef: BrowserApplyAdapter = {
      ...first.browser,
      read: async () => ({ url: job.link!, title: 'Application Status', text: 'Application Status. We received your application.', elements: PAGE_ELEMENTS.map((el) => ({ ...el })) }),
    };
    const result = await autoApplyJobInBrowser(job, { browser: browserWithoutRef, submitAuthorized: true, now: NOW + 5 });
    expect(first.clicks).toEqual([7]);
    expect(result.submitted).toBe(false);
    expect(result.status).toBe('needs_review');
    expect(useJobAssistant.getState().submissions).toHaveLength(1);
    expect(useJobAssistant.getState().submissions[0].status).toBe('unconfirmed');
    // A second automatic pass must be blocked as a duplicate without pressing the button again.
    const second = await autoApplyJobInBrowser(job, { browser: browserWithoutRef, submitAuthorized: true, now: NOW + 6 });
    expect(second.submitted).toBe(false);
    expect(first.clicks).toEqual([7]);
  });

  it('pauses without submitting when standing authorization is missing or revoked', async () => {
    const job = setupJob();
    const initialPlan = prepareApplicationPacketForJob(job, { now: NOW });
    const answers: Record<string, string> = {};
    for (const question of initialPlan.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else answers[question.key] = 'Job board';
    }
    saveBatchAnswersForJob(job.id, answers, { questions: initialPlan.questions, now: NOW });
    useJobAssistant.getState().saveAnswer({ question: pageQuestion(), label: 'How did you hear about us?', answer: 'Job board', key: answerKey(pageQuestion()) });
    useJobAssistant.getState().setApplication(job.id, { policy: 'authorized_automatic', signed: true, disclosuresAnswered: true, siteRulesAllowAutomatic: true });
    const run = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const result = await autoApplyJobInBrowser(job, { browser: run.browser, submitAuthorized: true, now: NOW + 6 });
    expect(result.submitted).toBe(false);
    expect(run.clicks).toEqual([]);
    expect(useJobAssistant.getState().submissions).toEqual([]);
    expect(useJobs.getState().jobs[0].stage).toBe('saved');
    expect(result.message).toContain('Automatic submission paused');
  });
});

function pageQuestion(): string {
  return 'What should go in the form field "How did you hear about us?"?';
}

describe('chat tool auto-apply actions', () => {
  it('lists all open questions once, saves answers by key, and reuses them in the plan', async () => {
    const job = setupJob();
    const prepared = await runJobTool({ action: 'prepare_application', job: 'Northwind' });
    expect(prepared).toContain('All questions saved together');
    const packet = useJobAssistant.getState().packets[job.id];
    expect(packet.questions.length).toBeGreaterThan(0);
    const answers: Record<string, string> = {};
    for (const question of packet.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else answers[question.key] = 'Job board';
    }
    const saved = await runJobTool({ action: 'save_answers', job: 'Northwind', answers: JSON.stringify(answers) });
    expect(saved).toContain('Saved');
    expect(saved).toContain('No questions are still open');
    expect(useJobAssistant.getState().answerBank.length).toBe(packet.questions.length);
    const again = await runJobTool({ action: 'prepare_application', job: 'Northwind' });
    expect(again).toContain('All form questions are answered');
    expect(useJobAssistant.getState().applications[job.id].fieldAnswers?.employment).toContain('Staff Accountant at Clinic');
  });

  it('runs auto_apply through the injected browser adapter and reports the one page question still missing', async () => {
    const job = setupJob();
    const prepared = prepareApplicationPacketForJob(job, { now: NOW });
    const answers: Record<string, string> = {};
    for (const question of prepared.questions) {
      if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
      else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
      else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
      else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
      else answers[question.key] = 'Job board';
    }
    saveBatchAnswersForJob(job.id, answers, { questions: prepared.questions, now: NOW });
    const run = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    setJobAssistantDeps({ now: () => NOW, live: false, browserApply: run.browser });
    const report = await runJobTool({ action: 'auto_apply', job: 'Northwind', submit: 'false' });
    expect(report).toContain('Auto-apply pass');
    expect(report).toContain('How did you hear about us?');
    expect(run.clicks).toEqual([]);
    expect(useJobAssistant.getState().packets[job.id].questions.map((question) => question.label)).toEqual(['How did you hear about us?']);
  });
});

/** A job with every answer saved, authorized automatic policy and active standing authorization. */
function prepareAuthorized(): { job: Job; browser: FakeBrowser } {
  const job = setupJob();
  const initialPlan = prepareApplicationPacketForJob(job, { now: NOW });
  const answers: Record<string, string> = {};
  for (const question of initialPlan.questions) {
    if (question.fieldId === 'employment') answers[question.key] = 'Staff Accountant at Clinic (2023 - Present)';
    else if (question.fieldId === 'why_company') answers[question.key] = 'I want to support community health in Colorado.';
    else if (question.fieldId === 'behavioral') answers[question.key] = STORY;
    else if (question.fieldId === 'pay') answers[question.key] = '$85,000 - $95,000';
    else answers[question.key] = 'Job board';
  }
  saveBatchAnswersForJob(job.id, answers, { questions: initialPlan.questions, now: NOW });
  const pageOnly = planJobAutofill({
    page: { elements: PAGE_ELEMENTS }, plan: planJobApplication({
      job, app: useJobAssistant.getState().applications[job.id], experiences: [], resumes: useResumeFiles.getState().files, defaultResumeId: 'r1',
      about: useAboutMe.getState().about, preferences: useJobPreferences.getState().preferences, bank: useJobAssistant.getState().answerBank, now: NOW,
    }), bank: useJobAssistant.getState().answerBank, profile: useAutofillProfile.getState().profile, coverLetter: job.coverLetter, resumeText: RESUME, job,
  }).missing;
  for (const question of pageOnly) useJobAssistant.getState().saveAnswer({ question: question.question, label: question.label, answer: 'Job board', key: question.key });
  const state = useJobAssistant.getState();
  state.setApplication(job.id, { policy: 'authorized_automatic', signed: true, disclosuresAnswered: true, siteRulesAllowAutomatic: true });
  state.setAuthorization(job.id, {
    explicit: true, grantedAt: NOW - 1000, siteRulesAccepted: true,
    limits: { employers: ['Northwind Clinics'], roles: ['Staff Accountant'], maxPerDay: 1, maxTotal: 5, allowUploads: false },
  });
  return { job, browser: fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!) };
}

describe('submission safety before pressing submit', () => {
  it('persists the in-flight attempt before the click and records submitting then submitted', async () => {
    const { job, browser } = prepareAuthorized();
    const originalAdd = useJobAssistant.getState().addSubmission;
    const statuses: string[] = [];
    let inFlightBeforeClick: boolean | null = null;
    useJobAssistant.setState({
      addSubmission: (record) => {
        statuses.push(record.status);
        originalAdd(record);
      },
    });
    const click = browser.browser.click!;
    browser.browser.click = async (id, allow) => {
      inFlightBeforeClick = useJobAssistant.getState().submissions.some((r) => r.jobId === job.id && r.status === 'submitting');
      return click(id, allow);
    };
    try {
      const result = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
      expect(result.submitted).toBe(true);
      expect(result.confirmationRef).toBe('CONF-778899');
      expect(inFlightBeforeClick).toBe(true);
      expect(statuses).toEqual(['submitting', 'submitted']);
      expect(browser.clicks).toEqual([7]);
      expect(useJobAssistant.getState().submissions).toHaveLength(1);
      expect(useJobAssistant.getState().submissions[0]).toMatchObject({ status: 'submitted', confirmationRef: 'CONF-778899' });
    } finally {
      useJobAssistant.setState({ addSubmission: originalAdd });
    }
  });

  it('does not press submit when the in-flight attempt cannot be saved', async () => {
    const { job, browser } = prepareAuthorized();
    const original = useJobAssistant.getState().addSubmission;
    useJobAssistant.setState({ addSubmission: () => { throw new Error('storage full'); } });
    try {
      const thrown = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
      expect(thrown.submitted).toBe(false);
      expect(browser.clicks).toEqual([]);
      expect(thrown.message).toMatch(/could not be saved before sending/i);
      expect(thrown.message).toMatch(/Nothing was pressed/);
      expect(useJobAssistant.getState().submissions).toEqual([]);

      // A store that silently drops the record also blocks the press.
      useJobAssistant.setState({ addSubmission: () => undefined });
      const dropped = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 6 });
      expect(dropped.submitted).toBe(false);
      expect(browser.clicks).toEqual([]);
      expect(dropped.message).toMatch(/not kept in the submission log/i);
    } finally {
      useJobAssistant.setState({ addSubmission: original });
    }
  });

  it('blocks a duplicate run while the first submission is in flight and presses once', async () => {
    const { job, browser } = prepareAuthorized();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const click = browser.browser.click!;
    browser.browser.click = async (id, allow) => {
      await gate;
      return click(id, allow);
    };
    const first = autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
    for (let i = 0; i < 50 && !useJobAssistant.getState().submissions.some((r) => r.status === 'submitting'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(useJobAssistant.getState().submissions.some((r) => r.status === 'submitting')).toBe(true);
    const secondBrowser = fakeBrowser(PAGE_ELEMENTS, 'CONF-778899', job.link!);
    const second = await autoApplyJobInBrowser(job, { browser: secondBrowser.browser, submitAuthorized: true, now: NOW + 5 });
    expect(second.submitted).toBe(false);
    expect(secondBrowser.clicks).toEqual([]);
    expect(second.message).toMatch(/already exists|already in progress/i);
    release();
    const done = await first;
    expect(done.submitted).toBe(true);
    expect(browser.clicks).toEqual([7]);
    expect(useJobAssistant.getState().submissions).toHaveLength(1);
  });

  it('stops when field filling failed', async () => {
    const { job, browser } = prepareAuthorized();
    const type = browser.browser.type;
    browser.browser.type = async (input) => {
      if (input.id === 3) throw new Error('Field is disabled');
      return type(input);
    };
    const result = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
    expect(result.submitted).toBe(false);
    expect(browser.clicks).toEqual([]);
    expect(result.message).toMatch(/Field filling failed/);
    expect(useJobAssistant.getState().submissions.some((r) => r.status === 'submitted' || r.status === 'submitting')).toBe(false);
  });

  it('stops when the page became stale before submitting and saves the attempt as paused', async () => {
    const { job, browser } = prepareAuthorized();
    const baseRead = browser.browser.read;
    let reads = 0;
    browser.browser.read = async () => {
      reads += 1;
      if (reads >= 2) {
        return {
          url: 'https://careers.northwind.test/login?expired=1', title: 'Sign in', text: 'Your session expired.',
          elements: [{ id: 1, kind: 'field', label: 'Email', inputType: 'email' }],
        };
      }
      return baseRead();
    };
    const result = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
    expect(result.submitted).toBe(false);
    expect(browser.clicks).toEqual([]);
    expect(result.message).toMatch(/page changed before submitting|form changed/i);
    expect(useJobAssistant.getState().submissions).toHaveLength(1);
    expect(useJobAssistant.getState().submissions[0].status).toBe('paused');
    expect(useJobs.getState().jobs[0].stage).not.toBe('applied');
  });

  it('stops when the final review does not match the intended application', async () => {
    const { job, browser } = prepareAuthorized();
    const baseRead = browser.browser.read;
    let reads = 0;
    browser.browser.read = async () => {
      reads += 1;
      const page = await baseRead();
      if (reads >= 2) {
        return { ...page, elements: page.elements.map((el) => (el.id === 1 ? { ...el, value: 'Someone Else' } : el)) };
      }
      return page;
    };
    const result = await autoApplyJobInBrowser(job, { browser: browser.browser, submitAuthorized: true, now: NOW + 5 });
    expect(result.submitted).toBe(false);
    expect(browser.clicks).toEqual([]);
    expect(result.message).toMatch(/does not match the reviewed value/i);
    expect(useJobAssistant.getState().submissions[0].status).toBe('paused');
  });

  it('records a click error as unconfirmed and a refusal as paused, never leaving the attempt in flight', async () => {
    const first = prepareAuthorized();
    first.browser.browser.click = async () => { throw new Error('browser closed'); };
    const failed = await autoApplyJobInBrowser(first.job, { browser: first.browser.browser, submitAuthorized: true, now: NOW + 5 });
    expect(failed.submitted).toBe(false);
    expect(failed.status).toBe('needs_review');
    expect(failed.message).toMatch(/unconfirmed/i);
    expect(useJobAssistant.getState().submissions).toHaveLength(1);
    expect(useJobAssistant.getState().submissions[0].status).toBe('unconfirmed');

    useJobAssistant.getState().reset();
    const second = prepareAuthorized();
    second.browser.browser.click = async () => 'The person did not allow it. Nothing was pressed.';
    const refused = await autoApplyJobInBrowser(second.job, { browser: second.browser.browser, submitAuthorized: true, now: NOW + 6 });
    expect(refused.submitted).toBe(false);
    expect(refused.message).toMatch(/did not allow/i);
    expect(useJobAssistant.getState().submissions).toHaveLength(1);
    expect(useJobAssistant.getState().submissions[0].status).toBe('paused');
  });
});

describe('auto_apply submit flag is opt-in', () => {
  it('fills only when submit is omitted, false, "false" or another value', async () => {
    for (const args of [{}, { submit: false }, { submit: 'false' }, { submit: 'yes' }]) {
      useJobAssistant.getState().reset();
      const { browser } = prepareAuthorized();
      setJobAssistantDeps({ now: () => NOW, live: false, browserApply: browser.browser });
      const report = await runJobTool({ action: 'auto_apply', job: 'Northwind', ...args });
      expect(report).toContain('Auto-apply pass');
      expect(browser.clicks).toEqual([]);
      expect(useJobAssistant.getState().submissions).toEqual([]);
    }
  });

  it('presses submit only with explicit true or "true"', async () => {
    for (const submit of [true, 'true'] as const) {
      useJobAssistant.getState().reset();
      const { browser } = prepareAuthorized();
      setJobAssistantDeps({ now: () => NOW, live: false, browserApply: browser.browser });
      const report = await runJobTool({ action: 'auto_apply', job: 'Northwind', submit });
      expect(browser.clicks).toEqual([7]);
      expect(report).toContain('Submitted with confirmation CONF-778899');
    }
  });
});
