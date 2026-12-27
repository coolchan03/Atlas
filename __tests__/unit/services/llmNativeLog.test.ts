/** Bounded, redacted native log ring for local model failures. */
import {
  NATIVE_LOG_MAX_AGE_MS, NATIVE_LOG_MAX_LINE_CHARS, NATIVE_LOG_MAX_LINES, NATIVE_LOG_MAX_TOTAL_CHARS,
  captureNativeLogLine, ensureNativeLogCapture, nativeLogCount, nativeLogLines, recentNativeLog,
  resetNativeLogCapture, sanitizeNativeLogLine,
} from '../../../src/services/llmNativeLog';

beforeEach(() => {
  resetNativeLogCapture();
});

describe('sanitizeNativeLogLine', () => {
  it('redacts credentials and keeps one bounded line', () => {
    const secret = 'sk-AbCdEf1234567890';
    const line = sanitizeNativeLogLine(`error: Bearer abcdefgh12345 ${secret} api_key=topsecret`);
    expect(line).not.toContain(secret);
    expect(line).not.toContain('topsecret');
    expect(line).not.toContain('abcdefgh12345');
    expect(line).toContain('[redacted]');
    const long = sanitizeNativeLogLine('x'.repeat(1000));
    expect(long.length).toBeLessThanOrEqual(NATIVE_LOG_MAX_LINE_CHARS);
    expect(long.endsWith('…')).toBe(true);
  });

  it('removes newlines and control characters', () => {
    const line = sanitizeNativeLogLine('a\nb\tc\u0000d\u007f');
    expect(line).toBe('a b c d');
  });
});

describe('bounded native log ring', () => {
  it('keeps only the newest lines when many arrive', () => {
    for (let i = 0; i < NATIVE_LOG_MAX_LINES + 25; i += 1) captureNativeLogLine('info', `line ${i}`);
    expect(nativeLogCount()).toBe(NATIVE_LOG_MAX_LINES);
    const lines = nativeLogLines(NATIVE_LOG_MAX_LINES);
    expect(lines).toHaveLength(NATIVE_LOG_MAX_LINES);
    expect(lines[lines.length - 1]).toContain(`line ${NATIVE_LOG_MAX_LINES + 24}`);
    expect(lines[0]).toContain('line 25');
    expect(recentNativeLog(3).split('\n')).toHaveLength(3);
  });

  it('keeps total characters under the cap and drops lines older than the age limit', () => {
    const now = Date.now();
    for (let i = 0; i < NATIVE_LOG_MAX_LINES; i += 1) {
      captureNativeLogLine('warn', `${i}:${'y'.repeat(220)}`, now);
    }
    const total = nativeLogLines(200).join('\n').length;
    expect(total).toBeLessThanOrEqual(NATIVE_LOG_MAX_TOTAL_CHARS);
    expect(nativeLogLines(200).length).toBeGreaterThan(0);

    resetNativeLogCapture();
    captureNativeLogLine('info', 'old line', now - NATIVE_LOG_MAX_AGE_MS - 1000);
    captureNativeLogLine('info', 'fresh line', now);
    expect(recentNativeLog()).not.toContain('old line');
    expect(recentNativeLog()).toContain('fresh line');
  });

  it('ignores empty lines and is safe when native passthrough is unavailable', () => {
    captureNativeLogLine('info', '   ');
    expect(nativeLogCount()).toBe(0);
    expect(() => ensureNativeLogCapture()).not.toThrow();
    captureNativeLogLine('', 'plain');
    expect(recentNativeLog()).toBe('info: plain');
  });
});
