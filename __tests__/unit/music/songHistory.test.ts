/** Song recognition history: capped, validated and stored only on this device. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  MAX_HISTORY_ENTRIES, SONG_HISTORY_KEY, addSongHistoryEntry, clearSongHistory, isValidHistoryEntry, loadSongHistory, saveSongHistory,
} from '../../../src/music/songRecognition/history';
import type { RecognitionHistoryEntry } from '../../../src/music/songRecognition/types';

function entry(id: string, matchedAt: number): RecognitionHistoryEntry {
  return { id, songId: `song-${id}`, title: `Title ${id}`, artist: 'Artist', catalogId: 'catalog', catalogVersion: '1.0.0', confidence: 0.8, matchedAt };
}

describe('song recognition history', () => {
  it('keeps matches newest first and caps the list', async () => {
    const many = Array.from({ length: MAX_HISTORY_ENTRIES + 12 }, (_value, index) => entry(`e${index}`, 1000 + index));
    await saveSongHistory(many);
    const loaded = await loadSongHistory();
    expect(loaded).toHaveLength(MAX_HISTORY_ENTRIES);
    expect(loaded[0].id).toBe(`e${MAX_HISTORY_ENTRIES + 11}`);
    expect(loaded[loaded.length - 1].id).toBe('e12');
  });

  it('adds a new match to the front and saves it', async () => {
    await addSongHistoryEntry(entry('old', 1000));
    await addSongHistoryEntry(entry('new', 2000));
    const loaded = await loadSongHistory();
    expect(loaded.map((item) => item.id)).toEqual(['new', 'old']);
  });

  it('drops malformed storage and invalid rows instead of trusting them', async () => {
    await AsyncStorage.setItem(SONG_HISTORY_KEY, '{broken');
    expect(await loadSongHistory()).toEqual([]);
    await AsyncStorage.setItem(SONG_HISTORY_KEY, JSON.stringify([
      entry('good', 1000),
      { id: 'bad', title: '', artist: 'x', matchedAt: 1 },
      { ...entry('bad-confidence', 2000), confidence: 9 },
      null,
    ]));
    const loaded = await loadSongHistory();
    expect(loaded.map((item) => item.id)).toEqual(['good']);
  });

  it('validates a history entry shape', () => {
    expect(isValidHistoryEntry(entry('ok', 1000))).toBe(true);
    expect(isValidHistoryEntry({ ...entry('bad', 1000), matchedAt: 0 })).toBe(false);
    expect(isValidHistoryEntry({ ...entry('bad', 1000), album: 5 })).toBe(false);
    expect(isValidHistoryEntry(undefined)).toBe(false);
  });

  it('clears saved history', async () => {
    await addSongHistoryEntry(entry('one', 1000));
    await clearSongHistory();
    expect(await loadSongHistory()).toEqual([]);
  });
});
