/** S2-03: completed tool calls and results fold into one Work details group; live work stays visible. */
import {
  groupWorkMessages, isWorkGroupItem, isWorkMessage, makeWorkGroup, workDetailsLabel,
} from '../../../../src/screens/ChatScreen/workDetails';
import type { Message } from '../../../../src/types';

const user: Message = { id: 'u1', role: 'user', content: 'What is 2 + 2?', timestamp: 1 };
const call: Message = {
  id: 'c1', role: 'assistant', content: 'Calculating.', timestamp: 2,
  toolCalls: [{ id: 't1', name: 'calculator', arguments: '{"expression":"2+2"}' }],
};
const result: Message = { id: 'r1', role: 'tool', toolCallId: 't1', toolName: 'calculator', content: '4', timestamp: 3 };
const answer: Message = { id: 'a1', role: 'assistant', content: 'The answer is 4.', timestamp: 4 };
const streaming = { id: 'streaming', role: 'assistant' as const, content: '', timestamp: 5, isStreaming: true };

describe('work details grouping', () => {
  it('recognises tool results and assistant tool-call messages, but not plain replies or system notes', () => {
    expect(isWorkMessage(result)).toBe(true);
    expect(isWorkMessage(call)).toBe(true);
    expect(isWorkMessage(answer)).toBe(false);
    expect(isWorkMessage(user)).toBe(false);
    expect(isWorkMessage({ id: 'n1', role: 'assistant', content: 'Note', timestamp: 1, isSystemInfo: true })).toBe(false);
  });

  it('folds a completed work block between the question and the final answer into one group', () => {
    const items = groupWorkMessages([user, call, result, answer]);
    expect(items.map((item) => item.id)).toEqual(['u1', 'work-group-c1-r1', 'a1']);
    const group = items[1];
    expect(isWorkGroupItem(group)).toBe(true);
    if (!isWorkGroupItem(group)) return;
    expect(group.stepCount).toBe(1);
    expect(group.toolNames).toEqual(['calculator']);
    expect(group.messages.map((message) => message.id)).toEqual(['c1', 'r1']);
  });

  it('keeps a work block at the end of the list visible while it is still running', () => {
    const items = groupWorkMessages([user, call, result]);
    expect(items.map((item) => item.id)).toEqual(['u1', 'c1', 'r1']);
    expect(items.some(isWorkGroupItem)).toBe(false);
  });

  it('keeps the work block visible while a streaming or thinking placeholder follows it', () => {
    for (const pending of [streaming, { id: 'thinking', role: 'assistant' as const, content: '', timestamp: 6, isThinking: true }]) {
      const items = groupWorkMessages([user, call, result, pending]);
      expect(items.map((item) => item.id)).toEqual(['u1', 'c1', 'r1', pending.id]);
    }
  });

  it('groups two rounds and repeated tool results together with unique tool names', () => {
    const call2: Message = { id: 'c2', role: 'assistant', content: '', timestamp: 5, toolCalls: [{ id: 't2', name: 'calculator', arguments: '{}' }, { id: 't3', name: 'web_search', arguments: '{}' }] };
    const result2: Message = { id: 'r2', role: 'tool', toolCallId: 't2', toolName: 'calculator', content: '4', timestamp: 6 };
    const result3: Message = { id: 'r3', role: 'tool', toolCallId: 't3', toolName: 'web_search', content: 'hits', timestamp: 7 };
    const items = groupWorkMessages([user, call, result, call2, result2, result3, answer]);
    expect(items).toHaveLength(3);
    const group = items[1];
    expect(isWorkGroupItem(group) && group.stepCount).toBe(3);
    expect(isWorkGroupItem(group) && group.toolNames).toEqual(['calculator', 'web_search']);
  });

  it('leaves ordinary messages and an empty list unchanged', () => {
    expect(groupWorkMessages([])).toEqual([]);
    expect(groupWorkMessages([user, answer]).map((item) => item.id)).toEqual(['u1', 'a1']);
  });
});

describe('work details label and group shape', () => {
  it('uses one clear label with a singular or plural step count', () => {
    expect(workDetailsLabel(0)).toBe('Work details');
    expect(workDetailsLabel(1)).toBe('Work details · 1 step');
    expect(workDetailsLabel(4)).toBe('Work details · 4 steps');
  });

  it('builds a stable group id from the first and last message ids', () => {
    const group = makeWorkGroup([call, result]);
    expect(group.id).toBe('work-group-c1-r1');
    expect(makeWorkGroup([call, result]).id).toBe(group.id);
    expect(isWorkGroupItem(group)).toBe(true);
    expect(isWorkGroupItem({ id: 'plain', role: 'assistant' })).toBe(false);
    expect(isWorkGroupItem(null)).toBe(false);
  });
});
