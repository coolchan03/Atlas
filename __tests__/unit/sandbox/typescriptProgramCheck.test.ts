/**
 * Runs the compiler page's own script with the real TypeScript package. Only the device boundaries are stubbed: the WebView's
 * message channel and the library download (read from the installed package instead of the network).
 */
import fs from 'node:fs';
import path from 'node:path';
import { tsCompilerPage, TYPESCRIPT_LIB_BASE } from '../../../src/services/sandbox/typescriptCompiler';

const libDir = path.join(__dirname, '../../../node_modules/typescript/lib');

function runPage(code: string): any {
  const page = tsCompilerPage('ts-test', code);
  const script = page.split('<script>')[1].split('</script>')[0];
  const posted: string[] = [];
  const g = globalThis as any;
  g.ts = require('typescript');
  g.window = { ReactNativeWebView: { postMessage: (s: string) => posted.push(s) } };
  g.XMLHttpRequest = class {
    private url = '';
    private text = '';
    private status = 404;
    open(_m: string, url: string) { this.url = url; }
    send() {
      const name = this.url.slice(TYPESCRIPT_LIB_BASE.length);
      const file = path.join(libDir, name);
      if (fs.existsSync(file)) { this.text = fs.readFileSync(file, 'utf8'); this.status = 200; }
      else this.status = 404;
    }
    get responseText() { return this.text; }
    get status_() { return this.status; }
  };
  // The page script is the code under test; running it here is the point of this test.
  // eslint-disable-next-line no-new-func
  (new Function(script))();
  return JSON.parse(posted[posted.length - 1]);
}

jest.setTimeout(120_000);

describe('typescript program check in the compiler page', () => {
  it('emits JavaScript for a clean program', () => {
    const done = runPage('const n: number = 2;\nconsole.log(n * 3);');
    expect(done.ok).toBe(true);
    expect(done.js).toContain('console.log(n * 3)');
  });

  it('reports a type error with its line', () => {
    const done = runPage('const ok = 1;\nconst x: number = "not a number";');
    expect(done.ok).toBe(false);
    expect(done.problems).toEqual([expect.objectContaining({ line: 2 })]);
    expect(done.problems[0].message).toMatch(/not assignable to type 'number'/);
  });

  it('reports an unknown name', () => {
    const done = runPage('console.log(missingValue);');
    expect(done.ok).toBe(false);
    expect(done.problems[0]).toEqual(expect.objectContaining({ line: 1 }));
    expect(done.problems[0].message).toMatch(/Cannot find name 'missingValue'/);
  });

  it('reports a syntax error with its line', () => {
    const done = runPage('let a = 1;\nlet b = ;');
    expect(done.ok).toBe(false);
    expect(done.problems.some((p: any) => p.line === 2)).toBe(true);
  });
});
