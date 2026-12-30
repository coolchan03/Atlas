/**
 * Lead pipeline pure logic: profile fit scoring with evidence and review flags, duplicate matching against
 * project records, the weekly review with no invented numbers, brand-voice outreach drafts, and pipeline rows.
 */
import { EMPTY_BUSINESS_PROFILE, type BusinessProfile } from '../../../src/business/businessProfile';
import {
  buildPipelineView, buildProfileSearchQuery, dedupeAgainstRecords, draftOutreachInVoice, findDuplicateRecord,
  isIsoDay, qualifyLeadForProfile, weeklyPipelineReview,
} from '../../../src/business/leadPipeline';
import { newClient, addDeadline } from '../../../src/practice/clients';
import { newProspect } from '../../../src/outreach/outreach';

const profile = (patch: Partial<BusinessProfile> = {}): BusinessProfile => ({
  ...EMPTY_BUSINESS_PROFILE,
  businessName: 'Example Advisory',
  serviceArea: 'Austin',
  website: 'https://exampleadvisory.example',
  services: ['monthly bookkeeping for trade businesses'],
  idealClients: ['small bakeries and trade businesses in Austin'],
  clientNeeds: ['catch up on overdue bookkeeping'],
  buyingSignals: ['looking for', 'need help'],
  exclusions: ['enterprise audit firms'],
  disqualifiers: ['free work'],
  brandVoice: 'plain, warm and direct',
  contactRules: ['No follow-up after an opt-out.'],
  ...patch,
});

describe('profile fit scoring', () => {
  it('marks a direct request that names a service as clear evidence with reasons', () => {
    const fit = qualifyLeadForProfile({
      id: 'l1', source: 'reddit', place: 'r/smallbusiness', url: 'https://reddit.com/r/smallbusiness/comments/l1/x',
      title: 'Need a bookkeeper for my bakery in Austin',
      snippet: 'Looking for help catching up on bookkeeping before tax time.',
    }, profile(), 'bookkeeping Austin');
    expect(fit.evidenceKind).toBe('direct');
    expect(fit.fitConfidence).toBeGreaterThanOrEqual(0.5);
    expect(fit.reviewState).toBe('clear');
    expect(fit.matchedProfileTerms.join(' ')).toMatch(/bookkeeping|bakery|austin/i);
    expect(fit.fitReasons.join(' ')).toContain('bookkeeping');
    expect(fit.evidenceQuote).toBeTruthy();
    expect(fit.rationale).toContain('Direct evidence');
    expect(fit.rationale).toContain(`Confidence ${Math.round(fit.fitConfidence * 100)}%`);
  });

  it('marks a post without an explicit request as an inferred match for human review', () => {
    const fit = qualifyLeadForProfile({
      id: 'l2', source: 'web', place: 'Facebook', url: 'https://facebook.com/leeds/posts/2',
      title: 'Austin bakery opens a second counter',
    }, profile());
    expect(fit.evidenceKind).toBe('inferred');
    expect(fit.reviewState).toBe('needs-review');
    expect(fit.rationale).toContain('Inferred match only');
    expect(fit.fitConfidence).toBeLessThan(0.5);
  });

  it('forces low confidence and review when an exclusion is matched, without silently rejecting it', () => {
    const fit = qualifyLeadForProfile({
      id: 'l3', source: 'web', place: 'LinkedIn', url: 'https://linkedin.com/posts/3',
      title: 'Need bookkeeping help for enterprise audit firms',
      snippet: 'Looking for a partner.',
    }, profile());
    expect(fit.exclusionReasons.length).toBeGreaterThan(0);
    expect(fit.fitConfidence).toBeLessThanOrEqual(0.2);
    expect(fit.reviewState).toBe('needs-review');
    expect(fit.rationale).toContain('exclusion matched');
  });

  it('scores a lead with no profile words low and flags it for review', () => {
    const fit = qualifyLeadForProfile({
      id: 'l4', source: 'reddit', place: 'r/x', url: 'https://reddit.com/r/x/4', title: 'Bike repair stand for sale',
    }, profile(), 'bookkeeping');
    expect(fit.matchedProfileTerms).toEqual([]);
    expect(fit.fitConfidence).toBe(0.15);
    expect(fit.reviewState).toBe('needs-review');
    expect(fit.fitReasons.join(' ')).toContain('only the search source matched');
  });

  it('builds search words from the saved profile and returns empty for an empty profile', () => {
    expect(buildProfileSearchQuery(profile())).toBe('small bakeries and trade businesses in Austin monthly bookkeeping for trade businesses Austin');
    expect(buildProfileSearchQuery(EMPTY_BUSINESS_PROFILE)).toBe('');
  });
});

