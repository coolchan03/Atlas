/**
 * Groups consecutive messages from the same sender so the sender name and time show once per group,
 * and the gap between messages inside a group is smaller than the gap between groups. Pure.
 */
export interface MessageGroupFlags {
  groupStart: boolean;
  groupEnd: boolean;
}

/** True for an ordinary user or assistant message that can share a group with the next one. */
export function isPlainChatItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as { kind?: unknown; role?: unknown; isSystemInfo?: unknown; toolCalls?: unknown };
  if (candidate.kind === 'work-group') return false;
  if (candidate.isSystemInfo) return false;
  if (candidate.role === 'user') return true;
  if (candidate.role !== 'assistant') return false;
  return !(Array.isArray(candidate.toolCalls) && candidate.toolCalls.length > 0);
}

/**
 * One flag pair per list item. Items are in one group when they are plain messages with the same role
 * next to each other. Tool rows, system notes and work groups break a group.
 */
export function messageGroupFlags(items: readonly unknown[]): MessageGroupFlags[] {
  const plain = items.map(isPlainChatItem);
  const roleOf = (index: number): unknown => (plain[index] ? (items[index] as { role?: unknown }).role : null);
  return items.map((_, index) => {
    if (!plain[index]) return { groupStart: true, groupEnd: true };
    const previous = index > 0 && plain[index - 1] && roleOf(index - 1) === roleOf(index);
    const next = index + 1 < items.length && plain[index + 1] && roleOf(index + 1) === roleOf(index);
    return { groupStart: !previous, groupEnd: !next };
  });
}

/** The short sender label for one group. */
export function senderLabelFor(role: string | undefined, assistantName?: string | null): string {
  if (role === 'user') return 'You';
  return (assistantName || '').trim() || 'Shelly';
}
