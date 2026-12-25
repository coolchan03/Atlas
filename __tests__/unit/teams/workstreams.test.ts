import { runWorkstreamsTeam, parseWorkstreamPlan, fallbackPlan, parseWorkstreamArtifact, mergeArtifacts, splitWorkers, type Workstream } from '../../../src/teams/workstreams';
import { createRunJournal } from '../../../src/teams/journal';
import type { MemberCall, Team, TeamMember } from '../../../src/teams/types';

const worker = (id: string, name: string): TeamMember => ({ id, name, rolePrompt: 'do your part', tools: [], teamRole: 'worker' });
const reviewer: TeamMember = { id: 'r', name: 'Reviewer', rolePrompt: 'resolve and review', tools: [], teamRole: 'reviewer' };

const parallelTeam = (over: Partial<Team> = {}): Team => ({
  id: 'team-p', name: 'Parallel team', roundLimit: 1, mode: 'parallel',
  members: [worker('w1', 'Writer'), worker('w2', 'Researcher'), worker('w3', 'Checker'), reviewer],
  checks: [{ id: 'c1', kind: 'banned', name: 'Banned words', words: ['utilize'] }],
  createdAt: '', updatedAt: '', ...over,
});

const plan: Workstream[] = [
  { id: 'w1', title: 'Write the note', instructions: 'Write note.md', memberId: 'w1', dependsOn: [], files: ['note.md'] },
  { id: 'w2', title: 'Write the summary', instructions: 'Write summary.md', memberId: 'w2', dependsOn: [], files: ['summary.md', 'report.md'] },
  { id: 'w3', title: 'Check the facts', instructions: 'Check facts and report.md', memberId: 'w3', dependsOn: [], files: ['report.md'] },
];

