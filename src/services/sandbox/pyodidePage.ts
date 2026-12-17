/**
 * Builds the page that runs Python with Pyodide (Python compiled to WebAssembly, run inside a web view). The page loads the
 * engine from its official CDN the first time, runs the program, and posts the printed output back to the app. Pure: this
 * only builds the page text. The web view host that loads it is separate.
 */
import { ENGINE_PAGE_POLICY_TAG } from './isolation';

export const PYODIDE_VERSION = '0.26.4';
export const PYODIDE_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.js`;
export const PYTHON_OUTPUT_LIMIT = 8_000;

/** JSON for a script block: "<" is escaped so program text cannot close the script tag. */
const scriptJson = (v: string): string => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * The page that runs one program. Packages the program imports that ship with the engine (numpy, pandas and so on) are
 * loaded from the same CDN first; without that, an import of numpy fails even though the package is right there. The program's
 * input (run_code's input or file) is its standard input, and what it writes to standard error comes back with its output.
 */
export function pyodidePage(requestId: string, code: string, input = ''): string {
  return `<!doctype html><html><head><meta charset="utf-8">${ENGINE_PAGE_POLICY_TAG}</head><body>
<script src="${PYODIDE_URL}"></script>
<script>
(async function () {
  var REQ = ${scriptJson(requestId)};
  var CODE = ${scriptJson(code)};
  var INPUT = ${scriptJson(input)};
  function post(o) { o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function out(s) { post({ atlas: 'python', kind: 'out', text: String(s) }); }
  try {
    if (typeof loadPyodide !== 'function') throw new Error('The Python engine did not download. Check the internet connection, then run it again.');
    var py = await loadPyodide({ stdout: out, stderr: out });
    // input() reads the given text line by line, then ends; it never opens a prompt, which would hang a hidden page.
    var lines = INPUT === '' ? [] : INPUT.replace(/\\r\\n/g, '\\n').split('\\n');
    var next = 0;
    py.setStdin({ stdin: function () { return next < lines.length ? lines[next++] : undefined; } });
    try {
      await py.loadPackagesFromImports(CODE, { messageCallback: function () {}, errorCallback: function () {} });
    } catch (e) {
      // A package that cannot download shows up as the program's own ImportError, which says which one.
    }
    await py.runPythonAsync(CODE);
    post({ atlas: 'python', kind: 'done', ok: true });
  } catch (e) {
    post({ atlas: 'python', kind: 'done', ok: false, error: String(e && e.message ? e.message : e).slice(0, ${PYTHON_OUTPUT_LIMIT}) });
  }
})();
</script></body></html>`;
}
