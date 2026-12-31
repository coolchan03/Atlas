/**
 * The page that runs one skill script in the app's Python (Pyodide). The skill's files are put under /skill, the
 * person's files under /work, and the script runs from /work as it would on a computer. Files it creates come back to
 * the app. The page can reach only the engine's download server, so a script cannot send anything out. Pure.
 */
import { ENGINE_PAGE_POLICY_TAG } from '../services/sandbox/isolation';
import { PYODIDE_URL } from '../services/sandbox/pyodidePage';

export interface SkillScriptRun {
  /** Files of the skill, by path under /skill. */
  files: Record<string, string>;
  /** The person's files, by name under /work. */
  inputs: Record<string, string>;
  /** Base64 wheels to unpack onto the import path. */
  wheels: string[];
  /** The engine's own packages the wheels need, which the scripts do not import themselves. */
  packages?: string[];
  script: string;
  args: string[];
}

export const OUTPUT_LIMIT = 8_000;
const FILE_BYTES = 2_000_000;
const json = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

/** The Python that sets the files up, runs the script and lists what it made. */
export const RUNNER = `
import base64, io, json, os, runpy, sys, traceback, zipfile
run = json.loads(RUN_JSON)
def put(root, files):
    for name, text in files.items():
        path = os.path.join(root, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w', encoding='utf-8') as f:
            f.write(text)
os.environ['EASEL_ROOT'] = '/skill'
os.makedirs('/work', exist_ok=True)
put('/skill', run['files'])
put('/work', run['inputs'])
for wheel in run['wheels']:
    zipfile.ZipFile(io.BytesIO(base64.b64decode(wheel))).extractall('/wheels')
script = os.path.join('/skill', run['script'])
sys.path[0:0] = [os.path.dirname(script), '/skill/skills/shared/scripts', '/wheels']
os.chdir('/work')
sys.argv = [script] + run['args']
code = 0
try:
    runpy.run_path(script, run_name='__main__')
except SystemExit as e:
    if isinstance(e.code, int):
        code = e.code
    elif e.code is not None:
        print(e.code, file=sys.stderr)
        code = 1
except BaseException:
    traceback.print_exc()
    code = 1
sys.stdout.flush()
sys.stderr.flush()
made = []
for root, dirs, names in os.walk('/work'):
    for n in names:
        path = os.path.join(root, n)
        name = os.path.relpath(path, '/work')
        with open(path, 'rb') as f:
            data = f.read()
        if name in run['inputs'] and data == run['inputs'][name].encode('utf-8'):
            continue
        if len(made) < 10 and len(data) <= ${FILE_BYTES}:
            made.append({'name': name, 'base64': base64.b64encode(data).decode()})
json.dumps({'code': code, 'files': made})
`;

export function skillScriptPage(requestId: string, run: SkillScriptRun): string {
  return `<!doctype html><html><head><meta charset="utf-8">${ENGINE_PAGE_POLICY_TAG}</head><body>
<script src="${PYODIDE_URL}"></script>
<script>
(async function () {
  var REQ = ${json(requestId)};
  var RUN = ${json(JSON.stringify(run))};
  var RUNNER = ${json(RUNNER)};
  function post(o) { o.requestId = REQ; window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function out(s) { post({ atlas: 'python', kind: 'out', text: String(s) }); }
  try {
    if (typeof loadPyodide !== 'function') throw new Error('The Python engine did not download. Check the internet connection, then run it again.');
    var py = await loadPyodide({ stdout: out, stderr: out });
    var parsed = JSON.parse(RUN);
    var files = parsed.files;
    if (parsed.packages && parsed.packages.length) await py.loadPackage(parsed.packages, { messageCallback: function () {}, errorCallback: function () {} });
    for (var name in files) {
      if (!/\\.py$/.test(name)) continue;
      try { await py.loadPackagesFromImports(files[name], { messageCallback: function () {}, errorCallback: function () {} }); } catch (e) { /* shows as an ImportError from the script */ }
    }
    py.globals.set('RUN_JSON', RUN);
    var result = JSON.parse(await py.runPythonAsync(RUNNER));
    post({ atlas: 'python', kind: 'done', ok: result.code === 0, code: result.code, files: result.files });
  } catch (e) {
    post({ atlas: 'python', kind: 'done', ok: false, error: String(e && e.message ? e.message : e).slice(0, ${OUTPUT_LIMIT}) });
  }
})();
</script></body></html>`;
}
