import { wrapHtml, isFromPage, bootstrapScript } from '../../../web/src/shims/webview';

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
});
