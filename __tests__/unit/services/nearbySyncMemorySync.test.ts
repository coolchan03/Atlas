/**
 * Agent memory in offline sync (audit AG14). Only approved, unused, sync-enabled, non-protected facts of an
 * agent travel, only merge into that same agent on the other phone, and cannot bring protection, approval or
 * retention flags with them. Malformed payloads and oversized lists are dropped.
 */
import {
  localAgentMemorySync, mergeAgentMemorySync, parseAgentMemorySync, stripAgentMemories,
  MAX_SYNC_MEMORY_AGENTS, MAX_SYNC_MEMORY_RECORDS, MAX_SYNC_MEMORY_RECORDS_PER_AGENT, MAX_SYNC_MEMORY_TEXT,
} from '../../../src/services/nearbySync/memorySync';
import {
  addAgentMemory, memoryRecordsFor, type AgentMemoryFields, type AgentMemoryRecord, type NewMemoryInput,
} from '../../../src/agents/agentMemory';

const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number): string => new Date(ms).toISOString();

function agentWith(id: string, facts: NewMemoryInput[] = [], start = 1000): AgentMemoryFields {
  let agent: AgentMemoryFields = { id, memories: [], memoryRecords: [] };
  facts.forEach((fact, index) => {
    const patch = addAgentMemory(agent, fact, start + index);
    if (!patch) throw new Error(`test fact rejected: ${fact.text}`);
    agent = { id, ...patch };
  });
  return agent;
}

const rawRecord = (agentId: string, index: number, over: Partial<AgentMemoryRecord> = {}): AgentMemoryRecord => ({
  id: `${agentId}-r${index}`, agentId, text: `Fact ${index}`, provenance: 'user',
  createdAt: at(1000), updatedAt: at(1000), approved: true, sync: true, ...over,
});

describe('agent memory sync export (AG14)', () => {
  it('exports only approved, non-protected, sync-enabled, unexpired facts and no local-only flags', () => {
    const now = 10 * DAY;
    const accountant = agentWith('accountant', [
      { text: 'Shared vendor rule', provenance: 'user', source: 'chat' },
      { text: 'Protected bank detail', protected: true },
      { text: 'No sync fact', sync: false },
      { text: 'Pending fact', approved: false },
    ], now - 5000);
    const writer = agentWith('writer', [
      { text: 'Short lived fact', retentionDays: 1 },
      { text: 'Kept fact' },
    ], 1000);
    const map = localAgentMemorySync([accountant, writer], now);
    expect(Object.keys(map)).toEqual(['accountant', 'writer']);
    expect(map.accountant.records.map((r) => r.text)).toEqual(['Shared vendor rule']);
    expect(map.writer.records.map((r) => r.text)).toEqual(['Kept fact']);
    expect(map.accountant).toMatchObject({ version: 1, agentId: 'accountant', encryptedChannelRequired: true });
    const record = map.accountant.records[0];
    expect(Object.keys(record).sort()).toEqual(['agentId', 'createdAt', 'id', 'provenance', 'source', 'text', 'updatedAt']);
    expect(record).toMatchObject({ agentId: 'accountant', text: 'Shared vendor rule', provenance: 'user', source: 'chat' });
    // Plain legacy facts and invalid ids never leave the phone.
    expect(localAgentMemorySync([{ id: 'old', memories: ['Plain old fact'] }])).toEqual({});
    expect(localAgentMemorySync([{ id: '../bad', memories: ['x'] }])).toEqual({});
    expect(localAgentMemorySync([agentWith('empty')])).toEqual({});
  });

  it('caps the number of agents, records per agent and total records, and bounds text length', () => {
    const now = 10 * DAY;
    const big: AgentMemoryFields = {
      id: 'big', memories: [],
      memoryRecords: Array.from({ length: MAX_SYNC_MEMORY_RECORDS_PER_AGENT + 20 }, (_, i) => rawRecord('big', i)),
    };
    expect(localAgentMemorySync([big], now).big.records).toHaveLength(MAX_SYNC_MEMORY_RECORDS_PER_AGENT);
    const twelve = Array.from({ length: 12 }, (_agent, a) => ({
      id: `agent-${a}`, memories: [],
      memoryRecords: Array.from({ length: MAX_SYNC_MEMORY_RECORDS_PER_AGENT }, (_slot, i) => rawRecord(`agent-${a}`, i)),
    }));
    const total = localAgentMemorySync(twelve, now);
    expect(Object.keys(total)).toHaveLength(MAX_SYNC_MEMORY_RECORDS / MAX_SYNC_MEMORY_RECORDS_PER_AGENT);
    expect(Object.values(total).reduce((sum, entry) => sum + entry.records.length, 0)).toBe(MAX_SYNC_MEMORY_RECORDS);
    const many = Array.from({ length: MAX_SYNC_MEMORY_AGENTS + 5 }, (_, a) => ({
      id: `small-${a}`, memories: [], memoryRecords: [rawRecord(`small-${a}`, 0)],
    }));
    expect(Object.keys(localAgentMemorySync(many, now))).toHaveLength(MAX_SYNC_MEMORY_AGENTS);
    const longText = 'x'.repeat(MAX_SYNC_MEMORY_TEXT + 100);
    const long = localAgentMemorySync([{ id: 'long', memories: [], memoryRecords: [rawRecord('long', 0, { text: longText })] }], now);
    expect(long.long.records[0].text).toHaveLength(MAX_SYNC_MEMORY_TEXT);
  });
});

