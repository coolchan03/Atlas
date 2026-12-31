/**
 * Wiring helpers for the job assistant: confirmed profile data, exact submission requests, job sync,
 * interview snapshots, pipeline derivation, the persisted store and runtime adapters.
 */
import { APPLICATION_FORM_FIELDS, planApplicationFields } from '../../../src/jobs/assistant/applicationPlan';
import { buildApplicationProfile, buildCandidateProfile } from '../../../src/jobs/assistant/applicationProfile';
import {
  approvalForRequest, buildApplicationRequest, buildDefaultApplicationDraft, buildSubmissionRequest, planSummary,
  safeAttachmentName,
} from '../../../src/jobs/assistant/applicationRequest';
import { interviewSnapshotForJob, jobWithSubmissionEvidence } from '../../../src/jobs/assistant/applicationSnapshots';
import { derivePipelineItems, pipelineSummaryText, summarizePipeline } from '../../../src/jobs/assistant/pipelineProjection';
import { newJob } from '../../../src/jobs/jobs';
import { checkSubmissionReadiness, isRealConfirmationRef } from '../../../src/jobs/assistant/submissionChecks';
import { beginSubmission, executeSubmission } from '../../../src/jobs/assistant/submission';
import { makeExampleSearch } from '../../../src/jobs/assistant/searchFilters';
import { useJobAssistant, latestSubmissionFor } from '../../../src/jobs/assistant/assistantStore';
import { getJobAssistantDeps, setJobAssistantDeps } from '../../../src/jobs/jobAssistantRuntime';
import { useJobs } from '../../../src/jobs/jobStore';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { EMPTY_ABOUT, useAboutMe } from '../../../src/stores/aboutMeStore';
import { EMPTY_PREFERENCES, useJobPreferences } from '../../../src/jobs/jobPreferences';
import type { SubmissionRecord, SubmissionAdapter, SubmissionRequest } from '../../../src/jobs/assistant/submissionTypes';
import type { ExperienceEntry } from '../../../src/jobs/assistant/experiences';

const NOW = Date.UTC(2026, 11, 28, 12);
const DAY = 24 * 60 * 60 * 1000;
const DRAFT = 'Dear Northwind Clinics,\n\nJosé — €400 ± 2% is confirmed.\n\nFinal sentence.';

const resume = (id: string, name: string, text: string, addedAt = 1) => ({ id, kind: 'resume' as const, name, uri: `file:///${id}`, text, addedAt });

const confirmedRecord = async (request: SubmissionRequest, at = NOW): Promise<SubmissionRecord> => {
  const adapter: SubmissionAdapter = {
    submit: async () => ({ outcome: 'confirmed', confirmationRef: 'CONF-778899' }),
    reconcile: async () => ({ found: true, confirmationRef: 'CONF-778899' }),
  };
  const begun = beginSubmission({ request, history: [], now: at, id: 'sub-1' });
  expect(begun.record.status).toBe('submitting');
  const executed = await executeSubmission({ record: begun.record, request, adapter, now: at + 5 });
  return executed.record;
};

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useJobAssistant.getState().reset();
  useResumeFiles.setState({ files: [], inUseId: null });
  useAboutMe.setState({ about: EMPTY_ABOUT });
  useJobPreferences.setState({ preferences: EMPTY_PREFERENCES });
  setJobAssistantDeps(null);
});

