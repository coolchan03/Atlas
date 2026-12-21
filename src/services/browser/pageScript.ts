/**
 * The JavaScript the browser runs in a page: read the page into numbered elements,
 * or do one action on one of those numbers. Each script reports back once with its requestId.
 */
import { MAX_SNAPSHOT_ELEMENTS } from './pageSnapshot';

export type PageCommand =
  | { op: 'snapshot' }
  | { op: 'click'; id: number }
  | { op: 'type'; id: number; text: string; submit: boolean }
  | { op: 'scroll'; direction: 'up' | 'down'; amount: number }
  | { op: 'back' }
  | { op: 'key'; key: string }
  /** Outlines an element so the person can see what is about to be pressed or typed into. */
  | { op: 'highlight'; id: number }
  | { op: 'clear' };

/** What a page sends back, parsed by browserService. */
export interface PageReply {
  atlas?: 'browser';
  requestId?: string;
  ok?: boolean;
  /** 'stopped' is set by the app itself when the person presses Stop; a page never sends it. */
  error?: 'stale' | 'password' | 'failed' | 'stopped';
  snapshot?: { url: string; title: string; text: string; elements: Array<{ id: number; kind: string; label: string; inputType?: string; value?: string }> };
}

const HELPERS = `
  function post(o) { o.atlas = 'browser'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function clean(s) { return String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 80); }
  function visible(el) { var r = el.getClientRects(); return r && r.length > 0 && getComputedStyle(el).visibility !== 'hidden'; }
  function labelOf(el) {
    var lab = el.labels && el.labels[0] ? el.labels[0].innerText : '';
    return clean(el.getAttribute('aria-label') || el.innerText || lab || el.getAttribute('placeholder') || el.getAttribute('title') || el.value || el.name);
  }
  function kindOf(el) {
    var t = el.tagName;
    if (t === 'A' || el.getAttribute('role') === 'link') return 'link';
    if (t === 'BUTTON' || el.getAttribute('role') === 'button') return 'button';
    if (t === 'INPUT') {
      var it = (el.type || 'text').toLowerCase();
      if (['submit', 'button', 'reset', 'image'].indexOf(it) >= 0) return 'button';
      if (it === 'checkbox' || it === 'radio') return 'choice';
    }
    return 'field';
  }
  function byId(id) { return document.querySelector('[data-atlas-id="' + id + '"]'); }
`;

const SNAPSHOT_BODY = (max: number) => `
  document.querySelectorAll('[data-atlas-id]').forEach(function (e) { e.removeAttribute('data-atlas-id'); });
  var nodes = document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=link]');
  var elements = [];
  for (var i = 0; i < nodes.length && elements.length < ${max}; i++) {
    var el = nodes[i];
    if (!visible(el)) continue;
    var id = elements.length + 1;
    el.setAttribute('data-atlas-id', String(id));
    var item = { id: id, kind: kindOf(el), label: labelOf(el) };
    if (el.tagName === 'INPUT' || el.tagName === 'BUTTON') item.inputType = (el.type || 'text').toLowerCase();
    if (item.kind === 'field' && item.inputType !== 'password' && el.value) item.value = clean(el.value);
    elements.push(item);
  }
  post({ ok: true, snapshot: {
    url: location.href, title: document.title,
    text: (document.body ? document.body.innerText : '').slice(0, 20000), elements: elements
  } });
`;

const CLICK_BODY = (id: number) => `
  var el = byId(${JSON.stringify(id)});
  if (!el) { post({ ok: false, error: 'stale' }); }
  else { el.scrollIntoView({ block: 'center' }); el.click(); post({ ok: true }); }
`;

const TYPE_BODY = (id: number, text: string, submit: boolean) => `
  var el = byId(${JSON.stringify(id)});
  if (!el) { post({ ok: false, error: 'stale' }); }
  else if ((el.type || '').toLowerCase() === 'password') { post({ ok: false, error: 'password' }); }
  else {
    el.focus();
    var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, 'value');
    if (setter && setter.set) setter.set.call(el, ${JSON.stringify(text)}); else el.value = ${JSON.stringify(text)};
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    if (${submit ? 'true' : 'false'}) {
      if (el.form) { if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit(); }
      else el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    }
    post({ ok: true });
  }
`;

const SCROLL_BODY = (direction: 'up' | 'down', amount: number) => `
  window.scrollBy(0, ${direction === 'up' ? -1 : 1} * ${Math.abs(Math.round(amount))});
  post({ ok: true });
`;

const BACK_BODY = `
  history.back();
  post({ ok: true });
`;

const KEY_BODY = (key: string) => `
  var target = document.activeElement || document.body;
  var init = { key: ${JSON.stringify(key)}, code: ${JSON.stringify(key)}, bubbles: true, cancelable: true };
  target.dispatchEvent(new KeyboardEvent('keydown', init));
  target.dispatchEvent(new KeyboardEvent('keypress', init));
  target.dispatchEvent(new KeyboardEvent('keyup', init));
  post({ ok: true });
`;

const HIGHLIGHT_BODY = (id: number) => `
  var el = byId(${JSON.stringify(id)});
  if (!el) { post({ ok: false, error: 'stale' }); }
  else {
    el.scrollIntoView({ block: 'center' });
    el.setAttribute('data-atlas-highlight', '1');
    el.style.outline = '3px solid #10b981';
    el.style.outlineOffset = '2px';
    post({ ok: true });
  }
`;

const CLEAR_BODY = `
  document.querySelectorAll('[data-atlas-highlight]').forEach(function (e) {
    e.style.outline = ''; e.style.outlineOffset = ''; e.removeAttribute('data-atlas-highlight');
  });
  post({ ok: true });
`;

function bodyOf(cmd: PageCommand): string {
  if (cmd.op === 'snapshot') return SNAPSHOT_BODY(MAX_SNAPSHOT_ELEMENTS);
  if (cmd.op === 'click') return CLICK_BODY(cmd.id);
  if (cmd.op === 'type') return TYPE_BODY(cmd.id, cmd.text, cmd.submit);
  if (cmd.op === 'scroll') return SCROLL_BODY(cmd.direction, cmd.amount);
  if (cmd.op === 'back') return BACK_BODY;
  if (cmd.op === 'key') return KEY_BODY(cmd.key);
  if (cmd.op === 'highlight') return HIGHLIGHT_BODY(cmd.id);
  return CLEAR_BODY;
}

/** The script for one command. requestId ties the page's reply to the call that asked for it. */
export function pageScript(requestId: string, cmd: PageCommand): string {
  const body = bodyOf(cmd);
  return `(function () {
    var REQ = ${JSON.stringify(requestId)};
    ${HELPERS}
    try { ${body} } catch (e) { post({ ok: false, error: 'failed' }); }
  })(); true;`;
}

/** The script that moves a WebView to `url`. Shared by the browser the person sees and the hidden one. */
export const loadPageScript = (url: string): string => `window.location.href = ${JSON.stringify(url)}; true;`;
