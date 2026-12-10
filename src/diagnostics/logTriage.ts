/**
 * Bug triage from device logs: parses a log tail and returns the first error line, with the file and line it names
 * when the stack shows one. Pure. Input is the text pulled from the app's debug log file (session tail).
 */
export interface TriagedError { message: string; file?: string; line?: number; lineIndex: number }

const ERROR_LINE = /\b(error|exception|fatal|unhandled|panic|traceback)\b|\bE\/|\[ERROR\]/i;
/** Class-name form (TypeError, RangeException). Case-sensitive, so "terror" or "horror" do not match. */
const ERROR_CLASS = /\b[A-Z]\w*(?:Error|Exception)\b/;
const LOCATION = /([\w./-]+\.(?:tsx?|jsx?|kt|swift|java|m|mm)):(\d+)(?::\d+)?/;

/** The first error line in the tail, or undefined when the tail has none. */
export function triageLog(tail: string): TriagedError | undefined {
  const lines = tail.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!ERROR_LINE.test(line) && !ERROR_CLASS.test(line)) continue;
    // The location is usually on the error line or the next few stack lines.
    for (let j = i; j < Math.min(lines.length, i + 6); j++) {
      const m = LOCATION.exec(lines[j]);
      if (m) return { message: line.trim(), file: m[1], line: Number(m[2]), lineIndex: i };
    }
    return { message: line.trim(), lineIndex: i };
  }
  return undefined;
}
