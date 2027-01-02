/**
 * The JavaScript the browser runs in a page: read the page into numbered elements and cited text parts,
 * or do one action on one of those numbers. Each script reports back once with its request token, action,
 * navigation epoch and origin so the service can reject forged or stale replies.
 */
import { MAX_SNAPSHOT_ELEMENTS } from './pageSnapshot';
import type { PageElement, PageViewport } from './pageSnapshot';
import type { PageBlock, PageLink } from './pageDocument';
import type { ActionObserved } from './browserVerify';
import { PAGE_HELPERS_JS } from './pageHelpers';

export type PageCommand =
  | { op: 'snapshot' }
  | { op: 'find'; text: string }
  /** All visible controls whose text matches, best match first, so a tool can press or fill one by its words. */
  | { op: 'find_all'; text: string; kind?: string }
  /** Waits inside the page (bounded) until the text appears and/or the address contains a part. */
  | { op: 'wait'; text: string; urlContains: string; timeoutMs: number }
  | { op: 'click'; id: number }
  | { op: 'type'; id: number; text: string; submit: boolean }
  | { op: 'scroll'; direction: 'up' | 'down'; amount: number }
  | { op: 'back' }
  | { op: 'key'; key: string }
  /** Outlines an element so the person can see what is about to be pressed or typed into. */
  | { op: 'highlight'; id: number }
  | { op: 'clear' };

export interface RawSnapshot {
  url: string;
  title: string;
  text: string;
  elements: PageElement[];
  blocks?: PageBlock[];
  links?: PageLink[];
  viewport?: PageViewport;
  totalElements?: number;
  hiddenElements?: number;
}

/** What a page sends back, parsed by browserService. */
export interface PageReply {
  atlas?: 'browser';
  requestId?: string;
  /** The command that produced this reply. Checked against the pending request when present. */
  action?: string;
  /** Navigation lifetime when the script ran. A reply from an older page is refused. */
  epoch?: number;
  /** Page origin when the script ran. Checked against the request's page origin when present. */
  origin?: string;
  ok?: boolean;
  /** 'stopped' is set by the app itself when the person presses Stop; a page never sends it. */
  error?: 'stale' | 'password' | 'failed' | 'stopped' | 'handoff' | 'payment' | 'blocked' | string;
  message?: string;
  snapshot?: RawSnapshot;
  /** What the page looked like after a click, typing or key press. */
  observed?: ActionObserved;
  /** Set when a page navigation finished while the action was waiting. */
  navigated?: boolean;
  /** Result of a find command. */
  found?: boolean;
  element?: PageElement;
  /** Result of a find_all command: matching controls in rank order, and how many matched in all. */
  matches?: PageElement[];
  totalMatches?: number;
  /** How long a wait command waited before it found the target or gave up. */
  waitedMs?: number;
}

export interface ScriptMeta {
  epoch?: number;
}

