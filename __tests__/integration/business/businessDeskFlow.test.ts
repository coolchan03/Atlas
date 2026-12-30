/**
 * Integration: the business desk and lead queue work through the real tool dispatcher and stores.
 * A saved Business Profile drives fit scoring, lead queue fields, brand-voice drafts, repurposed variants,
 * campaign links, templates, pipeline review and the monthly snapshot. Nothing is sent or posted.
 */
import { executeToolCall } from '../../../src/services/tools/handlers';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';
import { TOOL_GROUPS, PROJECT_KIND_TOOLS, toolsForConversation } from '../../../src/services/tools/chatTools';
import { classifyTool } from '../../../src/services/tools/toolPolicy';
import { isToolDeclared, toolAvailableOnTarget } from '../../../src/platform/toolAvailability';
import { EMPTY_BUSINESS_PROFILE, useBusinessProfiles } from '../../../src/business/businessProfile';
import { useLeads } from '../../../src/leads/leadStore';
import { runLeadSearch } from '../../../src/leads/runLeadSearch';
import { usePractice } from '../../../src/practice/practiceStore';
import { useOutreach } from '../../../src/outreach/outreachStore';
import { useContacts } from '../../../src/crm/contactStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import type { Project } from '../../../src/types';

const call = (name: string, args: Record<string, unknown> = {}, projectId?: string) =>
  executeToolCall({ id: `call-${name}`, name, arguments: args, ...(projectId ? { context: { projectId } } : {}) });

const reddit = {
  data: {
    children: [
      { data: { id: 'r1', title: 'Need a bookkeeper for my bakery in Austin', permalink: '/r/smallbusiness/comments/r1/x/', subreddit: 'smallbusiness' } },
    ],
  },
};
const socialHit = { title: 'Looking for bookkeeping help', snippet: 'Austin trade business behind on books', url: 'https://www.facebook.com/groups/austin/posts/9' };
const webSearch = jest.fn(async () => [socialHit]);

