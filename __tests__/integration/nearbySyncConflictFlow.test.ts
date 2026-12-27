/**
 * F15: a faithful two-peer simulation of a nearby-sync conflict cycle. Two devices edit the same chat, project and
 * agent offline with skewed clocks, exchange snapshots through the real merge and tombstone rules, resolve the
 * conflicts through the real live stores, and exchange again. This proves the source rules converge and keep a
 * receipt. It does not replace a physical two-device test with the encrypted transport.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mergeAgents, mergeConversations, mergeProjects, validateSnapshot, type SyncSnapshot } from '../../src/services/nearbySync/merge';
import {
  applyTombstones, captureRemovals, combineTombstones, emptyTombstones, validateTombstones, type Tombstones,
} from '../../src/services/nearbySync/tombstones';
import {
  dismissStoreConflictRecorded, listItemConflicts, listStoreConflicts, resolveItemConflictRecorded,
  restoreStoreConflictRecorded, type ConflictChoice, type ConflictKind,
} from '../../src/services/nearbySync/conflicts';
import { listResolutionReceipts } from '../../src/services/nearbySync/conflictReceipts';
import { keepConflictCopy, listConflictCopies } from '../../src/services/nearbySync/conflictCopies';
import {
  combineResolutions, dropSuperseded, emptyResolutions, readResolutionLedger, validateResolutions, type ResolutionLedger,
} from '../../src/services/nearbySync/conflictResolutions';
import { useSyncConflictCount } from '../../src/screens/storage/syncConflictCount';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useAgentStore } from '../../src/stores/agentStore';
import type { Conversation, Project } from '../../src/types';
import type { Agent } from '../../src/stores/agentStore';

interface Peer {
  id: string;
  projects: Project[];
  conversations: Conversation[];
  agents: Agent[];
  deleted: Tombstones;
  resolved: ResolutionLedger;
}

const BASE = '2026-01-01T00:00:00.000Z';
const SKEW_A = '2026-03-01T10:00:00.000Z';
const SKEW_B = '2026-03-01T08:05:00.000Z';
const T_RESOLVE = Date.parse('2026-03-02T00:00:00.000Z');

const chat = (id: string, title: string, messages: string[], at = BASE, extra: Partial<Conversation> = {}): Conversation => ({
  id, title, modelId: 'qwen', createdAt: BASE, updatedAt: at,
  messages: messages.map((content, n) => ({ id: `${id}-m-${n}`, content, timestamp: 100 + n, role: 'user' })),
  ...extra,
});
const project = (id: string, name: string, description: string, at = BASE, extra: Partial<Project> = {}): Project => ({
  id, name, description, systemPrompt: 'Shared instructions', createdAt: BASE, updatedAt: at, ...extra,
});
const agent = (id: string, name: string, instructions: string, at = BASE): Agent => ({
  id, name, description: '', systemPrompt: instructions, createdAt: BASE, updatedAt: at,
});

function basePeer(id: string): Peer {
  return {
    id, deleted: emptyTombstones(), resolved: emptyResolutions(),
    projects: [project('project-1', 'Clients', 'Base description'), project('project-shared', 'Shared', 'Unchanged')],
    conversations: [
      chat('chat-1', 'Trip', ['base']),
      chat('chat-stable', 'Stable', ['hello']),
      chat('locked-1', 'Locked', ['sealed'], BASE, { pinVerifier: 'verifier', protectedBlob: 'atlasbackup:v1:sealed' }),
    ],
    agents: [agent('agent-1', 'Coder', 'Base instructions')],
  };
}

function snapshotOf(peer: Peer): SyncSnapshot {
  return {
    version: 1, sourceId: peer.id, projects: peer.projects, conversations: peer.conversations,
    agents: peer.agents, deleted: peer.deleted, resolved: peer.resolved,
  };
}

/** Mirrors NearbySyncService.applyOne: combine deletions, apply them, then merge both sides. */
function applySnapshot(peer: Peer, remote: SyncSnapshot): void {
  const incomingDeleted = validateTombstones(remote.deleted);
  const combined = combineTombstones(peer.deleted, incomingDeleted);
  const incomingResolved = validateResolutions(remote.resolved);
  const combinedResolved = combineResolutions(peer.resolved, incomingResolved);
  const projects = mergeProjects(
    applyTombstones(dropSuperseded(peer.projects, incomingResolved.projects), combined.projects),
    applyTombstones(remote.projects, combined.projects));
  const conversations = mergeConversations(
    applyTombstones(dropSuperseded(peer.conversations, incomingResolved.conversations), combined.conversations),
    applyTombstones(remote.conversations, combined.conversations));
  const agents = mergeAgents(
    applyTombstones(dropSuperseded(peer.agents, incomingResolved.agents), combined.agents),
    applyTombstones(remote.agents, combined.agents));
  peer.projects = projects.items;
  peer.conversations = conversations.items;
  peer.agents = agents.items;
  peer.deleted = combined;
  peer.resolved = combinedResolved;
}