describe('dedupe against project records', () => {
  const lead = {
    id: 'l1', source: 'reddit' as const, place: 'r/smallbusiness', title: 'Need a bookkeeper for my trade business',
    url: 'https://www.reddit.com/r/smallbusiness/comments/r1/x/?utm_source=test',
  };

  it('matches a practice client whose notes hold the same page address in another form', () => {
    const client = { ...newClient('Riverside Bakery'), notes: 'Found on Reddit: http://reddit.com/r/smallbusiness/comments/r1/x/' };
    const duplicate = findDuplicateRecord(lead, { clients: [client] });
    expect(duplicate).toMatchObject({ kind: 'client', id: client.id });
  });

  it('matches an outreach prospect by normalized name and a contact by name', () => {
    const prospect = { ...newProspect({ name: 'Need a bookkeeper for my trade business', source: 'https://reddit.com/r/smallbusiness/comments/r1/x' }) };
    expect(findDuplicateRecord(lead, { prospects: [prospect] })).toMatchObject({ kind: 'prospect' });
    const contact = { id: 'c1', name: 'Need a bookkeeper for my trade business' };
    expect(findDuplicateRecord(lead, { contacts: [contact] })).toMatchObject({ kind: 'contact', id: 'c1' });
  });

  it('keeps unrelated leads and returns duplicate notes for the rest', () => {
    const other = { ...lead, id: 'l2', title: 'Bike repair stand for sale', url: 'https://news.ycombinator.com/item?id=99' };
    const result = dedupeAgainstRecords([lead, other], { clients: [{ id: 'c1', name: 'Riverside Bakery', notes: lead.url }] });
    expect(result.unique.map((l) => l.id)).toEqual(['l2']);
    expect(result.duplicates).toHaveLength(1);
    expect(result.duplicates[0].duplicate.name).toBe('Riverside Bakery');
  });
});

describe('weekly pipeline review', () => {
  const now = new Date(2026, 11, 29, 12, 0, 0).getTime();
  const day = 24 * 60 * 60 * 1000;
  const leads = [
    { id: 'a', title: 'Baker needs bookkeeping', foundAt: now - day, status: 'new', queueStatus: 'qualified' as const, nextStep: 'Call Tuesday', nextStepDue: '2026-12-28', owner: 'Sam' },
    { id: 'b', title: 'Cafe replied', foundAt: now - 2 * day, status: 'saved', queueStatus: 'replied' as const },
    { id: 'c', title: 'Signed client', foundAt: now - 3 * day, status: 'saved', queueStatus: 'signed' as const },
    { id: 'd', title: 'Old lead', foundAt: now - 30 * day, status: 'saved', queueStatus: 'qualified' as const },
    { id: 'e', title: 'Dismissed', foundAt: now, status: 'dismissed', queueStatus: 'new' as const },
  ];

  it('counts only saved records, due follow-ups and shows no revenue until entered', () => {
    const review = weeklyPipelineReview({ leads, now });
    expect(review.periodEnd).toBe('2026-12-29');
    expect(review.newCandidates).toBe(3);
    expect(review.qualifiedLeads).toBe(4);
    expect(review.followUpsDue).toEqual([{ id: 'a', name: 'Baker needs bookkeeping', nextStep: 'Call Tuesday', dueDate: '2026-12-28', owner: 'Sam' }]);
    expect(review.replies).toBe(1);
    expect(review.meetings).toBe(0);
    expect(review.signedWork).toBe(1);
    expect(review.revenueCents).toBeNull();
    expect(review.conversion.qualifiedToSigned).toBe(0.25);
    expect(review.dataGaps.join(' ')).toContain('No revenue entered');
    expect(review.summaryLines.join(' ')).toContain('not a forecast');
    expect(review.summaryLines.join(' ')).toContain('not entered');
  });

  it('adds numbers the person enters and keeps conversion null with no qualified leads', () => {
    const review = weeklyPipelineReview({ leads: [], now, metrics: { replies: 2, meetings: 3, signedWork: 2, revenueCents: 150000 } });
    expect(review.replies).toBe(2);
    expect(review.meetings).toBe(3);
    expect(review.signedWork).toBe(2);
    expect(review.revenueCents).toBe(150000);
    expect(review.conversion.qualifiedToSigned).toBeNull();
    expect(review.dataGaps.join(' ')).toContain('conversion cannot be shown');
    expect(review.summaryLines.join(' ')).toContain('1500.00 (entered)');
  });
});

