import { SKILL_CATEGORIES, categoryOf } from '../../../src/skills/skillCategories';
import { SKILL_LIBRARY } from '../../../src/skills/library';
import { projectType } from '../../../src/projects/projectTypes';
import { projectLayout } from '../../../src/projects/projectWorkspace';
import { PROJECT_KIND_TOOLS, projectToolIdsFor } from '../../../src/services/tools/chatTools';
import { EXTRA_TOOL_GROUPS, EXTRA_TRIGGERS, EXTRA_TOOL_IDS } from '../../../src/services/tools/extraTools';
import {
  canSend, duplicateOf, findProspect, isEmail, mailtoLink, newProspect, outreachSummary, setStage,
} from '../../../src/outreach/outreach';
import { prospectsOf, projectKey, useOutreach } from '../../../src/outreach/outreachStore';

const base = () => newProspect({ name: 'Elena Park', company: 'Harbor Dental', email: 'elena@harbordental.example', source: 'https://example.com/team', notes: 'Runs the front desk' });

describe('outreach record rules', () => {
  it('creates a clean new prospect and blocks duplicates by email or name and company', () => {
    const p = newProspect({ name: '  Elena Park ', company: 'Harbor Dental ', email: ' elena@harbordental.example ', source: ' https://example.com/team ', notes: ' note ' });
    expect(p).toMatchObject({ name: 'Elena Park', company: 'Harbor Dental', email: 'elena@harbordental.example', source: 'https://example.com/team', notes: 'note', stage: 'new', draft: '' });
    expect(duplicateOf([p], { name: 'Someone', email: 'ELENA@harbordental.example' })?.id).toBe(p.id);
    expect(duplicateOf([p], { name: 'Elena Park', company: 'harbor dental' })?.id).toBe(p.id);
    expect(duplicateOf([p], { name: 'Elena Park', company: 'Other Co' })).toBeUndefined();
    expect(duplicateOf([p], { name: 'Elena Park', company: 'Harbor Dental' }, p.id)).toBeUndefined();
  });

  it('finds one prospect by exact name, email or a single partial match', () => {
    const a = base();
    const b = newProspect({ name: 'Elena Ruiz', company: 'Harbor Dental' });
    expect(findProspect([a, b], 'elena@harbordental.example')?.id).toBe(a.id);
    expect(findProspect([a, b], 'Elena')).toBeNull();
    expect(findProspect([a], 'harbor')?.id).toBe(a.id);
    expect(findProspect([], 'x')).toBeNull();
  });

  it('counts stages and only lets a complete approved draft move to sent', () => {
    const p = base();
    expect(outreachSummary([p])).toEqual({ new: 1, drafted: 0, approved: 0, sent: 0, replied: 0, opt_out: 0 });
    expect(canSend(p)).toBe(false);
    expect(setStage(p, 'approved').stage).toBe('new');
    const drafted = { ...p, draft: 'Hello Elena', subject: 'Quick idea', stage: 'drafted' as const };
    const approved = setStage(drafted, 'approved');
    expect(approved.stage).toBe('approved');
    expect(canSend(approved)).toBe(true);
    expect(canSend({ ...approved, email: 'bad' })).toBe(false);
    expect(canSend({ ...approved, draft: '  ' })).toBe(false);
    expect(setStage(drafted, 'sent').stage).toBe('drafted');
    const sent = setStage(approved, 'sent');
    expect(sent.stage).toBe('sent');
    const opted = setStage(sent, 'opt_out');
    expect(opted.stage).toBe('opt_out');
    expect(setStage(opted, 'approved')).toBe(opted);
    expect(setStage(opted, 'replied')).toBe(opted);
    expect(isEmail('not-an-email')).toBe(false);
  });

  it('builds a mailto link with encoded subject and body', () => {
    const p = { ...base(), subject: 'Quick idea', draft: 'Hi Elena, can we talk?' };
    expect(mailtoLink(p)).toBe('mailto:elena@harbordental.example?subject=Quick%20idea&body=Hi%20Elena%2C%20can%20we%20talk%3F');
    expect(mailtoLink({ ...p, subject: '' })).toMatch(/^mailto:elena@harbordental\.example\?subject=&body=/);
  });
});

