/**
 * Part 2 end-to-end acceptance scenario with disposable data and deterministic local fixtures:
 * search -> verify/dedupe -> employer research -> experience library -> behavioral answers -> application
 * preparation -> controlled submission with crash/timeout recovery -> interview preparation after a resume
 * change -> pipeline summary. No real provider, employer or job application is used.
 */
import { editSavedSearch, makeAlexSavedSearch, parseSearchRequest, validateSavedSearch } from '../../../src/jobs/assistant/searchFilters';
import { confirmSources, defaultSourceCatalog } from '../../../src/jobs/assistant/sources';
import { runSavedSearch } from '../../../src/jobs/assistant/search';
import { applyDealBreakers, candidatesFromSearchRun, openingToJobRecord, rankOpenings, verifyLeads } from '../../../src/jobs/assistant/leads';
import { researchEmployer, briefMarkdown, type FetchedPage } from '../../../src/jobs/assistant/research';
import {
  ALEX_OPENING_QUESTION, applyExperienceAnswer, extractKnownFacts, nextExperienceQuestion, type ExperienceEntry,
} from '../../../src/jobs/assistant/experiences';
import { buildBehavioralAnswer } from '../../../src/jobs/assistant/behavioral';
import {
  ACCURACY_RULES, buildSectionedApplicationPrompt, compareExportToApproved, readApplicationSection, resolveSubmissionPolicy,
} from '../../../src/jobs/assistant/applicationEvidence';
import { APPLICATION_FORM_FIELDS, planApplicationFields } from '../../../src/jobs/assistant/applicationPlan';
import {
  briefToAnswerResearch, briefToResearchSnapshot, buildApplicationProfile, buildCandidateProfile,
} from '../../../src/jobs/assistant/applicationProfile';
import { approvalForRequest, buildDefaultApplicationDraft, buildSubmissionRequest } from '../../../src/jobs/assistant/applicationRequest';
import { currentResumeSnapshot, interviewSnapshotForJob, jobWithSubmissionEvidence } from '../../../src/jobs/assistant/applicationSnapshots';
import { derivePipelineItems, summarizePipeline } from '../../../src/jobs/assistant/pipelineProjection';
import { checkSubmissionReadiness, isRealConfirmationRef } from '../../../src/jobs/assistant/submissionChecks';
import {
  beginSubmission, executeSubmission, hasConfirmedSubmission, reconcileSubmission, recoverSubmissionRecord, savedDraftValues,
} from '../../../src/jobs/assistant/submission';
import { openInterviewPrep, refreshEmployerResearch, buildInterviewPack } from '../../../src/jobs/assistant/interview';
import { responseAndInterviewStats, patternsAsSuggestions } from '../../../src/jobs/assistant/pipeline';
import { useJobAssistant } from '../../../src/jobs/assistant/assistantStore';
import { useJobs } from '../../../src/jobs/jobStore';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { EMPTY_ABOUT, useAboutMe } from '../../../src/stores/aboutMeStore';
import { EMPTY_PREFERENCES, useJobPreferences } from '../../../src/jobs/jobPreferences';
import { setJobAssistantDeps } from '../../../src/jobs/jobAssistantRuntime';
import type { PostingCheckResult, SubmissionRecord as SearchSubmission } from '../../../src/jobs/assistant/leads';
import type { SearchProviderAdapter, WebSearchHit } from '../../../src/jobs/assistant/searchTypes';
import type { SubmissionAdapter, SubmissionRecord, SubmissionRequest } from '../../../src/jobs/assistant/submissionTypes';
import type { Job } from '../../../src/jobs/jobs';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const RESUME_TEXT = 'Alex Rivera\nalex@example.test\nBookkeeper and staff accountant\nQuickBooks, Excel, internal controls, financial reporting';
const TAILORED_TEXT = 'Alex Rivera — tailored resume for Acme Health\nStaff Accountant (2023 - Present)';
const POSTING_TEXT = [
  'Assistant Controller at Acme Health in Jackson, MS.',
  'Requirements: Financial statements, internal controls, loan analysis, CPA.',
  'Nice to have: Excel.',
  'Remote in MS. Prepare monthly reports and support audit findings.',
].join('\n');
const APPROVED_EXPORT = 'Dear Acme Health,\n\nJosé — €400 ± 2% confirmed for the Assistant Controller role.\n\nFinal sentence.';

const STORY = [
  'Situation: A monthly close at Confidential Client LLC ran late during a busy quarter while the team covered two open roles and answered several urgent requests from managers and auditors. I also emailed alex@example.test about the delay.',
  'Responsibility: I owned the posting batch for the close.',
  'Actions: I checked the register twice; I corrected the posting and added a second review; I communicated the delay to the controller',
  'Result: I found two missed invoices and fixed them before release.',
  'Lesson: I now check the register before every close.',
  'Numbers: two invoices',
].join('\n');

