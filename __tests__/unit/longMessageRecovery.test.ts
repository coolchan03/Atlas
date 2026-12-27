/** Long input must survive a restart, be drawn in bounded pieces, and keep getting split without copying huge strings. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_TOTAL_CHARS, SPLIT_CHARS, partsToSend, splitIntoParts, streamingTail } from '../../src/services/longMessage';
import {
  LONG_PASTE_CHUNK_CHARS, LONG_PASTE_MAX_CHUNKS, clearHeldPaste, loadHeldPaste, longPasteKey,
  saveHeldPaste, splitHeldText,
} from '../../src/chats/longPasteStore';

beforeEach(async () => { await AsyncStorage.clear(); });

describe('held long paste storage (audit E01)', () => {
  it('splits into bounded chunks and caps at the one-million-character limit', () => {
    const big = 'x'.repeat(MAX_TOTAL_CHARS);
    const chunks = splitHeldText(big);
    expect(chunks).toHaveLength(LONG_PASTE_MAX_CHUNKS);
    expect(chunks.every((chunk) => chunk.length <= LONG_PASTE_CHUNK_CHARS)).toBe(true);
    expect(chunks.join('')).toBe(big);
    expect(splitHeldText('short')).toEqual(['short']);
    expect(splitHeldText('')).toEqual([]);
    expect(splitHeldText(`${big}EXTRA`).join('')).toHaveLength(MAX_TOTAL_CHARS);
  });

  it('saves a 1,000,000-character paste across rows and loads it back unchanged after a restart', async () => {
    const big = `${'A'.repeat(LONG_PASTE_CHUNK_CHARS)}${'B'.repeat(LONG_PASTE_CHUNK_CHARS)}END`;
    await saveHeldPaste('chat-1', big);
    const manifest = JSON.parse((await AsyncStorage.getItem(longPasteKey('chat-1'))) ?? '{}');
    expect(manifest.chunks).toBe(3);
    expect(await loadHeldPaste('chat-1')).toBe(big);

    // A fresh module instance reads the same rows: this is the restart path.
    let fresh: typeof import('../../src/chats/longPasteStore') | null = null;
    jest.isolateModules(() => { fresh = require('../../src/chats/longPasteStore'); });
    expect(await fresh!.loadHeldPaste('chat-1')).toBe(big);
  });

  it('removes stale chunks when a shorter paste replaces a longer one, and clears on send', async () => {
    await saveHeldPaste('chat-1', 'a'.repeat(LONG_PASTE_CHUNK_CHARS * 2 + 10));
    await saveHeldPaste('chat-1', 'tiny');
    const key = longPasteKey('chat-1');
    const rows = await AsyncStorage.multiGet([`${key}#1`, `${key}#2`]);
    expect(rows.map(([, value]) => value)).toEqual([null, null]);
    expect(await loadHeldPaste('chat-1')).toBe('tiny');
    await clearHeldPaste('chat-1');
    expect(await loadHeldPaste('chat-1')).toBe('');
    expect(await AsyncStorage.getItem(key)).toBeNull();
  });

  it('drops expired, damaged or incomplete pastes instead of restoring garbage', async () => {
    const old = Date.now() - 2 * 24 * 60 * 60 * 1000;
    await saveHeldPaste('old', 'yesterday text', old);
    expect(await loadHeldPaste('old')).toBe('');
    expect(await AsyncStorage.getItem(longPasteKey('old'))).toBeNull();

    await AsyncStorage.setItem(longPasteKey('bad'), '{not json');
    expect(await loadHeldPaste('bad')).toBe('');

    await saveHeldPaste('partial', 'p'.repeat(LONG_PASTE_CHUNK_CHARS + 50));
    await AsyncStorage.removeItem(`${longPasteKey('partial')}#1`);
    expect(await loadHeldPaste('partial')).toBe('');
    expect(await loadHeldPaste('')).toBe('');
    await saveHeldPaste('empty', '');
    expect(await loadHeldPaste('empty')).toBe('');
  });

  it('never stores more than the total limit and keeps large drafts per chat', async () => {
    const tooBig = 'z'.repeat(MAX_TOTAL_CHARS + 5000);
    await saveHeldPaste('cap', tooBig);
    expect((await loadHeldPaste('cap'))?.length).toBe(MAX_TOTAL_CHARS);
    await saveHeldPaste('one', 'first chat');
    await saveHeldPaste('two', 'second chat');
    expect(await loadHeldPaste('one')).toBe('first chat');
    expect(await loadHeldPaste('two')).toBe('second chat');
  });
});

describe('bounded splitting and streaming window (audit E01)', () => {
  it('splits a one-million-character message into bounded parts without losing any words', () => {
    const source = `Start. ${'word '.repeat(199_000)}End.`.trim();
    expect(source.length).toBeGreaterThan(900_000);
    const started = Date.now();
    const parts = splitIntoParts(source);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(parts.length).toBeGreaterThan(50);
    expect(parts.every((part) => part.length <= SPLIT_CHARS)).toBe(true);
    const normal = (text: string) => text.replace(/\s+/g, ' ').trim();
    expect(normal(parts.join(' '))).toBe(normal(source));
    expect(parts[0].startsWith('Start.')).toBe(true);
    expect(parts[parts.length - 1].endsWith('End.')).toBe(true);
  });

  it('keeps paragraph breaks where possible and labels numbered parts', () => {
    const paragraphs = Array.from({ length: 30 }, (_, i) => `Paragraph ${i}: ${'text '.repeat(400)}`).join('\n\n');
    const parts = splitIntoParts(paragraphs, 4000);
    expect(parts.every((part) => part.length <= 4000)).toBe(true);
    expect(parts.join('\n\n').match(/Paragraph \d+:/g)).toEqual(paragraphs.match(/Paragraph \d+:/g));

    const labelled = partsToSend('word '.repeat(8000));
    expect(labelled.length).toBeGreaterThan(1);
    expect(labelled[0]).toMatch(new RegExp(`^Part 1 of ${labelled.length}`));
    expect(labelled[0]).toContain('Do not answer until you have Part');
    expect(labelled[labelled.length - 1]).toContain(`Part ${labelled.length} of ${labelled.length} (last part)`);
    expect(parts.length).toBeGreaterThan(1);
  });

  it('draws only the newest window while a very long reply streams, then pages when done', () => {
    expect(streamingTail('short reply')).toBe('short reply');
    const long = `${'old line\n'.repeat(3000)}latest words at the end`;
    const tail = streamingTail(long, 12000);
    expect(tail.length).toBeLessThanOrEqual(12000);
    expect(tail.endsWith('latest words at the end')).toBe(true);
    expect(tail.startsWith('old line')).toBe(true);
    const oneLine = streamingTail('q'.repeat(20_000), 12_000);
    expect(oneLine).toHaveLength(12_000);
    expect(oneLine.endsWith('qqq')).toBe(true);
  });
});