describe('outreach store', () => {
  beforeEach(() => useOutreach.setState({ byProject: {} }));

  it('keeps a separate list for each project and detects duplicates', () => {
    const first = useOutreach.getState().add({ name: 'Elena Park', email: 'elena@harbordental.example' }, 'biz-one');
    expect(first.duplicate).toBe(false);
    const again = useOutreach.getState().add({ name: 'Other', email: 'elena@harbordental.example' }, 'biz-one');
    expect(again.duplicate).toBe(true);
    expect(again.prospect.id).toBe(first.prospect.id);
    useOutreach.getState().add({ name: 'Other' }, 'biz-two');
    expect(useOutreach.getState().getProspects('biz-one')).toHaveLength(1);
    expect(useOutreach.getState().getProspects('biz-two')).toHaveLength(1);
    expect(useOutreach.getState().getProspects('biz-three')).toEqual([]);
    expect(prospectsOf({}, 'biz-one')).toEqual([]);
    expect(projectKey()).toBe('device');
    useOutreach.getState().put({ ...first.prospect, stage: 'drafted', draft: 'Hi' }, 'biz-one');
    expect(useOutreach.getState().getProspects('biz-one')[0].stage).toBe('drafted');
    useOutreach.getState().remove(first.prospect.id, 'biz-one');
    expect(useOutreach.getState().getProspects('biz-one')).toEqual([]);
  });

  it('refuses a 501st prospect', () => {
    const many = Array.from({ length: 500 }, (_, i) => newProspect({ name: `Person ${i}` }));
    useOutreach.setState({ byProject: { device: many } });
    const result = useOutreach.getState().add({ name: 'Person 500' });
    expect(result.full).toBe(true);
    expect(useOutreach.getState().getProspects()).toHaveLength(500);
  });
});

describe('Business project wiring for built-in outreach', () => {
  it('puts Sales outreach in the Business workspace as a built-in screen', () => {
    const tool = projectLayout('business').tools.find((t) => t.id === 'outreach');
    expect(tool?.route).toBe('Outreach');
    expect(tool?.label).toBe('Sales outreach');
    expect(projectLayout('general').tools.find((t) => t.id === 'outreach')).toBeUndefined();
    expect([...projectLayout('business').primary, ...projectLayout('business').secondary]).toContain('tools');
  });

  it('gives Business chats the sales_outreach tool and hides it from other kinds', () => {
    expect(PROJECT_KIND_TOOLS.business).toEqual(expect.arrayContaining(['practice_clients', 'sales_outreach']));
    expect(projectToolIdsFor('business')).toContain('sales_outreach');
    expect(projectToolIdsFor('coding')).not.toContain('sales_outreach');
    expect(EXTRA_TOOL_IDS.has('sales_outreach')).toBe(true);
    expect(EXTRA_TOOL_GROUPS.find((g) => g.id === 'outreach')?.tools).toEqual(['sales_outreach']);
    expect(EXTRA_TRIGGERS.sales_outreach.test('help me with my cold email follow-ups')).toBe(true);
  });

  it('ships the built-in sales-outreach skill with the full Sellbird playbooks, and no external server setup', () => {
    const business = projectType('business');
    expect(business.starts.map((s) => s.label)).toContain('Sales outreach');
    expect(business.skills).toEqual(expect.arrayContaining(['lead-finder', 'sales-outreach']));
    const skill = SKILL_LIBRARY.find((s) => s.name === 'sales-outreach');
    expect(skill).toBeTruthy();
    expect(skill?.body).toMatch(/sales_outreach action list/);
    expect(skill?.body).toMatch(/never approve, send/i);
    expect(skill?.body).toMatch(/Sellbird/);
    expect(skill?.resources?.length).toBe(22);
    expect(skill?.resources?.some((r) => r.name === 'sellbird/skills/lead_qualification.md' && r.text.includes('BANT Framework'))).toBe(true);
    expect(skill?.resources?.some((r) => r.name === 'sellbird/prompts/writer.md')).toBe(true);
    expect(categoryOf('sales-outreach').id).toBe('channel');
    expect(SKILL_CATEGORIES.flatMap((c) => c.names)).toContain('sales-outreach');
  });
});
