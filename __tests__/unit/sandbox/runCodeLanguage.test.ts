import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';

describe('run_code by language', () => {
  it('checks a language the phone does not run, and says it was not compiled', async () => {
    const out = await runSandboxTool({ code: 'public class A { }', language: 'java' });
    expect(out).toMatch(/^Java check: no syntax problems found\. The code was not compiled\./);
  });

  it('refuses a language the sandbox does not know', async () => {
    await expect(runSandboxTool({ code: 'x', language: 'cobol' })).rejects.toThrow('does not know the language "cobol"');
  });
});