describe('AG03 parallel workstreams', () => {
  it('parses a plan from the planner reply and falls back to one part per worker', () => {
    const parsed = parseWorkstreamPlan(JSON.stringify({ subtasks: [
      { id: 'a', title: 'Plan A', instructions: 'Do A', memberId: 'w2', files: ['a.md'] },
      { title: 'Plan B', instructions: 'Do B', memberId: 'unknown', dependsOn: ['a', 'missing'] },
    ] }), [worker('w1', 'One'), worker('w2', 'Two')]);
    expect(parsed?.[0]).toMatchObject({ id: 'a', memberId: 'w2', files: ['a.md'] });
    expect(parsed?.[1]).toMatchObject({ id: 'w2', memberId: 'w2', dependsOn: ['a'] });
    expect(parseWorkstreamPlan('not json', [worker('w1', 'One')])).toBeNull();
    expect(parseWorkstreamPlan('{"subtasks":[]}', [worker('w1', 'One')])).toBeNull();
    expect(fallbackPlan('one task', [worker('w1', 'One'), worker('w2', 'Two'), worker('w3', 'Three')])).toHaveLength(3);
    expect(fallbackPlan('line one\nline two', [worker('w1', 'One')]).map((w) => w.instructions)).toEqual(['line one', 'line two']);
    expect(splitWorkers(parallelTeam())).toMatchObject({ reviewer: { id: 'r' } });
    expect(splitWorkers(parallelTeam()).workers.map((w) => w.id)).toEqual(['w1', 'w2', 'w3']);
  });

  it('parses worker artifacts, keeping JSON files and tests, and plain text as a report', () => {
    const artifact = parseWorkstreamArtifact('Here:\n{"report":"Done","files":[{"path":"a.md","content":"A"}],"tests":[{"name":"unit","passed":true}]}');
    expect(artifact).toMatchObject({ report: 'Done', files: [{ path: 'a.md', content: 'A' }], tests: [{ name: 'unit', passed: true, provenance: 'worker-claim', executed: false }] });
    expect(parseWorkstreamArtifact('A plain report.')).toEqual({ files: [], report: 'A plain report.', tests: [] });
    const merged = mergeArtifacts([
      { path: 'a.md', content: 'same', workerId: 'w1', memberId: 'm1' },
      { path: 'a.md', content: 'same', workerId: 'w2', memberId: 'm2' },
      { path: 'b.md', content: 'one', workerId: 'w1', memberId: 'm1' },
      { path: 'b.md', content: 'two', workerId: 'w2', memberId: 'm2' },
    ]);
    expect(merged.artifacts.find((a) => a.path === 'a.md')).toMatchObject({ content: 'same', from: 'm1' });
    expect(merged.conflicts.map((c) => c.path)).toEqual(['b.md']);
    expect(merged.artifacts.find((a) => a.path === 'b.md')?.content).toBe('one');
  });

  it('runs three workers at the same time, merges deterministically, and lets the reviewer resolve a conflict', async () => {
    let active = 0;
    let maxActive = 0;
    const seen: string[] = [];
    const call: MemberCall = async (member, prompt) => {
      seen.push(`${member.id}:${prompt.slice(0, 30)}`);
      if (member.id === 'r') {
        if (prompt.includes('changed the same files differently')) {
          return JSON.stringify({ resolutions: [{ path: 'report.md', content: 'merged by reviewer', reason: 'Combines both.' }] });
        }
        return JSON.stringify({ findings: [] });
      }
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
      if (member.id === 'w1') return JSON.stringify({ report: 'Wrote note', files: [{ path: 'note.md', content: 'note' }], tests: [{ name: 'note test', passed: true }] });
      if (member.id === 'w2') return JSON.stringify({ report: 'Wrote summary', files: [{ path: 'summary.md', content: 'summary' }, { path: 'report.md', content: 'version two' }] });
      return JSON.stringify({ report: 'Checked', files: [{ path: 'report.md', content: 'version one' }] });
    };
    const out = await runWorkstreamsTeam({ team: parallelTeam(), task: 'Write a report', call, plan });
    expect(maxActive).toBe(3);
    expect(out.status).toBe('clean');
    expect(out.workstreams).toHaveLength(3);
    expect(out.findings.filter((f) => f.key === 'conflict:report.md')).toMatchObject([{ status: 'closed', closedBy: 'reviewer' }]);
    const d = out.deliverable!;
    expect(d.kind).toBe('diff');
    expect(d.status).toBe('verified');
    expect(d.verifiedBy).toBe('checks');
    expect(d.revision).toBe(2);
    expect(d.artifacts.find((a) => a.path === 'report.md')).toMatchObject({ content: 'merged by reviewer', from: 'r' });
    expect(d.content).toContain('merged by reviewer');
    // The team's deterministic check verifies the deliverable; the worker's claimed test is shown as a model claim.
    expect(d.tests).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Banned words', passed: true, provenance: 'check', executed: true }),
      expect.objectContaining({ name: 'note test', passed: true, provenance: 'worker-claim', executed: false }),
    ]));
    expect(seen.some((s) => s.startsWith('r:Review'))).toBe(true);
  });

  it('keeps an unresolved conflict open, drops files outside the approved list, and passes dependency results', async () => {
    const noResolve: MemberCall = async (member, prompt) => {
      if (member.id === 'r') return prompt.includes('changed the same files differently') ? '{"resolutions":[]}' : '{"findings":[]}';
      if (member.id === 'w1') return JSON.stringify({ report: 'first result', files: [{ path: 'note.md', content: 'ok' }, { path: 'secret.txt', content: 'no' }] });
      return JSON.stringify({ report: 'second', files: [{ path: 'report.md', content: prompt.includes('summary.md') ? 'v1' : 'other' }] });
    };
    const withSecret = plan.map((w) => (w.id === 'w1' ? { ...w, files: ['note.md'] } : w));
    const out = await runWorkstreamsTeam({ team: parallelTeam(), task: 'Task', call: noResolve, plan: withSecret });
    expect(out.status).toBe('open');
    expect(out.deliverable?.status).toBe('partial');
    expect(out.findings.some((f) => f.key === 'scope:w1:secret.txt' && f.status === 'open')).toBe(true);
    expect(out.deliverable?.artifacts.map((a) => a.path)).toEqual(['note.md', 'report.md']);
    expect(out.findings.some((f) => f.key === 'conflict:report.md' && f.status === 'open')).toBe(true);

    const prompts: string[] = [];
    const depends = [
      { id: 'w1', title: 'First', instructions: 'Step one', memberId: 'w1', dependsOn: [], files: ['a.md'] },
      { id: 'w2', title: 'Second', instructions: 'Step two', memberId: 'w2', dependsOn: ['w1'], files: ['b.md'] },
    ];
    const team2 = parallelTeam({ members: [worker('w1', 'One'), worker('w2', 'Two'), reviewer] });
    const chained: MemberCall = async (member, prompt) => {
      if (member.id === 'r') return '{"findings":[]}';
      prompts.push(`${member.id}|${prompt}`);
      return JSON.stringify({ report: `${member.id} report`, files: [{ path: member.id === 'w1' ? 'a.md' : 'b.md', content: member.id }] });
    };
    const chainedOut = await runWorkstreamsTeam({ team: team2, task: 'Chain', call: chained, plan: depends });
    expect(chainedOut.status).toBe('clean');
    expect(prompts.find((p) => p.startsWith('w2|'))).toContain('w1 report');
  });

  it('does not verify a team that has no real checks when a worker only claims its tests passed (N02)', async () => {
    const team = parallelTeam({ checks: [] });
    const call: MemberCall = async (member, prompt) => {
      if (member.id === 'r') return prompt.includes('changed the same files differently')
        ? '{"resolutions":[{"path":"report.md","content":"final","reason":"ok"}]}' : '{"findings":[]}';
      if (member.id === 'w1') return JSON.stringify({ report: 'Wrote note', files: [{ path: 'note.md', content: 'note' }], tests: [{ name: 'claimed unit test', passed: true }] });
      if (member.id === 'w2') return JSON.stringify({ report: 'Wrote summary', files: [{ path: 'summary.md', content: 'summary' }, { path: 'report.md', content: 'two' }] });
      return JSON.stringify({ report: 'Checked', files: [{ path: 'report.md', content: 'one' }] });
    };
    const out = await runWorkstreamsTeam({ team, task: 'Write a report', call, plan });
    const d = out.deliverable!;
    expect(d.status).toBe('reviewed');
    expect(d.verifiedBy).toBe('reviewer');
    expect(d.tests.find((t) => t.name === 'claimed unit test')).toMatchObject({ provenance: 'worker-claim', executed: false });
  });

  it('resumes from the journal without calling workers or the reviewer again', async () => {
    const journal = createRunJournal();
    const team = parallelTeam();
    const first: MemberCall = async (member, prompt) => {
      if (member.id === 'r') return prompt.includes('changed the same files differently')
        ? '{"resolutions":[{"path":"report.md","content":"final","reason":"ok"}]}' : '{"findings":[]}';
      return JSON.stringify({ report: member.id, files: [{ path: member.id === 'w2' || member.id === 'w3' ? 'report.md' : 'note.md', content: member.id }] });
    };
    const original = await runWorkstreamsTeam({ team, task: 'Write', call: first, plan, journal });
    const saved = journal.snapshot();
    expect(saved.steps['work:w1']).toBeDefined();
    expect(saved.steps['merge:resolve']).toBeDefined();

    const resumedJournal = createRunJournal({ steps: saved.steps, receipts: saved.receipts });
    const never = jest.fn(async () => 'should not run');
    const resumed = await runWorkstreamsTeam({ team, task: 'Write', call: never, plan, journal: resumedJournal });
    expect(never).not.toHaveBeenCalled();
    expect(resumed.status).toBe(original.status);
    expect(resumed.deliverable?.content).toBe(original.deliverable?.content);
    expect(resumed.deliverable?.revision).toBe(original.deliverable?.revision);
  });
});
