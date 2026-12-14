import { recallChats, recallText } from '../../../src/search/chatRecall';

const chat = (id: string, title: string, texts: string[], extra: object = {}) => ({
  id, title, updatedAt: '2026-12-01T10:00:00Z', messages: texts.map((content, i) => ({ role: i % 2 ? 'assistant' : 'user', content })), ...extra,
});

describe('search earlier chats', () => {
  const conversations = [
    chat('a', 'Pricing for the bookkeeping practice', ['What should I charge for monthly bookkeeping?', 'Most solo bookkeepers price monthly bookkeeping by transaction volume.']),
    chat('b', 'Groceries', ['Add milk and eggs']),
    chat('c', 'Secret', ['monthly bookkeeping prices'], { isPrivate: true }),
    chat('d', 'Current chat', ['monthly bookkeeping again']),
  ];
  const projects: any[] = [];

  it('finds the matching chat with an excerpt, never private ones or the current chat', () => {
    const hits = recallChats('bookkeeping pricing', { conversations, projects } as any, { excludeId: 'd' });
    expect(hits.map((h) => h.chatId)).toEqual(['a']);
    expect(recallText('x', hits)).toContain('"Pricing for the bookkeeping practice" (2026-12-01)');
    expect(recallText('x', hits)).toContain('You: What should I charge');
  });

  it('says plainly when nothing matches', () => {
    expect(recallText('kayak', recallChats('kayak', { conversations, projects } as any))).toContain('No earlier chat mentions');
  });
});
