/**
 * Job assistant chat tool actions: saved search runs, employer research, application preparation summary,
 * interview pack lookup and pipeline summary. All adapters are deterministic local fakes.
 */
import { runJobTool } from '../../../src/jobs/jobTool';
import { useJobs } from '../../../src/jobs/jobStore';
import { newJob } from '../../../src/jobs/jobs';
import { useJobAssistant } from '../../../src/jobs/assistant/assistantStore';
import { setJobAssistantDeps } from '../../../src/jobs/jobAssistantRuntime';
import type { SearchProviderAdapter, WebSearchHit } from '../../../src/jobs/assistant/searchTypes';
import type { LeadVerificationDeps, PostingCheckResult } from '../../../src/jobs/assistant/leads';

const NOW = Date.parse('2026-12-28T12:00:00Z');
const HIT: WebSearchHit = {
  title: 'Assistant Controller - Acme Health | Ashby', snippet: 'Remote in MS. Full time.',
  url: 'https://jobs.ashbyhq.com/acmehealth/req-77',
};
const SEARCH: SearchProviderAdapter = {
  id: 'fake-search', label: 'Fake search',
  search: async (query) => {
    if (query.includes('site:jobs.ashbyhq.com')) return [HIT];
    if (query.includes('Acme Health')) {
      return [{ title: 'About Acme Health', snippet: 'Community clinic services', url: 'https://careers.acmehealth.com/about' }];
    }
    return [];
  },
};
const OPEN_CHECK: PostingCheckResult = {
  status: 'open', employer: 'Acme Health', title: 'Assistant Controller', requisitionId: 'REQ-77',
  location: 'Jackson, MS', remoteEligibleStates: ['MS'], pay: '$90,000 - $105,000 a year',
  postingText: 'Assistant Controller at Acme Health\nRequirements: financial statements, internal controls, loan analysis.\nPrepare monthly reports and support audit findings.',
  datePosted: '2026-12-20', checkedAt: NOW, applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77',
  requirements: ['financial statements', 'internal controls', 'loan analysis'],
};
const CHECK_POSTING: NonNullable<LeadVerificationDeps['checkPosting']> = async () => OPEN_CHECK;
const PAGES: Record<string, { url: string; title: string; employerName: string; locations: string[]; text: string }> = {
  'https://careers.acmehealth.com/about': {
    url: 'https://careers.acmehealth.com/about', title: 'About Acme Health', employerName: 'Acme Health', locations: ['Jackson, MS'],
    text: 'Acme Health provides community clinic services across Mississippi. Our mission is to serve patients with integrity. Acme Health announced a new clinic in 2026. Acme Health annual report revenue reached $50 million last year.',
  },
};

const fakeDeps = (over: Parameters<typeof setJobAssistantDeps>[0] = {}) => ({
  search: SEARCH,
  checkPosting: CHECK_POSTING,
  fetchPage: async (url: string) => {
    const page = PAGES[url];
    if (!page) throw new Error(`No fixture for ${url}`);
    return page;
  },
  now: () => NOW,
  live: false,
  ...over,
});

const addJob = () => {
  const job = {
    ...newJob({ posting: 'Assistant Controller at Acme Health\nRequirements: financial statements, internal controls, loan analysis.\nPrepare monthly reports and support audit findings.', company: 'Acme Health', title: 'Assistant Controller', link: 'https://jobs.ashbyhq.com/acmehealth/req-77' }, NOW),
    requisitionId: 'REQ-77', location: 'Jackson, MS', applicationUrl: 'https://careers.acmehealth.com/jobs/REQ-77',
  };
  useJobs.setState({ jobs: [job] });
  return job;
};

beforeEach(() => {
  useJobs.setState({ jobs: [] });
  useJobAssistant.getState().reset();
  setJobAssistantDeps(fakeDeps());
});

it('runs a saved search through the configured provider and reports source, time and ranked leads', async () => {
  useJobAssistant.setState({ catalog: useJobAssistant.getState().catalog.map((source) => ({ ...source, confirmed: source.id === 'ashby' })) });
  const output = await runJobTool({ action: 'search_jobs', request: 'Remote accounting roles in Mississippi. Include Assistant Controller. Prefer direct employer applications.' });
  expect(output).toContain('Saved search:');
  expect(output).toContain('Search provider used: Fake search (configured)');
  expect(output).toContain('local or unverified run');
  expect(output).toContain('Leads: 1 ready');
  expect(output).toContain('Assistant Controller at Acme Health [verified-open]');
  expect(useJobAssistant.getState().searches).toHaveLength(1);
  const result = Object.values(useJobAssistant.getState().results)[0];
  expect(result.ranked).toHaveLength(1);
  expect(result.ranked[0].sources).toHaveLength(1);
  const saved = await runJobTool({ action: 'search_jobs', search_id: useJobAssistant.getState().searches[0].id });
  expect(saved).toContain('Search provider used: Fake search');
});

it('offers Google browser links and says so when no provider is configured', async () => {
  setJobAssistantDeps({ now: () => NOW, live: false });
  const output = await runJobTool({ action: 'search_jobs', request: 'Include Internal Auditor. Remote in Mississippi.' });
  expect(output).toContain('Google search link in the browser (browser-link)');
  expect(output).toContain('Browser fallback links: https://www.google.com/search?q=');
  expect(output).toContain('No search provider was configured');
  expect(output).toContain('browser-fallback');
  expect(output).not.toContain('http://');
});

it('researches the employer with sources, prepares the application and shows the pipeline summary', async () => {
  const job = addJob();
  const research = await runJobTool({ action: 'research_employer', job: 'Acme Health' });
  expect(research).toContain('# Employer brief: Acme Health');
  expect(research).toContain('## Three priorities');
  expect(research).toContain('https://careers.acmehealth.com/about');
  expect(research).toContain('Live execution was not run');
  expect(useJobAssistant.getState().briefs[job.id]).toBeDefined();

  const prep = await runJobTool({ action: 'prepare_application', job: 'Acme Health' });
  expect(prep).toContain('Policy: Prepare (default is Prepare)');
  expect(prep).toContain('Waiting on you:');
  expect(prep).toContain('Next safe action: prepare');
  expect(prep).toContain('Atlantis never sends an application without an explicit site adapter');

  const pipeline = await runJobTool({ action: 'pipeline_summary' });
  expect(pipeline).toContain('Applications: 1');
  expect(pipeline).toContain('confirmed submission');
  expect(pipeline).toContain('Reminders:');

  const interview = await runJobTool({ action: 'interview_prep', job: 'Acme Health' });
  expect(interview).toContain('Interview preparation is not open');
});

it('needs a request or saved search id for search_jobs and a known job for job actions', async () => {
  await expect(runJobTool({ action: 'search_jobs' })).rejects.toThrow(/Missing required parameter: request/);
  const missing = await runJobTool({ action: 'research_employer', job: 'Unknown Co' });
  expect(missing).toContain('No single saved job matches');
});
