import { checkHtml, checkCss, markupReport } from '../../../src/services/sandbox/markupCheck';
import { checkCFamily, cFamilyReport } from '../../../src/services/sandbox/cFamilyCheck';
import { runSandboxTool } from '../../../src/services/sandbox/sandboxTools';

describe('HTML and CSS structure', () => {
  it('passes well-formed markup and ignores void tags', () => {
    expect(checkHtml('<!doctype html><html><body><p>Hi<br></p><img src="a.png"></body></html>')).toEqual([]);
  });

  it('finds an unclosed tag and a mismatched closing tag, with lines', () => {
    expect(checkHtml('<div>\n<p>text\n</div>')).toEqual([
      { line: 3, message: '</div> does not match <p> opened on line 2.' },
      { line: 1, message: '<div> is never closed.' },
    ]);
  });

  it('finds CSS braces that do not balance', () => {
    expect(checkCss('h1 { color: red; }\np { color: blue;\n')).toEqual([{ line: 2, message: 'This "{" is never closed.' }]);
    expect(checkCss('h1 { color: red; } }')).toEqual([{ line: 1, message: 'A "}" has no matching "{".' }]);
  });

  it('reports a clean page', () => {
    expect(markupReport('css', 'p { margin: 0; }')).toMatch(/no structure problems found/);
  });
});

describe('C, C++ and Java syntax without compiling', () => {
  it('passes a clean program', () => {
    expect(checkCFamily('#include <stdio.h>\nint main() {\n  printf("hi");\n  return 0;\n}\n')).toEqual([]);
  });

  it('finds a missing semicolon and an unclosed brace, with lines', () => {
    const issues = checkCFamily('int main() {\n  int x = 1\n  return x;\n');
    expect(issues).toContainEqual({ line: 2, message: 'This line is missing a semicolon at the end.' });
    expect(issues).toContainEqual({ line: 1, message: '"{" is never closed.' });
  });

  it('ignores braces and semicolons inside strings and comments', () => {
    expect(checkCFamily('char *s = "a;b{";  // note ( here\n')).toEqual([]);
  });

  it('reports the language name in the summary', () => {
    expect(cFamilyReport('C', 'int x = 1\n')).toMatch(/^C check: 1 problem\./);
  });
});

describe('run_code routes markup and C-family code to the checks', () => {
  it('checks HTML without running it', async () => {
    expect(await runSandboxTool({ code: '<div>', language: 'html' })).toMatch(/^HTML check: 1 problem/);
  });

  it('checks Java without compiling it', async () => {
    expect(await runSandboxTool({ code: 'int x = 1', language: 'java' })).toMatch(/^Java check: 1 problem/);
  });
});
