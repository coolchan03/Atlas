/**
 * The code playground's page and the script that runs one piece of code in it.
 * The page has no network: its Content-Security-Policy blocks every connection, image and
 * request, and it can only talk back to the app through the WebView message channel.
 */

/** 'unsafe-eval' is needed to run the code; default-src 'none' stops every network path. */
export const SANDBOX_HTML = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-eval' 'unsafe-inline'; form-action 'none'; base-uri 'none'">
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

/** What the page posts back once per run. */
export interface SandboxReply {
  atlas?: 'sandbox';
  requestId?: string;
  ok?: boolean;
  output?: string;
  error?: string;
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
 * console.error calls, then its visible text once it has loaded. It only talks to its parent frame.
 */
const PAGE_REPORTER = `<script>(function () {
  function send(kind, text) { parent.postMessage({ atlasPage: kind, text: String(text) }, '*'); }
  window.addEventListener('error', function (e) { send('error', e.message); });
  window.addEventListener('unhandledrejection', function (e) { send('error', e.reason); });
  var logError = console.error;
  console.error = function () { send('error', Array.prototype.map.call(arguments, String).join(' ')); logError.apply(console, arguments); };
  window.addEventListener('load', function () {
    setTimeout(function () { send('done', (document.body ? document.body.innerText : '').replace(/\\s+/g, ' ').trim().slice(0, 1500)); }, 300);
  });
})();</script>`;

/** The script that loads `html` in a sandboxed frame and reports its errors and visible text under `requestId`. */
export function checkPageScript(requestId: string, html: string): string {
  return `(function () {
    var REQ = ${JSON.stringify(requestId)};
    var PAGE = ${JSON.stringify(PAGE_REPORTER + html)};
    var problems = [];
    var text = '';
    var finished = false;
    var timer = null;
    var frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.cssText = 'display:none';
    function post(o) { o.atlas = 'sandbox'; o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      frame.remove();
      post({ ok: problems.length === 0, output: text, error: problems.length ? problems.join('\\n') : undefined });
    }
    function onMessage(ev) {
      if (ev.source !== frame.contentWindow || !ev.data || !ev.data.atlasPage) return;
      if (ev.data.atlasPage === 'error') problems.push(String(ev.data.text).slice(0, 300));
      if (ev.data.atlasPage === 'done') { text = String(ev.data.text || ''); finish(); }
    }
    window.addEventListener('message', onMessage);
    timer = setTimeout(function () { problems.push('The page did not finish loading within 6 seconds.'); finish(); }, 6000);
    frame.srcdoc = PAGE;
    document.body.appendChild(frame);
  })(); true;`;
}
