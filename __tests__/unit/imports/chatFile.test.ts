import { parseChatFile } from '../../../src/imports/chatFile';

const MARKDOWN = `# Trip plans

Started 2026-12-01.

### You, 2026-12-01

How do I say train station in German?

### Atlas, 2026-12-01

Bahnhof.

**Sources**

- [1] Phrasebook

### You, 2026-12-02

Thanks
`;

const PLAIN = `Trip plans

You: How do I say train station in German?

Atlas: Bahnhof.
It is also called Hbf.

You: Thanks
`;

describe('parseChatFile', () => {
  it('reads the Markdown copy: title, roles, and each turn', () => {
    const chat = parseChatFile(MARKDOWN);
    expect(chat.title).toBe('Trip plans');
    expect(chat.turns.map(t => t.role)).toEqual(['user', 'assistant', 'user']);
    expect(chat.turns[0].content).toBe('How do I say train station in German?');
    expect(chat.turns[1].content).toContain('Bahnhof.');
    expect(chat.turns[1].content).toContain('**Sources**');
  });

  it('reads the plain-text copy, including turns that run over several lines', () => {
    const chat = parseChatFile(PLAIN);
    expect(chat.title).toBe('Trip plans');
    expect(chat.turns).toEqual([
      { role: 'user', content: 'How do I say train station in German?' },
      { role: 'assistant', content: 'Bahnhof.\nIt is also called Hbf.' },
      { role: 'user', content: 'Thanks' },
    ]);
  });

  it('accepts Windows line endings', () => {
    expect(parseChatFile(MARKDOWN.replace(/\n/g, '\r\n')).turns).toHaveLength(3);
  });

  it('refuses a file with no chat turns', () => {
    expect(() => parseChatFile('just some notes\nwith no turns')).toThrow('No chat turns');
  });

  it('refuses a file that is too large', () => {
    expect(() => parseChatFile('x'.repeat(2_000_001))).toThrow('too large');
  });
});

describe('plain-text files without a title line', () => {
  it('keeps the first turn when the file starts straight at a turn', () => {
    const chat = parseChatFile('You: hello there\nAtlas: hi, how can I help\n');
    expect(chat.title).toBe('Imported chat');
    expect(chat.turns).toEqual([
      { role: 'user', content: 'hello there' },
      { role: 'assistant', content: 'hi, how can I help' },
    ]);
  });
});
