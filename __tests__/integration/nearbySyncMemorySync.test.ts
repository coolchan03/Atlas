/**
 * Agent memory through the real offline-sync snapshot and apply path (audit AG14). Only approved,
 * non-protected, sync-opted-in facts of an agent move to the other phone. Agent records in the snapshot
 * carry no memory, local memory survives when the other phone's agent settings win, and a fact for
 * another or unknown agent never attaches.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { addAgentMemory, memoryRecordsFor, type AgentMemoryFields, type NewMemoryInput } from '../../src/agents/agentMemory';
import type { Agent } from '../../src/stores/agentStore';

jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/docs',
  exists: jest.fn(async () => false),
  mkdir: jest.fn(async () => undefined),
  stat: jest.fn(async () => ({ size: 0 })),
  read: jest.fn(async () => ''),
  writeFile: jest.fn(async () => undefined),
  appendFile: jest.fn(async () => undefined),
  moveFile: jest.fn(async () => undefined),
  unlink: jest.fn(async () => undefined),
}));

function agentWith(id: string, facts: NewMemoryInput[], updatedAt: string): Agent {
  let fields: AgentMemoryFields = { id, memories: [], memoryRecords: [] };
  facts.forEach((fact, index) => {
    const patch = addAgentMemory(fields, fact, 1000 + index);
    if (!patch) throw new Error(`test fact rejected: ${fact.text}`);
    fields = { id, ...patch };
  });
  return {
    name: id, description: '', systemPrompt: `prompt for ${id}`,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt, ...fields,
  };
}

async function syncService() {
  jest.resetModules();
  const agentStore = require('../../src/stores/agentStore') as typeof import('../../src/stores/agentStore');
  const nearby = require('../../src/services/nearbySync') as typeof import('../../src/services/nearbySync');
  const service = nearby.nearbySync as any;
  await service.hydrated();
  return { agentStore, service };
}

it('moves only opted-in facts for the same agent through snapshot and apply', async () => {
  await AsyncStorage.clear();
  const { agentStore, service } = await syncService();
  const now = Date.now();

  const accountantA = agentWith('accountant', [
    { text: 'Shared vendor rule', provenance: 'user', source: 'chat' },
    { text: 'Protected client secret', protected: true },
    { text: 'Not opted in fact', sync: false },
    { text: 'Pending approval fact', approved: false },
    { text: 'Expired fact', retentionDays: 1 },
  ], '2026-12-03T00:00:00.000Z');
  const writerA = agentWith('writer', [{ text: 'Writer shared fact' }], '2026-12-03T00:00:00.000Z');
  agentStore.useAgentStore.setState({ agents: [accountantA, writerA] });
  service.deviceId = 'phone-a-device';

  const snapshot = await service.snapshot();
  expect(snapshot.agentMemory.accountant.records.map((r: { text: string }) => r.text)).toEqual(['Shared vendor rule']);
  expect(snapshot.agentMemory.writer.records.map((r: { text: string }) => r.text)).toEqual(['Writer shared fact']);
  for (const agent of snapshot.agents) {
    expect(agent).not.toHaveProperty('memories');
    expect(agent).not.toHaveProperty('memoryRecords');
  }
  const sent = JSON.stringify(snapshot);
  expect(sent).not.toContain('Protected client secret');
  expect(sent).not.toContain('Not opted in fact');
  expect(sent).not.toContain('Pending approval fact');
  expect(sent).not.toContain('Expired fact');

  // Phone B has its own memory. Its agent settings are older, so the other phone's agent settings win.
  const accountantB = agentWith('accountant', [
    { text: 'Existing shared fact', provenance: 'user' },
    { text: 'Local protected rule', protected: true },
  ], '2026-12-01T00:00:00.000Z');
  const writerB = agentWith('writer', [], '2026-12-01T00:00:00.000Z');
  agentStore.useAgentStore.setState({ agents: [accountantB, writerB] });
  service.deviceId = 'phone-b-device';

  const wire = JSON.parse(sent);
  wire.agentMemory.accountant.records.push({
    id: 'sneaky', agentId: 'accountant', text: 'Flagged fact',
    protected: true, sync: false, approved: false, retentionDays: 1, createdAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(),
  });
  wire.agentMemory.writer.records.push({ id: 'cross', agentId: 'accountant', text: 'Cross-agent fact' });
  wire.agentMemory.ghost = { version: 1, agentId: 'ghost', records: [{ id: 'g1', agentId: 'ghost', text: 'Ghost fact' }] };
  await service.applyOne(JSON.stringify(wire), 'phone-a-device');

  const agents = agentStore.useAgentStore.getState().agents;
  expect(agents.some((agent: Agent) => agent.id === 'ghost')).toBe(false);
  const accountant = agents.find((agent: Agent) => agent.id === 'accountant')!;
  expect(memoryRecordsFor(accountant).map((r) => r.text)).toEqual([
    'Existing shared fact', 'Local protected rule', 'Shared vendor rule', 'Flagged fact',
  ]);
  expect(memoryRecordsFor(accountant).find((r) => r.text === 'Local protected rule')?.protected).toBe(true);
  const flagged = memoryRecordsFor(accountant).find((r) => r.text === 'Flagged fact')!;
  expect(flagged).toMatchObject({ agentId: 'accountant', approved: true, sync: true });
  expect(flagged.protected).toBeUndefined();
  expect(flagged.retentionDays).toBeUndefined();
  expect(memoryRecordsFor(accountant).map((r) => r.text)).not.toContain('Protected client secret');

  const writer = agents.find((agent: Agent) => agent.id === 'writer')!;
  expect(memoryRecordsFor(writer).map((r) => r.text)).toEqual(['Writer shared fact']);
  expect(memoryRecordsFor(writer).map((r) => r.text)).not.toContain('Cross-agent fact');
});
