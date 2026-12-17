import { wrapHtml, isFromPage, bootstrapScript, iframeSandbox } from '../../../web/src/shims/webview';

describe('web WebView shim', () => {
  it('puts the bridge first in the page head, so it runs before the page scripts', () => {
    const out = wrapHtml('<html><head><title>x</title></head><body><script>run()</script></body></html>');
    expect(out.indexOf('ReactNativeWebView')).toBeLessThan(out.indexOf('<title>'));
    expect(out).toContain('<script>run()</script>');
  });

  it('writes valid JavaScript for the bridge', () => {
    const script = bootstrapScript().replace(/<\/?script>/g, '');
    expect(() => new Function(script)).not.toThrow();
  });

  it('adds the bridge when a page has no head', () => {
    expect(wrapHtml('<p>hi</p>').startsWith(bootstrapScript())).toBe(true);
  });

  it('accepts a bridge message only from the page that owns the frame', () => {
    const page = {};
    expect(isFromPage({ source: page, data: { 'atlas-webview': true, data: 'x' } }, page)).toBe(true);
    expect(isFromPage({ source: {}, data: { 'atlas-webview': true } }, page)).toBe(false);
    expect(isFromPage({ source: page, data: 'plain' }, page)).toBe(false);
    expect(isFromPage({ source: page, data: { 'atlas-webview': true } }, undefined)).toBe(false);
  });

  it('runs no scripts in a page that turned them off, such as a code preview', () => {
    expect(iframeSandbox({ javaScriptEnabled: false, source: { html: '<script>alert(1)</script>' } })).toBe('');
  });

  it('gives app-built pages scripts only, with no forms or new windows to carry data out', () => {
    expect(iframeSandbox({ javaScriptEnabled: true, source: { html: '<p>x</p>' } })).toBe('allow-scripts');
    expect(iframeSandbox({ source: { uri: 'about:blank' }, setSupportMultipleWindows: false })).toBe('allow-scripts');
  });

  it('keeps forms and new windows for pages loaded from an address', () => {
    expect(iframeSandbox({ source: { uri: 'https://example.com' } })).toBe('allow-scripts allow-forms allow-popups');
  });
});
