import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';
import { SANDBOX_LANGUAGES } from '../../../src/services/sandbox/languages';
import { AVAILABLE_TOOLS } from '../../../src/services/tools/registry';

describe('run_code by language', () => {
  it('checks a language the phone does not run, and says it was not compiled', async () => {
    const out = await runSandboxTool({ code: 'public class A { }', language: 'java' });
    expect(out).toMatch(/^Java check: no syntax problems found\. The code was not compiled\./);
  });

  it('refuses a language the sandbox does not know', async () => {
    await expect(runSandboxTool({ code: 'x', language: 'cobol' })).rejects.toThrow('does not know the language "cobol"');
  });
});

describe('run_code with Python', () => {
  afterEach(() => jest.restoreAllMocks());

  it('gives the program its input, as JavaScript programs get it', async () => {
    const run = jest.spyOn(pythonSandbox, 'run').mockResolvedValue({ ok: true, output: '2' });
    await runSandboxTool({ code: 'print(len(input().split(",")))', language: 'python', input: 'a,b' });
    expect(run).toHaveBeenCalledWith('print(len(input().split(",")))', 'a,b');
  });
});

describe('run_code description', () => {
  it('tells the model which languages run, matching what the sandbox does', () => {
    const tool = AVAILABLE_TOOLS.find((t) => t.id === 'run_code');
    const language = String(tool?.parameters.language?.description ?? '');
    for (const lang of SANDBOX_LANGUAGES.filter((l) => l.mode === 'run' && l.id !== 'json')) {
      expect(tool?.description).toContain(lang.name);
      expect(language).toContain(lang.id);
    }
    expect(language).not.toMatch(/not run[^)]*python/i);
    expect(language).toContain('(online compiler)');
  });
});
