import {
  addAgentMemory, approvedMemoriesFor, dedupeAgentMemories, deleteAgentMemory, editAgentMemory, expireAgentMemories,
  exportMemoriesForSync, memoryExpired, memoryKey, memoryRecordsFor, mergeSyncedMemories, reviewAgentMemories,
} from '../../../src/agents/agentMemory';

const DAY = 24 * 60 * 60 * 1000;
const base = (id: string, memories: string[] = []) => ({ id, memories });

describe('reviewable agent memory (AG14)', () => {
  it('shows legacy plain facts as records with unknown provenance and an owner', () => {
    const records = memoryRecordsFor(base('accountant', ['VAT is quarterly', 'Year end is March']));
    expect(records).toHaveLength(2);
    expect(records[0]).toMatchObject({ agentId: 'accountant', provenance: 'unknown', approved: true, sync: false });
    expect(memoryKey('  VAT   is quarterly ')).toBe('vat is quarterly');
  });

  it('adds facts with provenance, source, approval and sync flags, and rejects duplicates', () => {
    const agent = base('accountant');
    const added = addAgentMemory(agent, { text: 'Vendor Acme is a supplier', provenance: 'tool', source: 'manage_document' }, 1000)!;
    expect(added.memories).toEqual(['Vendor Acme is a supplier']);
    expect(added.memoryRecords?.[0]).toMatchObject({ agentId: 'accountant', provenance: 'tool', source: 'manage_document', approved: true, sync: true });
    expect(addAgentMemory({ id: 'accountant', ...added }, { text: 'vendor acme is a SUPPLIER' })).toBeNull();
    expect(addAgentMemory(agent, { text: '   ' })).toBeNull();
  });

  it('edits text and flags, keeps the owner, and refuses a duplicate text', () => {
    const a = base('accountant');
    const first = addAgentMemory(a, { text: 'Fact one' }, 1000)!;
    const second = addAgentMemory({ id: 'accountant', ...first }, { text: 'Fact two' }, 2000)!;
    const id = second.memoryRecords![0].id;
    const edited = editAgentMemory({ id: 'accountant', ...second }, id, { text: 'Fact one edited', approved: false, now: 5000 })!;
    expect(edited.memories).toEqual(['Fact one edited', 'Fact two']);
    const record = edited.memoryRecords!.find((r) => r.id === id)!;
    expect(record).toMatchObject({ text: 'Fact one edited', approved: false, agentId: 'accountant', updatedAt: new Date(5000).toISOString() });
    expect(editAgentMemory({ id: 'accountant', ...edited }, id, { text: 'Fact two' })).toBeNull();
    expect(editAgentMemory({ id: 'accountant', ...edited }, 'nope', { text: 'x' })).toBeNull();
  });

  it('deletes a fact and consolidates duplicates without losing the first copy', () => {
    const agent = base('writer', ['Same fact', 'same  FACT', 'Other fact']);
    const deduped = dedupeAgentMemories(agent);
    expect(deduped.memories).toEqual(['Same fact', 'Other fact']);
    const id = deduped.memoryRecords![1].id;
    const removed = deleteAgentMemory({ id: 'writer', ...deduped }, id)!;
    expect(removed.memories).toEqual(['Same fact']);
    expect(deleteAgentMemory({ id: 'writer', ...deduped }, 'missing')).toBeNull();
  });

  it('uses retention: expired facts leave the prompt and are removed by the expiry sweep', () => {
    const agent = base('accountant');
    const added = addAgentMemory(agent, { text: 'Temporary note', retentionDays: 2 }, 0)!;
    const kept = approvedMemoriesFor({ id: 'accountant', ...added }, 1 * DAY);
    expect(kept).toEqual(['Temporary note']);
    expect(approvedMemoriesFor({ id: 'accountant', ...added }, 3 * DAY)).toEqual([]);
    expect(memoryExpired(added.memoryRecords![0], 3 * DAY)).toBe(true);
    const swept = expireAgentMemories({ id: 'accountant', ...added }, 3 * DAY);
    expect(swept.removed).toHaveLength(1);
    expect(swept.patch.memories).toEqual([]);
    const review = reviewAgentMemories({ id: 'accountant', ...added }, 3 * DAY);
    expect(review[0]).toMatchObject({ expired: true, retentionLabel: '2 days', provenanceLabel: 'Told by you' });
    expect(review[0].sharedExternally).toBe(true);
  });

  it('hides unapproved facts from the prompt until approved', () => {
    const added = addAgentMemory(base('accountant'), { text: 'Unreviewed guess', provenance: 'tool', approved: false })!;
    expect(approvedMemoriesFor({ id: 'accountant', ...added })).toEqual([]);
    const id = added.memoryRecords![0].id;
    const approved = editAgentMemory({ id: 'accountant', ...added }, id, { approved: true })!;
    expect(approvedMemoriesFor({ id: 'accountant', ...approved })).toEqual(['Unreviewed guess']);
  });

  it('isolates records by owner agent; another agent cannot read the first agent\'s facts', () => {
    const owner = { id: 'accountant', ...addAgentMemory(base('accountant'), { text: 'Client X pays on the 5th', protected: true })! };
    const other = base('writer', []);
    expect(approvedMemoriesFor(owner)).toEqual(['Client X pays on the 5th']);
    expect(approvedMemoriesFor(other)).toEqual([]);
    expect(memoryRecordsFor({ id: 'writer', memories: [], memoryRecords: owner.memoryRecords })).toEqual([]); // records owned by accountant are ignored for writer
  });

  it('exports only approved, non-protected, sync-enabled facts of that agent, marked for encrypted transport', () => {
    let agent = base('accountant');
    agent = { id: 'accountant', ...addAgentMemory(agent, { text: 'Shared vendor rule', provenance: 'user' })! };
    agent = { id: 'accountant', ...addAgentMemory(agent, { text: 'Protected bank detail', protected: true })! };
    agent = { id: 'accountant', ...addAgentMemory(agent, { text: 'No sync fact', sync: false })! };
    agent = { id: 'accountant', ...addAgentMemory(agent, { text: 'Pending fact', approved: false })! };
    const exported = exportMemoriesForSync(agent);
    expect(exported.agentId).toBe('accountant');
    expect(exported.encryptedChannelRequired).toBe(true);
    expect(exported.records.map((r) => r.text)).toEqual(['Shared vendor rule']);
    expect(exported.records.every((r) => r.agentId === 'accountant')).toBe(true);
  });

  it('merges synced facts for the same agent only and deduplicates them', () => {
    const agent = { id: 'accountant', ...addAgentMemory(base('accountant'), { text: 'Existing fact' })! };
    const merged = mergeSyncedMemories(agent, [
      { agentId: 'accountant', text: 'Synced fact', provenance: 'import' },
      { agentId: 'writer', text: 'Another agent secret' },
      { agentId: 'accountant', text: 'existing  FACT' },
    ]);
    expect(merged.memories).toEqual(['Existing fact', 'Synced fact']);
    expect(merged.memoryRecords!.every((r) => r.agentId === 'accountant')).toBe(true);
  });
});