describe('profile and candidate helpers', () => {
  it('builds the application profile only from About me, the chosen resume and the approved minimum pay', () => {
    const profile = buildApplicationProfile({
      about: { ...EMPTY_ABOUT, name: 'Jordan Rivera' },
      resumeText: 'Jordan Rivera\njordan@example.test\n(303) 555-1234\nQuickBooks and Excel\nCPA candidate',
      minimumPay: '80,000',
    });
    expect(profile.name).toBe('Jordan Rivera');
    expect(profile.email).toBe('jordan@example.test');
    expect(profile.phone).toContain('555-1234');
    expect(profile.skills?.map((skill) => skill.name)).toEqual(expect.arrayContaining(['QuickBooks', 'Excel']));
    expect(profile.skills?.every((skill) => skill.documented)).toBe(true);
    expect(profile.certifications?.[0]).toMatchObject({ name: 'CPA', verified: false });
    expect(profile.approvedSalaryRange).toEqual({ min: '$80,000' });
    expect(profile.employment).toBeUndefined();
    expect(profile.education).toBeUndefined();
    const empty = buildApplicationProfile({ about: EMPTY_ABOUT, resumeText: '' });
    expect(empty.name).toBeUndefined();
    expect(empty.approvedSalaryRange).toBeUndefined();
  });

  it('ranks only with confirmed skills and credentials, and keeps safe attachment names', () => {
    const filters = makeExampleSearch(NOW);
    const profile = buildCandidateProfile({ filters, experiences: [], resumeText: 'Skills: QuickBooks, Excel, internal controls, financial reporting', profileText: '' });
    expect(profile.qualifications).toEqual(expect.arrayContaining(['QuickBooks', 'Excel', 'financial reporting']));
    expect(profile.qualifications).not.toContain('loan analysis');
    expect(profile.preferredLocations).toEqual(expect.arrayContaining(['Denver, CO']));
    expect(profile.remoteStates).toEqual(['CO']);
    expect(profile.preferDirectEmployers).toBe(true);
    expect(safeAttachmentName('../Bad/Name')).toBe('-Bad-Name.txt');
    expect(safeAttachmentName('Resume.pdf')).toBe('Resume.pdf');
    expect(safeAttachmentName('   ')).toBe('attachment.txt');
  });
});

const setup = () => {
  const job = {
    ...newJob({ posting: 'Staff Accountant at Northwind Clinics\nPrepare reconciliations and support audits.', company: 'Northwind Clinics', title: 'Staff Accountant', link: 'https://careers.northwind.test/apply' }, NOW),
    requisitionId: 'REQ-42', resumeId: 'r-tailored', coverLetter: 'Dear Northwind Clinics, I keep accurate records.',
  };
  const resumes = [resume('r-default', 'Default.pdf', 'Default resume text', 1), resume('r-tailored', 'Tailored.pdf', 'Tailored resume — José', 2)];
  const plan = planApplicationFields({
    form: APPLICATION_FORM_FIELDS,
    profile: { name: 'Jordan Rivera', email: 'jordan@example.test' },
    job: { employer: job.company, title: job.title, posting: job.posting, requisitionId: 'REQ-42' },
    behavioralAnswers: { behavioral: 'I found two missed invoices, corrected the posting and added a second review before release.' },
    preserveProgress: { employment: 'Bookkeeper, nonprofit (2019 - 2021); Staff Accountant, Clinic (2023 - Present)', why_company: 'I want to support community health.' },
    now: NOW,
  });
  const completedPlan = {
    ...plan,
    completed: { ...plan.completed, employment: 'Bookkeeper, nonprofit (2019 - 2021); Staff Accountant, Clinic (2023 - Present)', why_company: 'I want to support community health.' },
  };
  return { job, resumes, plan: completedPlan };
};

