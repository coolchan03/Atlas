/**
 * Groups completed tool calls and their results into one "Work details" item (S2-03). A group stays open while its
 * work is still running at the end of the list; once a final reply follows, the whole block folds into one line.
 */
import type { Message } from '../../types';
import type { ChatMessageItem } from './types';

export interface WorkGroupItem {
  id: string;
  kind: 'work-group';
  messages: Message[];
  /** Tool results when any exist, otherwise the number of tool calls. */
  stepCount: number;
  toolNames: string[];
}

type ChatItem = Message | ChatMessageItem;

export function isWorkMessage(message: ChatItem): message is Message {
  if (message.role === 'tool') return true;
  if (message.role !== 'assistant') return false;
  const full = message as Partial<Message>;
  return !full.isSystemInfo && Array.isArray(full.toolCalls) && full.toolCalls.length > 0;
}

export function isWorkGroupItem(item: unknown): item is WorkGroupItem {
  return !!item && typeof item === 'object' && (item as { kind?: unknown }).kind === 'work-group';
}

function summarize(messages: Message[]): { stepCount: number; toolNames: string[] } {
  const names = new Set<string>();
  let results = 0;
  let calls = 0;
  for (const message of messages) {
    if (message.role === 'tool') {
      results += 1;
      if (message.toolName) names.add(message.toolName);
    }
    for (const call of message.toolCalls ?? []) {
      calls += 1;
      if (call.name) names.add(call.name);
    }
  }
  return { stepCount: Math.max(results, calls), toolNames: [...names] };
}

export function makeWorkGroup(messages: Message[]): WorkGroupItem {
  const first = messages[0];
  const last = messages[messages.length - 1];
  const summary = summarize(messages);
  return {
    id: `work-group-${first.id}-${last.id}`,
    kind: 'work-group',
    messages,
    ...summary,
  };
}

function isPendingItem(message: ChatItem): boolean {
  return !!(message as Message).isStreaming || !!(message as Message).isThinking || message.id === 'streaming' || message.id === 'thinking';
}

/**
 * Completed work blocks become one WorkGroupItem. A block at the end of the list, or one followed by a streaming or
 * thinking placeholder, stays as normal messages so live work is never hidden.
 */
export function groupWorkMessages(messages: ChatItem[]): Array<ChatItem | WorkGroupItem> {
  const out: Array<ChatItem | WorkGroupItem> = [];
  let block: ChatItem[] = [];
  const flush = (followedByFinal: boolean) => {
    if (!block.length) return;
    if (followedByFinal && block.every((message) => !isPendingItem(message))) out.push(makeWorkGroup(block as Message[]));
    else out.push(...block);
    block = [];
  };
  for (const message of messages) {
    if (isWorkMessage(message)) {
      block.push(message);
      continue;
    }
    flush(!isPendingItem(message));
    out.push(message);
  }
  flush(false);
  return out;
}

/** Label for the collapsed line, for example "Work details · 3 steps". */
export function workDetailsLabel(stepCount: number): string {
  if (stepCount <= 0) return 'Work details';
  return `Work details · ${stepCount} ${stepCount === 1 ? 'step' : 'steps'}`;
}
