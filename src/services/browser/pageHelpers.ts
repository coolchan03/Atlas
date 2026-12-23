/**
 * JavaScript helper source injected with every browser page command. The helpers find visible controls across shadow
 * roots and same-origin frames, keep stable element ids, extract headings, tables and links, and observe page changes
 * after an action. Pure string: it is evaluated inside the page by the WebView.
 */
export const PAGE_HELPERS_JS = `
  var ATLAS_CANDIDATES = 'a[href],button,input:not([type="hidden"]),select,textarea,summary,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"],[role="button"],[role="link"],[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"],[role="tab"],[role="checkbox"],[role="radio"],[role="switch"],[role="combobox"],[role="option"],[role="textbox"],[role="searchbox"],[role="spinbutton"],[tabindex]:not([tabindex="-1"])';
  var ATLAS_BLOCKS = 'h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,table,figcaption,dt,dd,[role="heading"]';
  function clean(s, n) { return String(s == null ? '' : s).replace(/\\s+/g, ' ').trim().slice(0, n || 80); }
  function originOfPage() { try { return location.origin && location.origin !== 'null' ? location.origin : ''; } catch (e) { return ''; } }
  function post(o) {
    o.atlas = 'browser'; o.requestId = REQ; o.action = OP; o.epoch = EPOCH;
    var org = originOfPage();
    if (org) o.origin = org;
    try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {}
  }
  function atlasState() {
    var s = window.__atlasBrowserState;
    if (!s || !s.ids) { s = { ids: {}, next: 1 }; try { window.__atlasBrowserState = s; } catch (e) {} }
    if (s.next > 200000) { s.ids = {}; s.next = 1; }
    return s;
  }
  function winOf(el) { try { return (el.ownerDocument && el.ownerDocument.defaultView) || window; } catch (e) { return window; } }
  function rectOf(el) { try { return el.getBoundingClientRect(); } catch (e) { return null; } }
  function rootsOf(root, out) {
    if (!root || out.length >= 30 || out.indexOf(root) >= 0) return out;
    out.push(root);
    var all;
    try { all = root.querySelectorAll('*'); } catch (e) { return out; }
    for (var i = 0; i < all.length && out.length < 30; i++) {
      var el = all[i];
      if (el.shadowRoot) rootsOf(el.shadowRoot, out);
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        try { var d = el.contentDocument; if (d) rootsOf(d, out); } catch (e) {}
      }
    }
    return out;
  }
  function visible(el, win) {
    if (!el || el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    try { if (el.checkVisibility && !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false; } catch (e) {}
    var r = rectOf(el);
    if (!r || (r.width === 0 && r.height === 0)) return false;
    try {
      var cs = win.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
      if (parseFloat(cs.opacity) === 0) return false;
    } catch (e) {}
    return true;
  }
  function labelOf(el) {
    var doc = el.ownerDocument || document;
    var aria = el.getAttribute('aria-label');
    if (aria && clean(aria)) return clean(aria);
    var by = el.getAttribute('aria-labelledby');
    if (by) {
      var parts = [];
      by.split(/\\s+/).forEach(function (id) { var n = doc.getElementById(id); if (n) parts.push(n.innerText || n.textContent || ''); });
      if (clean(parts.join(' '))) return clean(parts.join(' '));
    }
    var tag = el.tagName;
    var lab = '';
    try {
      if (el.labels && el.labels.length) {
        var ls = [];
        for (var i = 0; i < el.labels.length; i++) ls.push(el.labels[i].innerText || '');
        lab = ls.join(' ');
      }
    } catch (e) {}
    if (tag === 'A' && !lab) {
      try { var im = el.querySelector('img[alt]'); if (im) lab = im.getAttribute('alt') || ''; } catch (e) {}
    }
    var inner = el.innerText || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
      return clean(lab || el.getAttribute('placeholder') || inner || el.getAttribute('title') || el.value || el.name || el.id || '');
    }
    return clean(inner || lab || el.textContent || el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') || el.value || el.name || '');
  }
  function kindOf(el) {
    var t = el.tagName;
    var role = (el.getAttribute('role') || '').toLowerCase();
    var it = (el.getAttribute('type') || el.type || 'text').toLowerCase();
    if (t === 'A' || role === 'link') return 'link';
    if (t === 'INPUT' && it === 'file') return 'file';
    if (role.indexOf('menuitem') === 0) return 'menuitem';
    if (role === 'tab') return 'tab';
    if (t === 'BUTTON' || t === 'SUMMARY' || role === 'button') return 'button';
    if (t === 'INPUT') {
      if (['submit', 'button', 'reset', 'image'].indexOf(it) >= 0) return 'button';
      if (it === 'checkbox' || it === 'radio') return 'choice';
    }
    if (role === 'checkbox' || role === 'radio' || role === 'switch' || role === 'option') return 'choice';
    return 'field';
  }
  function locatorOf(el, seen) {
    var tag = el.tagName.toLowerCase();
    var base;
    if (el.id) base = '#' + el.id;
    else if (el.getAttribute('name')) base = tag + '[name="' + clean(el.getAttribute('name'), 60) + '"]';
    else if (el.getAttribute('aria-label')) base = tag + '[aria-label="' + clean(el.getAttribute('aria-label'), 60) + '"]';
    else base = tag + ':' + kindOf(el) + ':' + labelOf(el);
    seen[base] = (seen[base] || 0) + 1;
    return seen[base] > 1 ? base + '#' + seen[base] : base;
  }
  function idFor(loc, el) {
    var s = atlasState();
    var id = s.ids[loc];
    if (!id) { id = s.next; s.next += 1; s.ids[loc] = id; }
    try { el.setAttribute('data-atlas-id', String(id)); } catch (e) {}
    return id;
  }
  function byId(id) {
    var roots = rootsOf(document, []);
    var want = String(id);
    for (var i = 0; i < roots.length; i++) {
      try { var el = roots[i].querySelector('[data-atlas-id="' + want + '"]'); if (el) return el; } catch (e) {}
    }
    return null;
  }
  function optionsOf(el) {
    var out = [];
    try {
      var opts = el.options || [];
      for (var i = 0; i < opts.length && out.length < 30; i++) out.push(clean(opts[i].text || opts[i].value || '', 80));
    } catch (e) {}
    return out;
  }
  function tableText(tbl) {
    var rows = [];
    var trs = tbl.querySelectorAll('tr');
    for (var i = 0; i < trs.length && rows.length < 40; i++) {
      var cells = trs[i].querySelectorAll('th,td');
      var row = [];
      for (var j = 0; j < cells.length && j < 12; j++) row.push(clean(cells[j].innerText || cells[j].textContent || '', 120).replace(/\\|/g, '/'));
      if (row.length) rows.push(row);
    }
    if (!rows.length) return clean(tbl.innerText || tbl.textContent || '', 3000);
    var width = 0;
    rows.forEach(function (r) { if (r.length > width) width = r.length; });
    function make(r) { var c = r.slice(); while (c.length < width) c.push(''); return '| ' + c.join(' | ') + ' |'; }
    var seps = [];
    for (var k = 0; k < width; k++) seps.push('---');
    var out = [make(rows[0]), '| ' + seps.join(' | ') + ' |'];
    for (var n = 1; n < rows.length; n++) out.push(make(rows[n]));
    return out.join('\\n');
  }
  function contextOf(el) {
    var bits = [];
    try {
      var form = el.form || (el.closest ? el.closest('form,[role="form"],fieldset') : null);
      if (form) {
        bits.push(form.getAttribute('aria-label') || '', form.getAttribute('id') || '', form.getAttribute('name') || '', form.getAttribute('action') || '');
        var legend = form.querySelector ? form.querySelector('legend') : null;
        if (legend) bits.push(legend.innerText || '');
      }
      var sec = el.closest ? el.closest('section,article,dialog,main') : null;
      if (sec && sec.querySelector) {
        var h = sec.querySelector('h1,h2,h3,[role="heading"]');
        if (h) bits.push(h.innerText || '');
      }
    } catch (e) {}
    return clean(bits.join(' '), 200);
  }
  function formInfo(el, win) {
    var form = el.form || (el.closest ? el.closest('form') : null);
    if (!form) return { inForm: false };
    var action = form.getAttribute('action') || '';
    try { action = new win.URL(action || location.href, location.href).href; } catch (e) {}
    var hasPayment = false, hasPassword = false;
    var fields = [];
    try { fields = form.querySelectorAll('input,select,textarea'); } catch (e) {}
    for (var i = 0; i < fields.length && i < 80; i++) {
      var f = fields[i];
      var ac = (f.getAttribute('autocomplete') || '').toLowerCase();
      var nm = ((f.name || '') + ' ' + (f.id || '') + ' ' + (f.getAttribute('placeholder') || '')).toLowerCase();
      if (ac.indexOf('cc-') === 0 || /card.?number|cardnumber|ccnum|\\bcvc\\b|\\bcvv\\b|credit card|debit card/.test(nm)) hasPayment = true;
      if ((f.type || '').toLowerCase() === 'password' || ac === 'current-password' || ac === 'new-password') hasPassword = true;
    }
    return { inForm: true, action: action, method: (form.getAttribute('method') || 'get').toLowerCase(), hasPayment: hasPayment, hasPassword: hasPassword };
  }
  function elementInfo(el, loc, inView) {
    var win = winOf(el);
    var tag = el.tagName;
    var kind = kindOf(el);
    var it = (el.getAttribute('type') || el.type || '').toLowerCase();
    var item = { id: 0, kind: kind, label: labelOf(el), locator: loc, inViewport: inView, tag: tag.toLowerCase() };
    if (tag === 'INPUT' || tag === 'BUTTON') item.inputType = it || (tag === 'BUTTON' ? 'submit' : 'text');
    var role = (el.getAttribute('role') || '').toLowerCase();
    if (role) item.role = role;
    var fi = formInfo(el, win);
    if (fi.inForm) item.inForm = true;
    if (fi.action) item.formAction = clean(fi.action, 200);
    if (fi.method) item.formMethod = fi.method;
    if (fi.hasPayment) item.formHasPayment = true;
    if (fi.hasPassword) item.formHasPassword = true;
    var ac = (el.getAttribute('autocomplete') || '').toLowerCase();
    if (ac) item.autocomplete = ac;
    if (tag === 'SELECT') item.options = optionsOf(el);
    var isSecret = it === 'password' || kind === 'file' || ac.indexOf('cc-') === 0;
    var value = el.value;
    if (kind === 'field' && !isSecret && value !== undefined && value !== null && String(value) !== '') item.value = clean(value, 120);
    if (kind === 'field' && el.isContentEditable) { var edited = clean(el.innerText || el.textContent || '', 120); if (edited) item.value = edited; }
    if (typeof el.checked === 'boolean' && (kind === 'choice' || tag === 'INPUT')) item.checked = el.checked;
    var ariaChecked = el.getAttribute('aria-checked') || el.getAttribute('aria-selected');
    if (ariaChecked && kind === 'choice') item.checked = ariaChecked === 'true';
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') item.disabled = true;
    if (el.required || el.getAttribute('aria-required') === 'true') item.required = true;
    if (tag === 'A') {
      var href = el.getAttribute('href');
      if (href) { try { item.href = new win.URL(href, location.href).href; } catch (e) { item.href = href; } }
    }
    if (el.name) item.name = el.name;
    if (el.id) item.domId = el.id;
    var ctx = contextOf(el);
    if (ctx) item.context = ctx;
    return item;
  }
  function offscreenDistance(rect, vh) {
    if (rect.top >= vh) return rect.top - vh;
    if (rect.bottom <= 0) return 100000 - rect.bottom;
    return 0;
  }
  function allControls() {
    var roots = rootsOf(document, []);
    var rows = [];
    var locSeen = {};
    var vw = window.innerWidth || 1024, vh = window.innerHeight || 768;
    for (var r = 0; r < roots.length; r++) {
      var nodes;
      try { nodes = roots[r].querySelectorAll(ATLAS_CANDIDATES); } catch (e) { continue; }
      for (var i = 0; i < nodes.length && rows.length < 1200; i++) {
        var el = nodes[i];
        var plain = el.tagName === 'A' || el.tagName === 'BUTTON' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || el.tagName === 'SUMMARY' || el.isContentEditable || el.getAttribute('role');
        if (!plain) {
          try { if (el.querySelector('a[href],button,input,select,textarea,[role="button"],[role="link"]')) continue; } catch (e) {}
        }
        if (!visible(el, winOf(el))) continue;
        var rect = rectOf(el);
        if (!rect) continue;
        var inView = rect.bottom > 0 && rect.top < vh && rect.right > 0 && rect.left < vw;
        rows.push({ el: el, rect: rect, inView: inView, loc: locatorOf(el, locSeen) });
      }
    }
    return rows;
  }
  function sortRows(rows) {
    var vh = window.innerHeight || 768;
    rows.sort(function (a, b) {
      if (a.inView !== b.inView) return a.inView ? -1 : 1;
      if (a.inView) return (a.rect.top - b.rect.top) || (a.rect.left - b.rect.left);
      return offscreenDistance(a.rect, vh) - offscreenDistance(b.rect, vh);
    });
    return rows;
  }
  function collectElements(max) {
    var rows = sortRows(allControls());
    var elements = [];
    for (var j = 0; j < rows.length && elements.length < max; j++) {
      var row = rows[j];
      var item = elementInfo(row.el, row.loc, row.inView);
      item.id = idFor(row.loc, row.el);
      elements.push(item);
    }
    return { elements: elements, total: rows.length, hidden: Math.max(0, rows.length - elements.length) };
  }
  function findElement(text) {
    var words = clean(text, 160).toLowerCase().split(' ').filter(function (w) { return w.length > 1; });
    if (!words.length) return null;
    var rows = sortRows(allControls());
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      var info = elementInfo(row.el, row.loc, row.inView);
      var hay = clean((info.label || '') + ' ' + (info.name || '') + ' ' + (info.locator || '') + ' ' + (info.domId || '') + ' ' + (info.role || ''), 240).toLowerCase();
      var all = true;
      for (var w = 0; w < words.length; w++) { if (hay.indexOf(words[w]) < 0) { all = false; break; } }
      if (!all) continue;
      info.id = idFor(row.loc, row.el);
      return { el: row.el, item: info };
    }
    return null;
  }
  function hashText(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i += 16) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return h;
  }
  function pageState() {
    var body = document.body ? (document.body.innerText || document.body.textContent || '') : '';
    var alerts = [], invalid = [];
    var live = [];
    try { live = document.querySelectorAll('[role="alert"],[aria-live="assertive"],[aria-live="polite"],[role="dialog"],dialog[open]'); } catch (e) {}
    for (var i = 0; i < live.length && alerts.length < 4; i++) {
      var t = clean(live[i].innerText || live[i].getAttribute('aria-label') || '', 160);
      if (t && alerts.indexOf(t) < 0) alerts.push(t);
    }
    var bad = [];
    try { bad = document.querySelectorAll('input:invalid,select:invalid,textarea:invalid,[aria-invalid="true"]'); } catch (e) {}
    for (var j = 0; j < bad.length && invalid.length < 4; j++) {
      var b = bad[j];
      var msg = b.validationMessage || '';
      if (msg || b.getAttribute('aria-invalid') === 'true') invalid.push(clean((labelOf(b) || b.name || b.tagName) + ': ' + (msg || 'not valid'), 140));
    }
    return { url: location.href, title: document.title, textLen: body.length, hash: hashText(body), nodes: document.getElementsByTagName('*').length, alerts: alerts, invalid: invalid };
  }
  function observeChange(before, el) {
    var after = pageState();
    var observed = {
      urlChanged: after.url !== before.url, url: after.url,
      titleChanged: after.title !== before.title,
      textChanged: after.textLen !== before.textLen || after.hash !== before.hash,
      domChanged: after.nodes !== before.nodes || after.url !== before.url || after.textLen !== before.textLen || after.hash !== before.hash,
      alerts: after.alerts, invalid: after.invalid
    };
    if (el) {
      try {
        if (el.value !== undefined) observed.value = clean(el.value, 200);
        if (el.isContentEditable || el.getAttribute('contenteditable')) observed.value = clean(el.innerText || el.textContent || '', 200);
        if (typeof el.checked === 'boolean') observed.checked = el.checked;
        var ex = el.getAttribute('aria-expanded'); if (ex !== null) observed.expanded = ex;
        var sel = el.getAttribute('aria-selected'); if (sel !== null) observed.selected = sel;
      } catch (e) {}
    }
    return observed;
  }
  function blockTextOf(block) {
    if (block.type === 'heading') return '## ' + block.text;
    if (block.type === 'list') return '- ' + block.text;
    if (block.type === 'quote') return '> ' + block.text;
    return block.text;
  }
  function blocksToText(blocks) {
    var out = [];
    for (var i = 0; i < blocks.length; i++) out.push(blockTextOf(blocks[i]));
    return out.join('\\n\\n');
  }
  function extractDocument() {
    var body = document.body || document.documentElement;
    var blocks = [], total = 0;
    var LIMIT = 60000;
    function addBlock(type, text, level) {
      var value = type === 'table'
        ? String(text || '').split('\\n').map(function (line) { return clean(line, 400); }).join('\\n')
        : clean(text, 4000);
      if (!value) return;
      if (total + value.length > LIMIT) {
        var room = Math.max(0, LIMIT - total);
        if (room < 40) return;
        value = value.slice(0, room);
      }
      total += value.length;
      var b = { type: type, text: value };
      if (level) b.level = level;
      blocks.push(b);
    }
    var nodes = [];
    try { nodes = body.querySelectorAll ? body.querySelectorAll(ATLAS_BLOCKS) : []; } catch (e) {}
    for (var i = 0; i < nodes.length && total < LIMIT; i++) {
      var el = nodes[i];
      var tag = el.tagName;
      var isHeading = /^H[1-6]$/.test(tag) || el.getAttribute('role') === 'heading';
      var parentBlock = el.parentElement && el.parentElement.closest ? el.parentElement.closest(ATLAS_BLOCKS) : null;
      if (parentBlock) continue;
      if (tag === 'TABLE' || el.getAttribute('role') === 'table') {
        addBlock('table', tableText(el), 0);
        continue;
      }
      var txt = el.innerText || el.textContent || '';
      if (isHeading) {
        var lvl = /^H[1-6]$/.test(tag) ? parseInt(tag.slice(1), 10) : parseInt(el.getAttribute('aria-level') || '2', 10);
        addBlock('heading', txt, lvl || 2);
      } else if (tag === 'PRE') addBlock('pre', txt, 0);
      else if (tag === 'BLOCKQUOTE') addBlock('quote', txt, 0);
      else if (tag === 'LI') addBlock('list', txt, 0);
      else addBlock('paragraph', txt, 0);
    }
    if (blocks.length === 0) {
      var raw = clean(body.innerText || body.textContent || '', LIMIT);
      if (raw) blocks.push({ type: 'paragraph', text: raw });
    }
    var links = [], seen = {};
    var anchors = [];
    try { anchors = body.querySelectorAll ? body.querySelectorAll('a[href]') : []; } catch (e) {}
    for (var k = 0; k < anchors.length && links.length < 40; k++) {
      var a = anchors[k];
      var href = a.href || a.getAttribute('href') || '';
      if (!href || seen[href] || href.indexOf('javascript:') === 0 || href.indexOf('http') !== 0) continue;
      seen[href] = 1;
      links.push({ text: clean(a.innerText || a.getAttribute('aria-label') || '', 120) || href, url: href });
    }
    return { blocks: blocks, links: links, text: blocksToText(blocks).slice(0, LIMIT) };
  }
  function scrollParent() {
    var best = null;
    var all = [];
    try { all = document.querySelectorAll('div,main,section,article'); } catch (e) {}
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.scrollHeight <= el.clientHeight + 80 || el.clientHeight < 120) continue;
      try {
        var cs = getComputedStyle(el);
        if (/(auto|scroll)/.test(cs.overflowY) && (!best || el.scrollHeight > best.scrollHeight)) best = el;
      } catch (e) {}
    }
    return best;
  }
  function afterSettle(fn) {
    setTimeout(function () {
      try { fn(); } catch (e) { post({ ok: false, error: 'failed' }); }
    }, 180);
  }
`;
