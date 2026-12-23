import { runTeam } from '../../../src/teams/orchestrator';
import { createRunJournal, type RunJournalSnapshot } from '../../../src/teams/journal';
import type { MemberCall, Team, TeamMember } from '../../../src/teams/types';

const team = (over: Partial<Team> = {}): Team => ({
  id: 't1', name: 'Pair', roundLimit: 3,
  members: [
    { id: 'a', name: 'Author', rolePrompt: 'write', tools: [] },
    { id: 'r', name: 'Reviewer', rolePrompt: 'review', tools: [] },
  ],
  checks: [{ id: 'c1', kind: 'banned', name: 'Banned words', words: ['utilize'] }],
  createdAt: '', updatedAt: '', ...over,
});

/** Author fixes the banned word on revision; reviewer raises no model findings. */
const cleanCall = (): MemberCall => async (member, prompt) => {
  if (member.id === 'a') {
    if (prompt.startsWith('Task')) return 'We utilize the pump.';
    return JSON.stringify({ replies: [{ id: 'f1', reply: 'Fixed the word.' }], draft: 'We run the pump.' });
  }
  return JSON.stringify({ resolved: [], findings: [] });
};

describe('AG06 deliverable and AG04 checkpoints in the review loop', () => {
  it('builds a canonical verified deliverable with revision, tests and evidence', async () => {
    const journal = createRunJournal();
    const out = await runTeam({ team: team(), task: 'Describe the pump.', call: cleanCall(), journal });
    expect(out.status).toBe('clean');
    const d = out.deliverable!;
    expect(d).toMatchObject({ kind: 'document', status: 'verified', verifiedBy: 'checks', revision: 2 });
    expect(d.title).toBe('Pair: Describe the pump.');
    expect(d.content).toBe('We run the pump.');
    expect(d.tests).toEqual([expect.objectContaining({ name: 'Banned words', passed: true, provenance: 'check', executed: true })]);
    expect(d.openFindings).toEqual([]);
    expect(d.createdAt).toBeTruthy();
    expect(journal.snapshot().checkpoint.deliverable).toEqual(d);
  });

  it('saves checkpoints as the run goes, with open findings and a paused phase when stopped', async () => {
    const snapshots: RunJournalSnapshot[] = [];
    const journal = createRunJournal({ onCheckpoint: (s) => snapshots.push(s) });
    let stop = false;
    const call: MemberCall = async (member, prompt) => {
      const reply = await cleanCall()(member, prompt);
      if (member.id === 'a' && prompt.startsWith('Task')) stop = true;
      return reply;
    };
    const out = await runTeam({ team: team(), task: 'Describe the pump.', call, journal, isAborted: () => stop });
    expect(out.paused).toBe(true);
    expect(out.status).toBe('open');
    expect(out.phase).toBe('paused');
    expect(out.deliverable).toMatchObject({ status: 'partial', verifiedBy: 'none' });
    expect(snapshots.some((s) => s.checkpoint.phase === 'thinking')).toBe(true);
    const pausedSnap = snapshots[snapshots.length - 1];
    expect(pausedSnap.checkpoint.phase).toBe('paused');
    expect(pausedSnap.checkpoint.transcript).toHaveLength(1);
    expect(pausedSnap.checkpoint.deliverable?.status).toBe('partial');
  });

  it('resumes a paused run from the journal without repeating completed member turns', async () => {
    const journal = createRunJournal();
    let stop = false;
    const firstCall = jest.fn(async (member: TeamMember, prompt: string) => {
      const reply = await cleanCall()(member, prompt);
      if (member.id === 'a' && prompt.startsWith('Task')) stop = true;
      return reply;
    });
    const paused = await runTeam({ team: team(), task: 'Describe the pump.', call: firstCall, journal, isAborted: () => stop });
    expect(paused.paused).toBe(true);
    expect(firstCall).toHaveBeenCalledTimes(1);
    const saved = journal.snapshot();
    expect(saved.steps.draft).toBe('We utilize the pump.');

    const resumedJournal = createRunJournal({
      steps: saved.steps, receipts: saved.receipts,
      checkpoint: { ...saved.checkpoint, phase: 'thinking', transcript: [], findings: [], deliverable: undefined, error: undefined },
    });
    const resumeCall = jest.fn(cleanCall());
    const done = await runTeam({ team: team(), task: 'Describe the pump.', call: resumeCall, journal: resumedJournal, isAborted: () => false });
    expect(done.status).toBe('clean');
    expect(done.paused).toBeUndefined();
    expect(resumeCall.mock.calls.some(([, prompt]) => String(prompt).startsWith('Task'))).toBe(false);
    expect(resumeCall).toHaveBeenCalledTimes(3);
    expect(done.deliverable?.status).toBe('verified');
    expect(done.deliverable?.revision).toBe(2);
    expect(done.transcript.length).toBeGreaterThan(paused.transcript.length);
  });

  it('replays every completed step from the journal without calling the model again', async () => {
    const journal = createRunJournal();
    const original = await runTeam({ team: team(), task: 'Describe the pump.', call: cleanCall(), journal });
    const saved = journal.snapshot();
    expect(Object.keys(saved.steps).sort()).toEqual(['draft', 'review:1', 'review:2', 'revise:1']);
    const resumedJournal = createRunJournal({
      steps: saved.steps, receipts: saved.receipts,
      checkpoint: { ...saved.checkpoint, phase: 'thinking', transcript: [], findings: [], deliverable: undefined, error: undefined },
    });
    const never = jest.fn(async () => { throw new Error('The model must not be called again.'); });
    const replayed = await runTeam({ team: team(), task: 'Describe the pump.', call: never, journal: resumedJournal, isAborted: () => false });
    expect(never).not.toHaveBeenCalled();
    expect(replayed.status).toBe('clean');
    expect(replayed.findings).toEqual(original.findings);
    expect(replayed.deliverable?.content).toBe(original.deliverable?.content);
    expect(replayed.deliverable?.revision).toBe(original.deliverable?.revision);
    expect(replayed.transcript.map((e) => e.id)).toEqual(original.transcript.map((e) => e.id));
  });
});