/** One nearby exchange: initiator sends, responder applies and answers with its merged snapshot, initiator applies it. */
function syncPeers(initiator: Peer, responder: Peer): void {
  applySnapshot(responder, validateSnapshot(snapshotOf(initiator)));
  applySnapshot(initiator, validateSnapshot(snapshotOf(responder)));
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stable(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function peerShape(peer: Peer) {
  return {
    projects: peer.projects.map(stable).sort(),
    conversations: peer.conversations.map(stable).sort(),
    agents: peer.agents.map(stable).sort(),
    deleted: stable(peer.deleted),
    resolved: stable(peer.resolved),
  };
}

function loadPeerStores(peer: Peer): void {
  useChatStore.setState({ conversations: peer.conversations });
  useProjectStore.setState({ projects: peer.projects });
  useAgentStore.setState({ agents: peer.agents });
}

function readStores(peer: Peer): void {
  peer.conversations = useChatStore.getState().conversations;
  peer.projects = useProjectStore.getState().projects;
  peer.agents = useAgentStore.getState().agents;
}

/** Resolves one conflict on a peer through the live stores, then records removed fork ids as deletions (like the service). */
async function settleOnPeer(peer: Peer, kind: ConflictKind, forkId: string, choice: ConflictChoice, now: number) {
  loadPeerStores(peer);
  const before = { conversations: peer.conversations, projects: peer.projects, agents: peer.agents };
  const result = await resolveItemConflictRecorded(kind, forkId, { choice, now });
  expect(result.changed).toBe(true);
  readStores(peer);
  peer.resolved = combineResolutions(peer.resolved, await readResolutionLedger());
  if (kind === 'chat') {
    peer.deleted = captureRemovals(before.conversations, peer.conversations, { current: peer.deleted, kind: 'conversations', now });
  } else if (kind === 'project') {
    peer.deleted = captureRemovals(before.projects, peer.projects, { current: peer.deleted, kind: 'projects', now });
  } else {
    peer.deleted = captureRemovals(before.agents, peer.agents, { current: peer.deleted, kind: 'agents', now });
  }
  return result;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  useChatStore.setState({ conversations: [] });
  useProjectStore.setState({ projects: [] });
  useAgentStore.setState({ agents: [] });
  useSyncConflictCount.setState({ count: 0, loaded: false });
});

it('converges after offline edits, skewed clocks, resolution choices and a second exchange', async () => {
  const a = basePeer('phone-aaaa1111');
  const b = basePeer('phone-bbbb2222');
  // Offline edits on both phones. Phone A's clock is two hours ahead of phone B.
  a.projects = a.projects.map((p) => (p.id === 'project-1' ? project('project-1', 'Clients', 'Changed on phone A', SKEW_A) : p));
  b.projects = b.projects.map((p) => (p.id === 'project-1' ? project('project-1', 'Clients', 'Changed on phone B', SKEW_B) : p));
  a.conversations = a.conversations.map((c) => (c.id === 'chat-1' ? chat('chat-1', 'Trip', ['base', 'written on phone A'], SKEW_A) : c));
  b.conversations = b.conversations.map((c) => (c.id === 'chat-1' ? chat('chat-1', 'Trip', ['base', 'written on phone B'], SKEW_B) : c));
  a.agents = [agent('agent-1', 'Coder', 'Instructions from phone A', SKEW_A)];
  b.agents = [agent('agent-1', 'Coder', 'Instructions from phone B', SKEW_B)];

  syncPeers(a, b);
  expect(peerShape(a)).toEqual(peerShape(b));

  // Both sides of every conflict survive: the newer (skewed-ahead) edit keeps the original id, the other becomes a fork.
  const chatOriginal = a.conversations.find((c) => c.id === 'chat-1')!;
  const chatFork = a.conversations.find((c) => c.title === 'Trip (sync conflict)')!;
  expect(chatOriginal.messages.map((m) => m.content)).toEqual(['base', 'written on phone A']);
  expect(chatFork.messages.map((m) => m.content)).toEqual(['base', 'written on phone B']);
  expect(chatFork.id).toMatch(/^chat-1-peer-[0-9a-f]{12}$/);
  expect(b.conversations.find((c) => c.id === chatFork.id)).toBeTruthy();

  const projectOriginal = a.projects.find((p) => p.id === 'project-1')!;
  const projectFork = a.projects.find((p) => p.name === 'Clients (sync conflict)')!;
  expect(projectOriginal.description).toBe('Changed on phone A');
  expect(projectFork.description).toBe('Changed on phone B');
  expect(projectFork.id).toMatch(/^project-1-peer-[0-9a-f]{12}$/);
  expect(b.projects.find((p) => p.id === projectFork.id)).toBeTruthy();

  const agentOriginal = a.agents.find((x) => x.id === 'agent-1')!;
  const agentFork = a.agents.find((x) => x.name === 'Coder (sync conflict)')!;
  expect(agentOriginal.systemPrompt).toBe('Instructions from phone A');
  expect(agentFork.systemPrompt).toBe('Instructions from phone B');
  expect(agentFork.id).toMatch(/^agent-1-peer-[0-9a-f]{12}$/);
  expect(b.agents.find((x) => x.id === agentFork.id)).toBeTruthy();
  // Encrypted and unchanged items never become conflicts or duplicate.
  expect(a.conversations.filter((c) => c.title === 'Locked')).toHaveLength(1);
  expect(a.conversations.filter((c) => c.title === 'Stable')).toHaveLength(1);
  expect(a.projects.filter((p) => p.name === 'Shared')).toHaveLength(1);

  // The live stores show three conflicts, and the shared count follows them.
  loadPeerStores(a);
  expect(listItemConflicts().map((c) => c.kind).sort()).toEqual(['agent', 'chat', 'project']);
  expect(await useSyncConflictCount.getState().refresh()).toBe(3);

  // Resolve on phone A: keep the original chat, use the project copy, keep both agents.
  const chatResult = await settleOnPeer(a, 'chat', chatFork.id, 'original', T_RESOLVE);
  const projectResult = await settleOnPeer(a, 'project', projectFork.id, 'fork', T_RESOLVE);
  const agentResult = await settleOnPeer(a, 'agent', agentFork.id, 'both', T_RESOLVE);
  expect(chatResult.receipt?.summary).toBe('Kept the original "Trip".');
  expect(projectResult.receipt?.summary).toBe('Used the other device\'s copy of "Clients".');
  expect(agentResult.receipt?.summary).toBe('Kept both versions of "Coder".');
  loadPeerStores(a);
  expect(listItemConflicts()).toEqual([]);
  expect(await useSyncConflictCount.getState().refresh()).toBe(0);
  const receipts = await listResolutionReceipts();
  expect(receipts).toHaveLength(3);
  expect(receipts.map((r) => r.choice).sort()).toEqual(['both', 'fork', 'original']);

  // Reconnect: phone B gets the resolved state and both phones converge to the chosen revisions.
  syncPeers(a, b);
  expect(peerShape(a)).toEqual(peerShape(b));
  const conflictNames = (peer: Peer) => [...peer.projects, ...peer.agents, ...peer.conversations]
    .map((item) => ('name' in item ? item.name : item.title) ?? '')
    .filter((name) => / \(sync conflict\)$/.test(name));
  expect(conflictNames(a)).toEqual([]);
  expect(a.conversations.some((c) => c.id.includes('-peer-'))).toBe(false);
  expect(a.conversations.find((c) => c.id === 'chat-1')!.messages.map((m) => m.content)).toEqual(['base', 'written on phone A']);
  expect(a.conversations.filter((c) => c.title === 'Trip')).toHaveLength(1);
  expect(a.projects.filter((p) => p.id.startsWith('project-1'))).toEqual([
    expect.objectContaining({ id: 'project-1', name: 'Clients', description: 'Changed on phone B', updatedAt: new Date(T_RESOLVE).toISOString() }),
  ]);
  expect(a.agents.map((x) => x.name).sort()).toEqual(['Coder', 'Coder (copy)']);
  expect(a.agents.find((x) => x.id === 'agent-1')!.systemPrompt).toBe('Instructions from phone A');
  expect(a.agents.find((x) => x.name === 'Coder (copy)')!.systemPrompt).toBe('Instructions from phone B');
  expect(a.agents.find((x) => x.name === 'Coder (copy)')!.id).not.toContain('-peer-');

  // A second exchange changes nothing.
  const settled = peerShape(a);
  syncPeers(a, b);
  expect(peerShape(a)).toEqual(settled);
  expect(peerShape(b)).toEqual(settled);
  loadPeerStores(b);
  expect(listItemConflicts()).toEqual([]);
  expect(await useSyncConflictCount.getState().refresh()).toBe(0);
});

it('converges delete-vs-edit into one edited-after-deletion copy on both peers', async () => {
  const a = basePeer('phone-aaaa1111');
  const b = basePeer('phone-bbbb2222');
  a.projects = []; a.agents = []; b.projects = []; b.agents = [];
  const original = chat('chat-2', 'Lease notes', ['original']);
  a.conversations = [original];
  b.conversations = [original];
  const deletedAt = Date.parse('2026-03-05T12:00:00.000Z');
  // Phone B deletes the chat offline.
  b.deleted = captureRemovals(b.conversations, [], { current: b.deleted, kind: 'conversations', now: deletedAt });
  b.conversations = [];
  // Phone A edits the same chat later. The edit must not be lost or silently deleted.
  const editedAt = new Date(deletedAt + 3_600_000).toISOString();
  a.conversations = [chat('chat-2', 'Lease notes', ['original', 'edited after delete'], editedAt)];

  syncPeers(a, b);
  expect(peerShape(a)).toEqual(peerShape(b));
  for (const peer of [a, b]) {
    expect(peer.conversations).toHaveLength(1);
    const saved = peer.conversations[0];
    expect(saved.id).toMatch(/^chat-2-saved-[0-9a-f]{12}$/);
    expect(saved.title).toBe('Lease notes (edited after deletion)');
    expect(saved.messages.map((m) => m.content)).toEqual(['original', 'edited after delete']);
    expect(peer.deleted.conversations['chat-2']).toBe(deletedAt);
  }
  // Syncing again keeps exactly one saved copy.
  syncPeers(a, b);
  expect(a.conversations).toHaveLength(1);
  expect(b.conversations).toHaveLength(1);
});

it('collapses the same new project made on both phones into one copy on each', async () => {
  const a = basePeer('phone-aaaa1111');
  const b = basePeer('phone-bbbb2222');
  a.projects = [...a.projects, project('dup-a', 'Duplicate', 'Same folder')];
  b.projects = [...b.projects, project('dup-b', 'Duplicate', 'Same folder')];

  syncPeers(a, b);
  for (const peer of [a, b]) {
    expect(peer.projects.filter((p) => p.name === 'Duplicate')).toHaveLength(1);
    expect(peer.projects.some((p) => p.name.endsWith(' (sync conflict)'))).toBe(false);
  }
  const counts = [a.projects.length, b.projects.length];
  syncPeers(a, b);
  expect([a.projects.length, b.projects.length]).toEqual(counts);
});

it('keeps, restores and dismisses whole-store backups with receipts', async () => {
  const t0 = Date.now();
  const mine = JSON.stringify({ state: { entries: ['mine'] } });
  const theirs = JSON.stringify({ state: { entries: ['theirs'] } });
  await keepConflictCopy('atlas-journal', mine, t0 - 2000);
  await AsyncStorage.setItem('atlas-journal', theirs);
  await keepConflictCopy('atlas-trips', JSON.stringify({ state: { trips: ['mine'] } }), t0 - 1000);
  await AsyncStorage.setItem('atlas-trips', JSON.stringify({ state: { trips: ['theirs'] } }));
  const listed = await listStoreConflicts();
  expect(listed.map((c) => c.name).sort()).toEqual(['Journal', 'Trips']);

  const journal = listed.find((c) => c.key === 'atlas-journal')!;
  const restored = await restoreStoreConflictRecorded(journal.id);
  expect(restored.changed).toBe(true);
  expect(restored.receipt?.summary).toBe('Put back the earlier version of Journal.');
  expect(JSON.parse((await AsyncStorage.getItem('atlas-journal'))!).state.entries).toEqual(['mine']);
  expect((await listConflictCopies()).some((c) => c.key === 'atlas-journal' && c.value === theirs)).toBe(true);

  const trips = (await listStoreConflicts()).find((c) => c.key === 'atlas-trips')!;
  const dismissed = await dismissStoreConflictRecorded(trips.id);
  expect(dismissed.changed).toBe(true);
  expect(dismissed.receipt?.summary).toBe('Dismissed the replaced copy of Trips.');
  expect((await listStoreConflicts()).some((c) => c.key === 'atlas-trips')).toBe(false);
  const receipts = await listResolutionReceipts();
  expect(receipts.map((r) => r.choice)).toEqual(expect.arrayContaining(['restore', 'dismiss']));
});
