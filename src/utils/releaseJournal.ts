import { appVersionLabel } from './appVersion';
import { journal, journalFatal, startCrashJournal } from './crashJournal';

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
    base[level](...args);
    journal(level, args.map(show).join(' '));
  };
  logger.log = tap('log');
  logger.warn = tap('warn');
  logger.error = tap('error');
  startCrashJournal(appVersionLabel()).catch(() => undefined);
  const previousHandler = ErrorUtils.getGlobalHandler?.();
  ErrorUtils.setGlobalHandler?.((error, isFatal) => {
    journalFatal(error);
    previousHandler?.(error, isFatal);
  });
}
