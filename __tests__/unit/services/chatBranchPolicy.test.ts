import type { Conversation, Message } from '../../../src/types';
import { makeTextBranch, compareTextBranch } from '../../../src/services/chatBranchPolicy';
const message = (id: string, role: Message['role'], content: string): Message => ({ id, role, content, timestamp: 1 });
const source: Conversation = {
  id: 'a', modelId: 'm', title: 'Question', createdAt: '2026-12-01', updatedAt: '2026-12-01',
  projectId: 'p', isPrivate: true, instructions: 'Use exact calculations', enabledTools: ['calculator'],
  compactionSummary: 'Old summary', compactionCutoffMessageId: 'u',
  messages: [message('u', 'user', 'Question?'), message('a', 'assistant', 'First answer'), message('next', 'user', 'Later message')],
};
function branch(through = 'u') {
  let n = 0;
  return makeTextBranch(source, through, { id: 'b', messageId: () => `b${++n}`, now: '2026-12-02' });
}
it('copies only the prefix using new IDs and retains privacy and project settings', () => {
  const b = branch();
  expect(b.messages).toHaveLength(1);
  expect(b.messages[0].id).not.toBe('u');
  expect(b.isPrivate).toBe(true);
  expect(b.projectId).toBe('p');
  expect(b.instructions).toBe(source.instructions);
  expect(b.enabledTools).not.toBe(source.enabledTools);
  expect(b.compactionSummary).toBeUndefined();
  expect(source.messages).toHaveLength(3);
});
it('omits media paths and never branches from a live or tool-call message', () => {
  const media = { ...source, messages: [{ ...source.messages[0], attachments: [{ id: 'file', type: 'document' as const, uri: 'file:///private' }] }] };
  const copy = makeTextBranch(media, 'u', { id: 'b', messageId: () => 'new', now: 'now' });
  expect(copy.messages[0].attachments).toBeUndefined();
  expect(() => makeTextBranch({ ...source, messages: [{ ...source.messages[0], isStreaming: true }] }, 'u', { id: 'b', messageId: () => 'new', now: 'now' })).toThrow();
  expect(() => branch('missing')).toThrow();
});
it('compares only matching unchanged user prompts with completed answers', () => {
  const b = branch();
  expect(compareTextBranch(b, source)).toBeNull();
  b.messages.push(message('reply', 'assistant', 'Alternative answer'));
  expect(compareTextBranch(b, source)).toMatchObject({ prompt: 'Question?', original: { text: 'First answer' }, alternative: { text: 'Alternative answer' } });
  expect(compareTextBranch({ ...b, isPrivate: false }, source)).toBeNull();
  expect(compareTextBranch({ ...b, projectId: 'another' }, source)).toBeNull();
  expect(compareTextBranch({ ...b, messages: [{ ...b.messages[0], content: 'Edited' }, b.messages[1]] }, source)).toBeNull();
});
