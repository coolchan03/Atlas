import { omitSessionOnlyDiagnostics } from './diagnosticPrivacy';
import { redactForSharing } from './explainError';

type Level = 'log' | 'warn' | 'error';
type LogLine = { timestamp: number; level: Level; message: string };
type Sinks = {
  base: (level: Level, args: unknown[]) => void;
  add: (line: LogLine) => void;
  persist: (level: Level, message: string) => void;
};

const show = (value: unknown): string => {
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (typeof value === 'string') return value;
  try { return JSON.stringify(value); } catch { return String(value); }
};

/** Mirror a development logger call only when the current session permits persistent diagnostics. */
export function mirrorDevelopmentLog(
  level: Level,
  args: unknown[],
  sinks: Sinks,
): void {
  if (omitSessionOnlyDiagnostics()) return;
  sinks.base(level, args);
  const message = redactForSharing(args.map(show).join(' '));
  try { sinks.add({ timestamp: Date.now(), level, message }); } catch { /* never break logging */ }
  try { sinks.persist(level, message); } catch { /* never break logging */ }
}
