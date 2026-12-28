/**
 * Pure helpers for the Memory and knowledge screen: one search over what is remembered, each result naming where it
 * came from, and the plain rules on which chats can use it (the same rules memoryPrompt.privateMemoryScope applies).
 */
export type MemorySource = 'about-you' | 'agent' | 'pin';

export interface MemoryEntry { key: string; text: string; source: MemorySource; from: string; index?: number; agentId?: string; conversationId?: string | null }

/** Why this item is or is not sent to the model. Plain words shown beside the fact. */
export function memoryUseReason(input: {
  source: MemorySource;
  mode?: 'all' | 'relevant' | 'off';
  rule?: 'always' | 'relevant' | 'paused';
}): { included: boolean; reason: string } {
  if (input.source !== 'about-you') return { included: true, reason: 'Used by its own chat scope: agent memories or pinned replies.' };
  if (input.rule === 'paused') return { included: false, reason: 'Excluded: paused, so it is not sent to the model.' };
  if (input.mode === 'off') return { included: false, reason: 'Excluded: memory use is turned off.' };
  if (input.rule === 'always') return { included: true, reason: 'Included in every chat that can use memory, within the budget.' };
  if (input.rule === 'relevant' || input.mode === 'relevant') return { included: true, reason: 'Included only when the request matches its words.' };
  return { included: true, reason: 'Included within the memory budget.' };
}

export function memoryEntries({ memories, agents, pins }: {
  memories: string[];
  agents: Array<{ id: string; name: string; memories?: string[] }>;
  pins: Array<{ id: string; text: string; conversationId: string | null; conversationTitle: string }>;
}): MemoryEntry[] {
  return [
    ...memories.map((text, index): MemoryEntry => ({ key: `me-${index}`, text, source: 'about-you', from: 'You asked to remember this', index })),
    ...agents.flatMap((a) => (a.memories ?? []).map((text, i): MemoryEntry => ({ key: `agent-${a.id}-${i}`, text, source: 'agent', from: `Remembered by ${a.name}`, agentId: a.id }))),
    ...pins.map((p): MemoryEntry => ({ key: `pin-${p.id}`, text: p.text, source: 'pin', from: `Pinned from ${p.conversationTitle || 'a chat'}`, conversationId: p.conversationId })),
  ];
}

export function searchMemory(entries: MemoryEntry[], query: string): MemoryEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((e) => words.every((w) => `${e.text} ${e.from}`.toLowerCase().includes(w)));
}

/** What a chat of each kind can read, in the words the screen shows. */
export const ACCESS_RULES: Array<{ id: string; title: string; text: string }> = [
  { id: 'regular', title: 'Regular chats', text: 'Can use what you asked to remember, the chosen agent\'s own memories, and your pins, picking the parts that fit the question.' },
  { id: 'project', title: 'Project chats', text: 'Also read their own project\'s knowledge, and only that project\'s. A locked project keeps its chats away from personal memory.' },
  { id: 'private', title: 'Private chats', text: 'Can\'t read or add to any of this. Nothing said in a private chat is remembered.' },
];

/** Locked projects are listed without their contents. */
export const projectKnowledgeRows = (projects: Array<{ id: string; name: string; pinVerifier?: unknown; protectedBlob?: unknown; githubFolder?: boolean }>) =>
  projects.filter((p) => !p.githubFolder).map((p) => ({ id: p.id, name: p.name, locked: !!(p.pinVerifier || p.protectedBlob) }));
