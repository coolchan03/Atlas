/**
 * Runs the Python page's own script against a stand-in engine, to check what the page asks the engine to do: load the
 * packages the program imports before running it, feed input() from the given text, never prompt, and send standard
 * error back with the output.
 */
import vm from 'vm';
import { pyodidePage } from '../../../src/services/sandbox/pyodidePage';

type Posted = { atlas: string; kind: string; text?: string; ok?: boolean; error?: string; requestId: string };

function pageScript(html: string): string {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  expect(scripts).toHaveLength(1);
  return scripts[0];
}

async function runPage(code: string, input: string, engine: { loadPackagesFromImports?: (code: string) => Promise<void>; run?: (py: any) => Promise<void> }) {
  const posted: Posted[] = [];
  const calls: string[] = [];
  let stdin: (() => string | undefined) | undefined;
  let stdout: ((s: string) => void) | undefined;
  let stderr: ((s: string) => void) | undefined;
  const py = {
    setStdin: (o: { stdin: () => string | undefined }) => { calls.push('setStdin'); stdin = o.stdin; },
    loadPackagesFromImports: async (c: string) => { calls.push('loadPackagesFromImports'); await engine.loadPackagesFromImports?.(c); },
    runPythonAsync: async () => { calls.push('runPythonAsync'); await engine.run?.({ stdin: () => stdin?.(), stdout: (s: string) => stdout?.(s), stderr: (s: string) => stderr?.(s) }); },
  };
  let finished!: () => void;
  const done = new Promise<void>((r) => { finished = r; });
  const context = vm.createContext({
    window: { ReactNativeWebView: { postMessage: (s: string) => { const m = JSON.parse(s) as Posted; posted.push(m); if (m.kind === 'done') finished(); } } },
    loadPyodide: async (o: { stdout: (s: string) => void; stderr: (s: string) => void }) => { stdout = o.stdout; stderr = o.stderr; return py; },
    JSON, String,
  });
  vm.runInContext(pageScript(pyodidePage('req-1', code, input)), context);
  await done;
  return { posted, calls };
}

describe('Python page script', () => {
  it('loads the packages a program imports before it runs the program', async () => {
    const seen: string[] = [];
    const { posted, calls } = await runPage('import numpy as np\nprint(np.arange(3))', '', { loadPackagesFromImports: async (c) => { seen.push(c); } });
    expect(calls.indexOf('loadPackagesFromImports')).toBeLessThan(calls.indexOf('runPythonAsync'));
    expect(seen).toEqual(['import numpy as np\nprint(np.arange(3))']);
    expect(posted.at(-1)).toMatchObject({ kind: 'done', ok: true, requestId: 'req-1' });
  });

  it('still runs the program when a package cannot download, so its ImportError reaches the model', async () => {
    const { posted, calls } = await runPage('import numpy', '', {
      loadPackagesFromImports: async () => { throw new Error('offline'); },
      run: async () => { throw new Error("ModuleNotFoundError: No module named 'numpy'"); },
    });
    expect(calls).toContain('runPythonAsync');
    expect(posted.at(-1)).toMatchObject({ kind: 'done', ok: false });
    expect(posted.at(-1)?.error).toContain('numpy');
  });

  it('gives input() the text line by line, then end of input, and never prompts', async () => {
    const read: Array<string | undefined> = [];
    await runPage('x = input()', 'date,amount\r\n01/02/2026,12.50', {
      run: async (py) => { read.push(py.stdin(), py.stdin(), py.stdin()); },
    });
    expect(read).toEqual(['date,amount', '01/02/2026,12.50', undefined]);
  });

  it('gives no input lines when no input was passed', async () => {
    const read: Array<string | undefined> = [];
    await runPage('x = input()', '', { run: async (py) => { read.push(py.stdin()); } });
    expect(read).toEqual([undefined]);
  });

  it('sends standard error back with the output', async () => {
    const { posted } = await runPage('import sys', '', { run: async (py) => { py.stdout('hello'); py.stderr('warning: careful'); } });
    expect(posted.filter((m) => m.kind === 'out').map((m) => m.text)).toEqual(['hello', 'warning: careful']);
  });

  it('keeps input text from closing the script tag', () => {
    const page = pyodidePage('r', 'print(input())', '</script><script>alert(1)</script>');
    expect(page.match(/<\/script>/g)?.length).toBe(2);
  });
});
