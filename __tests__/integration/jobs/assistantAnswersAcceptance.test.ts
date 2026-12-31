import {
  ACCURACY_RULES, buildSectionedApplicationPrompt, compareExportToApproved, exportHash, readApplicationSection,
  resolveSubmissionPolicy, type ApplicationSourceDocument,
} from '../../../src/jobs/assistant/applicationEvidence';
import { planApplicationFields, resumeForJob, type ApplicationFormField, type ApplicationPlanInput } from '../../../src/jobs/assistant/applicationPlan';
import { checkSubmissionReadiness } from '../../../src/jobs/assistant/submissionChecks';
import {
  beginSubmission, executeSubmission, hasConfirmedSubmission, reconcileSubmission, recoverSubmissionRecord,
  redactSubmissionLog, savedDraftValues,
} from '../../../src/jobs/assistant/submission';
import type {
  StandingAuthorization, SubmissionAdapter, SubmissionAdapterResult, SubmissionRecord, SubmissionRequest,
} from '../../../src/jobs/assistant/submissionTypes';

const NOW = Date.UTC(2026, 11, 28, 12);
const DAY = 24 * 60 * 60 * 1000;
const APPROVED = 'Dear Northwind Clinics,\n\nJosé — 東京 €400 ± 2% is confirmed.\n\nFinal sentence.';

const makeRequest = (over: Partial<SubmissionRequest> = {}): SubmissionRequest => ({
  jobId: 'job-1', employer: 'Northwind Clinics', requisitionId: 'REQ-42', title: 'Staff Accountant',
  location: 'Denver, CO', salary: 72000, policy: 'assisted_application', exportedDraft: APPROVED, approvedDraft: APPROVED,
  resume: { id: 'resume-1', version: 'v2', filename: 'Jordan-Rivera-Resume.pdf', text: 'Resume text — José' },
  coverLetter: { version: 'v1', filename: 'Jordan-Rivera-Cover-Letter.pdf', text: 'Cover letter text' },
  answers: [{ id: 'why_company', version: 'v1', text: 'I want to support community health.', limit: 200 }],
  requiredFields: [{ id: 'full_name', label: 'Full name', value: 'Jordan Rivera' }],
  ...over,
});
const withApproval = (request: SubmissionRequest): SubmissionRequest => ({
  ...request,
  approval: {
    approvedAt: NOW - 1000, scope: 'exact_submission', employer: request.employer, requisitionId: request.requisitionId,
    exportHash: exportHash(request.exportedDraft), resumeId: request.resume.id, resumeVersion: request.resume.version,
    coverLetterVersion: request.coverLetter?.version ?? '', answerVersions: Object.fromEntries(request.answers.map((answer) => [answer.id, answer.version])),
  },
});
const readiness = (request: SubmissionRequest, history: SubmissionRecord[] = []) => checkSubmissionReadiness({ request, history, now: NOW });
const adapterFor = (result: SubmissionAdapterResult = { outcome: 'confirmed', confirmationRef: 'CONF-778899' }) => {
  const submit = jest.fn().mockResolvedValue(result);
  const reconcile = jest.fn().mockResolvedValue({ found: true, confirmationRef: 'CONF-998877' });
  return { submit, reconcile } as SubmissionAdapter & { submit: jest.Mock; reconcile: jest.Mock };
};
const AUTO_AUTH: StandingAuthorization = {
  explicit: true, grantedAt: NOW - DAY, siteRulesAccepted: true,
  limits: { employers: ['Northwind Clinics'], roles: ['Accountant'], minSalary: 60000, maxSalary: 90000, locations: ['Denver'], maxPerDay: 2, maxTotal: 5, allowUploads: true },
};
const automaticRequest = (over: Partial<SubmissionRequest> = {}): SubmissionRequest => withApproval(makeRequest({
  policy: 'authorized_automatic', authorization: AUTO_AUTH, siteRules: { allowAutomaticSubmission: true, allowUploads: true }, ...over,
}));

