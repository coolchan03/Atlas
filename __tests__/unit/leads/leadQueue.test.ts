/**
 * Lead queue store and tool: profile fit saved with each lead, project-record duplicates skipped, queue
 * fields updated, resumable search runs with no duplicate side effects, next-step reminders, brand-voice
 * drafts for review only, and the weekly pipeline action.
 */
import { EMPTY_BUSINESS_PROFILE } from '../../../src/business/businessProfile';
import { useBusinessProfiles } from '../../../src/business/businessProfile';
import { useLeads, leadSearchRunId, projectLeadRecords } from '../../../src/leads/leadStore';
import { runLeadSearch } from '../../../src/leads/runLeadSearch';
import { runLeadTool } from '../../../src/leads/leadTool';
import { usePractice } from '../../../src/practice/practiceStore';
import { useOutreach } from '../../../src/outreach/outreachStore';
import { useContacts } from '../../../src/crm/contactStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import type { Project } from '../../../src/types';

const reddit = {
  data: {
    children: [
      { data: { id: 'r1', title: 'Need a bookkeeper for my bakery in Austin', permalink: '/r/smallbusiness/comments/r1/x/', subreddit: 'smallbusiness' } },
      { data: { id: 'r2', title: 'Bike repair stand for sale', permalink: '/r/x/comments/r2/y/', subreddit: 'x' } },
    ],
  },
};
const hn = { hits: [] as unknown[] };
const socialHit = { title: 'Bookkeeping wanted for my trade business', snippet: 'Austin shop, behind on books', url: 'https://www.facebook.com/groups/austin/posts/123' };

function seedProject() {
  const project = {
    id: 'biz-1', name: 'Example Advisory', kind: 'business', instructions: '', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  } as unknown as Project;
  useProjectStore.setState({ projects: [project] });
  useBusinessProfiles.setState({ byProject: {} });
  useBusinessProfiles.getState().saveProfile('biz-1', {
    ...EMPTY_BUSINESS_PROFILE, businessName: 'Example Advisory', serviceArea: 'Austin',
    services: ['bookkeeping for trade businesses'], idealClients: ['small bakeries in Austin'],
    buyingSignals: ['looking for', 'wanted'], brandVoice: 'plain and warm', website: 'https://exampleadvisory.example',
    contactRules: ['No follow-up after an opt-out.'],
  });
}

const webSearch = jest.fn(async () => [socialHit]);

beforeEach(() => {
  useLeads.setState({ byProject: {}, lastCheckedAt: {}, searchRuns: {} });
  usePractice.setState({ clients: [], business: '', idealClient: '' });
  useOutreach.setState({ byProject: {} });
  useContacts.setState({ contacts: [] });
  seedProject();
  webSearch.mockClear();
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(reddit) } as any);
    if (url.includes('hn.algolia.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(hn) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(''), json: () => Promise.resolve({}) } as any);
  }) as any;
});

describe('profile lead search and resumable runs', () => {
  it('uses the saved profile for words and fit evidence, and keeps source URL and date', async () => {
    const result = await runLeadSearch({ query: '', kind: 'clients', projectId: 'biz-1', webSearch, now: 1000 });
    expect(result.query).toContain('small bakeries in Austin');
    expect(result.profileUsed).toBe(true);
    expect(result.found.length).toBe(3);
    expect(result.fresh).toHaveLength(3);
    const direct = result.fresh.find((l) => l.id === 'reddit-r1')!;
    expect(direct.evidenceKind).toBe('direct');
    expect(direct.reviewState).toBe('clear');
    expect(direct.fitConfidence).toBeGreaterThanOrEqual(0.5);
    expect(direct.fitRationale).toContain('Direct evidence');
    expect(direct.queueStatus).toBe('new');
    expect(direct.url).toContain('reddit.com');
    expect(direct.retrievedAt).toBe(1000);
    const inferred = result.fresh.find((l) => l.id === 'reddit-r2')!;
    expect(inferred.evidenceKind).toBe('inferred');
    expect(inferred.reviewState).toBe('needs-review');
  });

  it('does not store a lead already saved as a project client, prospect or contact, and says so', async () => {
    const practice = usePractice.getState();
    const { newClient } = require('../../../src/practice/clients') as typeof import('../../../src/practice/clients');
    const client = newClient('Old client');
    client.notes = 'Found on Reddit: http://reddit.com/r/smallbusiness/comments/r1/x/?utm_source=email';
    practice.add(client, 'biz-1');
    const prospectHit = { name: 'Bookkeeping wanted for my trade business', notes: 'Imported', source: 'https://facebook.com/groups/austin/posts/123' };
    useOutreach.setState({ byProject: { 'biz-1': [{ ...prospectHit, id: 'p1', company: '', email: '', stage: 'new', subject: '', draft: '', createdAt: 1, updatedAt: 1 }] } });
    const result = await runLeadSearch({ query: 'bookkeeping Austin', kind: 'clients', projectId: 'biz-1', webSearch, now: 2000 });
    expect(result.found).toHaveLength(3);
    expect(result.fresh).toHaveLength(1);
    expect(result.fresh[0].id).toBe('reddit-r2');
    expect(result.duplicates?.map((d) => d.kind).sort()).toEqual(['client', 'prospect']);
    expect(useLeads.getState().leads('biz-1')).toHaveLength(1);
    expect(projectLeadRecords('biz-1').clients).toHaveLength(1);
    expect(projectLeadRecords('biz-1').prospects).toHaveLength(1);
  });

  it('resumes the same run idempotently: no new leads or duplicates on a second run', async () => {
    const first = await runLeadSearch({ query: 'bookkeeping Austin', kind: 'clients', projectId: 'biz-1', webSearch, now: 1000 });
    const id = leadSearchRunId({ kind: 'clients', query: 'bookkeeping Austin', projectId: 'biz-1' });
    expect(first.runId).toBe(id);
    const run1 = useLeads.getState().searchRuns[id];
    expect(run1).toMatchObject({ status: 'done', found: 3, fresh: 3, skippedDuplicates: 0, startedAt: 1000 });
    const second = await runLeadSearch({ query: 'bookkeeping Austin', kind: 'clients', projectId: 'biz-1', webSearch, now: 5000 });
    expect(second.fresh).toHaveLength(0);
    expect(useLeads.getState().leads('biz-1')).toHaveLength(3);
    const run2 = useLeads.getState().searchRuns[id];
    expect(run2).toMatchObject({ status: 'done', found: 3, fresh: 3, skippedDuplicates: 3, startedAt: 1000, updatedAt: 5000 });
  });
});

