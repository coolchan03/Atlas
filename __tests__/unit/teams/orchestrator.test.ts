import { runTeam } from '../../../src/teams/orchestrator';
import { instantiatePreset, TEAM_PRESETS } from '../../../src/teams/presets';
import type { MemberCall, Team } from '../../../src/teams/types';

const team = (over: Partial<Team> = {}): Team => ({
  id: 't1',
  name: 'Pair',
  roundLimit: 3,
  members: [
    { id: 'a', name: 'Author', rolePrompt: 'write', tools: [] },
    { id: 'r', name: 'Reviewer', rolePrompt: 'review', tools: [] },
  ],
  checks: [],
  createdAt: '',
  updatedAt: '',
  ...over,
});

it('stops at the round limit and reports the findings still open', async () => {
  let reviews = 0;
  let revisions = 0;
  const call: MemberCall = async (member, prompt) => {
    if (member.id === 'a') {
      if (prompt.startsWith('Task')) return 'The first draft.';
      revisions++;
      return JSON.stringify({ replies: [{ id: 'f1', reply: 'Not changed.' }], draft: 'The first draft.' });
    }
    reviews++;
    return JSON.stringify({ resolved: [], findings: [{ passage: 'The first draft.', issue: `Still unclear, point ${reviews}.` }] });
  };

  const out = await runTeam({ team: team({ roundLimit: 3 }), task: 'Write it.', call });

  expect(out.status).toBe('open');
  expect(out.rounds).toBe(3);
  expect(reviews).toBe(3);
  expect(revisions).toBe(2);
  expect(out.openFindings).toHaveLength(3);
  expect(out.openFindings.every((f) => f.source === 'model' && f.status === 'open')).toBe(true);
});

it('a deterministic check closes its finding after the revision, without a reviewer vote', async () => {
  const reviewPrompts: string[] = [];
  const authorPrompts: string[] = [];
  const call: MemberCall = async (member, prompt) => {
    if (member.id === 'a') {
      authorPrompts.push(prompt);
      if (prompt.startsWith('Task')) return 'We utilize the pump.';
      return JSON.stringify({ replies: [{ id: 'f1', reply: 'Fixed the wording.' }], draft: 'We run the pump.' });
    }
    reviewPrompts.push(prompt);
    return JSON.stringify({ resolved: [], findings: [] });
  };
  const banned = team({ checks: [{ id: 'c1', kind: 'banned', name: 'Banned words', words: ['utilize'] }] });

  const out = await runTeam({ team: banned, task: 'Write it.', call });

  expect(out.status).toBe('clean');
  expect(out.rounds).toBe(2);
  expect(out.findings).toHaveLength(1);
  expect(out.findings[0]).toMatchObject({ source: 'check', status: 'closed', closedBy: 'check', passage: 'We utilize the pump.' });
  expect(authorPrompts[1]).toContain('(check)');
  expect(reviewPrompts).toHaveLength(2);
  expect(reviewPrompts.every((p) => !p.includes('Open findings:\nf1'))).toBe(true);
});

it('an unsupported claim in a transcript message is flagged, and closes once the revision fixes it', async () => {
  const call: MemberCall = async (member, prompt) => {
    if (member.id === 'a') {
      if (prompt.startsWith('Task')) return 'The pump runs at 60 psi for the whole shift.';
      return JSON.stringify({ replies: [{ id: 'f1', reply: 'Corrected to the manual.' }], draft: 'The pump runs at 40 psi for the whole shift.' });
    }
    return JSON.stringify({ resolved: [], findings: [] });
  };
  const sources = async () => [{ name: 'Pump manual', text: 'The pump runs at 40 psi for the whole shift.' }];

  const out = await runTeam({ team: team(), task: 'Write it.', call, sources });

  expect(out.status).toBe('clean');
  expect(out.findings).toHaveLength(1);
  expect(out.findings[0]).toMatchObject({ source: 'check', status: 'closed', closedBy: 'check', passage: 'The pump runs at 60 psi for the whole shift.' });
  expect(out.findings[0].issue).toContain('Pump manual');
});

it('a reply without JSON is an error, not a silent pass', async () => {
  const call: MemberCall = async (member, prompt) => (member.id === 'a' && prompt.startsWith('Task') ? 'Draft.' : 'looks fine to me');
  const out = await runTeam({ team: team(), task: 'Write it.', call });
  expect(out.status).toBe('error');
  expect(out.error).toMatch(/JSON/);
});

it('a preset instantiates into an editable team with its own ids', () => {
  let n = 0;
  const preset = TEAM_PRESETS.find((p) => p.id === 'writer-editor')!;
  const t = instantiatePreset(preset, () => `id${++n}`, 'now');
  expect(t.name).toBe('Writer and editor');
  expect(t.roundLimit).toBe(3);
  expect(t.members).toHaveLength(2);
  const ids = [t.id, ...t.members.map((m) => m.id), ...t.checks.map((c) => c.id)];
  expect(new Set(ids).size).toBe(ids.length);
});
