/**
 * Rendered wiring of the job assistant into Jobs: search -> save lead, experience library, employer research,
 * behavioral answers, application preparation and controlled manual submission, interview prep after a resume
 * change, pipeline summary and the automatic policy controls. Adapters are deterministic local fakes.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
}));
import { JobsScreen } from '../../../src/jobs/JobsScreen';
import { useJobs } from '../../../src/jobs/jobStore';
import { newJob } from '../../../src/jobs/jobs';
import { useJobAssistant } from '../../../src/jobs/assistant/assistantStore';
import { setJobAssistantDeps } from '../../../src/jobs/jobAssistantRuntime';
import { useResumeFiles } from '../../../src/resume/resumeStore';
import { EMPTY_ABOUT, useAboutMe } from '../../../src/stores/aboutMeStore';
import { EMPTY_PREFERENCES, useJobPreferences } from '../../../src/jobs/jobPreferences';
import type { SearchProviderAdapter, WebSearchHit } from '../../../src/jobs/assistant/searchTypes';
import type { PostingCheckResult } from '../../../src/jobs/assistant/leads';
import type { FetchedPage } from '../../../src/jobs/assistant/research';
import type { Job } from '../../../src/jobs/jobs';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const POSTING = [
  'Assistant Controller at Acme Health in Jackson, MS.',
  'Requirements: Financial statements, internal controls, loan analysis, CPA.',
  'Nice to have: Excel.',
  'Prepare monthly reports and support audit findings.',
].join('\n');
const RESUME_TEXT = 'Alex Rivera\nalex@example.test\nBookkeeper and staff accountant\nQuickBooks, Excel, internal controls, financial reporting';
const STORY = [
  'Situation: A monthly close at a clinic ran late during a busy quarter.',
  'Responsibility: I owned the posting batch for the close.',
  'Actions: I checked the register twice; I corrected the posting and added a second review; I communicated the delay to the controller.',
  'Result: I found two missed invoices and fixed them before release.',
  'Lesson: I now check the register before every close.',
  'Numbers: two invoices',
].join('\n');

const BOARD_HITS: Record<string, WebSearchHit> = {
  'jobs.ashbyhq.com': { title: 'Assistant Controller - Acme Health | Ashby', snippet: 'Remote in MS.', url: 'https://jobs.ashbyhq.com/acmehealth/req-77' },
  'job-boards.greenhouse.io': { title: 'Assistant Controller (Remote) - Acme Health | Greenhouse', snippet: 'Remote in MS.', url: 'https://job-boards.greenhouse.io/acmehealth/jobs/77' },
  'boards.greenhouse.io': { title: 'Assistant Controller (Remote) - Acme Health | Greenhouse', snippet: 'Remote in MS.', url: 'https://job-boards.greenhouse.io/acmehealth/jobs/77' },
  'jobs.lever.co': { title: 'Assistant Controller - Acme Health | Lever', snippet: 'Remote in MS.', url: 'https://jobs.lever.co/acmehealth/req-77' },
};
const OPEN_CHECK: PostingCheckResult = {
  status: 'open', employer: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-77', location: 'Jackson, MS',
  remoteEligibleStates: ['MS'], pay: '$90,000 - $105,000 a year', postingText: POSTING, datePosted: '2026-12-20', checkedAt: NOW,
  applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77',
  requirements: ['Financial statements', 'internal controls', 'loan analysis', 'CPA'], niceToHave: ['Excel'],
  links: [{ url: 'https://www.linkedin.com/jobs/view/77' }, { url: 'https://careers.acmehealth.com/jobs/REQ-77' }],
};
const PAGES: Record<string, FetchedPage> = {
  'https://careers.acmehealth.com/about': {
    url: 'https://careers.acmehealth.com/about', title: 'About Acme Health', employerName: 'Acme Health', locations: ['Jackson, MS'],
    text: 'Acme Health provides community clinic services across Mississippi. Our mission is to serve patients with integrity. Acme Health announced a new clinic in 2026. Acme Health annual report revenue reached $50 million last year.',
  },
  'https://careers.acmehealth.com/team': {
    url: 'https://careers.acmehealth.com/team', title: 'Finance team', employerName: 'Acme Health', locations: ['Jackson, MS'],
    text: 'The finance team values accuracy and internal controls. The accounting department prepares monthly reports for clinic leaders.',
  },
};
const fakeSearch: SearchProviderAdapter = {
  id: 'fake-search', label: 'Fake search',
  search: async (query) => {
    const domain = Object.keys(BOARD_HITS).find((item) => query.includes(`site:${item}`));
    if (domain) return [BOARD_HITS[domain]];
    if (query.includes('Acme Health')) {
      return [
        { title: 'About Acme Health', snippet: 'Community clinic services', url: 'https://careers.acmehealth.com/about' },
        { title: 'Finance team', snippet: 'Accounting department', url: 'https://careers.acmehealth.com/team' },
      ];
    }
    return [];
  },
};
const uiJob = (): Job => ({
  ...newJob({ posting: POSTING, company: 'Acme Health', title: 'Assistant Controller', link: 'https://jobs.ashbyhq.com/acmehealth/req-77' }, NOW),
  id: 'job-ui-1', requisitionId: 'REQ-77', applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77', resumeId: 'r-tailored',
  location: 'Jackson, MS', pay: { min: 90000, max: 105000, currency: 'USD', period: 'year', raw: '$90,000 - $105,000 a year' },
  coverLetter: 'Dear Acme Health, I have kept accurate books for clinics.',
});
const flatten = (value: unknown): string => {
  if (Array.isArray(value)) return value.map(flatten).join('');
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    const children = (value as { props?: { children?: unknown } }).props?.children;
    return children === undefined ? '' : flatten(children);
  }
  return String(value);
};
const textOf = (testID: string): string => {
  const node = screen.getByTestId(testID);
  if (node.props.value !== undefined) return String(node.props.value);
  return flatten(node.props.children);
};

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useJobAssistant.getState().reset();
  useResumeFiles.setState({
    files: [
      { id: 'r-default', kind: 'resume', name: 'Default.pdf', uri: 'file:///r-default', text: RESUME_TEXT, addedAt: 1 },
      { id: 'r-tailored', kind: 'resume', name: 'Tailored.pdf', uri: 'file:///r-tailored', text: 'Alex Rivera\nalex@example.test\nTailored resume text for Acme Health', addedAt: 2 },
    ],
    inUseId: 'r-default',
  });
  useAboutMe.setState({ about: { ...EMPTY_ABOUT, name: 'Alex Rivera' } });
  useJobPreferences.setState({ preferences: EMPTY_PREFERENCES });
  setJobAssistantDeps({
    search: fakeSearch,
    checkPosting: async () => OPEN_CHECK,
    fetchPage: async (url: string) => { const page = PAGES[url]; if (!page) throw new Error(`No page for ${url}`); return page; },
    now: () => NOW, live: false,
  });
});

it('saves the Alex example, edits it, runs a confirmed-source search and saves the verified lead with three sources', async () => {
  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId('job-search-alex'));
  expect(screen.getByTestId('job-search-hard-lines')).toBeTruthy();
  expect(textOf('job-search-soft-lines')).toContain('Job titles');
  expect(textOf('job-search-unknown-lines')).toContain('No minimum pay is set');
  fireEvent.changeText(screen.getByTestId('job-search-minimum-pay'), '85000');
  expect(useJobAssistant.getState().searches[0].minimumPay).toBe(85000);
  for (const source of ['ashby', 'greenhouse-boards', 'lever']) fireEvent.press(screen.getByTestId(`job-source-${source}`));
  expect(useJobAssistant.getState().catalog.filter((source) => source.confirmed).map((source) => source.id)).toEqual(['ashby', 'greenhouse-boards', 'lever']);
  fireEvent.press(screen.getByTestId('job-search-run'));
  await waitFor(() => expect(screen.getByTestId('job-search-results')).toBeTruthy());
  expect(textOf('job-search-run-info')).toContain('Provider used: Fake search (configured)');
  expect(textOf('job-search-run-info')).toContain('local or unverified run');
  expect(textOf('job-search-message')).toContain('1 lead');
  expect(textOf('job-search-message')).toContain('duplicate');
  const leadReasons = screen.getAllByTestId(/^job-lead-reasons-/)[0];
  expect(JSON.stringify(leadReasons.props.children)).toContain('Gaps: Financial statements, loan analysis, CPA');
  fireEvent.press(screen.getByText('Save to my jobs'));
  await waitFor(() => expect(useJobs.getState().jobs).toHaveLength(1));
  const saved = useJobs.getState().jobs[0];
  expect(saved).toMatchObject({ company: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-77', stage: 'saved' });
  expect(saved.sources).toHaveLength(3);
  expect(saved.applicationUrl).toBe('https://careers.acmehealth.com/jobs/REQ-77');
  expect(screen.getByText('Saved')).toBeTruthy();
});

it('runs research, the experience library, behavioral answers, approved manual submission, interview prep and pipeline in one job', async () => {
  const job = uiJob();
  useJobs.setState({ jobs: [job] });
  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId(`job-open-${job.id}`));

  // Research with sources first, then ask for a real failure example before any story is saved.
  fireEvent.press(screen.getByTestId('job-research-sources'));
  await waitFor(() => expect(screen.getByTestId('job-research-brief')).toBeTruthy());
  expect(textOf('job-research-brief')).toContain('## Three priorities');
  expect(textOf('job-research-brief')).toContain('https://careers.acmehealth.com/about');
  expect(useJobAssistant.getState().briefs[job.id].identity.verified).toBe(true);
  fireEvent.press(screen.getByTestId('job-answer-build'));
  await waitFor(() => expect(screen.getByTestId('job-answer-follow-up')).toBeTruthy());
  expect(textOf('job-answer-follow-up')).toMatch(/personally missed|real time/i);
  expect(screen.queryByTestId('job-answer-form')).toBeNull();

  // Save one confirmed story in the library, then build the three answer versions.
  expect(textOf('job-experience-question')).toContain('bookkeeping');
  fireEvent.changeText(screen.getByTestId('job-experience-answer'), STORY);
  fireEvent.press(screen.getByTestId('job-experience-save'));
  await waitFor(() => expect(textOf('job-experience-message')).toContain('Saved to your experience library'));
  expect(useJobAssistant.getState().experiences).toHaveLength(1);
  fireEvent.press(screen.getByTestId('job-answer-build'));
  await waitFor(() => expect(screen.getByTestId('job-answer-form')).toBeTruthy());
  const form = textOf('job-answer-form');
  expect(form.length).toBeLessThanOrEqual(500);
  expect(form).toContain('corrected the posting');
  expect(form).toContain('check the register before every close');
  expect(textOf('job-answer-citations')).toContain('careers.acmehealth.com');
  expect(textOf('job-answer-spoken')).toMatch(/^So,/);
  fireEvent.changeText(screen.getByTestId('job-answer-full'), `${textOf('job-answer-full')} Edited.`);
  fireEvent.press(screen.getByTestId('job-answer-save-draft'));
  expect(useJobAssistant.getState().applications[job.id].behavioral?.form).toBe(form);
  expect(useJobAssistant.getState().applications[job.id].behavioral?.full).toContain('Edited.');

  // Application preparation: Prepare is the default and nothing is sent.
  expect(screen.getByTestId('job-policy-prepare').props.accessibilityState.selected).toBe(true);
  expect(textOf('job-policy-description')).toContain('Nothing is sent');
  fireEvent.press(screen.getByTestId('job-policy-assisted_application'));
  expect(screen.getByTestId('job-policy-assisted_application').props.accessibilityState.selected).toBe(true);
  fireEvent.changeText(screen.getByTestId('job-app-requisition'), 'REQ-77');
  await waitFor(() => expect(useJobs.getState().jobs[0].requisitionId).toBe('REQ-77'));
  fireEvent.changeText(screen.getByTestId('job-app-field-employment'), 'Bookkeeper, HOA (2019 - 2021); Staff Accountant, Clinic (2023 - Present)');
  fireEvent.changeText(screen.getByTestId('job-app-goal'), 'I want to support community health in Mississippi.');
  await waitFor(() => expect(screen.queryByTestId('job-app-field-why_company')).toBeNull());
  fireEvent.press(screen.getByTestId('job-app-build-draft'));
  await waitFor(() => expect(textOf('job-app-draft')).toContain('Full name: Alex Rivera'));
  fireEvent.press(screen.getByTestId('job-app-approve'));
  await waitFor(() => expect(textOf('job-app-approval-status')).toContain('Exact submission approved'));
  fireEvent.press(screen.getByTestId('job-app-signed'));
  fireEvent.press(screen.getByTestId('job-app-disclosures'));
  await waitFor(() => expect(textOf('job-app-check-action')).toContain('Submit'));
  fireEvent.changeText(screen.getByTestId('job-app-confirmation'), 'CONF-778899');
  fireEvent.press(screen.getByTestId('job-app-record'));
  await waitFor(() => expect(textOf('job-app-message')).toContain('Submission recorded with confirmation CONF-778899'));
  const afterSubmit = useJobs.getState().jobs[0];
  expect(afterSubmit.stage).toBe('applied');
  expect(afterSubmit.application?.phase).toBe('submitted');
  expect(afterSubmit.application?.confirmation).toBe('CONF-778899');
  expect(useJobAssistant.getState().submissions).toHaveLength(1);
  expect(useJobAssistant.getState().submissions[0].status).toBe('submitted');
  expect(textOf('job-app-submission-status')).toContain('CONF-778899');

  // A newer resume never replaces the exact submitted version in interview practice.
  useResumeFiles.setState({
    files: [
      { id: 'r-default', kind: 'resume', name: 'Default.pdf', uri: 'file:///r-default', text: RESUME_TEXT, addedAt: 1 },
      { id: 'r-tailored', kind: 'resume', name: 'Tailored.pdf', uri: 'file:///r-tailored', text: 'Alex Rivera\nalex@example.test\nTailored resume text for Acme Health', addedAt: 2 },
      { id: 'r-new', kind: 'resume', name: 'Newer.pdf', uri: 'file:///r-new', text: 'Newer resume text', addedAt: 3 },
    ],
    inUseId: 'r-new',
  });
  useJobs.getState().update(job.id, { resumeId: 'r-new' });
  await waitFor(() => expect(useJobs.getState().jobs[0].resumeId).toBe('r-new'));
  fireEvent.press(screen.getByTestId('job-interview-open'));
  await waitFor(() => expect(screen.getByTestId('job-interview-pack')).toBeTruthy());
  expect(textOf('job-interview-uses')).toContain('CONF-778899');
  expect(textOf('job-interview-uses')).toContain('Tailored.pdf@2');
  expect(textOf('job-interview-notices')).toContain('current resume differs');
  expect(textOf('job-interview-notices')).toContain('new resume stays intact');
  expect(textOf('job-interview-thank-you')).toContain('Thank you');
  expect(textOf('job-interview-sending')).toContain('Sending is separate');
  expect(useJobs.getState().jobs[0].resumeId).toBe('r-new');
  expect(useResumeFiles.getState().files.find((file) => file.id === 'r-new')?.text).toBe('Newer resume text');
  fireEvent.press(screen.getByTestId('job-interview-refresh'));
  expect(textOf('job-interview-message')).toContain('Employer research refreshed');

  // Pipeline shows the interview state and confirmed-only rates with sample size.
  await waitFor(() => expect(textOf(`job-pipeline-item-${job.id}`)).toContain('Interview'));
  expect(textOf('job-pipeline-stats')).toContain('1 confirmed submission');
  expect(textOf('job-pipeline-stats')).toContain('100%');
  expect(textOf('job-pipeline-suggestions')).toContain('suggestion for review');
});

it('exposes authorization, revocation and the honest no-adapter notice for automatic submission', async () => {
  const job = uiJob();
  useJobs.setState({ jobs: [job] });
  render(<JobsScreen />);
  fireEvent.press(screen.getByTestId(`job-open-${job.id}`));
  fireEvent.press(screen.getByTestId('job-policy-authorized_automatic'));
  expect(screen.getByTestId('job-app-automatic')).toBeTruthy();
  expect(textOf('job-app-no-adapter')).toContain('No automatic site adapter is configured in this build');
  expect(screen.getByTestId('job-app-send-auto').props.accessibilityState.disabled).toBe(true);
  fireEvent.press(screen.getByTestId('job-app-auth-site-rules'));
  fireEvent.press(screen.getByTestId('job-app-authorize'));
  await waitFor(() => expect(textOf('job-app-auth-status')).toContain('Granted'));
  expect(useJobAssistant.getState().authorizations[job.id]).toMatchObject({ explicit: true, siteRulesAccepted: true });
  expect(useJobAssistant.getState().authorizations[job.id].limits).toMatchObject({ maxPerDay: 1, maxTotal: 5, employers: ['Acme Health'] });
  fireEvent.press(screen.getByTestId('job-app-revoke'));
  await waitFor(() => expect(textOf('job-app-auth-status')).toContain('Revoked'));
  expect(useJobAssistant.getState().authorizations[job.id].revokedAt).toBeDefined();
  fireEvent.press(screen.getByTestId('job-policy-prepare'));
  expect(textOf('job-app-check-action')).toContain('Prepare');
});
