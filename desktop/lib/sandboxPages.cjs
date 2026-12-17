'use strict';
/**
 * Pages the app builds from its own html (the JavaScript playground, the Python and TypeScript engines, code previews)
 * used to load as srcdoc iframes. A srcdoc frame inherits the app window's Content-Security-Policy, and that policy allows
 * no inline scripts, no eval and no CDN, so on the desktop those pages could never run. Here each page is served instead
 * from its own address, atlas-sandbox://page/<id>, which has no inherited policy: the page's own policy (its meta tag)
 * is the only one that applies, exactly as in the phone's WebView.
 *
 * Pages are kept in memory only, under an id the main process makes. The frame is sandboxed (scripts only, no same-origin),
 * so a page cannot reach the app, its storage or other pages.
 */
const crypto = require('node:crypto');

const SCHEME = 'atlas-sandbox';
/** The most pages kept at once; the oldest is dropped first. The app shows at most a few at a time. */
const MAX_PAGES = 32;
/** The largest page kept (code previews and engine pages are far smaller). */
const MAX_PAGE_BYTES = 8 * 1024 * 1024;

/** Headers every sandbox page needs: the app window is cross-origin isolated, so an embedded page must opt in too. */
const PAGE_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'cross-origin',
  'X-Content-Type-Options': 'nosniff',
};

function createSandboxPages({ maxPages = MAX_PAGES, maxBytes = MAX_PAGE_BYTES } = {}) {
  const pages = new Map();

  /** Keeps a page and returns the address the frame loads. */
  function register(html) {
    if (typeof html !== 'string') throw new TypeError('A sandbox page must be html text.');
    if (Buffer.byteLength(html, 'utf8') > maxBytes) throw new Error('This page is too large to show.');
    const id = crypto.randomBytes(16).toString('hex');
    pages.set(id, html);
    while (pages.size > maxPages) pages.delete(pages.keys().next().value);
    return { id, url: `${SCHEME}://page/${id}` };
  }

  function release(id) {
    pages.delete(String(id));
  }

  /** The page for an atlas-sandbox://page/<id> address, or null. */
  function lookup(url) {
    let parsed;
    try { parsed = new URL(url); } catch { return null; }
    if (parsed.protocol !== `${SCHEME}:` || parsed.hostname !== 'page') return null;
    const id = parsed.pathname.replace(/^\/+/, '');
    if (!/^[0-9a-f]{32}$/.test(id)) return null;
    return pages.has(id) ? pages.get(id) : null;
  }

  /** The protocol handler's answer for a request. */
  function respond(url) {
    const html = lookup(url);
    if (html === null) return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain' } });
    return new Response(html, { status: 200, headers: PAGE_HEADERS });
  }

  return { register, release, lookup, respond, size: () => pages.size };
}

module.exports = { SCHEME, PAGE_HEADERS, MAX_PAGES, MAX_PAGE_BYTES, createSandboxPages };
