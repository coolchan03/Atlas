/** Journal date navigation and draft storage (audit finding 27). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearJournalDrafts, draftDiffers, loadJournalDrafts, saveJournalDrafts, shiftDay } from '../../../src/journal/journalDrafts';

beforeEach(async () => {
  await clearJournalDrafts();
});

it('moves days across month, year and leap-day boundaries', () => {
  expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
  expect(shiftDay('2024-03-01', -1)).toBe('2024-02-29');
  expect(shiftDay('2026-01-15', -15)).toBe('2025-12-31');
});

it('knows when a draft differs from the saved page', () => {
  expect(draftDiffers(undefined, { text: 'saved', mood: 3 })).toBe(false);
  expect(draftDiffers({ text: 'saved', mood: 3 }, { text: 'saved', mood: 3 })).toBe(false);
  expect(draftDiffers({ text: 'new words', mood: 3 }, { text: 'saved', mood: 3 })).toBe(true);
  expect(draftDiffers({ text: 'saved', mood: null }, { text: 'saved', mood: 3 })).toBe(true);
  expect(draftDiffers({ text: '', mood: 5 }, undefined)).toBe(true);
});

it('saves and reloads drafts and ignores broken or invalid records', async () => {
  await saveJournalDrafts({ '2026-12-28': { text: 'Half a page', mood: 4 }, '2026-12-27': { text: 'Old', mood: null } });
  await expect(loadJournalDrafts()).resolves.toEqual({
    '2026-12-28': { text: 'Half a page', mood: 4 },
    '2026-12-27': { text: 'Old', mood: null },
  });

  await AsyncStorage.setItem('atlas-journal-drafts', '{not json');
  await expect(loadJournalDrafts()).resolves.toEqual({});

  await AsyncStorage.setItem('atlas-journal-drafts', JSON.stringify({
    '2026-12-28': { text: 'Kept', mood: 'bad' },
    'not-a-day': { text: 'Drop me', mood: 1 },
    '2026-12-26': { mood: 2 },
  }));
  await expect(loadJournalDrafts()).resolves.toEqual({ '2026-12-28': { text: 'Kept', mood: null } });

  await clearJournalDrafts();
  await expect(loadJournalDrafts()).resolves.toEqual({});
});
