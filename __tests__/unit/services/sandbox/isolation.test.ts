import { stayOnPage, ENGINE_PAGE_POLICY, ISOLATED_PAGE_PROPS } from '../../../../src/services/sandbox/isolation';
import { pyodidePage } from '../../../../src/services/sandbox/pyodidePage';
import { tsCompilerPage } from '../../../../src/services/sandbox/typescriptCompiler';
import { SANDBOX_HTML } from '../../../../src/services/sandbox/sandboxPage';

describe('code page isolation', () => {
  it('lets a code page load only its own inline document', () => {
    expect(stayOnPage({ url: 'about:blank' })).toBe(true);
    expect(stayOnPage({ url: 'about:srcdoc' })).toBe(true);
    expect(stayOnPage({ url: 'data:text/html,hi' })).toBe(true);
    expect(stayOnPage({ url: 'https://example.com/?leak=secret' })).toBe(false);
    expect(stayOnPage({ url: 'http://192.168.0.5/' })).toBe(false);
    expect(stayOnPage({ url: 'file:///data/user/0/notes.txt' })).toBe(false);
    expect(stayOnPage({ url: 'intent://scan#Intent;end' })).toBe(false);
  });

  it('turns off new windows for every hidden code page', () => {
    expect(ISOLATED_PAGE_PROPS.setSupportMultipleWindows).toBe(false);
    expect(ISOLATED_PAGE_PROPS.onShouldStartLoadWithRequest).toBe(stayOnPage);
  });

  it('lets Python and TypeScript code use the network while engine scripts load only from the engine CDN', () => {
    expect(ENGINE_PAGE_POLICY).toContain("default-src 'none'");
    expect(ENGINE_PAGE_POLICY).toContain('connect-src * http: https: ws: wss:');
    expect(ENGINE_PAGE_POLICY).toContain("script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net");
    expect(ENGINE_PAGE_POLICY).not.toMatch(/script-src[^;]*\*/);
    for (const page of [pyodidePage('r1', 'print(1)'), tsCompilerPage('r2', 'let a = 1')]) {
      const head = page.slice(0, page.indexOf('</head>'));
      expect(head).toContain('Content-Security-Policy');
      expect(head).toContain(ENGINE_PAGE_POLICY);
    }
  });

  it('keeps program text from closing the policy or script block', () => {
    const page = pyodidePage('r1', '</script><meta http-equiv="Content-Security-Policy" content="default-src *">');
    expect(page.match(/<meta http-equiv/g)).toHaveLength(1);
    expect(page.match(/<\/script>/g)).toHaveLength(2);
  });

  it('allows network in the JavaScript playground and blocks forms', () => {
    expect(SANDBOX_HTML).toContain("form-action 'none'");
    expect(SANDBOX_HTML).toContain('default-src * data: blob:');
    expect(SANDBOX_HTML).toContain('connect-src * http: https: ws: wss:');
    expect(SANDBOX_HTML).not.toContain("default-src 'none'");
  });
});
