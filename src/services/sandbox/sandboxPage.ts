/**
 * The code playground's page and the script that runs one piece of code in it.
 * The page may use the network (fetch, WebSocket, images, external scripts) so code that calls an API runs.
 * It can only talk back to the app through the WebView message channel.
 */

/** 'unsafe-eval' is needed to run the code; network sources are open so code can call APIs and load resources. */
export const SANDBOX_HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src * data: blob:; script-src * 'unsafe-eval' 'unsafe-inline' data: blob:; connect-src * http: https: ws: wss:; img-src * data: blob:; style-src * 'unsafe-inline'; font-src * data:; media-src * data: blob:; frame-src * data: blob:; form-action 'none'; base-uri 'none'">
</head><body></body></html>`;

export const SANDBOX_LIMITS = {
  /** The longest program the model may send. */
  maxCodeChars: 20_000,
  /** The code itself is stopped after this long (async code that never ends). */
  runMs: 5_000,
  /** How long the app waits for a reply before it resets the playground (a loop that never yields, or a busy slow phone). */
  waitMs: 12_000,
  /** The most output text returned to the model. */
  maxOutputChars: 4_000,
  /** The longest web page a check may load. */
  maxPageChars: 60_000,
};

/** What happened when the preview pressed or changed each visible control. */
export interface SandboxControlReport {
  total: number;
  exercised: number;
  /** Controls whose press or change left the page exactly as it was. */
  inactive: string[];
}

/** What the page posts back once per run. */
export interface SandboxReply {
  atlas?: 'sandbox';
  requestId?: string;
  ok?: boolean;
  output?: string;
  error?: string;
  controls?: SandboxControlReport;
}

/** The script injected into the page to run `code`, reporting once under `requestId`. */
export function runnerScript(requestId: string, code: string, input = ''): string {
  return `(function () {
    var REQ = ${JSON.stringify(requestId)};
    var CODE = ${JSON.stringify(code)};
    var INPUT = ${JSON.stringify(input)};
    var LIMIT = ${SANDBOX_LIMITS.maxOutputChars};
    var out = [];
    var size = 0;
    function post(o) { o.atlas = 'sandbox'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
    function fmt(v) {
      if (typeof v === 'string') return v;
      try { var s = JSON.stringify(v); return s === undefined ? String(v) : s; } catch (e) { return String(v); }
    }
    function add(line) { if (size < LIMIT) { out.push(line); size += line.length; } }
    function logLine() { add(Array.prototype.map.call(arguments, fmt).join(' ')); }
    var fakeConsole = { log: logLine, info: logLine, warn: logLine, error: logLine, debug: logLine };
    function assert(cond, msg) { if (!cond) throw new Error('Assertion failed' + (msg ? ': ' + msg : '')); }
    function assertEqual(actual, expected, msg) {
      var a = JSON.stringify(actual), e = JSON.stringify(expected);
      if (a !== e) throw new Error('Expected ' + e + ' but got ' + a + (msg ? ' (' + msg + ')' : ''));
    }
    var finished = false;
    function finish(ok, err) {
      if (finished) return;
      finished = true;
      post({ ok: ok, output: out.join('\\n').slice(0, LIMIT), error: err });
    }
    var timer = setTimeout(function () { finish(false, 'The code ran for more than ${SANDBOX_LIMITS.runMs / 1000} seconds and was stopped.'); }, ${SANDBOX_LIMITS.runMs});
    var AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    Promise.resolve()
      .then(function () { return new AsyncFunction('console', 'input', 'assert', 'assertEqual', CODE)(fakeConsole, INPUT, assert, assertEqual); })
      .then(function (value) {
        clearTimeout(timer);
        if (value !== undefined) add('=> ' + fmt(value));
        finish(true);
      }, function (e) {
        clearTimeout(timer);
        finish(false, e && e.name ? e.name + ': ' + e.message : String(e));
      });
  })(); true;`;
}

/**
 * Injected ahead of a page under test. It reports the page's uncaught errors, unhandled promise rejections and
 * console.error calls, then its visible text once it has loaded. When exercise is on, it presses each visible button,
 * toggles each switch or choice, moves each slider and changes each select, and reports every control that leaves
 * the page exactly as it was. The preview page may load network resources; it reports results only to its parent frame.
 */
function pageReporter(exercise: boolean): string {
  const ex = exercise ? 'true' : 'false';
  return `<script>(function () {
  var EXERCISE = ${ex};
  var uiCalls = 0;
  function send(kind, text, controls) {
    parent.postMessage({ atlasPage: kind, text: String(text), controls: controls || null }, '*');
  }
  window.addEventListener('error', function (e) { send('error', e.message); });
  window.addEventListener('unhandledrejection', function (e) { send('error', e.reason); });
  var logError = console.error;
  console.error = function () { send('error', Array.prototype.map.call(arguments, String).join(' ')); logError.apply(console, arguments); };
  try {
    window.alert = function () { uiCalls += 1; };
    window.confirm = function () { uiCalls += 1; return true; };
    window.prompt = function () { uiCalls += 1; return ''; };
  } catch (ignore) {}
  function pageText() {
    var body = document.body;
    return body ? (body.innerText || body.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 1500) : '';
  }
  function controlName(el) {
    var text = (el.innerText || el.textContent || el.getAttribute('aria-label') || el.getAttribute('title') || el.name || el.id || el.getAttribute('placeholder') || '').replace(/\\s+/g, ' ').trim();
    if (!text && el.tagName === 'INPUT') text = String(el.value || el.type || 'control');
    if (!text && el.tagName === 'SELECT') text = 'select';
    return (text || 'control').slice(0, 60);
  }
  function visible(el) {
    if (el.disabled || el.hidden) return false;
    if (el.tagName === 'INPUT' && String(el.type || '').toLowerCase() === 'password') return false;
    var style = window.getComputedStyle ? window.getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    if (el.getClientRects && el.getClientRects().length === 0) return false;
    return true;
  }
  function pageControls() {
    var nodes = document.querySelectorAll('button, input[type="button"], input[type="submit"], input[type="reset"], input[type="checkbox"], input[type="radio"], input[type="range"], select, [role="button"], [role="switch"]');
    return Array.prototype.filter.call(nodes, visible);
  }
  function signature() {
    var html = document.body ? document.body.innerHTML : '';
    var hash = 0;
    for (var i = 0; i < html.length; i += 1) hash = (hash * 31 + html.charCodeAt(i)) | 0;
    var values = '';
    var fields = document.querySelectorAll('input, select, textarea');
    for (var j = 0; j < fields.length; j += 1) values += '|' + (fields[j].type || '') + '=' + (fields[j].value || '');
    return hash + '|' + html.length + '|' + values + '|' + uiCalls;
  }
  function act(el) {
    var tag = String(el.tagName || '').toUpperCase();
    var type = String(el.type || '').toLowerCase();
    if (tag === 'SELECT') {
      if (el.options && el.options.length > 1) {
        el.selectedIndex = el.selectedIndex === el.options.length - 1 ? 0 : el.selectedIndex + 1;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    if (tag === 'INPUT' && type === 'range') {
      var min = Number(el.min || 0), max = Number(el.max || 100);
      var next = Number(el.value) === max ? min : max;
      el.value = String(next);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return;
    }
    el.click();
  }
  window.addEventListener('load', function () {
    setTimeout(function () {
      var list = EXERCISE ? pageControls() : [];
      var report = { total: list.length, exercised: 0, inactive: [] };
      if (!EXERCISE || list.length === 0) { send('done', pageText(), report); return; }
      var index = 0;
      var limit = Math.min(list.length, 24);
      function step() {
        if (index >= limit) { send('done', pageText(), report); return; }
        var el = list[index];
        index += 1;
        var name = controlName(el);
        var before = signature();
        report.exercised += 1;
        try { act(el); } catch (e) { send('error', 'Control "' + name + '": ' + (e && e.message ? e.message : e)); }
        setTimeout(function () {
          try {
            var after = signature();
            if (after === before && report.inactive.indexOf(name) === -1) report.inactive.push(name);
          } catch (e) { send('error', 'Control "' + name + '": ' + (e && e.message ? e.message : e)); }
          step();
        }, 25);
      }
      step();
    }, 300);
  });
})();</script>`;
}

export interface CheckPageOptions {
  /** Press and change each visible control and report any that do nothing. */
  exerciseControls?: boolean;
}

/** The script that loads `html` in a sandboxed frame and reports its errors and visible text under `requestId`. */
export function checkPageScript(requestId: string, html: string, options: CheckPageOptions = {}): string {
  const exercise = !!options.exerciseControls;
  const waitMs = exercise ? 7500 : 6000;
  return `(function () {
    var REQ = ${JSON.stringify(requestId)};
    var PAGE = ${JSON.stringify(pageReporter(exercise) + html)};
    var problems = [];
    var text = '';
    var controls = null;
    var finished = false;
    var timer = null;
    var frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-forms');
    frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:1024px;height:768px;border:0;opacity:0.01;pointer-events:none';
    function post(o) { o.atlas = 'sandbox'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      frame.remove();
      post({ ok: problems.length === 0, output: text, error: problems.length ? problems.join('\\n') : undefined, controls: controls });
    }
    function onMessage(ev) {
      if (ev.source !== frame.contentWindow || !ev.data || !ev.data.atlasPage) return;
      if (ev.data.atlasPage === 'error') problems.push(String(ev.data.text).slice(0, 300));
      if (ev.data.atlasPage === 'done') { text = String(ev.data.text || ''); controls = ev.data.controls || null; finish(); }
    }
    window.addEventListener('message', onMessage);
    timer = setTimeout(function () { problems.push('The page did not finish loading within ${exercise ? 8 : 6} seconds.'); finish(); }, ${waitMs});
    frame.srcdoc = PAGE;
    document.body.appendChild(frame);
  })(); true;`;
}