const BOARD_HITS: Record<string, WebSearchHit> = {
  'jobs.ashbyhq.com': { title: 'Assistant Controller - Acme Health | Ashby', snippet: 'Remote in MS. Full time.', url: 'https://jobs.ashbyhq.com/acmehealth/req-77' },
  'job-boards.greenhouse.io': { title: 'Assistant Controller (Remote) - Acme Health | Greenhouse', snippet: 'Remote in MS. Full time.', url: 'https://job-boards.greenhouse.io/acmehealth/jobs/77' },
  'boards.greenhouse.io': { title: 'Assistant Controller (Remote) - Acme Health | Greenhouse', snippet: 'Remote in MS. Full time.', url: 'https://job-boards.greenhouse.io/acmehealth/jobs/77' },
  'jobs.lever.co': { title: 'Assistant Controller - Acme Health | Lever', snippet: 'Remote in MS. Full time.', url: 'https://jobs.lever.co/acmehealth/req-77' },
};

const OPEN_CHECK: PostingCheckResult = {
  status: 'open', employer: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-77',
  location: 'Jackson, MS', remoteEligibleStates: ['MS'], pay: '$90,000 - $105,000 a year', postingText: POSTING_TEXT,
  datePosted: '2026-12-20', checkedAt: NOW, applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77',
  requirements: ['Financial statements', 'internal controls', 'loan analysis', 'CPA'], niceToHave: ['Excel'],
  links: [{ url: 'https://www.linkedin.com/jobs/view/77' }, { url: 'https://careers.acmehealth.com/jobs/REQ-77' }],
};

const RESEARCH_PAGES: Record<string, FetchedPage> = {
  'https://careers.acmehealth.com/about': {
    url: 'https://careers.acmehealth.com/about', title: 'About Acme Health', employerName: 'Acme Health', locations: ['Jackson, MS'],
    text: 'Acme Health provides community clinic services across Mississippi. Our mission is to serve patients with integrity. Acme Health announced a new clinic in 2026. Acme Health annual report revenue reached $50 million last year.',
  },
  'https://careers.acmehealth.com/team': {
    url: 'https://careers.acmehealth.com/team', title: 'Finance team', employerName: 'Acme Health', locations: ['Jackson, MS'],
    text: 'The finance team values accuracy and internal controls. The accounting department prepares monthly reports for clinic leaders.',
  },
};

const boardSearch: SearchProviderAdapter = {
  id: 'google', label: 'Google',
  search: async (query) => {
    const domain = Object.keys(BOARD_HITS).find((item) => query.includes(`site:${item}`));
    return domain ? [BOARD_HITS[domain]] : [];
  },
};

const researchSearch = async (query: string): Promise<WebSearchHit[]> => {
  if (!query.includes('Acme Health')) return [];
  return [
    { title: 'About Acme Health', snippet: 'Community clinic services', url: 'https://careers.acmehealth.com/about' },
    { title: 'Finance team', snippet: 'Accounting department', url: 'https://careers.acmehealth.com/team' },
  ];
};

const checkPosting = async (): Promise<PostingCheckResult> => OPEN_CHECK;

async function confirmedManualSubmission(request: SubmissionRequest): Promise<SubmissionRecord> {
  const adapter: SubmissionAdapter = {
    submit: async () => ({ outcome: 'confirmed', confirmationRef: 'CONF-778899' }),
    reconcile: async () => ({ found: true, confirmationRef: 'CONF-778899' }),
  };
  const begun = beginSubmission({ request, history: [], now: NOW + DAY, id: 'sub-manual' });
  expect(begun.record.status).toBe('submitting');
  const executed = await executeSubmission({ record: begun.record, request, adapter, now: NOW + DAY + 5 });
  expect(executed.action).toBe('submitted');
  return executed.record;
}

