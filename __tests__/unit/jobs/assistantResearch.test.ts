import {
  briefAsPromptContext, briefMarkdown, buildEmployerQueries, checkPageIdentity, researchEmployer,
  type EmployerResearchDeps, type EmployerResearchInput, type FetchedPage,
} from '../../../src/jobs/assistant/research';
import type { WebSearchHit } from '../../../src/jobs/assistant/searchTypes';

const input: EmployerResearchInput = {
  employer: 'Meridian',
  title: 'Staff Accountant',
  location: 'Denver, CO',
  postingUrl: 'https://jobs.ashbyhq.com/meridian/REQ-7',
  postingText: [
    'Staff Accountant at Meridian Health in Denver, CO.',
    '- Prepare monthly reconciliations and financial statements.',
    '- Support internal controls and audit findings.',
    '- Analyze loan portfolio reports.',
  ].join('\n'),
  responsibilities: ['Prepare monthly reconciliations and financial statements', 'Support internal controls and audit findings'],
  candidateExperiences: [
    'Prepared monthly reconciliations for a clinic and reduced the close time by 2 days.',
    'Reviewed loan portfolio reports and found billing errors.',
  ],
  privateTexts: ['My private story: I saved the nonprofit $48,000 after finding a duplicate payment.'],
};

const pages: Record<string, FetchedPage> = {
  'https://www.meridianhealth.com/about': {
    url: 'https://www.meridianhealth.com/about',
    title: 'About Meridian Health',
    employerName: 'Meridian Health',
    locations: ['Denver, CO'],
    text: [
      'Meridian Health provides community clinic services across Colorado.',
      'Our mission is to serve patients with integrity and community commitment.',
      'Meridian Health announced a new clinic in 2026.',
      'Meridian Health revenue reached $50 million last year.',
      'The weather in Colorado is warm in summer.',
    ].join(' '),
  },
  'https://www.meridiancapital.com/about': {
    url: 'https://www.meridiancapital.com/about',
    title: 'About Meridian Capital',
    employerName: 'Meridian Capital',
    locations: ['New York, NY'],
    text: 'Meridian Capital provides investment banking services in New York. Our values focus on client service.',
  },
  'https://www.jacksonfreepress.com/meridian': {
    url: 'https://www.jacksonfreepress.com/meridian',
    title: 'Meridian Health news',
    text: 'Meridian Health announced a partnership with a local college in Denver, CO to expand rural training.',
  },
};

const hits: WebSearchHit[] = [
  { title: 'About Meridian Health', snippet: 'Community clinic services', url: 'https://www.meridianhealth.com/about' },
  { title: 'About Meridian Capital', snippet: 'Investment banking', url: 'https://www.meridiancapital.com/about' },
  { title: 'Meridian Health news', snippet: 'Partnership', url: 'https://www.jacksonfreepress.com/meridian' },
];

const makeDeps = (over: Partial<EmployerResearchDeps> = {}): EmployerResearchDeps & { queries: string[] } => {
  const queries: string[] = [];
  return {
    queries,
    search: async (query) => { queries.push(query); return hits; },
    fetchPage: async (url) => pages[url],
    now: () => Date.parse('2026-12-28T12:00:00Z'),
    ...over,
  };
};

describe('employer research queries and identity', () => {
  it('builds the required research queries with employer, title and location only', () => {
    const queries = buildEmployerQueries(input);
    expect(queries.map((query) => query.purpose)).toEqual([
      'official-site', 'careers', 'services', 'business-model', 'department', 'values', 'recent', 'industry', 'financial', 'interview',
    ]);
    expect(queries[0].text).toContain('"Meridian"');
    expect(queries[0].text).toContain('"Denver, CO"');
    expect(queries.find((query) => query.purpose === 'careers')?.text).toContain('careers');
    expect(queries.find((query) => query.purpose === 'financial')?.text).toContain('annual report');
    const all = queries.map((query) => query.text).join(' ');
    expect(all).not.toContain('nonprofit');
    expect(all).not.toContain('48,000');
    expect(all).not.toContain('duplicate payment');
  });

  it('checks page identity by employer name and posting location', () => {
    const official = pages['https://www.meridianhealth.com/about'];
    const other = pages['https://www.meridiancapital.com/about'];
    expect(checkPageIdentity(official, input).identity).toBe('match');
    const conflict = checkPageIdentity(other, input);
    expect(conflict.identity).toBe('conflict');
    expect(conflict.note).toContain('Meridian Capital');
    expect(conflict.note).toContain('New York, NY');
    expect(checkPageIdentity({ url: 'https://x.com/a', title: 'Unrelated', text: 'Other Company provides services.' }, input).identity).toBe('conflict');
    expect(checkPageIdentity({ url: 'https://meridian.com', text: 'Meridian provides services. Contact us.' }, { employer: 'Meridian', officialDomain: 'meridian.com' }).identity).toBe('match');
    expect(checkPageIdentity({ url: 'https://meridian.com', text: 'Meridian provides services. Contact us.' }, input).identity).toBe('unknown');
  });
});

