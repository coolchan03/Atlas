/** Research jobs, expert panels and meeting minutes as the model uses them. Only the web is faked (the device boundary). */
import { installNativeBoundary } from '../harness/nativeBoundary';

function setup() {
  jest.resetModules();
  installNativeBoundary({ fs: true });
  const net = require('../../src/research/net');
  net.setResearchNet({
    search: async (q: string) => [{ title: `Result for ${q}`, url: `https://example.com/${encodeURIComponent(q)}`, snippet: 'about it' }, { title: 'Other', url: 'https://example.org/other' }],
    read: async (url: string) => `Page text of ${url}`,
  });
  const tools = require('../../src/aitools/registry');
  tools.resetToolGuards();
  let asked = 0;
  return { asked: () => asked, callWith: (name: string, args: object, ctx: object): Promise<any> => tools.callTool(name, args, ctx), call: async (name: string, args: object): Promise<any> => tools.callTool(name, args, { confirm: async () => { asked++; return true; } }), store: require('../../src/artifacts/store').useArtifacts, tools };
}

describe('research job', () => {
  it('searches, reads, takes cited notes and builds a report that says what is missing', async () => {
    const { call, store } = setup();
    const job = await call('research_start', { question: 'Is a heat pump worth it?', subQuestions: ['What does it cost?', 'How much does it save?'] });
    const id = job.result.id;
    const found = await call('research_find', { id, query: 'heat pump cost' });
    expect(found.result.found.map((f: any) => f.n)).toEqual([1, 2]);
    expect((await call('research_read', { id, source: 1 })).result.text).toContain('Page text of https://example.com/heat%20pump%20cost');
    expect((await call('research_note', { id, question: 1, text: 'Installed cost is 4,000 to 8,000.', sources: [1] })).result).toMatchObject({ answered: 1, total: 2, next: ['2. How much does it save?'] });
    expect((await call('research_note', { id, question: 2, text: 'x', sources: [9] })).error).toMatch(/Source 9 does not exist yet/);
    expect((await call('research_note', { id, question: 2, text: 'x', sources: [] })).error).toMatch(/at least one source/);
    expect((await call('research_note', { id, question: 7, text: 'x', sources: [1] })).error).toMatch(/no sub-question 7/);
    const partial = await call('research_report', { id });
    expect(partial.result.report).toContain('Unanswered so far: 1 of 2');
    expect(partial.result.report).toContain('- Installed cost is 4,000 to 8,000. [1]');
    expect(partial.result.report).toContain('Nothing cited yet for this question.');
    expect(partial.result.report).toContain('2. Other - https://example.org/other (not cited)');
    await call('research_note', { id, question: 2, text: 'Saves about 30 percent.', newSource: { title: 'Agency guide', url: 'https://agency.example/guide' } });
    const done = await call('research_report', { id });
    expect(done.result.report).not.toContain('Unanswered');
    expect(done.result.report).toContain('- Saves about 30 percent. [3]');
    expect(JSON.parse(store.getState().get(done.result.documentId).data).text).toContain('# Is a heat pump worth it?');
  });
  it('keeps one source per address and refuses to search while off-grid', async () => {
    const { call } = setup();
    const id = (await call('research_start', { question: 'Q', subQuestions: ['a'] })).result.id;
    await call('research_find', { id, query: 'same' }); await call('research_find', { id, query: 'same' });
    expect((await call('research_report', { id })).result.report.match(/example\.com/g)).toHaveLength(1);
    require('../../src/atlasTools/offGrid').setOffGrid(true);
    expect((await call('research_find', { id, query: 'x' })).error).toMatch(/Off-grid mode is on/);
  });
});