describe('application evidence, planning and controlled submission (Part 2 section 5)', () => {
  it('keeps every source and the accuracy rules, and compares exports exactly for Unicode and currency', () => {
    const resumeText = `Resume start ${'r'.repeat(4400)} MIDDLE-ONLY-FACT ${'r'.repeat(4600)} UNIQUE-FINAL-ACHIEVEMENT at the last page.`;
    const postingText = `Posting start ${'p'.repeat(7000)} CONFLICTING-REQUIREMENT: IFRS 17 knowledge.`;
    const coverText = `Cover start ${'c'.repeat(3500)} COVER-LETTER-EVIDENCE.`;
    const sources: ApplicationSourceDocument[] = [
      { id: 'resume', kind: 'resume', title: 'Resume', text: resumeText },
      { id: 'posting', kind: 'posting', title: 'Posting', text: postingText },
      { id: 'cover', kind: 'cover_letter', title: 'Cover letter', text: coverText },
    ];
    const built = buildSectionedApplicationPrompt({ task: 'Draft the application answers from every source page.', sources, budget: 6000 });
    expect(built.prompt).toContain('RESERVED ACCURACY RULES');
    expect(built.prompt).toContain(ACCURACY_RULES[0]);
    expect(built.prompt).toContain('UNIQUE-FINAL-ACHIEVEMENT');
    expect(built.prompt).toContain('CONFLICTING-REQUIREMENT');
    expect(built.prompt).toContain('COVER-LETTER-EVIDENCE');
    expect(built.prompt).not.toContain('MIDDLE-ONLY-FACT');
    expect(built.prompt).toContain('read any omitted range by section id');
    const resumeCoverage = built.coverage.find((item) => item.id === 'resume');
    expect(resumeCoverage?.included).toHaveLength(2);
    expect(resumeCoverage?.omitted).toHaveLength(1);
    expect(readApplicationSection({ sources, id: 'resume', start: 4415, end: 4430 })).toBe('MIDDLE-ONLY-FACT');
    expect(built.withinBudget).toBe(true);
    expect(compareExportToApproved(APPROVED, APPROVED).match).toBe(true);
    expect(compareExportToApproved(APPROVED, APPROVED.replace('José', 'Jose')).match).toBe(false);
    expect(compareExportToApproved(APPROVED, APPROVED.replace('Jose\u0301', 'José')).match).toBe(true);
    expect(compareExportToApproved(APPROVED, APPROVED.replace('—', '-')).match).toBe(false);
    const finalDiff = compareExportToApproved(APPROVED, APPROVED.replace('Final sentence.', 'Final sentence changed.')).differences[0];
    expect(finalDiff?.approvedLine).toBe('Final sentence.');
    expect(finalDiff?.exportedLine).toBe('Final sentence changed.');
    expect(resolveSubmissionPolicy(undefined)).toBe('prepare');
    expect(resolveSubmissionPolicy('not-a-policy')).toBe('prepare');
    expect(resolveSubmissionPolicy('first_only')).toBe('prepare');
    expect(resolveSubmissionPolicy('find_only')).toBe('find_only');
  });

  it('plans form fields from confirmed facts, asks about gaps and pay, and pauses for sensitive fields', () => {
    const rawAnswer = 'Near the end of a very busy quarter close, while the team was covering two open roles and answering auditor requests, I missed two invoices in the posting batch and did not notice until the next morning after the first reports had already gone out to managers, the controller, and the regional finance team across three sites. I owned the posting batch. I checked the register twice after that. I corrected the posting and added a second review before release. I now check the register before every close and log each approval.';
    const form: ApplicationFormField[] = [
      { id: 'name', label: 'Full name', kind: 'contact', required: true },
      { id: 'email', label: 'Email', kind: 'contact', required: true },
      { id: 'history', label: 'Employment history', kind: 'employment', required: true },
      { id: 'edu', label: 'Education', kind: 'education' },
      { id: 'qb', label: 'QuickBooks experience', kind: 'software', required: true },
      { id: 'excel', label: 'Excel skills', kind: 'software' },
      { id: 'cpa', label: 'CPA certification', kind: 'certification', required: true },
      { id: 'years', label: 'Years of QuickBooks experience', kind: 'years_experience' },
      { id: 'why', label: 'Why do you want to work here?', kind: 'why_company', required: true },
      { id: 'fail', label: 'Tell me about a failure', kind: 'behavioral', maxLength: 500, required: true },
      { id: 'tech', label: 'Technical question', kind: 'technical', outsideAssistanceAllowed: false },
      { id: 'pay', label: 'Desired salary range', kind: 'pay' },
      { id: 'single', label: 'Expected salary', kind: 'pay', numeric: true },
      { id: 'veteran', label: 'Veteran status', kind: 'sensitive', required: true },
      { id: 'sig', label: 'I certify this application is true', kind: 'signature', required: true },
      { id: 'idv', label: 'Identity verification', kind: 'identity', required: true },
    ];
    const base: ApplicationPlanInput = {
      form,
      job: { employer: 'Northwind Clinics', title: 'Staff Accountant', posting: 'Reconciliations and close.' },
      profile: {
        name: 'Jordan Rivera', email: 'jordan@example.test', location: 'Denver, CO',
        employment: [{ employer: 'nonprofit', title: 'Bookkeeper', start: '2019', end: '2021' }, { employer: 'Clinic', title: 'Staff Accountant', start: '2023', end: 'Present' }],
        education: [{ school: 'State University', degree: 'BBA Accounting', year: '2019' }],
        skills: [{ name: 'QuickBooks', documented: true, years: 4 }, { name: 'Excel', documented: true, source: 'coursework' }],
        certifications: [{ name: 'CPA', verified: false, source: 'coursework' }],
        yearsExperience: { QuickBooks: 4 }, approvedSalaryRange: { min: '$70,000', max: '$85,000' },
      },
      employerResearch: { facts: [{ claim: 'Invests in rural clinics', kind: 'employer_claim', url: 'https://example.test/news' }] },
      whyCompany: { verifiedFact: 'Invests in rural clinics', sourceUrl: 'https://example.test/news', goal: 'I want to support community health.', example: 'At the clinic I reconciled patient billing.' },
      behavioralAnswers: { fail: rawAnswer }, technicalAnswers: { tech: 'I would reconcile the account.' },
      pay: { posted: '$68,000 - $78,000', market: [{ label: 'State survey', value: '$72,000', url: 'https://example.test/survey' }] },
      now: NOW,
    };
    const result = planApplicationFields(base);
    const field = (id: string) => result.fields.find((item) => item.id === id);
    expect(field('name')?.status).toBe('fill');
    expect(field('email')?.value).toBe('jordan@example.test');
    expect(field('history')?.status).toBe('ask');
    expect(field('history')?.question).toMatch(/gap between 2021 and 2023/);
    expect(field('edu')?.status).toBe('fill');
    expect(field('qb')?.value).toBe('QuickBooks (4 years)');
    expect(field('excel')?.status).toBe('leave_blank');
    expect(field('excel')?.reason).toMatch(/coursework|Not documented/i);
    expect(field('cpa')?.status).toBe('ask');
    expect(field('years')?.value).toBe('4 years');
    expect(field('why')?.status).toBe('fill');
    expect(field('why')?.value).toContain('Invests in rural clinics');
    expect(field('fail')?.status).toBe('fill');
    expect((field('fail')?.value ?? '').length).toBeLessThanOrEqual(500);
    expect(field('fail')?.value).toContain('I corrected the posting and added a second review before release.');
    expect(field('fail')?.value).toContain('I now check the register before every close and log each approval.');
    expect(field('tech')?.status).toBe('ask');
    expect(field('tech')?.reason).toMatch(/Outside assistance/i);
    expect(field('pay')?.value).toBe('$70,000 - $85,000');
    expect(field('pay')?.notes.join(' ')).toContain('Posted pay: $68,000 - $78,000');
    expect(field('pay')?.notes.join(' ')).toContain('https://example.test/survey');
    expect(field('single')?.status).toBe('ask');
    expect(field('single')?.reason).toMatch(/not approved/i);
    expect(field('veteran')?.status).toBe('leave_blank');
    expect(field('veteran')?.value).toBeUndefined();
    expect(field('sig')?.status).toBe('pause');
    expect(field('idv')?.status).toBe('pause');
    expect(result.paused).toBe(true);
    expect(result.readyForReview).toBe(false);
    expect(result.blocking.map((item) => item.id)).toEqual(expect.arrayContaining(['history', 'cpa', 'tech', 'single', 'sig', 'idv']));
    expect(result.completed.why).toContain('Invests in rural clinics');
    expect(result.completed.fail.length).toBeLessThanOrEqual(500);

    const resumed = planApplicationFields({ ...base, preserveProgress: { sig: 'typed-initials', name: 'Stale Name' } });
    expect(resumed.fields.find((item) => item.id === 'sig')?.savedValue).toBe('typed-initials');
    expect(resumed.fields.find((item) => item.id === 'name')?.value).toBe('Jordan Rivera');
    expect(resumed.progress.sig).toBe('typed-initials');
    expect(resumed.progress.name).toBe('Jordan Rivera');
    const explicitChoice = planApplicationFields({ ...base, profile: { ...base.profile, sensitiveChoices: { veteran: 'I prefer not to answer' } } });
    expect(explicitChoice.fields.find((item) => item.id === 'veteran')?.status).toBe('fill');
    const inferredOnly = planApplicationFields({ ...base, form: [{ id: 'why', label: 'Why us?', kind: 'why_company', required: true }], employerResearch: { facts: [{ claim: 'Invests in rural clinics', kind: 'inferred' }] } });
    expect(inferredOnly.fields[0].status).toBe('ask');
    expect(inferredOnly.fields[0].reason).toMatch(/verified research/i);
    const resumes = [{ id: 'default', text: 'Default' }, { id: 'job-resume', text: 'Tailored' }];
    expect(resumeForJob({ jobResumeId: 'job-resume', defaultResumeId: 'default', resumes }).source).toBe('job');
    expect(resumeForJob({ defaultResumeId: 'default', resumes }).resume?.id).toBe('default');
    expect(resumeForJob({ resumes }).source).toBe('none');
    expect(resumes[1].text).toBe('Tailored');
  });

  it('pauses on signatures, disclosures and stale approvals, and blocks duplicates, bad files and long answers', () => {
    const base = withApproval(makeRequest());
    expect(readiness(base).action).toBe('submit');
    const signed = readiness({ ...base, signaturesRequired: ['I certify this application is true and complete'] });
    expect(signed.action).toBe('pause');
    expect(signed.blockers.find((item) => item.code === 'signature_required')?.fieldIds).toEqual(['I certify this application is true and complete']);
    const paused = beginSubmission({ request: { ...base, signaturesRequired: ['I certify this application is true and complete'] }, history: [], now: NOW });
    expect(paused.record.status).toBe('paused');
    expect(savedDraftValues(paused.record)).toEqual({ full_name: 'Jordan Rivera', why_company: 'I want to support community health.' });
    expect(recoverSubmissionRecord(paused.record, NOW + 1).action).toBe('restore_draft');
    const disclosure = readiness({ ...base, unapprovedDisclosures: ['Veteran status'] });
    expect(disclosure.action).toBe('pause');
    expect(disclosure.blockers.some((item) => item.code === 'unapproved_disclosure')).toBe(true);
    expect(readiness({ ...base, resume: { ...base.resume, version: 'v9' } }).blockers.some((item) => item.code === 'approval_stale')).toBe(true);
    const mismatch = readiness(withApproval(makeRequest({ exportedDraft: APPROVED.replace('€400 ± 2%', '400 2%') })));
    expect(mismatch.action).toBe('pause');
    expect(mismatch.blockers.some((item) => item.code === 'export_mismatch')).toBe(true);
    expect(readiness(makeRequest({ policy: 'prepare' })).action).toBe('prepare');
    expect(readiness(makeRequest({ policy: 'find_only' })).action).toBe('find_only');
    expect(readiness(makeRequest({ uploadsImmediate: true })).blockers.some((item) => item.code === 'upload_authorization_required')).toBe(true);
    const duplicateRecord: SubmissionRecord = {
      id: 'sub-old', jobId: 'job-1', employer: 'northwind  clinics', requisitionId: 'req-42', policy: 'assisted_application',
      status: 'submitted', attempt: 1, confirmationRef: 'CONF-OLD', submittedAt: NOW - DAY, blockers: [], log: [], updatedAt: NOW - DAY,
    };
    const duplicate = readiness(base, [duplicateRecord]);
    expect(duplicate.action).toBe('blocked');
    expect(duplicate.duplicateOf).toBe('sub-old');
    expect(duplicate.blockers.some((item) => item.code === 'duplicate_submission')).toBe(true);
    expect(readiness(withApproval(makeRequest({ requiredFields: [{ id: 'full_name', label: 'Full name', value: '' }] }))).blockers.some((item) => item.code === 'missing_required')).toBe(true);
    expect(readiness(withApproval(makeRequest({ answers: [{ id: 'why_company', version: 'v1', text: 'x'.repeat(30), limit: 10 }] }))).blockers.some((item) => item.code === 'answer_too_long')).toBe(true);
    expect(readiness(withApproval(makeRequest({ resume: { ...makeRequest().resume, filename: '../resume.pdf' } }))).blockers.some((item) => item.code === 'invalid_attachment')).toBe(true);
  });

  it('submits once, reconciles timeouts and crashes, and redacts sensitive logs', async () => {
    const request = withApproval(makeRequest());
    const adapter = adapterFor();
    const begun = beginSubmission({ request, history: [], now: NOW, id: 'sub-1' });
    expect(begun.record.status).toBe('submitting');
    expect(begun.record.attempt).toBe(1);
    const sent = await executeSubmission({ record: begun.record, request, adapter, now: NOW + 5 });
    expect(sent.action).toBe('submitted');
    expect(sent.record.status).toBe('submitted');
    expect(sent.record.confirmationRef).toBe('CONF-778899');
    expect(sent.record.submittedAt).toBe(NOW + 5);
    expect(sent.record.versions?.answerVersions.why_company).toBe('v1');
    expect(sent.record.versions?.resumeVersion).toBe('v2');
    expect(hasConfirmedSubmission(sent.record)).toBe(true);
    expect(adapter.submit).toHaveBeenCalledTimes(1);
    expect(adapter.submit.mock.calls[0][0].exportText).toBe(APPROVED);
    expect(readiness(request, [sent.record]).blockers.some((item) => item.code === 'duplicate_submission')).toBe(true);

    const timeoutAdapter = adapterFor({ outcome: 'timeout' });
    const timeoutBegun = beginSubmission({ request, history: [], now: NOW, id: 'sub-2' });
    const timedOut = await executeSubmission({ record: timeoutBegun.record, request, adapter: timeoutAdapter, now: NOW + 5 });
    expect(timedOut.action).toBe('reconcile');
    expect(timedOut.record.status).toBe('unconfirmed');
    expect(timedOut.record.confirmationRef).toBeUndefined();
    expect(timeoutAdapter.submit).toHaveBeenCalledTimes(1);
    expect(readiness(request, [timedOut.record]).blockers.some((item) => item.code === 'duplicate_submission')).toBe(true);
    const reconciled = await reconcileSubmission({ record: timedOut.record, request, adapter: timeoutAdapter, now: NOW + 30 });
    expect(reconciled.action).toBe('submitted');
    expect(reconciled.record.status).toBe('submitted');
    expect(reconciled.record.confirmationRef).toBe('CONF-998877');
    expect(timeoutAdapter.submit).toHaveBeenCalledTimes(1);

    const crashAdapter = adapterFor();
    const crashing = beginSubmission({ request, history: [], now: NOW, id: 'sub-3' });
    const recovered = recoverSubmissionRecord(crashing.record, NOW + 10);
    expect(recovered.action).toBe('reconcile');
    expect(recovered.record.status).toBe('unconfirmed');
    crashAdapter.reconcile.mockResolvedValueOnce({ found: false });
    const noMatch = await reconcileSubmission({ record: recovered.record, request, adapter: crashAdapter, now: NOW + 20 });
    expect(noMatch.record.status).toBe('unconfirmed');
    expect(noMatch.action).toBe('reconcile');
    expect(crashAdapter.submit).not.toHaveBeenCalled();
    const found = await reconcileSubmission({ record: noMatch.record, request, adapter: crashAdapter, now: NOW + 40 });
    expect(found.record.status).toBe('submitted');
    expect(found.record.confirmationRef).toBe('CONF-998877');
    expect(crashAdapter.submit).not.toHaveBeenCalled();

    const rejectAdapter = adapterFor({ outcome: 'rejected', detail: 'password=hunter2 Bearer abc.def jordan@example.com 123-45-6789' });
    const rejectedBegun = beginSubmission({ request, history: [], now: NOW, id: 'sub-4' });
    const rejected = await executeSubmission({ record: rejectedBegun.record, request, adapter: rejectAdapter, now: NOW + 5 });
    expect(rejected.record.status).toBe('paused');
    expect(rejected.record.blockers[0].code).toBe('rejected');
    const visible = `${rejected.record.log.join(' ')} ${rejected.record.blockers[0].message}`;
    for (const secret of ['hunter2', 'abc.def', 'jordan@example.com', '123-45-6789']) expect(visible).not.toContain(secret);
    expect(redactSubmissionLog('token=secret-token jordan@example.com')).not.toMatch(/secret-token|jordan@example\.com/);
  });

  it('requires explicit standing authorization, matching limits and volume room for automatic submission', () => {
    const base = automaticRequest();
    const check = readiness(base);
    expect(check.action).toBe('submit');
    expect(readiness(automaticRequest({ authorization: undefined })).blockers.some((item) => item.code === 'authorization_required')).toBe(true);
    const revoked = { ...AUTO_AUTH, revokedAt: NOW - 1 };
    expect(readiness(automaticRequest({ authorization: revoked })).blockers.some((item) => item.code === 'authorization_revoked')).toBe(true);
    const outside = { ...AUTO_AUTH, limits: { ...AUTO_AUTH.limits, employers: ['Other Co'] } };
    expect(readiness(automaticRequest({ authorization: outside })).blockers.some((item) => item.code === 'outside_authorization')).toBe(true);
    expect(readiness(automaticRequest({ siteRules: { allowAutomaticSubmission: false, allowUploads: true } })).blockers.some((item) => item.code === 'site_rules_forbid_automatic')).toBe(true);
    const unknownPay = readiness(automaticRequest({ salary: undefined }));
    expect(unknownPay.action).toBe('pause');
    expect(unknownPay.blockers.some((item) => item.code === 'unknown_required_info')).toBe(true);
    const priorAttempt = (id: string, employer: string, requisitionId: string): SubmissionRecord => ({
      id, jobId: `j-${id}`, employer, requisitionId, policy: 'authorized_automatic', status: 'submitted', attempt: 1,
      confirmationRef: `CONF-${id}`, submittedAt: NOW - 60 * 1000, blockers: [], log: [], updatedAt: NOW - 60 * 1000,
    });
    const volume = readiness(base, [priorAttempt('a', 'Other Co', 'R1'), priorAttempt('b', 'Other Co', 'R2')]);
    expect(volume.blockers.some((item) => item.code === 'volume_limit')).toBe(true);
    expect(new Date(NOW).toISOString().slice(0, 10)).toBe(new Date(NOW - 60 * 1000).toISOString().slice(0, 10));
  });
});
