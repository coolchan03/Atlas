import { conversationToPlainText, hasShareableTurns } from '../../../src/utils/chatExport';

const msg = (role: any, content: string, extra: any = {}) => ({ id: content, role, content, timestamp: 1, ...extra });

describe('chat export', () => {
  it('a locked (empty) chat has nothing to share', () => {
    expect(hasShareableTurns({ messages: [] })).toBe(false);
  });
  it('the plain-text copy lists the numbered sources under a reply that cited them', () => {
    const chat = { title: 'Tax', messages: [msg('user', 'Rate?'), msg('assistant', 'It is 5% [1].', { generationMeta: { gpu: false, sources: [{ title: 'Guide (part 2)', quote: 'q' }, { title: 'FAQ', quote: '' }] } })] as any };
    expect(conversationToPlainText(chat)).toContain('Atlantis: It is 5% [1].\nSources: 1. Guide (part 2); 2. FAQ');
  });
  it('the plain-text copy skips system info and tool output', () => {
    const text = conversationToPlainText({ title: 'Trip', messages: [
      msg('user', 'Plan a hike'), msg('system', 'Model loaded', { isSystemInfo: true }),
      msg('tool', '{"results":[]}'), msg('assistant', 'Start early.'),
    ] as any });
    expect(text).toBe('Trip\n\nYou: Plan a hike\n\nAtlantis: Start early.\n');
  });
});