describe('research and the web', () => {
  it('asks once for each job before using the web, and not at all when the person says no or cannot be asked', async () => {
    const { call, callWith, asked } = setup();
    const id = (await call('research_start', { question: 'Q', subQuestions: ['a'] })).result.id;
    await call('research_find', { id, query: 'one' }); await call('research_find', { id, query: 'two' }); await call('research_read', { id, source: 1 });
    expect(asked()).toBe(1);
    const other = (await call('research_start', { question: 'Q2', subQuestions: ['a'] })).result.id;
    expect((await callWith('research_find', { id: other, query: 'x' }, { confirm: async () => false })).error).toMatch(/said no/);
    expect((await callWith('research_find', { id: other, query: 'x' }, {})).error).toMatch(/no way to ask/);
    expect((await call('research_report', { id: other })).result.report).toContain('Nothing cited yet');
  });
});

describe('expert panel', () => {
  it('picks fitting experts, records positions one at a time and keeps the dissent visible', async () => {
    const { call } = setup();
    const made = await call('panel_convene', { question: 'Should I take out a loan to buy a house and sign the lease terms?', size: 4 });
    const ids = made.result.experts.map((e: any) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['finance', 'legal', 'skeptic']));
    expect(ids[ids.length - 1]).toBe('skeptic');
    const id = made.result.id;
    await call('panel_record', { id, expert: 'finance', stance: 'for', summary: 'Rates are fair.', confidence: 4, concerns: ['Job security'] });
    await call('panel_record', { id, expert: 'legal', stance: 'for', summary: 'Terms are standard.', confidence: 3, concerns: ['job security', 'Penalty clause'] });
    const wait = await call('panel_record', { id, expert: 'skeptic', stance: 'against', summary: 'Assumes income stays.', confidence: 2 });
    expect(wait.result.heard).toBe(3);
    const res = (await call('panel_result', { id })).result;
    expect(res).toMatchObject({ heard: 3, majority: 'for', agreement: 0.78, sharedConcerns: ['job security'], confidence: 3 });
    expect(res.dissent).toEqual([{ expert: 'skeptic', stance: 'against', summary: 'Assumes income stays.' }]);
    expect((await call('panel_record', { id, expert: 'chef', stance: 'for', summary: 'x' })).error).toMatch(/not on this panel/);
  });
  it('calls an even split a split, not an average', async () => {
    const { call } = setup();
    const id = (await call('panel_convene', { question: 'Should we ship now?', experts: ['engineer'], size: 3 })).result.id;
    await call('panel_record', { id, expert: 'engineer', stance: 'for', summary: 'Ready.', confidence: 3 });
    await call('panel_record', { id, expert: 'skeptic', stance: 'against', summary: 'Not tested.', confidence: 3 });
    const res = (await call('panel_result', { id })).result;
    expect(res.majority).toBe('split'); expect(res.dissent).toEqual([]);
  });
});

describe('meeting minutes', () => {
  const T = ['Maria: Welcome everyone. We decided to launch on June 3rd.', 'Joao: I will send the pricing sheet by Friday.', 'Maria: What about the legal review of the contract terms?', 'Joao: Legal review needs two more weeks, and the launch depends on legal review.', 'Maria: Okay. Joao, please update the launch plan.'].join('\n');
  it('makes minutes from a transcript: speakers, decisions, action items, questions, topics', async () => {
    const { call, store } = setup();
    const r = await call('meeting_minutes', { title: 'Launch sync', transcript: T });
    expect(r.result.minutes).toContain('- Maria:');
    expect(r.result.minutes).toContain('## Decisions\n- We decided to launch on June 3rd.');
    expect(r.result.minutes).toContain('What about the legal review of the contract terms?');
    expect(r.result.actionItems.map((a: any) => a.owner)).toEqual(expect.arrayContaining(['Joao']));
    expect(r.result.minutes).toMatch(/Topics\n.*legal/);
    expect(JSON.parse(store.getState().get(r.result.documentId).data).text).toContain('# Launch sync');
  });
  it('uses a saved recording, and says when there is nothing to use', async () => {
    const { call } = setup();
    expect((await call('meeting_minutes', { title: 'x' })).error).toMatch(/Give a transcript/);
    expect((await call('meeting_minutes', { title: 'x', recordingId: 'nope' })).error).toMatch(/no transcript yet/);
  });
});