describe('lead queue updates and tools', () => {
  async function seededLead() {
    await runLeadSearch({ query: 'bookkeeping Austin', kind: 'clients', projectId: 'biz-1', webSearch, now: Date.now() });
    return useLeads.getState().leads('biz-1').find((l) => l.id === 'reddit-r1')!;
  }

  it('updates queue stage, owner, next step and due date through the store and the tool', async () => {
    const lead = await seededLead();
    useLeads.getState().updateLead(lead.id, { queueStatus: 'contacted', owner: 'Sam', nextStep: 'Call', nextStepDue: '2026-12-31' }, 'biz-1');
    expect(useLeads.getState().leads('biz-1').find((l) => l.id === lead.id)).toMatchObject({ queueStatus: 'contacted', owner: 'Sam', nextStep: 'Call', nextStepDue: '2026-12-31' });

    const bad = await runLeadTool({ action: 'next_step', id: lead.id, due: '2026-02-30' }, 'biz-1').catch((e) => String(e));
    expect(bad).toContain('YYYY-MM-DD');
    const badStage = await runLeadTool({ action: 'next_step', id: lead.id, stage: 'maybe' }, 'biz-1').catch((e) => String(e));
    expect(badStage).toContain('stage must be one of');
    const missing = await runLeadTool({ action: 'next_step', id: lead.id }, 'biz-1').catch((e) => String(e));
    expect(missing).toContain('Give a next_step');

    const today = new Date();
    const due = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const ok = await runLeadTool({ action: 'next_step', id: lead.id, next_step: 'Send a short note', due, owner: 'Ava', stage: 'qualified' }, 'biz-1');
    expect(ok).toContain('Updated lead');
    expect(ok).toContain('Nothing was sent');
    expect(useLeads.getState().leads('biz-1').find((l) => l.id === lead.id)).toMatchObject({ nextStep: 'Send a short note', nextStepDue: due, owner: 'Ava', queueStatus: 'qualified' });
  });

  it('drafts outreach in the saved brand voice for review only and never sends or approves it', async () => {
    const lead = await seededLead();
    const draft = await runLeadTool({ action: 'draft_outreach', id: lead.id }, 'biz-1');
    expect(draft).toContain('Subject: About your post');
    expect(draft).toContain('Example Advisory');
    expect(draft).toContain('bookkeeping for trade businesses');
    expect(draft).toContain('Draft only. Atlantis does not send messages');
    expect(useLeads.getState().leads('biz-1').find((l) => l.id === lead.id)?.outreachDraft).toContain('Example Advisory');
    expect(useOutreach.getState().getProspects('biz-1')).toHaveLength(0);

    const withProspect = await runLeadTool({ action: 'draft_outreach', id: lead.id, save_to_outreach: 'true' }, 'biz-1');
    expect(withProspect).toContain('Saved as a prospect in Sales outreach');
    const prospects = useOutreach.getState().getProspects('biz-1');
    expect(prospects).toHaveLength(1);
    expect(prospects[0]).toMatchObject({ stage: 'drafted' });
    expect(['approved', 'sent']).not.toContain(prospects[0].stage);
    expect(prospects[0].draft).toContain('Example Advisory');
  });

  it('lists the queue with fit and next steps, and builds a weekly pipeline review', async () => {
    const lead = await seededLead();
    await runLeadTool({ action: 'next_step', id: lead.id, next_step: 'Follow up', due: '2026-12-01', owner: 'Sam', stage: 'qualified' }, 'biz-1');
    const list = await runLeadTool({ action: 'list' }, 'biz-1');
    expect(list).toContain('Queue: Qualified');
    expect(list).toContain('needs human review');
    expect(list).toContain('next step: Follow up due 2026-12-01 (Sam)');
    const pipeline = await runLeadTool({ action: 'pipeline', replies: '2', revenue: '500' }, 'biz-1');
    expect(pipeline).toContain('Weekly pipeline review');
    expect(pipeline).toContain('Follow-ups due:');
    expect(pipeline).toContain('Follow up');
    expect(pipeline).toContain('Replies: 2.');
    expect(pipeline).toContain('500.00 (entered)');
    expect(pipeline).toContain('never a forecast');
    expect(pipeline).toContain('Nothing was sent to anyone');
  });

  it('keeps the public-only boundary text on the tool description', async () => {
    const { LEAD_TOOL_SPECS } = require('../../../src/leads/leadTool') as typeof import('../../../src/leads/leadTool');
    const description = LEAD_TOOL_SPECS[0].description;
    expect(description).toContain('never posts, emails, messages or contacts anyone automatically');
    expect(description).toContain('does not submit forms, join groups, bypass access controls');
    expect(description).toContain('draft_outreach');
    expect(description).toContain('weekly pipeline review');
  });
});
