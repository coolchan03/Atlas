import { mergeConversations, mergeProjects } from '../../../src/services/nearbySync/merge';
import { validateTombstones } from '../../../src/services/nearbySync/tombstones';
import type { Conversation, Project } from '../../../src/types';

const chat = (text: string, updatedAt: string): Conversation => ({
  id: 'c1', title: 'Quarterly close', modelId: 'm', createdAt: '2026-01-01T00:00:00.000Z', updatedAt,
  messages: [{ id: 'm1', role: 'user', content: text, timestamp: 1 }],
});
const project = (systemPrompt: string, updatedAt: string): Project => ({
  id: 'p1', name: 'Books', description: '', systemPrompt, createdAt: '2026-01-01T00:00:00.000Z', updatedAt,
});

/** One exchange as nearbySync runs it: B merges A's copy, then A merges what B sends back. */
function exchange<T>(merge: (l: T[], r: T[], o: any) => { items: T[] }, a: T[], b: T[], at: number) {
  const nextB = merge(b, a, { origin: { localDevice: 'B', remoteDevice: 'A', at } }).items;
  const nextA = merge(a, nextB, { origin: { localDevice: 'A', remoteDevice: 'B', at: at + 5 } }).items;
  return [nextA, nextB];
}

describe.each([
  ['chats', mergeConversations as any, chat('from A', '2026-02-01T00:00:00.000Z'), chat('from B', '2026-02-02T00:00:00.000Z')],
  ['projects', mergeProjects as any, project('from A', '2026-02-01T00:00:00.000Z'), project('from B', '2026-02-02T00:00:00.000Z')],
])('two devices that both edited the same %s', (_kind, merge, mine, theirs) => {
  it('keep one conflict copy however many times they sync', () => {
    let a: any[] = [mine];
    let b: any[] = [theirs];
    for (let round = 0; round < 4; round++) [a, b] = exchange(merge, a, b, 1000 + round * 100);
    expect(a).toHaveLength(2);
    expect(b).toHaveLength(2);
    expect(a.map((x) => x.id).sort()).toEqual(b.map((x) => x.id).sort());
  });
});

describe('a device with a fast clock', () => {
  it('does not stop sync because its deletion times are in the future', () => {
    const future = Date.now() + 3 * 86_400_000;
    const ledger = validateTombstones({ projects: {}, conversations: { c9: future }, agents: {} });
    expect(ledger.conversations.c9).toBeLessThanOrEqual(Date.now());
  });
});