beforeEach(() => {
  useProjectStore.setState({
    projects: [{ id: 'biz-1', name: 'Example Advisory', kind: 'business', instructions: '', createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' } as unknown as Project],
  });
  useBusinessProfiles.setState({ byProject: {} });
  useBusinessProfiles.getState().saveProfile('biz-1', {
    ...EMPTY_BUSINESS_PROFILE, businessName: 'Example Advisory', serviceArea: 'Austin', website: 'https://exampleadvisory.example',
    services: ['monthly bookkeeping for trade businesses'], idealClients: ['small bakeries in Austin'],
    buyingSignals: ['looking for'], exclusions: ['enterprise audit firms'], brandVoice: 'plain and warm',
    cannotClaim: 'We do not promise tax savings', pricingBoundaries: 'fee agreed in writing',
  });
  useLeads.setState({ byProject: {}, lastCheckedAt: {}, searchRuns: {} });
  usePractice.setState({ clients: [], business: '', idealClient: '' });
  useOutreach.setState({ byProject: {} });
  useContacts.setState({ contacts: [] });
  webSearch.mockClear();
  global.fetch = jest.fn((url: string) => {
    if (url.includes('reddit.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve(reddit) } as any);
    if (url.includes('hn.algolia.com')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ hits: [] }) } as any);
    return Promise.resolve({ ok: false, status: 503, text: () => Promise.resolve(''), json: () => Promise.resolve({}) } as any);
  }) as any;
});

describe('business_desk and the lead queue are wired as real tools', () => {
  it('declares business_desk on every build as a local read tool in the business group', () => {
    const tool = AVAILABLE_TOOLS.find((t) => t.id === 'business_desk');
    expect(tool).toBeDefined();
    expect(tool?.hidden).toBeFalsy();
    expect(tool?.description).toContain('Never invent history, clients, outcomes');
    expect(isToolDeclared('business_desk')).toBe(true);
    for (const target of ['android', 'web', 'windows'] as const) expect(toolAvailableOnTarget('business_desk', target)).toBe(true);
    expect(classifyTool('business_desk')).toBe('read');
    expect(TOOL_GROUPS.find((g) => g.id === 'business')?.tools).toContain('business_desk');
    expect(PROJECT_KIND_TOOLS.business).toContain('business_desk');
    expect(toolsForConversation({ enabledTools: ['business_desk'] })).toContain('business_desk');
  });

  it('runs repurpose, UTM, template, campaign review and monthly snapshot through the dispatcher', async () => {
    const repurpose = await call('business_desk', {
      action: 'repurpose', source: 'Our clients send receipts in one folder each week. Based on our own service description.',
      claim_source: 'our approved page', platforms: 'instagram, linkedin',
    }, 'biz-1');
    expect(repurpose.error).toBeUndefined();
    expect(repurpose.content).toContain('Original claim and source kept on every variant');
    expect(repurpose.content).toContain('Our clients send receipts in one folder each week.');
    expect(repurpose.content).toContain('Based on our own service description');
    expect(repurpose.content).toContain('Nothing was posted');

    const utm = await call('business_desk', { action: 'utm', url: 'https://exampleadvisory.example/offer', source: 'LinkedIn', medium: 'social', campaign: 'Q1 Books' });
    expect(utm.error).toBeUndefined();
    expect(utm.content).toContain('utm_source=linkedin');
    expect(utm.content).toContain('utm_campaign=q1-books');

    const template = await call('business_desk', { action: 'template', template: 'proposal', client: 'Rosa Cafe' }, 'biz-1');
    expect(template.error).toBeUndefined();
    expect(template.content).toContain('Example Advisory');
    expect(template.content).toContain('Rosa Cafe');
    expect(template.content).toContain('monthly bookkeeping for trade businesses');
    expect(template.content).toContain('fee agreed in writing');
    expect(template.content).toContain('We do not promise tax savings');
    expect(template.content).toContain('[brackets]');

    const review = await call('business_desk', {
      action: 'campaign_review',
      rows: JSON.stringify([
        { platform: 'instagram', format: 'Reel', localTime: '7:00 AM' },
        { platform: 'instagram', format: 'Carousel', localTime: '12:00 PM' },
      ]),
      metrics: JSON.stringify([
        { platform: 'instagram', format: 'Reel', localTime: '7:00 AM', leads: 4 },
        { platform: 'instagram', format: 'Carousel', localTime: '12:00 PM', leads: 1 },
      ]),
    });
    expect(review.error).toBeUndefined();
    expect(review.content).toContain('Strongest by leads: instagram Reel at 7:00 AM');
    expect(review.content).toContain('Repeat this day, time and format');
    expect(review.content).toContain('not promises of reach, leads or sales');

    const snapshot = await call('business_desk', { action: 'monthly_snapshot', month: '2026-12', leads: '10', meetings: '2', signed_work: '1', revenue: '500', ad_spend: '50' });
    expect(snapshot.error).toBeUndefined();
    expect(snapshot.content).toContain('revenue minus ad spend: 450.00');
    expect(snapshot.content).toContain('Lead-to-meeting');
    expect(snapshot.content).toContain('Not entered yet');
    const bad = await call('business_desk', { action: 'monthly_snapshot', month: 'nope' });
    expect(bad.error).toMatch(/YYYY-MM/);
  });

  it('runs a saved-profile lead search, then updates the queue, drafts outreach and reviews the pipeline via find_leads', async () => {
    const result = await runLeadSearch({ query: '', kind: 'clients', projectId: 'biz-1', webSearch, now: Date.now() });
    expect(result.profileUsed).toBe(true);
    expect(result.fresh.length).toBeGreaterThanOrEqual(1);
    const lead = useLeads.getState().leads('biz-1').find((l) => l.id === 'reddit-r1')!;
    expect(lead.fitConfidence).toBeGreaterThan(0.5);
    expect(lead.reviewState).toBe('clear');

    const next = await call('find_leads', { action: 'next_step', id: lead.id, next_step: 'Send a note', due: '2026-01-05', owner: 'Sam', stage: 'qualified' }, 'biz-1');
    expect(next.error).toBeUndefined();
    expect(next.content).toContain('Nothing was sent');

    const draft = await call('find_leads', { action: 'draft_outreach', id: lead.id, save_to_outreach: 'true' }, 'biz-1');
    expect(draft.error).toBeUndefined();
    expect(draft.content).toContain('Example Advisory');
    expect(draft.content).toContain('Draft only. Atlantis does not send messages');
    const prospects = useOutreach.getState().getProspects('biz-1');
    expect(prospects).toHaveLength(1);
    expect(prospects[0].stage).toBe('drafted');
    expect(useLeads.getState().leads('biz-1').find((l) => l.id === lead.id)?.outreachDraft).toContain('Subject:');

    const pipeline = await call('business_desk', { action: 'pipeline', replies: '1' }, 'biz-1');
    expect(pipeline.error).toBeUndefined();
    expect(pipeline.content).toContain('Weekly pipeline review');
    expect(pipeline.content).toContain('Send a note');
    expect(pipeline.content).toContain('Nothing was sent to anyone');

    const findPipeline = await call('find_leads', { action: 'pipeline' }, 'biz-1');
    expect(findPipeline.error).toBeUndefined();
    expect(findPipeline.content).toContain('Weekly pipeline review');
  });

  it('keeps every action local: no network tool classification and no send or post action', () => {
    const spec = AVAILABLE_TOOLS.find((t) => t.id === 'business_desk')!;
    const actionEnum = spec.parameters.action.enum ?? [];
    expect(actionEnum).toEqual(expect.arrayContaining(['repurpose', 'utm', 'template', 'pipeline', 'campaign_review', 'monthly_snapshot']));
    expect(actionEnum.join(' ')).not.toMatch(/send|post|publish|submit|contact/);
    expect(classifyTool('business_desk')).toBe('read');
  });
});
