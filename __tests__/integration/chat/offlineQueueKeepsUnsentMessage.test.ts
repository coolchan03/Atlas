/**
 * A message queued while no model was selected stays in the queue until it has actually been sent.
 * A send that fails leaves it queued, and the next message in the chat is not held back by it.
 * Uses the real persisted queue store; only the device storage is the test harness's.
 */
import { useOfflineSendQueue } from '../../../src/services/chat/offlineSendQueue';
import { useChatStore } from '../../../src/stores/chatStore';

beforeEach(() => {
  useOfflineSendQueue.setState({ items: [] });
  useChatStore.setState({ conversations: [{ id: 'chat-a', messages: [] }] } as any);
});

it('keeps a queued message until it is removed after a successful send', () => {
  const queue = useOfflineSendQueue.getState();
  queue.add('chat-a', 'first');
  queue.add('chat-a', 'second');

  const next = useOfflineSendQueue.getState().nextFor('chat-a', new Set());
  expect(next?.text).toBe('first');
  // Looking at it does not remove it: a send that never finishes still has it.
  expect(useOfflineSendQueue.getState().items).toHaveLength(2);

  useOfflineSendQueue.getState().remove(next!.id);
  expect(useOfflineSendQueue.getState().items.map((i) => i.text)).toEqual(['second']);
});

it('skips a message whose send failed and sends the next one in the same chat', () => {
  useOfflineSendQueue.getState().add('chat-a', 'failed one');
  useOfflineSendQueue.getState().add('chat-a', 'next one');
  const failed = useOfflineSendQueue.getState().nextFor('chat-a', new Set());
  const skip = new Set([failed!.id]);

  expect(useOfflineSendQueue.getState().nextFor('chat-a', skip)?.text).toBe('next one');
  expect(useOfflineSendQueue.getState().items.map((i) => i.text)).toEqual(['failed one', 'next one']);
});
