import { sandboxLanguage, sandboxModeText, SANDBOX_LANGUAGES } from '../../../src/services/sandbox/languages';

describe('sandbox languages', () => {
  it('runs JavaScript and JSON, and checks the other languages', () => {
    expect(sandboxLanguage('javascript')?.mode).toBe('run');
    expect(sandboxLanguage('json')?.mode).toBe('run');
    expect(sandboxLanguage('python')?.mode).toBe('run');
    expect(sandboxLanguage('java')?.mode).toBe('online');
    expect(sandboxLanguage('r')?.mode).toBe('run');
    expect(sandboxLanguage('c')?.mode).toBe('online');
  });

  it('understands the common short names', () => {
    expect(sandboxLanguage('js')?.id).toBe('javascript');
    expect(sandboxLanguage('TS')?.id).toBe('typescript');
    expect(sandboxLanguage('c++')?.id).toBe('cpp');
    expect(sandboxLanguage('py')?.id).toBe('python');
  });

  it('returns nothing for a language it does not know', () => {
    expect(sandboxLanguage('cobol')).toBeNull();
  });

  it('says plainly what happens to each language', () => {
    expect(sandboxModeText(sandboxLanguage('javascript')!)).toBe('JavaScript: runs in the sandbox.');
    expect(sandboxModeText(sandboxLanguage('java')!)).toMatch(/^Java: Compiled and run by Compiler Explorer/);
    expect(SANDBOX_LANGUAGES.length).toBeGreaterThanOrEqual(7);
  });
});