/** Escapes a string for embedding in injected JavaScript, including line separators. */
function jsString(value: string): string {
  return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

const SNAPSHOT_BODY = (max: number) => `
  try {
    var coll = collectElements(${max});
    var doc = extractDocument();
    post({ ok: true, snapshot: {
      url: location.href, title: document.title, text: doc.text.slice(0, 60000),
      elements: coll.elements, blocks: doc.blocks, links: doc.links,
      viewport: {
        scrollY: Math.round(window.scrollY || window.pageYOffset || 0),
        height: window.innerHeight || 0, width: window.innerWidth || 0,
        scrollHeight: Math.max(document.documentElement ? document.documentElement.scrollHeight : 0, document.body ? document.body.scrollHeight : 0)
      },
      totalElements: coll.total, hiddenElements: coll.hidden
    } });
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const FIND_BODY = (text: string) => `
  try {
    var hit = findElement(${jsString(text)});
    if (!hit) { post({ ok: true, found: false }); }
    else {
      try { hit.el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e1) {}
      post({ ok: true, found: true, element: hit.item });
    }
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const FIND_ALL_BODY = (text: string, kind: string) => `
  try {
    var want = clean(${jsString(text)}, 160).toLowerCase();
    var wantKind = ${jsString(kind)}.toLowerCase();
    var words = want.split(' ').filter(function (w) { return w.length > 0; });
    var exact = [], starts = [], partial = [];
    var rows = sortRows(allControls());
    var total = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var info = elementInfo(row.el, row.loc, row.inView);
      if (wantKind && info.kind !== wantKind) continue;
      var label = clean(info.label || '', 240).toLowerCase();
      var hay = clean((info.label || '') + ' ' + (info.name || '') + ' ' + (info.locator || '') + ' ' + (info.domId || '') + ' ' + (info.role || '') + ' ' + (info.href || ''), 320).toLowerCase();
      var all = true;
      for (var w = 0; w < words.length; w++) { if (hay.indexOf(words[w]) < 0) { all = false; break; } }
      if (!all) continue;
      total += 1;
      info.id = idFor(row.loc, row.el);
      if (label === want) exact.push(info);
      else if (label.indexOf(want) === 0) starts.push(info);
      else partial.push(info);
    }
    var matches = exact.concat(starts, partial).slice(0, 12);
    post({ ok: true, matches: matches, totalMatches: total });
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const WAIT_BODY = (text: string, urlContains: string, timeoutMs: number) => `
  try {
    var wantText = clean(${jsString(text)}, 240).toLowerCase();
    var wantUrl = ${jsString(urlContains)}.toLowerCase();
    var waitStart = Date.now();
    var waitDeadline = waitStart + ${Math.max(300, Math.round(timeoutMs))};
    function waitHay() {
      var body = document.body ? (document.body.innerText || document.body.textContent || '') : '';
      return (body + ' ' + (document.title || '')).toLowerCase();
    }
    function waitReady() {
      var textOk = !wantText || waitHay().indexOf(wantText) >= 0;
      var urlOk = !wantUrl || String(location.href || '').toLowerCase().indexOf(wantUrl) >= 0;
      return textOk && urlOk;
    }
    if (waitReady()) { post({ ok: true, found: true, waitedMs: 0 }); }
    else {
      var waitTicker = setInterval(function () {
        if (waitReady()) { clearInterval(waitTicker); post({ ok: true, found: true, waitedMs: Date.now() - waitStart }); }
        else if (Date.now() >= waitDeadline) { clearInterval(waitTicker); post({ ok: true, found: false, waitedMs: Date.now() - waitStart }); }
      }, 150);
    }
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const CLICK_BODY = (id: number) => `
  var el = byId(${id});
  if (!el) { post({ ok: false, error: 'stale' }); }
  else {
    try {
      var before = pageState();
      var beforeChecked = typeof el.checked === 'boolean' ? el.checked : undefined;
      var beforeExpanded = el.getAttribute ? el.getAttribute('aria-expanded') : null;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      if (el.tagName === 'A' && (el.getAttribute('target') === '_blank' || el.target === '_blank')) el.setAttribute('target', '_self');
      el.click();
      afterSettle(function () {
        var o = observeChange(before, el);
        if (beforeChecked !== undefined) { o.wasChecked = beforeChecked; o.checkedChanged = o.checked !== beforeChecked; }
        if (beforeExpanded !== null) { o.wasExpanded = beforeExpanded; o.expandedChanged = o.expanded !== beforeExpanded; }
        post({ ok: true, observed: o });
      });
    } catch (e) { post({ ok: false, error: 'failed' }); }
  }
`;

const TYPE_BODY = (id: number, text: string, submit: boolean) => `
  var el = byId(${id});
  if (!el) { post({ ok: false, error: 'stale' }); }
  else {
    var win = winOf(el);
    var tag = el.tagName;
    var rawType = (el.getAttribute('type') || el.type || 'text').toLowerCase();
    var ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (rawType === 'password' || ac === 'current-password' || ac === 'new-password') { post({ ok: false, error: 'password' }); }
    else if (rawType === 'file') { post({ ok: false, error: 'handoff' }); }
    else if (ac.indexOf('cc-') === 0) { post({ ok: false, error: 'payment' }); }
    else {
      try {
        var before = pageState();
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        el.focus();
        var text = ${jsString(text)};
        var editable = el.isContentEditable || !!el.getAttribute('contenteditable');
        if (editable) {
          try { el.textContent = text; } catch (e1) { el.innerText = text; }
          try { el.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType: 'insertText', data: text })); } catch (e2) {}
          el.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (tag === 'SELECT') {
          var opts = el.options || [];
          for (var i = 0; i < opts.length; i++) {
            if (String(opts[i].value) === text || clean(opts[i].text, 200).toLowerCase() === clean(text, 200).toLowerCase()) { el.selectedIndex = i; break; }
          }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (rawType === 'checkbox' || rawType === 'radio') {
          var want = !/^(false|0|no|off)$/i.test(text.replace(/\\s+/g, ' ').trim());
          if (el.checked !== want) { var clickFn = el.click; if (clickFn) clickFn.call(el); }
          el.dispatchEvent(new Event('change', { bubbles: true }));
        } else {
          var proto = tag === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype;
          var setter = Object.getOwnPropertyDescriptor(proto, 'value');
          if (setter && setter.set) setter.set.call(el, text); else el.value = text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        var sent = false;
        if (${submit ? 'true' : 'false'}) {
          if (el.form) {
            if (el.form.requestSubmit) el.form.requestSubmit(); else el.form.submit();
            sent = true;
          } else {
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
            sent = true;
          }
        }
        afterSettle(function () {
          var o = observeChange(before, el);
          o.sent = sent;
          var rawNow = el.value !== undefined ? String(el.value) : clean(el.innerText || el.textContent || '', 4000);
          o.valueMatches = editable ? clean(el.innerText || el.textContent || '', 4000) === clean(text, 4000) : rawNow === text;
          post({ ok: true, observed: o });
        });
      } catch (e) { post({ ok: false, error: 'failed' }); }
    }
  }
`;

const SCROLL_BODY = (direction: 'up' | 'down', amount: number) => `
  try {
    var dir = ${direction === 'up' ? -1 : 1};
    var pixels = ${Math.abs(Math.round(amount))};
    var beforeY = window.scrollY || window.pageYOffset || 0;
    window.scrollBy(0, ${direction === 'up' ? -1 : 1} * ${Math.abs(Math.round(amount))});
    if ((window.scrollY || window.pageYOffset || 0) === beforeY) {
      var box = scrollParent();
      if (box) box.scrollTop += dir * pixels;
    }
    post({ ok: true });
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const BACK_BODY = `
  try { history.back(); post({ ok: true }); } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const KEY_BODY = (key: string) => `
  try {
    var target = document.activeElement || document.body;
    var before = pageState();
    var init = { key: ${jsString(key)}, code: ${jsString(key)}, bubbles: true, cancelable: true };
    target.dispatchEvent(new KeyboardEvent('keydown', init));
    target.dispatchEvent(new KeyboardEvent('keypress', init));
    target.dispatchEvent(new KeyboardEvent('keyup', init));
    afterSettle(function () { post({ ok: true, observed: observeChange(before, target) }); });
  } catch (e) { post({ ok: false, error: 'failed' }); }
`;

const HIGHLIGHT_BODY = (id: number) => `
  var el = byId(${id});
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
  var roots = rootsOf(document, []);
  for (var i = 0; i < roots.length; i++) {
    var marked = [];
    try { marked = roots[i].querySelectorAll('[data-atlas-highlight]'); } catch (e) {}
    for (var j = 0; j < marked.length; j++) {
      marked[j].style.outline = ''; marked[j].style.outlineOffset = ''; marked[j].removeAttribute('data-atlas-highlight');
    }
  }
  post({ ok: true });
`;

function bodyOf(cmd: PageCommand): string {
  if (cmd.op === 'snapshot') return SNAPSHOT_BODY(MAX_SNAPSHOT_ELEMENTS);
  if (cmd.op === 'find') return FIND_BODY(cmd.text);
  if (cmd.op === 'find_all') return FIND_ALL_BODY(cmd.text, cmd.kind ?? '');
  if (cmd.op === 'wait') return WAIT_BODY(cmd.text, cmd.urlContains, cmd.timeoutMs);
  if (cmd.op === 'click') return CLICK_BODY(cmd.id);
  if (cmd.op === 'type') return TYPE_BODY(cmd.id, cmd.text, cmd.submit);
  if (cmd.op === 'scroll') return SCROLL_BODY(cmd.direction, cmd.amount);
  if (cmd.op === 'back') return BACK_BODY;
  if (cmd.op === 'key') return KEY_BODY(cmd.key);
  if (cmd.op === 'highlight') return HIGHLIGHT_BODY(cmd.id);
  return CLEAR_BODY;
}

/** The script for one command. requestId ties the page's reply to the call that asked for it. */
export function pageScript(requestId: string, cmd: PageCommand, meta: ScriptMeta = {}): string {
  const body = bodyOf(cmd);
  const epoch = Number.isInteger(meta.epoch) ? Number(meta.epoch) : 0;
  return `(function () {
    var REQ = ${jsString(requestId)};
    var OP = ${jsString(cmd.op)};
    var EPOCH = ${epoch};
    ${PAGE_HELPERS_JS}
    try { ${body} } catch (e) { post({ ok: false, error: 'failed' }); }
  })(); true;`;
}

/** The script that moves a WebView to `url`. Shared by the browser the person sees and the hidden one. */
export const loadPageScript = (url: string): string => `window.location.href = ${jsString(url)}; true;`;
