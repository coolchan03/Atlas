import { createRunJournal, isInterruptedTeamRun, type RunJournalSnapshot } from '../../../src/teams/journal';
import type { TeamReceipt } from '../../../src/teams/types';

const receipt = (over: Partial<TeamReceipt> = {}): TeamReceipt => ({
  id: 'r1', key: 'turn:1:calculator:a', memberId: 'm1', tool: 'calculator', argsHash: 'a',
  risk: 'read', status: 'ok', at: '2026-01-01T00:00:00.000Z', resultPreview: '4', ...over,
});

describe('AG04 team run journal', () => {
  it('caches each completed step and replays it after a reload without calling again', async () => {
    const journal = createRunJournal({ modelId: 'test-model' });
    const work = jest.fn(async () => 'draft one');
    expect(await journal.run('draft', work)).toBe('draft one');
    expect(await journal.run('draft', work)).toBe('draft one');
    expect(work).toHaveBeenCalledTimes(1);

    const saved: RunJournalSnapshot = journal.snapshot();
    const resumed = createRunJournal({ steps: saved.steps, receipts: saved.receipts });
    const never = jest.fn(async () => 'other');
    expect(await resumed.run('draft', never)).toBe('draft one');
    expect(never).not.toHaveBeenCalled();
    expect(resumed.hasStep('draft')).toBe(true);
  });

  it('saves receipts and checkpoints as they happen and finds a receipt by key and arguments', () => {
    const checkpoints: RunJournalSnapshot[] = [];
    const journal = createRunJournal({ onCheckpoint: (s) => checkpoints.push(s) });
    expect(journal.recordReceipt(receipt())).toBe(true);
    expect(journal.recordReceipt(receipt())).toBe(false);
    expect(journal.receiptFor('turn:1:calculator:a', 'a')?.resultPreview).toBe('4');
    expect(journal.receiptFor('turn:1:calculator:a', 'other')).toBeUndefined();
    expect(journal.turnReceipts('turn:1:')).toHaveLength(1);
    journal.setActive({ memberId: 'm1', tool: 'calculator' });
    journal.setPhase('awaiting_permission', { round: 1 });
    const snap = journal.snapshot();
    expect(snap.receipts).toHaveLength(1);
    expect(snap.checkpoint).toMatchObject({ phase: 'awaiting_permission', round: 1, activeMemberId: 'm1', activeTool: 'calculator' });
    expect(checkpoints.length).toBeGreaterThanOrEqual(3);
    expect(snap.checkpoint.activeModel).toBeUndefined();
    expect(isInterruptedTeamRun(true, snap.checkpoint)).toBe(true);
    expect(isInterruptedTeamRun(true, { ...snap.checkpoint, phase: 'done' })).toBe(true);
    expect(isInterruptedTeamRun(false, { ...snap.checkpoint, phase: 'done' })).toBe(false);
    expect(isInterruptedTeamRun(false, { ...snap.checkpoint, phase: 'thinking' })).toBe(true);
  });

  it('keeps an earlier snapshot unchanged when the journal moves on', () => {
    const journal = createRunJournal();
    journal.setPhase('thinking', { round: 0 });
    const before = journal.snapshot();
    journal.setPhase('done', { round: 2 });
    journal.addEntry({ id: 't1', round: 0, speakerId: 'a', speakerName: 'A', kind: 'draft', text: 'hi' });
    expect(before.checkpoint.phase).toBe('thinking');
    expect(before.checkpoint.transcript).toHaveLength(0);
    expect(journal.snapshot().checkpoint.transcript).toHaveLength(1);
  });
});
