/** The web and Windows builds have no React Native ErrorUtils: starting the release journal there must not throw. */
import { installReleaseJournal } from '../../../src/utils/releaseJournal';
import { setSessionOnlyDiagnostics } from '../../../src/utils/diagnosticPrivacy';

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

it('omits private session logs and fatal details from the persistent release journal', () => {
  const saved = g.ErrorUtils;
  delete g.ErrorUtils;
  const listeners: Record<string, (e: { error?: unknown }) => void> = {};
  (globalThis as { addEventListener?: unknown }).addEventListener = (t: string, fn: (e: { error?: unknown }) => void) => { listeners[t] = fn; };
  const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const baseError = logger.error;
  const { journal, journalFatal } = jest.requireMock('../../../src/utils/crashJournal');
  journal.mockClear(); journalFatal.mockClear();
  try {
    setSessionOnlyDiagnostics(true);
    installReleaseJournal(logger);
    logger.error('private prompt', new Error('private model error'));
    listeners.error({ error: new Error('private fatal detail') });
    expect(baseError).not.toHaveBeenCalled();
    expect(journal).not.toHaveBeenCalled();
    expect(String(journalFatal.mock.calls[0][0])).not.toContain('private fatal detail');
    expect(String(journalFatal.mock.calls[0][0])).toContain('private or protected chat session');
  } finally {
    setSessionOnlyDiagnostics(false);
    g.ErrorUtils = saved;
    delete (globalThis as { addEventListener?: unknown }).addEventListener;
  }
});