describe('agent memory sync parse (AG14)', () => {
  it('round-trips a valid export and rejects non-objects', () => {
    const now = 10 * DAY;
    const exported = localAgentMemorySync([agentWith('accountant', [{ text: 'Shared vendor rule' }], now - 1000)], now);
    expect(parseAgentMemorySync(JSON.parse(JSON.stringify(exported)), now)).toEqual(exported);
    expect(parseAgentMemorySync(null)).toEqual({});
    expect(parseAgentMemorySync([])).toEqual({});
    expect(parseAgentMemorySync('nope')).toEqual({});
    expect(parseAgentMemorySync({ accountant: null })).toEqual({});
  });

  it('keeps only owned records and exported fields, repairs defaults and drops malformed entries', () => {
    const now = 10 * DAY;
    const messy = parseAgentMemorySync({
      accountant: {
        version: 1, agentId: 'accountant', exportedAt: 'not a date',
        records: [
          { id: 'r1', agentId: 'accountant', text: '  Keep   this  ', provenance: 'bogus', source: 9, createdAt: 'bad', protected: true, approved: false, sync: false, retentionDays: 2 },
          { id: 'r2', agentId: 'writer', text: 'Belongs to writer' },
          { id: 'r3', agentId: 'accountant', text: '   ' },
          { id: 'r4', agentId: 'accountant', text: 7 },
          null, 'bad',
          { text: 'y'.repeat(MAX_SYNC_MEMORY_TEXT + 50), provenance: 'tool' },
        ],
      },
      writer: { version: 2, agentId: 'writer', records: [{ text: 'wrong version' }] },
      'other-agent': { version: 1, agentId: 'different', records: [{ text: 'key mismatch' }] },
      bad: { version: 1, agentId: 'bad', records: 'not a list' },
      '../evil': { version: 1, agentId: '../evil', records: [{ text: 'bad key' }] },
    }, now);
    expect(Object.keys(messy)).toEqual(['accountant']);
    expect(messy.accountant.exportedAt).toBe(at(now));
    expect(messy.accountant.records).toHaveLength(2);
    const cleaned = messy.accountant.records[0];
    expect(cleaned).toMatchObject({ id: 'r1', agentId: 'accountant', text: 'Keep this', provenance: 'import', createdAt: at(now), updatedAt: at(now) });
    for (const field of ['protected', 'approved', 'sync', 'retentionDays', 'source']) expect(cleaned).not.toHaveProperty(field);
    expect(messy.accountant.records[1]).toMatchObject({ id: '', agentId: 'accountant', provenance: 'tool' });
    expect(messy.accountant.records[1].text).toHaveLength(MAX_SYNC_MEMORY_TEXT);
  });

  it('caps agents and records on incoming data too', () => {
    const wireRecord = (agentId: string, index: number) => ({ id: `${agentId}-${index}`, agentId, text: `Fact ${index}` });
    const one = parseAgentMemorySync({ big: { version: 1, agentId: 'big', records: Array.from({ length: MAX_SYNC_MEMORY_RECORDS_PER_AGENT + 10 }, (_, i) => wireRecord('big', i)) } });
    expect(one.big.records).toHaveLength(MAX_SYNC_MEMORY_RECORDS_PER_AGENT);
    const manyAgents = Object.fromEntries(Array.from({ length: MAX_SYNC_MEMORY_AGENTS + 5 }, (_, a) => [
      `agent-${a}`, { version: 1, agentId: `agent-${a}`, records: [wireRecord(`agent-${a}`, 0)] },
    ]));
    expect(Object.keys(parseAgentMemorySync(manyAgents))).toHaveLength(MAX_SYNC_MEMORY_AGENTS);
    const manyRecords = Object.fromEntries(Array.from({ length: 12 }, (_agent, a) => [
      `agent-${a}`, { version: 1, agentId: `agent-${a}`, records: Array.from({ length: MAX_SYNC_MEMORY_RECORDS_PER_AGENT }, (_slot, i) => wireRecord(`agent-${a}`, i)) },
    ]));
    const total = Object.values(parseAgentMemorySync(manyRecords)).reduce((sum, entry) => sum + entry.records.length, 0);
    expect(total).toBe(MAX_SYNC_MEMORY_RECORDS);
  });
});

