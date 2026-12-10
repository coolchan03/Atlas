import { parseTsMessage, tsCompilerPage, typescriptReport, TYPESCRIPT_URL } from '../../../src/services/sandbox/typescriptCompiler';

describe('typescript compiler page', () => {
  it('loads the pinned compiler and escapes the program text', () => {
    const page = tsCompilerPage('ts1', 'const x: number = 1;</script>');
    expect(page).toContain(TYPESCRIPT_URL);
    expect(page).not.toContain('</script>\n  var');
    expect(page).toContain('\\u003c/script>');
  });
});

describe('typescript message reader', () => {
  it('returns the compiled JavaScript', () => {
    const msg = parseTsMessage(JSON.stringify({ atlas: 'typescript', requestId: 'ts1', kind: 'done', ok: true, js: 'console.log(1);' }));
    expect(msg).toEqual({ requestId: 'ts1', result: { ok: true, js: 'console.log(1);' } });
  });

  it('returns the syntax problems with their line numbers', () => {
    const msg = parseTsMessage(JSON.stringify({ atlas: 'typescript', requestId: 'ts2', kind: 'done', ok: false, problems: [{ line: 3, message: "';' expected." }] }));
    expect(msg?.result).toEqual({ ok: false, problems: [{ line: 3, message: "';' expected." }], error: undefined });
  });

  it('ignores messages that are not from the compiler page', () => {
    expect(parseTsMessage(JSON.stringify({ atlas: 'python', requestId: 'x', kind: 'done', ok: true }))).toBeNull();
    expect(parseTsMessage('not json')).toBeNull();
  });
});

describe('typescript report', () => {
  it('lists each problem by line and says the code was not run', () => {
    const text = typescriptReport([{ line: 2, message: 'Unterminated string literal.' }]);
    expect(text).toContain('TypeScript check: 1 problem. The code was not run.');
    expect(text).toContain('line 2: Unterminated string literal.');
  });
});
