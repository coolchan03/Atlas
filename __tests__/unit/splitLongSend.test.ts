import { splitLongSend } from '../../src/screens/ChatScreen/useChatGenerationActions';
import { SPLIT_CHARS } from '../../src/services/longMessage';

describe('splitLongSend (fresh send and a queued send going out now)', () => {
  const longText = Array.from({ length: 6 }, (_, i) => `Paragraph ${i}. ${'word '.repeat(2000)}`).join('\n\n');

  it('adds every part but the last to the chat and returns the last as the turn', () => {
    const added: string[] = [];
    const last = splitLongSend({ addMessage: (_id: string, m: any) => added.push(m.content) } as any, 'c1', longText, undefined, 'auto');
    expect(longText.length).toBeGreaterThan(SPLIT_CHARS);
    expect(added.length).toBeGreaterThan(0);
    expect(added[0]).toMatch(/Part 1 of \d+/);
    expect(last).toMatch(/Part \d+ of \d+/);
  });

  it('sends a short message, an attachment message and a forced image whole', () => {
    const add = jest.fn();
    const deps = { addMessage: add } as any;
    expect(splitLongSend(deps, 'c1', 'hi', undefined)).toBe('hi');
    expect(splitLongSend(deps, 'c1', longText, [{ uri: 'x' }])).toBe(longText);
    expect(splitLongSend(deps, 'c1', longText, undefined, 'force')).toBe(longText);
    expect(add).not.toHaveBeenCalled();
  });
});
