/** The web and Windows builds have no React Native ErrorUtils: starting the release journal there must not throw. */
import { installReleaseJournal } from '../../../src/utils/releaseJournal';

jest.mock('../../../src/utils/crashJournal', () => ({
  journal: jest.fn(),
  journalFatal: jest.fn(),
  setJournalMemoryProbe: jest.fn(),
  startCrashJournal: jest.fn().mockResolvedValue(undefined),
}));

const g = globalThis as { ErrorUtils?: unknown };

it('starts without ErrorUtils and records a window error as fatal', () => {
  const saved = g.ErrorUtils;
  delete g.ErrorUtils;
  const listeners: Record<string, (e: { error?: unknown }) => void> = {};
  (globalThis as { addEventListener?: unknown }).addEventListener = (t: string, fn: (e: { error?: unknown }) => void) => { listeners[t] = fn; };
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  expect(() => installReleaseJournal(logger)).not.toThrow();
  const { journalFatal } = jest.requireMock('../../../src/utils/crashJournal');
  listeners.error({ error: new Error('boom') });
  expect(journalFatal).toHaveBeenCalledWith(expect.objectContaining({ message: 'boom' }));
  g.ErrorUtils = saved;
  delete (globalThis as { addEventListener?: unknown }).addEventListener;
});
