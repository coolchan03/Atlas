import { parseJournal, dateHeading } from '../../../src/journal/journalParse';
import { summarizeEntry, countTracked, trackedLines } from '../../../src/journal/journalCompact';
import { buildJournalContext } from '../../../src/journal/journalContext';

describe('journal parsing', () => {
  it('reads the common date heading formats as ISO dates', () => {
    expect(dateHeading('2026-12-01')).toBe('2026-12-01');
    expect(dateHeading('# December 1, 2026')).toBe('2026-12-01');
    expect(dateHeading('12/01/2026')).toBe('2026-12-01');
    expect(dateHeading('1 Dec 2026')).toBe('2026-12-01');
    expect(dateHeading('2026-02-30')).toBeNull();
    expect(dateHeading('Went to the gym today.')).toBeNull();
  });

  it('splits plain text at date headings and sorts oldest first', () => {
    const entries = parseJournal('2026-12-03\nSlept badly.\n\n2026-12-01\nGood walk.\n');
    expect(entries).toEqual([
      { date: '2026-12-01', text: 'Good walk.' },
      { date: '2026-12-03', text: 'Slept badly.' },
    ]);
  });

  it('reads a JSON export and keeps undated entries', () => {
    const entries = parseJournal(JSON.stringify([{ date: '2026-12-02', text: 'Busy day.' }, { body: 'No date here.' }, { date: 'x', text: '  ' }]));
    expect(entries).toEqual([{ date: '', text: 'No date here.' }, { date: '2026-12-02', text: 'Busy day.' }]);
  });
});

describe('journal compaction', () => {
  it('keeps short text whole and cuts long text at a sentence end', () => {
    expect(summarizeEntry('A short day.')).toBe('A short day.');
    const long = `${'First sentence here. '.repeat(3)}${'x'.repeat(400)}`;
    const summary = summarizeEntry(long);
    expect(summary.length).toBeLessThanOrEqual(280);
    expect(summary.startsWith('First sentence here.')).toBe(true);
  });

  it('counts tracked terms case-insensitively and leaves out terms with no mentions', () => {
    expect(countTracked(['Sleep poorly', 'Anxious at work', 'sleep fine'], ['sleep', 'ANXIOUS', 'gym'])).toEqual({ sleep: 2, ANXIOUS: 1 });
  });

  it('returns only lines that mention a tracked term', () => {
    expect(trackedLines('Morning walk.\nBad sleep again.\nDinner out.', ['sleep'])).toEqual(['Bad sleep again.']);
  });
});

describe('journal context for the prompt', () => {
  const days = [
    { date: '2026-12-01', summary: 'Walked.', text: 'Walked. Good sleep.' },
    { date: '2026-12-02', summary: 'Rough day.', text: 'Rough day. Anxious about work.' },
  ];

  it('is empty with no entries or no room', () => {
    expect(buildJournalContext([], ['sleep'], 500)).toBe('');
    expect(buildJournalContext(days, ['sleep'], 0)).toBe('');
  });

  it('lists tracked counts and newest days first, within the budget', () => {
    const note = buildJournalContext(days, ['sleep', 'anxious'], 500);
    expect(note).toContain('sleep: 1 of 2 days');
    expect(note).toContain('anxious: 1 of 2 days');
    expect(note.indexOf('2026-12-02')).toBeLessThan(note.indexOf('2026-12-01'));
    expect(note.length).toBeLessThanOrEqual(500);
  });
});