describe('Part 2 search-to-interview scenario (disposable data, local fixtures)', () => {
  beforeEach(() => {
    useJobs.setState({ jobs: [] });
    useJobAssistant.getState().reset();
    useResumeFiles.setState({
      files: [
        { id: 'r-default', kind: 'resume', name: 'Default.pdf', uri: 'file:///r-default', text: 'Default resume text', addedAt: 1 },
        { id: 'r-tailored', kind: 'resume', name: 'Tailored.pdf', uri: 'file:///r-tailored', text: TAILORED_TEXT, addedAt: 2 },
      ],
      inUseId: 'r-default',
    });
    useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Alex Rivera' } });
    useJobPreferences.setState({ preferences: { ...EMPTY_PREFERENCES, minimumPay: '85000' } });
    setJobAssistantDeps({
      search: { id: 'fake-search', label: 'Fake search', search: async (q) => boardSearch.search(q) },
      checkPosting, fetchPage: async (url) => { const page = RESEARCH_PAGES[url]; if (!page) throw new Error(`No page for ${url}`); return page; },
      now: () => NOW, live: false,
    });
  });

  it('runs one complete search-to-interview flow and satisfies every Part 2 acceptance condition', async () => {
    // 1. Saved search: Alex's editable request, confirmed sources, separate queries and a recorded source/time.
    const filters = editSavedSearch(
      parseSearchRequest(makeAlexSavedSearch(NOW).rawRequest ?? '', { now: NOW, id: 'alex-scenario', name: 'Alex scenario' }),
      { minimumPay: 85000, payCurrency: 'USD' }, NOW + 1,
    );
    expect(validateSavedSearch(filters)).toEqual([]);
    expect(filters.titles).toEqual(expect.arrayContaining(['Assistant Controller', 'Internal Auditor', 'Financial Reporting Accountant', 'Credit Analyst']));
    expect(filters.locations).toEqual(expect.arrayContaining(['Jackson, MS', 'Brandon, MS']));
    expect(filters.hybridLocations).toEqual(['Houston, TX']);
    expect(filters.employerSizes).toContain('small');
    expect(filters.preferDirectEmployers).toBe(true);
    const catalog = confirmSources(defaultSourceCatalog(), ['ashby', 'greenhouse-boards', 'lever']);
    const run = await runSavedSearch(filters, { google: boardSearch, sources: catalog, now: () => NOW, live: false });
    expect(run.providerUsed).toMatchObject({ id: 'google', mode: 'google' });
    expect(run.queries.every((query) => query.searchedAt === NOW)).toBe(true);
    expect(run.queries.some((query) => query.query.kind === 'domain' && query.query.domain === 'jobs.ashbyhq.com')).toBe(true);
    expect(run.liveExecution).toBe('unverified');
    expect(run.status).toBe('ok');

    // Same opening on three boards -> one job record with three sources, one employer application link.
    const candidates = candidatesFromSearchRun(run, catalog);
    expect(new Set(candidates.map((item) => item.url)).size).toBe(3);
    const verified = await verifyLeads(candidates, { checkPosting, catalog, now: () => NOW });
    expect(verified.openings).toHaveLength(1);
    expect(verified.all).toHaveLength(1);
    expect(verified.merges.length).toBe(candidates.length - 1);
    const opening = verified.openings[0];
    expect(opening.employer).toBe('Acme Health');
    expect(opening.requisitionId).toBe('REQ-77');
    expect(opening.status).toBe('verified-open');
    expect(opening.channel).toBe('employer-portal');
    expect(opening.sources).toHaveLength(3);
    expect(opening.applicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-77');
    expect(opening.pay).toMatchObject({ min: 90000, max: 105000, currency: 'USD', period: 'year' });

    // 2. Employer research: verified identity, three priorities, sourced facts, unknowns and no private text in queries.
    const researchQueries: string[] = [];
    const brief = await researchEmployer({
      employer: opening.employer, title: opening.title, location: opening.location, postingText: opening.postingSnapshot,
      postingUrl: opening.applicationUrl, officialDomain: 'careers.acmehealth.com',
      responsibilities: ['Prepare monthly reports and support audit findings', 'Analyze loan portfolio reports'],
      candidateExperiences: ['Prepared monthly reports and supported audit findings for a clinic.'],
      privateTexts: [RESUME_TEXT, 'My private story about a duplicate payment of $48,000 at the HOA.'],
    }, {
      search: async (query) => { researchQueries.push(query); return researchSearch(query); },
      fetchPage: async (url) => { const page = RESEARCH_PAGES[url]; if (!page) throw new Error(`No page for ${url}`); return page; },
      now: () => NOW, live: false,
    });
    expect(brief.identity.verified).toBe(true);
    expect(brief.priorities).toHaveLength(3);
    expect(brief.priorities[0].sourceUrls).toEqual(['https://careers.acmehealth.com/jobs/REQ-77']);
    expect(brief.priorities[0].candidateExperience).toContain('Prepared monthly reports');
    expect(brief.facts.some((fact) => fact.kind === 'employer-claim' && fact.sourceUrl === 'https://careers.acmehealth.com/about' && fact.passage.length > 30)).toBe(true);
    expect(brief.facts.some((fact) => fact.kind === 'inferred' && fact.inferenceNote)).toBe(true);
    expect(brief.liveExecution).toBe('unverified');
    expect(researchQueries.length).toBe(10);
    expect(researchQueries.join(' ')).not.toContain('duplicate payment');
    expect(researchQueries.join(' ')).not.toContain('48,000');
    expect(researchQueries.join(' ')).not.toContain('alex@example.test');
    expect(briefMarkdown(brief)).toContain('## Three priorities');
    expect(briefMarkdown(brief)).toContain('https://careers.acmehealth.com/about');
    expect(briefMarkdown(brief)).toContain('Live execution was not run');

    // Two companies with the same name: a mismatched employer is flagged and never used.
    const sameName = await researchEmployer({
      employer: 'Meridian', title: 'Staff Accountant', location: 'Jackson, MS', postingUrl: 'https://jobs.example.com/meridian',
      postingText: 'Staff Accountant\n- Prepare reconciliations\n- Support audits\n- Analyze loans',
      responsibilities: ['Prepare reconciliations', 'Support audits', 'Analyze loans'], officialDomain: 'meridian.com',
    }, {
      search: async () => [{ title: 'Meridian Capital', snippet: 'New York', url: 'https://www.meridiancapital.com/about' }],
      fetchPage: async () => ({
        url: 'https://www.meridiancapital.com/about', title: 'Meridian Capital', employerName: 'Meridian Capital', locations: ['New York, NY'],
        text: 'Meridian Capital provides investment banking services in New York.',
      }),
      now: () => NOW, live: false,
    });
    expect(sameName.identity.verified).toBe(false);
    expect(sameName.identity.confidence).toBe('mismatch');
    expect(sameName.facts.filter((fact) => fact.kind !== 'inferred')).toEqual([]);
    expect(sameName.priorities.every((priority) => priority.sourceUrls.every((url) => url === 'https://jobs.example.com/meridian'))).toBe(true);
    expect(briefMarkdown(sameName)).toContain('Live execution was not run');

    // 3. Experience library: one targeted question at a time, private details redacted, save only when chosen.
    const knownFacts = extractKnownFacts(RESUME_TEXT, '');
    expect(knownFacts.some((fact) => fact.kind === 'skill' && fact.value === 'QuickBooks')).toBe(true);
    const firstQuestion = nextExperienceQuestion({ entries: [], knownFacts });
    expect(firstQuestion?.text).toBe(ALEX_OPENING_QUESTION);
    const answered = applyExperienceAnswer({
      question: firstQuestion!, answer: STORY, action: 'save', now: NOW + 10, privateByDefault: true, restrictions: [], clientNames: ['Confidential Client LLC'],
    }, []);
    expect(answered.persisted).toBe(true);
    expect(answered.missing).toEqual([]);
    const entry = answered.entry as ExperienceEntry;
    expect(entry.personalResponsibility).toBe(true);
    expect(entry.personalActions).toHaveLength(3);
    expect(entry.confirmedNumbers).toEqual(['two invoices']);
    expect(JSON.stringify(entry)).not.toContain('Confidential Client LLC');
    expect(JSON.stringify(entry)).not.toContain('alex@example.test');
    expect(JSON.stringify(entry)).toContain('[client]');
    const skippedQuestion = nextExperienceQuestion({ entries: [entry], knownFacts, state: { answered: [firstQuestion!.id], skipped: [] } });
    expect(skippedQuestion).not.toBeNull();
    const skipped = applyExperienceAnswer({ question: skippedQuestion!, answer: '', action: 'skip' }, [entry]);
    expect(skipped.skipped).toBe(true);
    expect(skipped.persisted).toBe(false);
    const useOnce = applyExperienceAnswer({ question: skippedQuestion!, answer: STORY, action: 'use_once', now: NOW + 11 }, [entry]);
    expect(useOnce.persisted).toBe(false);
    expect(useOnce.entry?.id).toBeTruthy();
    const library = useJobAssistant.getState();
    library.recordExperience(firstQuestion!.id, 'save', { entries: answered.entries, entry, persisted: true });

    // 4. Behavioral answers for a particular employer, using only the confirmed story.
    const answer = buildBehavioralAnswer({
      job: { title: 'Staff Accountant', posting: POSTING_TEXT },
      question: 'Tell me about a failure you experienced.',
      experiences: answered.entries,
      employerResearch: briefToAnswerResearch(brief),
      fieldLimit: 500,
    });
    expect(answer.status).toBe('answered');
    expect(answer.answers?.full.length).toBeGreaterThan(500);
    expect(answer.answers?.form.length).toBeLessThanOrEqual(500);
    expect(answer.answers?.withinLimit).toBe(true);
    expect(answer.answers?.form).toContain('I corrected the posting');
    expect(answer.answers?.form).toContain('I now check the register before every close');
    expect(answer.answers?.form).not.toContain('Confidential Client LLC');
    expect(answer.answers?.form).not.toContain('alex@example.test');
    expect(answer.answers?.spoken.startsWith('So,')).toBe(true);
    expect(answer.reviewPane.citations.length).toBeGreaterThan(0);
    expect(answer.reviewPane.citations.some((item) => item.url === 'https://careers.acmehealth.com/about')).toBe(true);
    expect(answer.answers?.full).not.toContain('https://careers.acmehealth.com/about');
    expect(answer.reviewPane.supportingFacts.length).toBeGreaterThan(0);
    expect(answer.askBeforeSaving).toBe(true);
    expect(answer.warnings).toEqual([]);

    // Failure question without a confirmed failure: ask a targeted question and invent nothing.
    const accomplishment: ExperienceEntry = {
      ...entry, id: 'exp-accomplishment', category: 'accomplishment', situation: 'I organized the audit files for the team.',
      responsibility: 'I kept the audit binder.', personalActions: ['I organized the audit binder.'], result: 'The audit went smoothly.',
      lesson: 'I learned to plan earlier.', confirmedNumbers: [], personalResponsibility: true, restrictions: [],
    };
    const needsExample = buildBehavioralAnswer({
      job: { title: 'Internal Auditor', posting: POSTING_TEXT }, question: 'Tell me about a time you failed.',
      experiences: [accomplishment], fieldLimit: 500,
    });
    expect(needsExample.status).toBe('needs_example');
    expect(needsExample.selected).toEqual([]);
    expect(needsExample.answers).toBeUndefined();
    expect(needsExample.questionForUser).toMatch(/personally missed|real time/i);
    expect(needsExample.fitExplanation).toContain('No confirmed story fits');

    // One confirmed experience for two employers: different emphasis, identical facts, no client identifiers.
    const bankAnswer = buildBehavioralAnswer({
      job: { title: 'Staff Accountant', posting: POSTING_TEXT }, question: 'Tell me about a failure you experienced.', experiences: answered.entries,
      employerResearch: { verifiedIdentity: true, priorities: [{ priority: 'Strong documentation and internal controls review', sources: [{ title: 'Bank', url: 'https://bank.example/about' }] }], facts: [] },
      fieldLimit: 500,
    });
    const smallBusinessAnswer = buildBehavioralAnswer({
      job: { title: 'Staff Accountant', posting: POSTING_TEXT }, question: 'Tell me about a failure you experienced.', experiences: answered.entries,
      employerResearch: { verifiedIdentity: true, priorities: [{ priority: 'Meet month-end close deadlines and communicate priorities', sources: [{ title: 'Small business', url: 'https://small.example/about' }] }], facts: [] },
      fieldLimit: 500,
    });
    expect(bankAnswer.fitExplanation).toContain('documentation and controls');
    expect(smallBusinessAnswer.fitExplanation).toContain('close and reporting deadlines');
    expect(bankAnswer.fitExplanation).not.toBe(smallBusinessAnswer.fitExplanation);
    expect(bankAnswer.answers?.full).not.toBe(smallBusinessAnswer.answers?.full);
    for (const text of [bankAnswer.answers!.full, smallBusinessAnswer.answers!.full]) {
      expect(text).toContain('I found two missed invoices and fixed them before release.');
      expect(text).toContain('I now check the register before every close.');
      expect(text).not.toContain('Confidential Client LLC');
      expect(text).not.toContain('Confidential Client');
      expect(text).not.toContain('alex@example.test');
    }
    expect(bankAnswer.reviewPane.citations[0].url).toBe('https://bank.example/about');
    expect(smallBusinessAnswer.reviewPane.citations[0].url).toBe('https://small.example/about');

    // 5. Application preparation: sectioned evidence, accuracy rules, exact export comparison and field limits.
    const longResume = `Resume start ${'r'.repeat(4400)} MIDDLE-ONLY-FACT ${'r'.repeat(4600)} UNIQUE-FINAL-ACHIEVEMENT at the last page.`;
    const longPosting = `Posting start ${'p'.repeat(7000)} CONFLICTING-REQUIREMENT: IFRS 17 knowledge.`;
    const longCover = `Cover start ${'c'.repeat(3500)} COVER-LETTER-EVIDENCE.`;
    const sectioned = buildSectionedApplicationPrompt({
      task: 'Draft application answers from every source page.',
      sources: [
        { id: 'resume', kind: 'resume', title: 'Resume', text: longResume },
        { id: 'posting', kind: 'posting', title: 'Posting', text: longPosting },
        { id: 'cover', kind: 'cover_letter', title: 'Cover letter', text: longCover },
      ],
      budget: 6000,
    });
    expect(sectioned.prompt).toContain('RESERVED ACCURACY RULES');
    expect(sectioned.prompt).toContain(ACCURACY_RULES[0]);
    expect(sectioned.prompt).toContain('UNIQUE-FINAL-ACHIEVEMENT');
    expect(sectioned.prompt).toContain('CONFLICTING-REQUIREMENT');
    expect(sectioned.prompt).toContain('COVER-LETTER-EVIDENCE');
    expect(sectioned.prompt).not.toContain('MIDDLE-ONLY-FACT');
    expect(readApplicationSection({ sources: [{ id: 'resume', kind: 'resume', title: 'Resume', text: longResume }], id: 'resume', start: 4415, end: 4430 })).toBe('MIDDLE-ONLY-FACT');
    expect(compareExportToApproved(APPROVED_EXPORT, APPROVED_EXPORT).match).toBe(true);
    expect(compareExportToApproved(APPROVED_EXPORT, APPROVED_EXPORT.replace('José — €400 ± 2%', 'Jose - 400 2%')).match).toBe(false);

    const rankedOpening = rankOpenings([opening], buildCandidateProfile({
      filters, experiences: answered.entries, resumeText: RESUME_TEXT, profileText: 'financial reporting',
    }))[0];
    expect(rankedOpening.ranking?.matched).toContain('internal controls');
    expect(rankedOpening.ranking?.gaps).toContain('CPA');
    const hardFilters = editSavedSearch(filters, {
      dealBreakers: ['titles', 'locations'], preferences: filters.preferences.filter((field) => field !== 'titles' && field !== 'locations'),
    });
    expect(applyDealBreakers([rankedOpening], hardFilters, NOW).passed).toHaveLength(1);
    const wrongPlace = editSavedSearch(hardFilters, { locations: ['Houston, TX'] });
    expect(applyDealBreakers([rankedOpening], wrongPlace, NOW).failed[0].failures.join(' ')).toContain('Location does not match');

    const record = openingToJobRecord(rankedOpening, NOW);
    const job: Job = {
      id: record.id, company: record.company, title: record.title, posting: record.posting, link: record.link,
      stage: 'saved', notes: '', createdAt: record.createdAt, updatedAt: record.updatedAt,
      requisitionId: record.requisitionId, applicationUrl: record.applicationUrl, status: record.status,
      channel: record.channel, location: record.location, pay: record.pay, payUnknown: record.payUnknown,
      locationRestrictionUnknown: record.locationRestrictionUnknown, sources: record.sources,
      dateChecked: record.dateChecked, datePosted: record.datePosted, resumeId: 'r-tailored',
      coverLetter: 'Dear Acme Health, I have kept accurate books for clinics and HOAs.',
    };
    expect(useJobs.getState().add(job)).toBe(true);
    expect(useJobs.getState().jobs).toHaveLength(1);
    expect(job.sources).toHaveLength(3);

    const jobAfterResearch = useJobAssistant.getState().briefs[job.id];
    expect(jobAfterResearch).toBeUndefined();
    useJobAssistant.getState().setBrief(job.id, brief);

    const profile = buildApplicationProfile({ about: useAboutMe.getState().about, resumeText: RESUME_TEXT, minimumPay: '85000' });
    const whyCompany = {
      verifiedFact: brief.facts.find((fact) => fact.kind === 'employer-claim')!.text, goal: 'I want to support community health in Mississippi.',
      example: entry.result,
    };
    const planned = planApplicationFields({
      form: APPLICATION_FORM_FIELDS, profile,
      job: { employer: job.company, title: job.title, posting: job.posting, requisitionId: job.requisitionId! },
      employerResearch: { facts: brief.facts.map((fact) => ({ claim: fact.text, kind: fact.kind === 'employer-claim' ? 'employer_claim' as const : fact.kind === 'third-party-report' ? 'third_party' as const : 'inferred' as const, url: fact.sourceUrl })) },
      whyCompany, behavioralAnswers: { behavioral: answer.answers!.form }, preserveProgress: {}, now: NOW,
    });
    const fieldById = (id: string) => planned.fields.find((field) => field.id === id);
    expect(fieldById('name')).toMatchObject({ status: 'fill', value: 'Alex Rivera' });
    expect(fieldById('email')).toMatchObject({ status: 'fill', value: 'alex@example.test' });
    expect(fieldById('software')?.value).toContain('QuickBooks');
    expect(fieldById('behavioral')).toMatchObject({ status: 'fill', maxLength: 500 });
    expect((fieldById('behavioral')?.value ?? '').length).toBeLessThanOrEqual(500);
    expect(fieldById('behavioral')?.value).toContain('I corrected the posting');
    expect(fieldById('behavioral')?.value).toContain('I now check the register before every close');
    expect(fieldById('why_company')?.status).toBe('fill');
    expect(fieldById('signature')?.status).toBe('pause');
    expect(fieldById('identity')?.status).toBe('pause');
    expect(fieldById('sensitive')?.status).toBe('leave_blank');
    expect(fieldById('certifications')?.status).toBe('leave_blank');
    expect(planned.paused).toBe(true);
    expect(planned.blocking.map((field) => field.id)).toEqual(expect.arrayContaining(['employment', 'signature', 'identity']));

    const completedPlan = {
      ...planned,
      completed: { ...planned.completed, employment: 'Bookkeeper, HOA (2019 - 2021); Staff Accountant, Clinic (2023 - Present)' },
    };
    const draft = buildDefaultApplicationDraft(completedPlan, job);
    expect(draft).toContain('Full name: Alex Rivera');
    expect(draft).toContain('Cover letter:');
    const resumes = useResumeFiles.getState().files;
    const baseRequest = buildSubmissionRequest({
      job, policy: 'assisted_application', draft, approvedDraft: draft, plan: completedPlan,
      behavioral: answer.answers!.form, resumes, defaultResumeId: 'r-default', now: NOW,
    });
    expect(baseRequest.resume).toMatchObject({ id: 'r-tailored', version: 'Tailored.pdf@2', text: TAILORED_TEXT });
    expect(baseRequest.requisitionId).toBe('REQ-77');
    expect(baseRequest.answers[0].text).toBe(answer.answers!.form);
    expect(baseRequest.requiredFields.every((field) => (field.value ?? '').trim().length > 0)).toBe(true);
    expect(resolveSubmissionPolicy(undefined)).toBe('prepare');
    expect(resolveSubmissionPolicy('bogus')).toBe('prepare');
    const prepareRequest = buildSubmissionRequest({ job, policy: 'prepare', draft, plan: completedPlan, resumes, defaultResumeId: 'r-default', now: NOW });
    expect(checkSubmissionReadiness({ request: prepareRequest, history: [], now: NOW }).action).toBe('prepare');

    // Form requires a signature and an unapproved disclosure -> pause with saved progress and named fields.
    const approval = approvalForRequest(baseRequest, NOW);
    const signedRequest: SubmissionRequest = { ...baseRequest, approval };
    const blockedByPerson = checkSubmissionReadiness({ request: signedRequest, history: [], now: NOW });
    expect(blockedByPerson.action).toBe('pause');
    expect(blockedByPerson.blockers.find((item) => item.code === 'signature_required')?.fieldIds).toEqual(['Applicant signature or attestation', 'Identity confirmation']);
    expect(blockedByPerson.blockers.find((item) => item.code === 'unapproved_disclosure')?.fieldIds).toEqual(['Voluntary disclosures']);
    expect(blockedByPerson.blockers.find((item) => item.code === 'unapproved_disclosure')?.message).toContain('Voluntary disclosures');
    const paused = beginSubmission({ request: signedRequest, history: [], now: NOW + 100 });
    expect(paused.record.status).toBe('paused');
    expect(savedDraftValues(paused.record)).toMatchObject({ name: 'Alex Rivera', email: 'alex@example.test' });
    expect(savedDraftValues(paused.record).employment).toContain('Staff Accountant, Clinic');
    expect(savedDraftValues(paused.record).why_company).toContain('community health');
    expect(recoverSubmissionRecord(paused.record, NOW + 101).action).toBe('restore_draft');
    const readyRequest: SubmissionRequest = { ...baseRequest, approval, signaturesRequired: [], unapprovedDisclosures: [] };
    const ready = checkSubmissionReadiness({ request: readyRequest, history: [], now: NOW });
    expect(ready).toMatchObject({ action: 'submit', ready: true });

    // Exactly one confirmed submission; a duplicate for the same employer and requisition is blocked.
    const submitted = await confirmedManualSubmission(readyRequest);
    expect(hasConfirmedSubmission(submitted)).toBe(true);
    expect(submitted.confirmationRef).toBe('CONF-778899');
    expect(submitted.versions).toMatchObject({ resumeId: 'r-tailored', resumeVersion: 'Tailored.pdf@2' });
    expect(submitted.versions?.answerVersions.behavioral).toBeTruthy();
    const duplicate = checkSubmissionReadiness({ request: readyRequest, history: [submitted], now: NOW + DAY });
    expect(duplicate.action).toBe('blocked');
    expect(duplicate.duplicateOf).toBe(submitted.id);
    expect(duplicate.blockers.some((item) => item.code === 'duplicate_submission')).toBe(true);

    // Crash or timeout around submission: recover or reconcile, never submit twice.
    const crashBegun = beginSubmission({ request: readyRequest, history: [], now: NOW + DAY, id: 'sub-crash' });
    expect(crashBegun.record.status).toBe('submitting');
    const recovered = recoverSubmissionRecord(crashBegun.record, NOW + DAY + 10);
    expect(recovered.action).toBe('reconcile');
    expect(recovered.record.status).toBe('unconfirmed');
    const submitSpy = jest.fn();
    const reconcileAdapter: SubmissionAdapter = {
      submit: submitSpy,
      reconcile: jest.fn().mockResolvedValue({ found: true, confirmationRef: 'CONF-998877' }),
    };
    const reconciled = await reconcileSubmission({ record: recovered.record, request: readyRequest, adapter: reconcileAdapter, now: NOW + DAY + 20 });
    expect(reconciled.action).toBe('submitted');
    expect(reconciled.record.confirmationRef).toBe('CONF-998877');
    expect(submitSpy).not.toHaveBeenCalled();
    expect(reconcileAdapter.reconcile).toHaveBeenCalledTimes(1);
    const noMatch = await reconcileSubmission({ record: recovered.record, request: readyRequest, adapter: { submit: submitSpy, reconcile: async () => ({ found: false }) }, now: NOW + DAY + 21 });
    expect(noMatch.action).toBe('reconcile');
    expect(noMatch.record.status).toBe('unconfirmed');
    expect(submitSpy).not.toHaveBeenCalled();
    const timeoutAdapter: SubmissionAdapter = { submit: async () => ({ outcome: 'timeout' }), reconcile: async () => ({ found: false }) };
    const timeoutBegun = beginSubmission({ request: readyRequest, history: [], now: NOW + DAY, id: 'sub-timeout' });
    const timedOut = await executeSubmission({ record: timeoutBegun.record, request: readyRequest, adapter: timeoutAdapter, now: NOW + DAY + 2 });
    expect(timedOut.record.status).toBe('unconfirmed');
    expect(timedOut.action).toBe('reconcile');
    expect(timedOut.record.confirmationRef).toBeUndefined();
    expect(checkSubmissionReadiness({ request: readyRequest, history: [timedOut.record], now: NOW + DAY + 3 }).blockers.some((item) => item.code === 'duplicate_submission')).toBe(true);

    // The job's application flow records the exact confirmation and stage.
    const updatedJob = jobWithSubmissionEvidence(job, { confirmation: 'CONF-778899', note: 'Approved exact submission', now: NOW + DAY + 5 });
    expect(updatedJob.stage).toBe('applied');
    expect(updatedJob.application?.phase).toBe('submitted');
    expect(updatedJob.application?.confirmation).toBe('CONF-778899');
    expect(updatedJob.followUpAt).toBeDefined();
    useJobs.getState().update(job.id, { application: updatedJob.application, stage: updatedJob.stage, appliedAt: updatedJob.appliedAt, followUpAt: updatedJob.followUpAt });
    const assistant = useJobAssistant.getState();
    assistant.addSubmission(submitted);
    assistant.setApplication(job.id, { policy: 'assisted_application', draft, approvedDraft: draft, approval });

    // A confirmed submission for the same opening prevents a second save/application.
    const searchHistory: SearchSubmission[] = [{ employer: submitted.employer, requisitionId: submitted.requisitionId, title: job.title, submittedAt: submitted.submittedAt!, confirmation: submitted.confirmationRef, versions: submitted.versions as unknown as Record<string, unknown> }];
    const again = await verifyLeads(candidates, { checkPosting, catalog, submissions: searchHistory, now: () => NOW });
    expect(again.openings).toEqual([]);
    expect(again.skipped.some((item) => item.status === 'previously-submitted')).toBe(true);

    // 6. Interview invitation after the resume changed: practice uses the original submission; the new resume stays intact.
    const newerResume = { id: 'r-new', kind: 'resume' as const, name: 'Newer.pdf', uri: 'file:///r-new', text: 'Newer resume text', addedAt: 3 };
    useResumeFiles.setState({ files: [...resumes, newerResume], inUseId: 'r-new' });
    const snapshot = interviewSnapshotForJob({ job: updatedJob, submissions: [submitted], resumes: useResumeFiles.getState().files, defaultResumeId: 'r-new' });
    expect(snapshot).toMatchObject({ confirmationRef: 'CONF-778899', employer: 'Acme Health', requisitionId: 'REQ-77' });
    expect(snapshot?.resume).toMatchObject({ id: 'r-tailored', version: 'Tailored.pdf@2', text: TAILORED_TEXT });
    expect(snapshot?.answers[0]).toMatchObject({ id: 'behavioral', text: answer.answers!.form });
    const prep = openInterviewPrep({
      snapshot: snapshot!, invitationAt: NOW + 2 * DAY, research: briefToResearchSnapshot(brief),
      currentResume: currentResumeSnapshot(useResumeFiles.getState().files, 'r-new', 'r-new'),
    });
    const pack = buildInterviewPack(prep, { postedPay: opening.pay?.raw, approvedRange: { min: 85000 }, marketSources: [] });
    expect(pack.usesSubmission).toMatchObject({ confirmationRef: 'CONF-778899', resumeId: 'r-tailored', resumeVersion: 'Tailored.pdf@2' });
    expect(pack.notices.join(' ')).toContain('current resume differs');
    expect(pack.notices.join(' ')).toContain('new resume stays intact');
    expect(pack.likelyQuestions.some((item) => item.evidenceAnswer === answer.answers!.form)).toBe(true);
    expect(pack.companyBriefing).toContain('Acme Health');
    expect(pack.technicalPractice.length).toBeGreaterThan(0);
    expect(pack.questionsForInterviewer.length).toBeGreaterThan(0);
    expect(pack.salaryNotes.note).toContain('No market source is on file');
    expect(pack.salaryNotes.note).toContain('$85,000');
    expect(pack.thankYouDraft).toContain('Thank you');
    expect(pack.voiceMock.enabled).toBe(true);
    expect(pack.sending.action).toBeNull();
    expect(pack.sending.note).toContain('Sending is separate');
    expect(useResumeFiles.getState().files.find((file) => file.id === 'r-new')?.text).toBe('Newer resume text');
    expect(useResumeFiles.getState().inUseId).toBe('r-new');
    expect(updatedJob.resumeId).toBe('r-tailored');
    const refreshed = refreshEmployerResearch(prep, { researchedAt: NOW + 3 * DAY, brief: 'Fresher public research', verifiedIdentity: true }, NOW + 3 * DAY);
    expect(refreshed.snapshot).toEqual(prep.snapshot);
    expect(refreshed.researchHistory).toHaveLength(2);
    expect(buildInterviewPack(refreshed, {}).usesSubmission.resumeVersion).toBe('Tailored.pdf@2');
    assistant.setApplication(job.id, { interviewPrep: refreshed });

    // 7. Pipeline: states, reminders, counts by source/title/resume version and confirmed-only rates.
    const pipelineJob: Job = { ...updatedJob, stage: 'interview', interviewAt: NOW + 4 * DAY };
    useJobs.getState().update(job.id, { stage: 'interview', interviewAt: pipelineJob.interviewAt });
    const items = derivePipelineItems({ jobs: [pipelineJob], submissions: [submitted], applications: { [job.id]: { interviewPrep: refreshed } } });
    expect(items).toHaveLength(1);
    expect(items[0].state).toBe('interview');
    expect(items[0].confirmationRef).toBe('CONF-778899');
    expect(items[0].source).toContain('Ashby');
    expect(items[0].resumeVersion).toBe('Tailored.pdf@2');
    const summary = summarizePipeline({ jobs: [pipelineJob], submissions: [submitted], applications: { [job.id]: { interviewPrep: refreshed } } }, NOW + 3 * DAY);
    expect(summary.counts.total).toBe(1);
    expect(summary.counts.byTitle['Assistant Controller']).toBe(1);
    expect(summary.counts.byResumeVersion['Tailored.pdf@2']).toBe(1);
    expect(summary.stats.sampleSize).toBe(1);
    expect(summary.stats.responses).toBe(1);
    expect(summary.stats.interviews).toBe(1);
    expect(summary.stats.responseRate).toBe(1);
    expect(summary.stats.interviewRate).toBe(1);
    expect(summary.reminders.some((item) => item.kind === 'interview_soon')).toBe(true);
    expect(summary.suggestions.length).toBeGreaterThan(0);
    const directStats = responseAndInterviewStats(items, { from: NOW - 30 * DAY, to: NOW + 30 * DAY });
    expect(directStats.unresolved).toEqual([]);
    expect(patternsAsSuggestions(directStats).join(' ')).toContain('suggestion for review');
    expect(isRealConfirmationRef('CONF-778899')).toBe(true);
    expect(isRealConfirmationRef('pending')).toBe(false);
  });
});