describe('agent memory sync merge (AG14)', () => {
  it('merges only into the owning agent, never overwrites local or protected facts, and cannot bring protection', () => {
    const now = 10 * DAY;
    const accountant = agentWith('accountant', [
      { text: 'Local protected rule', protected: true },
      { text: 'Existing shared fact' },
    ], now - 5000);
    const writer = agentWith('writer', [{ text: 'Writer own fact' }], now - 5000);
    const incoming = {
      accountant: {
        version: 1, agentId: 'accountant', exportedAt: at(now),
        records: [
          { id: 'new-1', agentId: 'accountant', text: 'Synced fact', provenance: 'lesson', source: 'sync', createdAt: at(now - 1000), updatedAt: at(now - 1000), protected: true, approved: false, sync: false, retentionDays: 1 },
          { id: 'new-2', agentId: 'accountant', text: 'existing  SHARED fact' },
          { id: 'new-3', agentId: 'accountant', text: 'local protected rule' },
        ],
      },
      ghost: { version: 1, agentId: 'ghost', records: [{ text: 'Ghost fact' }] },
      writer: { version: 1, agentId: 'writer', records: [{ id: 'bad', agentId: 'accountant', text: 'Wrong owner record' }] },
    };
    const result = mergeAgentMemorySync([accountant, writer], incoming, now);
    expect(result.changedAgents).toEqual(['accountant']);
    expect(result.mergedRecords).toBe(1);
    expect(result.agents[1]).toBe(writer);
    expect(result.agents).toHaveLength(2);
    const records = memoryRecordsFor(result.agents[0]);
    expect(records.map((r) => r.text)).toEqual(['Local protected rule', 'Existing shared fact', 'Synced fact']);
    const synced = records.find((r) => r.text === 'Synced fact')!;
    expect(synced).toMatchObject({ agentId: 'accountant', provenance: 'lesson', approved: true, sync: true });
    expect(synced.protected).toBeUndefined();
    expect(synced.retentionDays).toBeUndefined();
    expect(records.find((r) => r.text === 'Local protected rule')?.protected).toBe(true);
    expect(memoryRecordsFor(accountant)).toHaveLength(2);
    // A second sync with the same payload adds nothing and returns the same agent objects.
    const again = mergeAgentMemorySync(result.agents, incoming, now);
    expect(again.changedAgents).toEqual([]);
    expect(again.mergedRecords).toBe(0);
    expect(again.agents[0]).toBe(result.agents[0]);
    expect(mergeAgentMemorySync([accountant], { ghost: incoming.ghost }, now).agents[0]).toBe(accountant);
  });

  it('replaces a colliding record id and deduplicates facts from one payload', () => {
    const now = 10 * DAY;
    const accountant = agentWith('accountant', [{ text: 'Existing fact' }], now - 5000);
    const existingId = memoryRecordsFor(accountant)[0].id;
    const incoming = {
      accountant: { version: 1, agentId: 'accountant', records: [
        { id: existingId, agentId: 'accountant', text: 'New fact with the same id' },
        { id: 'dup', agentId: 'accountant', text: 'New fact with the same id' },
      ] },
    };
    const result = mergeAgentMemorySync([accountant], incoming, now);
    expect(result.mergedRecords).toBe(1);
    const records = memoryRecordsFor(result.agents[0]);
    expect(records.map((r) => r.text)).toEqual(['Existing fact', 'New fact with the same id']);
    expect(records[1].id).not.toBe(existingId);
  });
});

describe('agent records sent to the other phone (AG14)', () => {
  it('strip memory fields without changing the local agent objects', () => {
    const withMemory = { id: 'a', name: 'A', memories: ['Local only'], memoryRecords: [rawRecord('a', 0)] };
    const plain = { id: 'b', name: 'B' };
    const stripped = stripAgentMemories<{ id: string; name: string; memories?: string[]; memoryRecords?: AgentMemoryRecord[] }>([withMemory, plain]);
    expect(stripped[0]).toEqual({ id: 'a', name: 'A' });
    expect(stripped[1]).toBe(plain);
    expect(withMemory.memories).toEqual(['Local only']);
    expect(withMemory.memoryRecords).toHaveLength(1);
  });
});
