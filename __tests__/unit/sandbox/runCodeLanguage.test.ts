import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';

describe('run_code by language', () => {
  it('does not run a language the phone only checks, and says why', async () => {
    const out = await runSandboxTool({ code: 'int main() { return 0; }', language: 'c' });
    expect(out).toMatch(/^Not run\. C: Needs a compiler/);
  });

  it('refuses a language the sandbox does not know', async () => {
    await expect(runSandboxTool({ code: 'x', language: 'cobol' })).rejects.toThrow('does not know the language "cobol"');
  });
});