describe('application request, approval and job sync', () => {
  it('keeps each job resume independent of the default and records exact versions', () => {
    const { job, resumes, plan } = setup();
    const request = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    expect(request.resume).toMatchObject({ id: 'r-tailored', version: 'Tailored.pdf@2', filename: 'Tailored.pdf', text: 'Tailored resume — José' });
    expect(request.coverLetter?.filename).toBe('cover-letter.txt');
    expect(request.answers[0]).toMatchObject({ id: 'behavioral', limit: 500 });
    expect(request.answers[0].text).toContain('corrected the posting');
    expect(request.requiredFields.map((field) => field.id)).toEqual(['name', 'email', 'employment', 'why_company', 'behavioral']);
    expect(request.requiredFields.find((field) => field.id === 'employment')?.value).toContain('Staff Accountant, Clinic');
    expect(request.signaturesRequired).toEqual(['Applicant signature or attestation', 'Identity confirmation']);
    expect(request.unapprovedDisclosures).toEqual(['Voluntary disclosures']);
    expect(request.policy).toBe('assisted_application');
    expect(resumes[0].text).toBe('Default resume text');
    const fallback = buildSubmissionRequest({ job: { ...job, resumeId: undefined }, policy: 'prepare', draft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    expect(fallback.resume.id).toBe('r-default');
    expect(fallback.policy).toBe('prepare');
  });

  it('needs exact approval, signature and disclosure choices, and blocks duplicates', () => {
    const { job, resumes, plan } = setup();
    const base = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    const before = checkSubmissionReadiness({ request: base, history: [], now: NOW });
    expect(before.action).toBe('pause');
    expect(before.blockers.map((item) => item.code)).toEqual(expect.arrayContaining(['approval_required', 'signature_required', 'unapproved_disclosure']));
    expect(before.blockers.find((item) => item.code === 'signature_required')?.message).toContain('Applicant signature or attestation');
    const approval = approvalForRequest(base, NOW);
    const readyRequest: SubmissionRequest = { ...base, approval, signaturesRequired: [], unapprovedDisclosures: [] };
    const ready = checkSubmissionReadiness({ request: readyRequest, history: [], now: NOW });
    expect(ready.action).toBe('submit');
    expect(ready.ready).toBe(true);
    const changedExport = checkSubmissionReadiness({ request: { ...readyRequest, exportedDraft: DRAFT.replace('€400 ± 2%', '400 2%') }, history: [], now: NOW });
    expect(changedExport.action).toBe('pause');
    expect(changedExport.blockers.some((item) => item.code === 'export_mismatch')).toBe(true);
    const changedResume = checkSubmissionReadiness({ request: { ...readyRequest, resume: { ...readyRequest.resume, version: 'v9' } }, history: [], now: NOW });
    expect(changedResume.blockers.some((item) => item.code === 'approval_stale')).toBe(true);
    const previous: SubmissionRecord = {
      id: 'sub-old', jobId: 'other', employer: 'northwind clinics', requisitionId: 'req-42', policy: 'assisted_application',
      status: 'submitted', attempt: 1, confirmationRef: 'CONF-OLD', submittedAt: NOW - DAY, blockers: [], log: [], updatedAt: NOW - DAY,
    };
    const duplicate = checkSubmissionReadiness({ request: readyRequest, history: [previous], now: NOW });
    expect(duplicate.action).toBe('blocked');
    expect(duplicate.duplicateOf).toBe('sub-old');
    expect(checkSubmissionReadiness({ request: buildSubmissionRequest({ job, policy: 'prepare', draft: DRAFT, plan, resumes, now: NOW }), history: [], now: NOW }).action).toBe('prepare');
    expect(isRealConfirmationRef('CONF-778899')).toBe(true);
    expect(isRealConfirmationRef('pending')).toBe(false);
  });

  it('builds the request from the saved draft and applies explicit attempt overrides', () => {
    const { job, resumes, plan } = setup();
    const app = { policy: 'assisted_application' as const, draft: DRAFT, approvedDraft: DRAFT, signed: true };
    const request = buildApplicationRequest({ job, app, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    const direct = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, signed: true, resumes, defaultResumeId: 'r-default', now: NOW });
    expect(request).toEqual(direct);
    const retry = buildApplicationRequest({ job, app, plan, resumes, defaultResumeId: 'r-default', now: NOW + 5, policy: 'authorized_automatic', draft: 'New draft' });
    expect(retry.policy).toBe('authorized_automatic');
    expect(retry.exportedDraft).toBe('New draft');
    expect(retry.approvedDraft).toBe(DRAFT);
    expect(retry.signaturesRequired).toEqual([]);
  });

  it('syncs the job flow without regressing an advanced stage or duplicating flow steps', () => {
    const { job } = setup();
    const applied = jobWithSubmissionEvidence(job, { confirmation: 'CONF-1', now: NOW });
    const interviewing = { ...applied, stage: 'interview' as const, followUpAt: undefined, interviewAt: NOW + DAY };
    const synced = jobWithSubmissionEvidence(interviewing, { confirmation: 'CONF-1', now: NOW + 50 });
    expect(synced.stage).toBe('interview');
    expect(synced.interviewAt).toBe(NOW + DAY);
    expect(synced.followUpAt).toBeUndefined();
    expect(synced.application?.confirmation).toBe('CONF-1');
    expect(synced.application?.history).toEqual(interviewing.application?.history);
    const refreshed = jobWithSubmissionEvidence(interviewing, { confirmation: 'CONF-2', now: NOW + 60 });
    expect(refreshed.stage).toBe('interview');
    expect(refreshed.application?.confirmation).toBe('CONF-2');
    expect(refreshed.application?.submittedAt).toBe(NOW);
    expect(refreshed.application?.history).toEqual(interviewing.application?.history);
    const rejected = { ...applied, stage: 'rejected' as const, followUpAt: undefined };
    expect(jobWithSubmissionEvidence(rejected, { confirmation: 'CONF-2', now: NOW + 70 }).stage).toBe('rejected');
  });

  it('records the confirmed submission on the job flow and builds a draft summary', () => {
    const { job, resumes, plan } = setup();
    const draft = buildDefaultApplicationDraft(plan, job);
    expect(draft).toContain('Full name: Jordan Rivera');
    expect(draft).toContain('Cover letter:');
    expect(draft).toContain('I keep accurate records');
    expect(planSummary(plan)).toBe('Filled 3, needs your answer 5, left blank 4, pauses 2.');
    const updated = jobWithSubmissionEvidence(job, { confirmation: 'CONF-778899', now: NOW + 10 });
    expect(updated.stage).toBe('applied');
    expect(updated.application?.phase).toBe('submitted');
    expect(updated.application?.confirmation).toBe('CONF-778899');
    expect(updated.application?.history.map((event) => event.step)).toEqual(['collected', 'resume_tailored', 'cover_letter_ready', 'reviewed', 'approved', 'submitted']);
    expect(updated.followUpAt).toBeDefined();
    expect(updated.resumeId).toBe('r-tailored');
    expect(resumes).toHaveLength(2);
  });

  it('opens interview prep only from a confirmed submission and keeps the submitted resume when a newer one exists', async () => {
    const { job, resumes, plan } = setup();
    const base = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    const ready: SubmissionRequest = { ...base, approval: approvalForRequest(base, NOW), signaturesRequired: [], unapprovedDisclosures: [] };
    const record = await confirmedRecord(ready);
    expect(record.status).toBe('submitted');
    const jobAfter = jobWithSubmissionEvidence(job, { confirmation: 'CONF-778899', now: NOW + 20 });
    const newer = [...resumes, resume('r-new', 'Newer.pdf', 'Newer resume text', 3)];
    const snapshot = interviewSnapshotForJob({ job: jobAfter, submissions: [record], resumes: newer, defaultResumeId: 'r-new' });
    expect(snapshot).toMatchObject({ confirmationRef: 'CONF-778899', title: 'Staff Accountant', employer: 'Northwind Clinics', requisitionId: 'REQ-42' });
    expect(snapshot?.resume).toMatchObject({ id: 'r-tailored', text: 'Tailored resume — José' });
    expect(snapshot?.answers[0].text).toContain('corrected the posting');
    expect(interviewSnapshotForJob({ job: jobAfter, submissions: [{ ...record, status: 'unconfirmed', confirmationRef: undefined }], resumes: newer, defaultResumeId: 'r-new' })).not.toBeNull();
    expect(interviewSnapshotForJob({ job: newJob({ posting: 'Analyst at Acme' }, NOW), submissions: [], resumes: newer, defaultResumeId: 'r-new' })).toBeNull();
    const placeholder = { ...jobAfter, application: { ...jobAfter.application!, confirmation: 'pending' } };
    expect(interviewSnapshotForJob({ job: placeholder, submissions: [], resumes: newer, defaultResumeId: 'r-new' })).toBeNull();
    const fallbackJob = jobWithSubmissionEvidence(job, { confirmation: 'REF-555', now: NOW });
    const fallback = interviewSnapshotForJob({ job: fallbackJob, submissions: [], resumes: newer, defaultResumeId: 'r-default' });
    expect(fallback?.confirmationRef).toBe('REF-555');
    expect(fallback?.resume.id).toBe('r-tailored');
    expect(latestSubmissionFor([record], job.id)?.id).toBe('sub-1');
  });
});

describe('pipeline derivation and summary', () => {
  it('derives states from jobs, drafts, submissions and interview prep with honest rates', async () => {
    const { job, resumes, plan } = setup();
    const base = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    const request: SubmissionRequest = { ...base, approval: approvalForRequest(base, NOW), signaturesRequired: [], unapprovedDisclosures: [] };
    const record = await confirmedRecord(request);
    const submittedJob = jobWithSubmissionEvidence(job, { confirmation: 'CONF-778899', now: NOW + 20 });
    const foundJob = newJob({ posting: 'Analyst at Acme' }, NOW);
    const items = derivePipelineItems({
      jobs: [foundJob, { ...job, id: 'job-draft' }, submittedJob],
      submissions: [record],
      applications: { 'job-draft': { draft: 'draft' } },
    });
    expect(items.find((item) => item.jobId === foundJob.id)?.state).toBe('found');
    expect(items.find((item) => item.jobId === 'job-draft')?.state).toBe('prepared');
    expect(items.find((item) => item.jobId === job.id)?.state).toBe('submitted');
    expect(items.find((item) => item.jobId === job.id)?.confirmationRef).toBe('CONF-778899');
    const withInterview = derivePipelineItems({
      jobs: [submittedJob], submissions: [record],
      applications: { [job.id]: { interviewPrep: { snapshot: { jobId: job.id } } as never } },
    });
    expect(withInterview[0].state).toBe('interview');
    const offer = derivePipelineItems({ jobs: [{ ...submittedJob, stage: 'offer' }], submissions: [record], applications: {} });
    expect(offer[0].state).toBe('offer');
    const unconfirmed = derivePipelineItems({ jobs: [job], submissions: [{ ...record, status: 'unconfirmed', confirmationRef: undefined }], applications: {} });
    expect(unconfirmed[0].state).toBe('unconfirmed');
    const summary = summarizePipeline({ jobs: [submittedJob, { ...foundJob, id: 'job-interview', stage: 'interview' }], submissions: [record], applications: {} }, NOW + 2 * DAY);
    expect(summary.counts.total).toBe(2);
    expect(summary.stats.sampleSize).toBe(1);
    expect(summary.stats.bySource.length).toBeGreaterThan(0);
    expect(summary.suggestions.length).toBeGreaterThan(0);
    expect(pipelineSummaryText(summary)).toContain('Applications: 2');
    expect(pipelineSummaryText(summary)).toContain('confirmed submission');
    const interviewSummary = summarizePipeline({ jobs: [submittedJob], submissions: [record], applications: { [job.id]: { interviewPrep: { invitationAt: NOW } as never } } }, NOW + 2 * DAY);
    expect(interviewSummary.stats.responses).toBe(1);
    expect(interviewSummary.stats.interviews).toBe(1);
    expect(interviewSummary.stats.responseRate).toBe(1);
    const waiting = summarizePipeline({ jobs: [{ ...job, id: 'awaiting', stage: 'saved' }], submissions: [{ ...record, jobId: 'awaiting', status: 'unconfirmed', confirmationRef: undefined }], applications: {} }, NOW + 2 * DAY);
    expect(waiting.reminders.some((item) => item.kind === 'unconfirmed')).toBe(true);
    expect(waiting.stats.unconfirmed).toBe(1);
    const laterUnconfirmed = { ...record, id: 'sub-later', status: 'unconfirmed' as const, confirmationRef: undefined, submittedAt: undefined, updatedAt: NOW + 50 };
    const mixed = derivePipelineItems({ jobs: [submittedJob], submissions: [record, laterUnconfirmed], applications: {} });
    expect(mixed[0].state).toBe('submitted');
    expect(mixed[0].confirmationRef).toBe('CONF-778899');
    const legacy = derivePipelineItems({ jobs: [submittedJob], submissions: [], applications: {} });
    expect(legacy[0].state).toBe('submitted');
    expect(legacy[0].confirmationRef).toBe('CONF-778899');
  });
});

describe('assistant store and runtime adapters', () => {
  it('keeps searches, sources, experiences, briefs, applications, submissions and authorizations on device', () => {
    const store = useJobAssistant.getState();
    const filters = makeExampleSearch(NOW);
    store.saveSearch(filters);
    expect(useJobAssistant.getState().searches).toHaveLength(1);
    useJobAssistant.getState().toggleSource('ashby');
    expect(useJobAssistant.getState().catalog.find((source) => source.id === 'ashby')?.confirmed).toBe(true);
    const entry: ExperienceEntry = {
      id: 'exp-1', category: 'mistake', situation: 'A close was late.', responsibility: 'I owned posting.', personalActions: ['I corrected the posting.'],
      teamOutcomes: '', result: 'Two invoices were fixed.', lesson: 'I check before every close.', confirmedNumbers: ['2'], competencies: ['accuracy_correction_review'],
      source: 'reply', createdAt: NOW, lastConfirmedAt: NOW, restrictions: ['local only'], privateByDefault: true, personalResponsibility: true,
    };
    const question = { id: 'exp:mistake:general', category: 'mistake' as const, competency: 'accuracy_correction_review', text: 'Q', missing: 'lesson', reason: 'r' };
    useJobAssistant.getState().recordExperience(question.id, 'save', { entries: [entry], entry, persisted: true });
    expect(useJobAssistant.getState().experiences).toHaveLength(1);
    expect(useJobAssistant.getState().experienceState.answered).toContain(question.id);
    useJobAssistant.getState().recordExperience('exp:initiative:general', 'skip', { entries: [], persisted: false, skipped: true });
    expect(useJobAssistant.getState().experienceState.skipped).toContain('exp:initiative:general');
    useJobAssistant.getState().recordExperience('exp:accomplishment:general', 'use_once', { entries: [], entry: { ...entry, id: 'exp-once' }, persisted: false });
    expect(useJobAssistant.getState().useOnceExperience?.id).toBe('exp-once');
    useJobAssistant.getState().addExperience({ ...entry, id: 'exp-once' });
    expect(useJobAssistant.getState().useOnceExperience).toBeUndefined();
    useJobAssistant.getState().setApplication('job-1', { policy: 'assisted_application', draft: 'draft' });
    expect(useJobAssistant.getState().applications['job-1'].draft).toBe('draft');
    useJobAssistant.getState().setAuthorization('job-1', { explicit: true, grantedAt: NOW, siteRulesAccepted: false, limits: { maxPerDay: 1 } });
    expect(useJobAssistant.getState().authorizations['job-1'].limits.maxPerDay).toBe(1);
    useJobAssistant.getState().setAuthorization('job-1', undefined);
    expect(useJobAssistant.getState().authorizations['job-1']).toBeUndefined();
    const brief = {
      employer: 'Acme', title: 'Analyst', identity: { verified: false, confidence: 'unresolved' as const, notes: [], evidenceUrls: [] },
      facts: [], priorities: [], unknowns: [], sources: [], researchFailed: true, liveExecution: 'unverified' as const, generatedAt: NOW, searchQueries: [],
    };
    useJobAssistant.getState().setBrief('job-1', brief);
    expect(useJobAssistant.getState().briefHistory['job-1']).toHaveLength(1);
    useJobAssistant.getState().removeSearch(filters.id);
    expect(useJobAssistant.getState().searches).toEqual([]);
    useJobAssistant.getState().reset();
    expect(useJobAssistant.getState().searches).toEqual([]);
    expect(useJobAssistant.getState().catalog.every((source) => !source.confirmed)).toBe(true);
  });

  it('projects a confirmed submission onto the saved job and keeps the assistant record authoritative', async () => {
    const { job, resumes, plan } = setup();
    useJobs.setState({ jobs: [job] });
    const base = buildSubmissionRequest({ job, policy: 'assisted_application', draft: DRAFT, approvedDraft: DRAFT, plan, resumes, defaultResumeId: 'r-default', now: NOW });
    const ready: SubmissionRequest = { ...base, approval: approvalForRequest(base, NOW), signaturesRequired: [], unapprovedDisclosures: [] };
    const record = await confirmedRecord(ready);
    useJobAssistant.getState().addSubmission({ ...record, id: 'sub-attempt', status: 'unconfirmed', confirmationRef: undefined, submittedAt: undefined });
    expect(useJobs.getState().jobs[0].stage).toBe('saved');
    useJobAssistant.getState().addSubmission(record);
    const projected = useJobs.getState().jobs[0];
    expect(projected.stage).toBe('applied');
    expect(projected.application?.confirmation).toBe('CONF-778899');
    expect(projected.appliedAt).toBeDefined();
    useJobs.getState().update(job.id, { stage: 'interview', followUpAt: undefined });
    useJobAssistant.getState().addSubmission({ ...record, id: 'sub-2', confirmationRef: 'CONF-000999', submittedAt: NOW + 100, updatedAt: NOW + 100 });
    expect(useJobs.getState().jobs[0].stage).toBe('interview');
    expect(useJobs.getState().jobs[0].application?.confirmation).toBe('CONF-000999');
    expect(latestSubmissionFor(useJobAssistant.getState().submissions, job.id)?.confirmationRef).toBe('CONF-000999');
  });

  it('uses injected runtime adapters and falls back to live adapters with no submission adapter', () => {
    const live = getJobAssistantDeps();
    expect(live.search?.id).toBe('configured-web-search');
    expect(live.checkPosting).toBeDefined();
    expect(live.fetchPage).toBeDefined();
    expect(live.live).toBe(true);
    expect(live.submission).toBeUndefined();
    const injected = { live: false, now: () => NOW };
    setJobAssistantDeps(injected);
    expect(getJobAssistantDeps()).toBe(injected);
    setJobAssistantDeps(null);
    expect(getJobAssistantDeps().live).toBe(true);
  });
});