describe('outreach draft and pipeline view', () => {
  it('drafts a short brand-voice message from profile facts only and keeps the no-send boundary', () => {
    const draft = draftOutreachInVoice(profile(), {
      id: 'l1', source: 'reddit', place: 'r/smallbusiness', url: 'https://reddit.com/r/smallbusiness/comments/l1/x',
      title: 'Need a bookkeeper for my bakery', snippet: 'Behind on monthly bookkeeping.',
      evidenceQuote: 'Behind on monthly bookkeeping.',
    });
    expect(draft.subject).toContain('About your post: Need a bookkeeper for my bakery');
    expect(draft.body).toContain('Example Advisory');
    expect(draft.body).toContain('monthly bookkeeping for trade businesses');
    expect(draft.body).toContain('small bakeries and trade businesses in Austin');
    expect(draft.body).toContain('Behind on monthly bookkeeping.');
    expect(draft.body).toContain('https://reddit.com/r/smallbusiness/comments/l1/x');
    expect(draft.body).toContain('[Check contact rules: No follow-up after an opt-out.]');
    expect(draft.boundary).toContain('Atlantis does not send messages');
    expect(draft.boundary).toContain('plain, warm and direct');
    expect(draft.body).not.toMatch(/\$\d|%|\b\d{2,}\b/);
  });

  it('leaves bracketed prompts when the profile is empty and never invents a name or service', () => {
    const draft = draftOutreachInVoice(EMPTY_BUSINESS_PROFILE, {
      id: 'l2', source: 'web', place: 'Facebook', url: 'https://facebook.com/x/2', title: 'Shop wants help',
    });
    expect(draft.body).toContain('[your business name]');
    expect(draft.body).toContain('[the service you want to offer]');
    expect(draft.body).toContain('[Your name]');
    expect(draft.boundary).toContain('Voice: clear and friendly');
  });

  it('builds pipeline rows with owner, stage, next step and due date, soonest due first', () => {
    const client = addDeadline(newClient('Rosa Cafe', { stage: 'proposal' }), 'Send proposal', new Date(2026, 11, 20).getTime());
    const prospect = newProspect({ name: 'Lee', company: 'Lee Plumbing' });
    const rows = buildPipelineView({
      leads: [
        { id: 'l1', source: 'reddit', place: 'r/x', title: 'Lead with due', url: 'https://reddit.com/x/1', status: 'new', queueStatus: 'qualified', owner: 'Sam', nextStep: 'Email', nextStepDue: '2026-12-22', lastContactAt: 100 },
        { id: 'l2', source: 'reddit', place: 'r/x', title: 'Dismissed lead', url: 'https://reddit.com/x/2', status: 'dismissed', queueStatus: 'not-a-fit' },
      ],
      clients: [client], prospects: [prospect],
    });
    expect(rows.map((r) => `${r.source}:${r.name}`)).toEqual([
      'client:Rosa Cafe', 'lead:Lead with due', 'prospect:Lee (Lee Plumbing)',
    ]);
    expect(rows[0]).toMatchObject({ stage: 'Proposal sent', nextStep: 'Send proposal', dueDate: '2026-12-20' });
    expect(rows[1]).toMatchObject({ owner: 'Sam', stage: 'Qualified', nextStep: 'Email', dueDate: '2026-12-22' });
    expect(rows[2]).toMatchObject({ stage: 'new' });
  });

  it('accepts only real YYYY-MM-DD due dates', () => {
    expect(isIsoDay('2026-12-29')).toBe(true);
    expect(isIsoDay('2026-02-30')).toBe(false);
    expect(isIsoDay('29-12-2026')).toBe(false);
  });
});
