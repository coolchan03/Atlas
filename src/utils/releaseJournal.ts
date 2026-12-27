import { appVersionLabel } from './appVersion';
import { journal, journalFatal, setJournalMemoryProbe, startCrashJournal } from './crashJournal';
import { omitSessionOnlyDiagnostics } from './diagnosticPrivacy';

type Logger = { log: (...a: unknown[]) => void; warn: (...a: unknown[]) => void; error: (...a: unknown[]) => void };

const show = (a: unknown): string => {
  if (a instanceof Error) return `${a.name}: ${a.message}`;
  if (typeof a === 'string') return a;
  try { return JSON.stringify(a); } catch { return String(a); }
};

/** Release builds: mirror the logger into the crash journal and record fatal JS errors before the app goes down. */
export function installReleaseJournal(logger: Logger): void {
  const base = { log: logger.log, warn: logger.warn, error: logger.error };
  const tap = (level: 'log' | 'warn' | 'error') => (...args: unknown[]) => {
    if (omitSessionOnlyDiagnostics()) return;
    base[level](...args);
    journal(level, args.map(show).join(' '));
  };
  logger.log = tap('log');
  logger.warn = tap('warn');
  logger.error = tap('error');
  setJournalMemoryProbe(async () => 'Memory information is not available in this build.');
  startCrashJournal(appVersionLabel()).catch(() => undefined);
  // React Native has a global ErrorUtils; the web and Windows builds do not, so they listen for window errors instead.
  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler?: () => ((e: unknown, fatal?: boolean) => void) | undefined; setGlobalHandler?: (h: (e: unknown, fatal?: boolean) => void) => void } }).ErrorUtils;
  if (utils) {
    const previousHandler = utils.getGlobalHandler?.();
    utils.setGlobalHandler?.((error, isFatal) => {
      journalFatal(omitSessionOnlyDiagnostics() ? new Error('A private or protected chat session encountered a fatal error.') : error);
      previousHandler?.(error, isFatal);
    });
    return;
  }
  (globalThis as { addEventListener?: (type: string, fn: (e: { error?: unknown; message?: string }) => void) => void }).addEventListener?.('error', (e) => {
    journalFatal(omitSessionOnlyDiagnostics() ? new Error('A private or protected chat session encountered a fatal error.') : e.error ?? e.message);
  });
}
