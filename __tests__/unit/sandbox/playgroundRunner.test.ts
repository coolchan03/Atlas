/** Routes the playground screen to the right on-device engine; no fake runtime is used. */
import { runPlaygroundProgram } from '../../../src/services/sandbox/playgroundRunner';
import { codeSandbox } from '../../../src/services/sandbox/codeSandbox';
import { pythonSandbox } from '../../../src/services/sandbox/pythonSandbox';
import { typescriptCompiler } from '../../../src/services/sandbox/typescriptCompiler';

afterEach(() => jest.restoreAllMocks());

describe('run playground program', () => {
  it('runs JavaScript with one argument when there is no input, and with input when given', async () => {
    const run = jest.spyOn(codeSandbox, 'run').mockResolvedValue({ ok: true, output: '3' });
    await expect(runPlaygroundProgram('javascript', 'console.log(1 + 2)')).resolves.toEqual({ ok: true, output: '3' });
    expect(run).toHaveBeenLastCalledWith('console.log(1 + 2)');
    await runPlaygroundProgram('javascript', 'return input;', 'abc');
    expect(run).toHaveBeenLastCalledWith('return input;', 'abc');
  });

  it('syntax-checks Python first, then runs it with its input', async () => {
    const pythonRun = jest.spyOn(pythonSandbox, 'run').mockResolvedValue({ ok: true, output: 'hello' });
    await expect(runPlaygroundProgram('python', 'print("hello")', 'in')).resolves.toEqual({ ok: true, output: 'hello' });
    expect(pythonRun).toHaveBeenCalledWith('print("hello")', 'in');
    pythonRun.mockClear();
    const bad = await runPlaygroundProgram('python', 'if x\n  pass');
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/Python check/);
    expect(pythonRun).not.toHaveBeenCalled();
  });

  it('compiles TypeScript on the phone, runs the JavaScript, and reports compile problems without running', async () => {
    const compile = jest.spyOn(typescriptCompiler, 'compile').mockResolvedValue({ ok: true, js: 'console.log(4);' });
    const run = jest.spyOn(codeSandbox, 'run').mockResolvedValue({ ok: true, output: '4' });
    await expect(runPlaygroundProgram('typescript', 'const n: number = 4; console.log(n);')).resolves.toEqual({ ok: true, output: '4' });
    expect(compile).toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith('console.log(4);');
    compile.mockResolvedValue({ ok: false, problems: [{ line: 1, message: "Type 'string' is not assignable to type 'number'." }] });
    run.mockClear();
    const failed = await runPlaygroundProgram('typescript', 'const n: number = "x";');
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain('TypeScript check: 1 problem');
    expect(failed.error).toContain('line 1');
    expect(run).not.toHaveBeenCalled();
  });
});