describe('employer research brief', () => {
  it('uses the correct employer when two companies share a name, flags the other, and cites passages', async () => {
    const deps = makeDeps();
    const brief = await researchEmployer(input, deps);
    expect(brief.identity.verified).toBe(true);
    expect(brief.identity.confidence).toBe('verified');
    expect(brief.identity.evidenceUrls).toEqual(expect.arrayContaining(['https://www.meridianhealth.com/about', 'https://www.jacksonfreepress.com/meridian']));
    expect(brief.identity.evidenceUrls).not.toContain('https://www.meridiancapital.com/about');
    expect(brief.identity.notes.join(' ')).toContain('Meridian Capital');
    expect(brief.identity.notes.join(' ')).toContain('New York, NY');
    expect(brief.researchFailed).toBe(false);
    expect(brief.liveExecution).toBe('unverified');

    const claimFacts = brief.facts.filter((fact) => fact.kind === 'employer-claim');
    const thirdPartyFacts = brief.facts.filter((fact) => fact.kind === 'third-party-report');
    const inferredFacts = brief.facts.filter((fact) => fact.kind === 'inferred');
    expect(claimFacts.length).toBeGreaterThan(0);
    expect(claimFacts.every((fact) => fact.sourceUrl === 'https://www.meridianhealth.com/about')).toBe(true);
    expect(claimFacts.every((fact) => fact.passage.length >= 30 && pages['https://www.meridianhealth.com/about'].text.includes(fact.passage))).toBe(true);
    expect(claimFacts.every((fact) => fact.retrievedAt === deps.now!())).toBe(true);
    expect(claimFacts.some((fact) => fact.topic === 'services')).toBe(true);
    expect(claimFacts.some((fact) => fact.topic === 'values')).toBe(true);
    expect(claimFacts.some((fact) => fact.topic === 'recent-development')).toBe(true);
    expect(claimFacts.some((fact) => fact.topic === 'financial')).toBe(true);
    expect(claimFacts.some((fact) => fact.passage.includes('weather'))).toBe(false);
    expect(thirdPartyFacts.length).toBeGreaterThan(0);
    expect(thirdPartyFacts.every((fact) => fact.sourceUrl === 'https://www.jacksonfreepress.com/meridian')).toBe(true);
    expect(inferredFacts.length).toBeGreaterThan(0);
    expect(inferredFacts.every((fact) => fact.kind === 'inferred' && fact.passage === '' && !!fact.inferenceNote)).toBe(true);
    expect(brief.facts.some((fact) => fact.sourceUrl === 'https://www.meridiancapital.com/about')).toBe(false);
    expect(brief.sources.map((source) => source.url)).not.toContain('https://www.meridiancapital.com/about');
    expect(brief.sources.find((source) => source.url === 'https://www.meridianhealth.com/about')?.kind).toBe('official');
    expect(brief.sources.every((source) => source.retrievedAt === deps.now!())).toBe(true);

    // No private story text was ever sent in a search query.
    expect(deps.queries.length).toBe(10);
    expect(deps.queries.every((query) => query.includes('Meridian'))).toBe(true);
    expect(deps.queries.join(' ')).not.toContain('nonprofit');
    expect(deps.queries.join(' ')).not.toContain('48,000');
    expect(brief.searchQueries).toHaveLength(10);
    expect(brief.searchQueries.every((entry) => entry.sourceId === 'configured-search' && entry.at === deps.now!())).toBe(true);
  });

  it('returns three priorities with sources, passages and confirmed candidate experiences or a question', async () => {
    const brief = await researchEmployer(input, makeDeps());
    expect(brief.priorities).toHaveLength(3);
    expect(brief.priorities[0].priority).toBe('Prepare monthly reconciliations and financial statements');
    expect(brief.priorities[0].supportingPassage).toBe('Prepare monthly reconciliations and financial statements');
    expect(brief.priorities[0].sourceUrls).toEqual(['https://jobs.ashbyhq.com/meridian/REQ-7']);
    expect(brief.priorities[0].candidateExperience).toContain('Prepared monthly reconciliations');
    expect(brief.priorities[2].candidateExperience).toContain('Reviewed loan portfolio reports');

    const withoutExperience = await researchEmployer({ ...input, candidateExperiences: [] }, makeDeps());
    expect(withoutExperience.priorities).toHaveLength(3);
    for (const priority of withoutExperience.priorities) {
      expect(priority.candidateExperience).toBeUndefined();
      expect(priority.experiencePrompt).toContain('Ask the candidate for a confirmed experience');
    }
    const unrelated = await researchEmployer({ ...input, candidateExperiences: ['Organized a school bake sale.'] }, makeDeps());
    expect(unrelated.priorities[0].candidateExperience).toBeUndefined();
    expect(unrelated.priorities[0].experiencePrompt).toBeTruthy();
  });

  it('renders a reusable brief and prompt context with sources, unknowns and honest live status', async () => {
    const brief = await researchEmployer(input, makeDeps());
    const markdown = briefMarkdown(brief);
    expect(markdown).toContain('# Employer brief: Meridian — Staff Accountant');
    expect(markdown).toContain('## Three priorities');
    expect(markdown).toContain('https://www.meridianhealth.com/about');
    expect(markdown).toContain('retrieved 2026-12-28');
    expect(markdown).toContain('[inferred]');
    expect(markdown).toContain('[employer-claim]');
    expect(markdown).toContain('## Still unknown');
    expect(markdown).toContain('Live execution was not run');
    const context = briefAsPromptContext(brief);
    expect(context).toContain('EMPLOYER BRIEF: Meridian (Staff Accountant)');
    expect(context).toContain('THREE PRIORITIES:');
    expect(context).toContain('STILL UNKNOWN:');
    expect(context).toContain('Live execution was not run');
    expect(brief.unknowns.some((item) => item.includes('industry challenges'))).toBe(true);
    expect(brief.unknowns.some((item) => item.includes('department'))).toBe(true);
  });

  it('falls back to verified posting details when identity is unresolved or research fails', async () => {
    const conflictDeps = makeDeps({
      search: async () => [{ title: 'About Meridian Capital', snippet: 'Investment banking', url: 'https://www.meridiancapital.com/about' }],
    });
    const mismatch = await researchEmployer(input, conflictDeps);
    expect(mismatch.identity.verified).toBe(false);
    expect(mismatch.identity.confidence).toBe('mismatch');
    expect(mismatch.researchFailed).toBe(true);
    expect(mismatch.facts.filter((fact) => fact.kind !== 'inferred')).toEqual([]);
    expect(mismatch.sources).toEqual([]);
    expect(mismatch.priorities).toHaveLength(3);
    expect(mismatch.priorities.every((priority) => priority.sourceUrls.every((url) => url === input.postingUrl))).toBe(true);
    expect(mismatch.priorities[0].supportingPassage).toBe(input.responsibilities![0]);
    expect(mismatch.unknowns.join(' ')).toContain('different employer or location');
    expect(mismatch.unknowns.join(' ')).toContain('Only verified posting details');
    expect(mismatch.liveExecution).toBe('unverified');
    expect(briefMarkdown(mismatch)).toContain('Live execution was not run');

    const noSearchDeps = makeDeps({ search: async () => { throw new Error('offline'); } });
    const offline = await researchEmployer(input, noSearchDeps);
    expect(offline.researchFailed).toBe(true);
    expect(offline.searchQueries).toEqual([]);
    expect(offline.priorities).toHaveLength(3);
    expect(offline.unknowns.join(' ')).toContain('Search did not run');
    expect(briefMarkdown(offline)).toContain('Live execution was not run');

    const emptyDeps = makeDeps({ search: async () => [] });
    const empty = await researchEmployer(input, emptyDeps);
    expect(empty.identity.verified).toBe(false);
    expect(empty.identity.confidence).toBe('unresolved');
    expect(empty.researchFailed).toBe(true);
    expect(empty.priorities).toHaveLength(3);
    expect(empty.unknowns.join(' ')).toContain('Only verified posting details');
  });

  it('uses live status only when real research ran and handles page read failures', async () => {
    const deps = makeDeps({
      live: true,
      fetchPage: async (url) => {
        if (url.includes('meridiancapital')) throw new Error('blocked');
        return pages[url];
      },
    });
    const brief = await researchEmployer(input, deps);
    expect(brief.liveExecution).toBe('live');
    expect(brief.identity.verified).toBe(true);
    expect(brief.unknowns.join(' ')).toContain('Could not read https://www.meridiancapital.com/about: blocked');
    expect(briefMarkdown(brief)).toContain('Research ran with live sources.');
  });

  it('keeps third-party facts labelled as third-party reporting', async () => {
    const deps = makeDeps({
      search: async () => [{ title: 'Meridian Health news', snippet: 'Partnership', url: 'https://www.jacksonfreepress.com/meridian' }],
    });
    const brief = await researchEmployer(input, deps);
    expect(brief.identity.verified).toBe(true);
    expect(brief.sources.map((source) => source.kind)).toEqual(['third-party']);
    const claims = brief.facts.filter((fact) => fact.kind !== 'inferred');
    expect(claims.length).toBeGreaterThan(0);
    expect(claims.every((fact) => fact.kind === 'third-party-report')).toBe(true);
  });

  it('refuses to put private text into a research query', async () => {
    const deps = makeDeps();
    const privateStory = 'I saved the nonprofit $48,000 after finding a duplicate payment.';
    const leaky: EmployerResearchInput = { ...input, title: 'saved the nonprofit 48000', privateTexts: [privateStory] };
    expect(buildEmployerQueries(leaky).map((query) => query.text).join(' ')).toContain('saved the nonprofit 48000'); // the builder uses only employer/title/location
    await expect(researchEmployer(leaky, deps)).rejects.toThrow(/private résumé or story text/);
    expect(deps.queries).toEqual([]);
  });

  it('marks research as live only when the caller says real sources ran', async () => {
    const fixture = await researchEmployer(input, makeDeps());
    expect(fixture.liveExecution).toBe('unverified');
    expect(briefMarkdown(fixture)).toContain('Live execution was not run');
    expect(briefMarkdown(fixture)).not.toContain('Research ran with live sources.');
  });
});
